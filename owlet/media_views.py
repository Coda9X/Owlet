import json

from django.core.files.storage import default_storage
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from .media_service import MediaError, delete_media, save_media, settings_data, validate_options
from .models import Media, MediaFileCleanup, MediaSettings


def allowed(request, action):
    user = request.user
    return user.is_authenticated and user.is_active and user.is_staff and user.has_perm(f"owlet.{action}")


def error(message, status=400):
    return JsonResponse({"error": message}, status=status)


def denied(request):
    return error("دسترسی مجاز نیست.", 403 if request.user.is_authenticated else 401)


def serialize(media):
    files = [{"slug": "original", "key": media.storage_key, "url": default_storage.url(media.storage_key),
              "width": media.width, "height": media.height, "size": media.size}]
    for slug, variant in (media.variants or {}).items():
        if variant.get("key"):
            files.append({"slug": slug, "key": variant["key"], "url": default_storage.url(variant["key"]),
                          "width": variant.get("width"), "height": variant.get("height"), "size": variant.get("size")})
    return {"id": str(media.pk), "alt": media.alt, "url": default_storage.url(media.storage_key),
            "thumbnail_url": default_storage.url(media.thumbnail_key or media.storage_key),
            "storage_key": media.storage_key, "width": media.width, "height": media.height,
            "size": media.size, "variants": media.variants, "files": files, "created_at": media.created_at.isoformat()}


@require_http_methods(["GET", "POST"])
def media_list(request):
    if not allowed(request, "view_media" if request.method == "GET" else "add_media"):
        return denied(request)
    if request.method == "GET":
        try:
            page = max(1, min(1000000, int(request.GET.get("page", 1))))
        except ValueError:
            return error("صفحه نامعتبر است.")
        rows = Media.objects.order_by("-created_at", "-id")
        unfiltered = rows
        fmt = request.GET.get("format", "")
        if fmt not in ("", "webp", "jpeg", "png"):
            return error("فرمت نامعتبر است.")
        if fmt:
            from django.db.models import Q
            extensions = ("jpg", "jpeg") if fmt == "jpeg" else (fmt,)
            condition = Q()
            for extension in extensions:
                condition |= Q(storage_key__iendswith="." + extension)
            rows = rows.filter(condition)
        query = request.GET.get("search", "").strip()[:100]
        if query:
            from django.db.models import Q
            rows = rows.filter(Q(alt__icontains=query) | Q(storage_key__icontains=query))
        total = rows.count()
        return JsonResponse({"items": [serialize(row) for row in rows[(page-1)*20:page*20]],
                             "total": total, "total_media": unfiltered.count() if fmt or query else total,
                             "page": page, "page_size": 20,
                             "can_delete": allowed(request, "delete_media")})
    upload = request.FILES.get("file")
    if not upload:
        return error("تصویر انتخاب نشده است.")
    alt = request.POST.get("alt", "").strip()
    if len(alt) > 500:
        return error("متن جایگزین بیش از ۵۰۰ نویسه است.")
    options = {}
    for key in ("optimize", "generate_sizes"):
        if key in request.POST:
            if request.POST[key] not in ("true", "false"):
                return error("گزینه آپلود نامعتبر است.")
            options[key] = request.POST[key] == "true"
    try:
        media = save_media(upload, alt=alt, **options)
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
        media = Media.objects.get(pk=pk)
    except Media.DoesNotExist:
        return error("تصویر پیدا نشد.", 404)
    if request.method == "POST":
        try:
            data = json.loads(request.body)
            alt = data["alt"]
            if not isinstance(alt, str) or len(alt.strip()) > 500:
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return error("متن جایگزین نامعتبر است.")
        media.alt = alt.strip()
        media.save(update_fields=["alt"])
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
