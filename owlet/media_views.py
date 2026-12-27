import json
import re

from django.core.files.storage import default_storage
from django.http import JsonResponse
from django.http import FileResponse, Http404, HttpResponse, StreamingHttpResponse
from django.utils.http import content_disposition_header
from django.urls import reverse
from django.views.decorators.http import require_http_methods

from .media_service import MediaError, delete_media, save_file, save_media, settings_data, validate_options
from .models import Media, MediaFileCleanup, MediaSettings
from .text_utils import single_line


def allowed(request, action):
    user = request.user
    return user.is_authenticated and user.is_active and user.is_staff and user.has_perm(f"owlet.{action}")


def error(message, status=400):
    return JsonResponse({"error": message}, status=status)


def denied(request):
    return error("دسترسی مجاز نیست.", 403 if request.user.is_authenticated else 401)


def serialize(media):
    def content_url(slug):
        return reverse("media-content", args=[media.pk, slug])
    files = [{"slug": "original", "key": media.storage_key, "url": content_url("original"),
              "width": media.width, "height": media.height, "size": media.size}]
    for slug, variant in (media.variants or {}).items():
        if variant.get("key"):
            files.append({"slug": slug, "key": variant["key"], "url": content_url(slug),
                          "width": variant.get("width"), "height": variant.get("height"), "size": variant.get("size")})
    return {"id": str(media.pk), "alt": media.alt, "description": media.description, "kind": media.kind,
            "name": media.original_name,
            "uploaded_by": media.uploaded_by.get_username() if media.uploaded_by_id else None,
            "url": content_url("original"),
            "thumbnail_url": (content_url(next((slug for slug, variant in (media.variants or {}).items()
                                                if variant.get("key") == media.thumbnail_key), "original"))
                              if media.kind == "image" or media.thumbnail_key else None),
            "storage_key": media.storage_key, "width": media.width, "height": media.height,
            "size": media.size, "variants": media.variants, "files": files, "created_at": media.created_at.isoformat()}


VIDEO_TYPES = {"mp4": "video/mp4", "m4v": "video/mp4", "mov": "video/quicktime",
               "webm": "video/webm", "ogv": "video/ogg", "mkv": "video/x-matroska",
               "avi": "video/x-msvideo"}


def video_response(request, stream, media, content_type):
    """Serve authenticated video byte ranges for seeking and progressive playback."""
    size = media.size
    start, end = 0, size - 1
    requested = request.headers.get("Range")
    if requested:
        match = re.fullmatch(r"bytes=(\d{0,20})-(\d{0,20})", requested.strip())
        if match and any(match.groups()) and size:
            first, last = match.groups()
            if first:
                start = int(first)
                end = min(int(last), size - 1) if last else size - 1
            else:
                start = max(0, size - int(last))
            valid = 0 <= start <= end < size and (first or int(last) > 0)
        else:
            valid = False
        if not valid:
            stream.close()
            response = HttpResponse(status=416)
            response["Content-Range"] = f"bytes */{size}"
            response["Cache-Control"] = "private, no-store"
            return response

    def chunks():
        try:
            stream.seek(start)
            remaining = end - start + 1
            while remaining > 0:
                chunk = stream.read(min(65536, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk
        finally:
            stream.close()

    if request.method == "HEAD":
        stream.close()
        response = HttpResponse(content_type=content_type)
    else:
        response = StreamingHttpResponse(chunks(), content_type=content_type)
        response._resource_closers.append(stream.close)
    response.status_code = 206 if requested else 200
    response["Accept-Ranges"] = "bytes"
    response["Content-Length"] = end - start + 1
    if requested:
        response["Content-Range"] = f"bytes {start}-{end}/{size}"
    response["Content-Disposition"] = content_disposition_header(False, media.original_name or "video")
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@require_http_methods(["GET", "HEAD"])
def media_content(request, pk, variant):
    try:
        media = Media.objects.select_related("uploaded_by").get(pk=pk)
        if media.kind != "image" and not allowed(request, "view_media"):
            return denied(request)
        key = media.storage_key if variant == "original" else (media.variants or {}).get(variant, {}).get("key")
        if not key:
            raise Http404
        stream = default_storage.open(key, "rb")
    except (Media.DoesNotExist, FileNotFoundError):
        raise Http404
    if media.kind == "video" and variant == "original":
        extension = (media.original_name or "").rsplit(".", 1)[-1].lower()
        if extension in VIDEO_TYPES:
            return video_response(request, stream, media, VIDEO_TYPES[extension])
    if media.kind != "image" and variant == "original":
        response = FileResponse(stream, as_attachment=True, filename=media.original_name or "file",
                                content_type="application/octet-stream")
    else:
        response = FileResponse(stream, content_type={"webp": "image/webp", "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg"}.get(key.rsplit(".", 1)[-1].lower(), "application/octet-stream"))
    response["Cache-Control"] = ("public, max-age=31536000, immutable" if media.kind == "image"
                                 else "private, no-store")
    response["X-Content-Type-Options"] = "nosniff"
    return response


@require_http_methods(["GET", "POST"])
def media_list(request):
    if not allowed(request, "view_media" if request.method == "GET" else "add_media"):
        return denied(request)
    if request.method == "GET":
        try:
            page = max(1, min(1000000, int(request.GET.get("page", 1))))
        except ValueError:
            return error("صفحه نامعتبر است.")
        rows = Media.objects.select_related("uploaded_by").order_by("-created_at", "-id")
        unfiltered = rows
        fmt = request.GET.get("format", "")
        if fmt not in ("", "webp", "jpeg", "png", "video", "audio", "file"):
            return error("فرمت نامعتبر است.")
        if fmt in ("video", "audio", "file"):
            rows = rows.filter(kind=fmt)
        elif fmt:
            rows = rows.filter(kind="image")
            from django.db.models import Q
            extensions = ("jpg", "jpeg") if fmt == "jpeg" else (fmt,)
            condition = Q()
            for extension in extensions:
                condition |= Q(storage_key__iendswith="." + extension)
            rows = rows.filter(condition)
        query = request.GET.get("search", "").strip()[:100]
        if query:
            from django.db.models import Q
            rows = rows.filter(Q(alt__icontains=query) | Q(storage_key__icontains=query) | Q(original_name__icontains=query))
        total = rows.count()
        return JsonResponse({"items": [serialize(row) for row in rows[(page-1)*20:page*20]],
                             "total": total, "total_media": unfiltered.count() if fmt or query else total,
                             "page": page, "page_size": 20,
                             "can_delete": allowed(request, "delete_media")})
    upload = request.FILES.get("file")
    if not upload:
        return error("تصویر انتخاب نشده است.")
    alt = single_line(request.POST.get("alt", "")).strip()
    if len(alt) > 128:
        return error("متن جایگزین بیش از ۱۲۸ نویسه است.")
    options = {}
    for key in ("optimize", "generate_sizes"):
        if key in request.POST:
            if request.POST[key] not in ("true", "false"):
                return error("گزینه آپلود نامعتبر است.")
            options[key] = request.POST[key] == "true"
    try:
        if upload.name.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
            media = save_media(upload, alt=alt, uploaded_by=request.user, **options)
        else:
            media = save_file(upload, upload.name, uploaded_by=request.user)
    except MediaError as exc:
        return error(str(exc))
    return JsonResponse(serialize(media), status=201)


@require_http_methods(["GET", "POST", "DELETE"])
def media_detail(request, pk):
    permission = {"GET": "view_media", "POST": "change_media", "DELETE": "delete_media"}[request.method]
    if not allowed(request, permission):
        return denied(request)
    if request.method == "DELETE":
        try:
            cleanup_id = delete_media(pk)
        except Media.DoesNotExist:
            return error("تصویر پیدا نشد.", 404)
        return JsonResponse({"ok": True, "cleanup_pending": MediaFileCleanup.objects.filter(pk=cleanup_id).exists()})
    try:
        media = Media.objects.select_related("uploaded_by").get(pk=pk)
    except Media.DoesNotExist:
        return error("تصویر پیدا نشد.", 404)
    if request.method == "POST":
        try:
            data = json.loads(request.body)
            if not isinstance(data, dict) or not ({"alt", "description"} & data.keys()):
                raise ValueError
            updates = {}
            for key, limit in (("alt", 128), ("description", 1500)):
                if key in data:
                    value = data[key]
                    if not isinstance(value, str):
                        raise ValueError
                    if key == "alt":
                        value = single_line(value)
                    if len(value.strip()) > limit:
                        raise ValueError
                    updates[key] = value.strip()
        except (ValueError, KeyError, TypeError):
            return error("متن جایگزین یا توضیحات نامعتبر است.")
        for key, value in updates.items():
            setattr(media, key, value)
        media.save(update_fields=list(updates))
    return JsonResponse(serialize(media))


@require_http_methods(["GET", "POST"])
def media_settings(request):
    if not allowed(request, "view_mediasettings" if request.method == "GET" else "change_mediasettings"):
        return denied(request)
    config = MediaSettings.load()
    if request.method == "POST":
        try:
            options = validate_options(json.loads(request.body))
        except (ValueError, TypeError) as exc:
            return error(str(exc) if isinstance(exc, MediaError) else "تنظیمات نامعتبر است.")
        for key, value in options.items():
            setattr(config, key, value)
        config.save()
    return JsonResponse(settings_data(config))
