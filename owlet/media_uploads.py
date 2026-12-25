"""Temporary, authenticated chunk uploads for paced gallery transfers."""
import os
import tempfile
import time
import uuid
from pathlib import Path

from django.core import signing
from django.core.files import File
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from .media_service import MAX_BYTES, MAX_FILE_BYTES, MediaError, delete_media, save_media, save_file
from .models import Media
from .media_views import allowed, denied, error, serialize

CHUNK_BYTES = 1024 * 1024
FILE_CHUNK_BYTES = 1024 * 1024
SALT = "owlet.gallery.upload"
LIFETIME = 7200


def upload_dir():
    path = Path(tempfile.gettempdir()) / "owlet-gallery-uploads"
    path.mkdir(mode=0o700, exist_ok=True)
    return path


def cleanup_expired(directory):
    cutoff = time.time() - LIFETIME
    for path in (*directory.glob("*.part"), *directory.glob("*.result")):
        try:
            if path.stat().st_mtime < cutoff:
                path.unlink()
        except OSError:
            pass


@require_http_methods(["POST", "PUT", "DELETE"])
def upload_chunk(request):
    if not allowed(request, "add_media"):
        return denied(request)
    directory = upload_dir()
    token = request.headers.get("X-Upload-Token", "")
    if request.method == "POST" and not token:
        import json
        try:
            data = json.loads(request.body)
            size = data["size"]
            name = data.get("name", "")
            if not isinstance(name, str) or len(name) > 255:
                raise ValueError
            original_name = data.get("original_name", name)
            if not isinstance(original_name, str) or len(original_name) > 255:
                raise ValueError
            image = not name or Path(name).suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")
            if type(size) is not int or not 0 < size <= (MAX_BYTES if image else MAX_FILE_BYTES):
                raise ValueError
            if any(type(data.get(k)) is not bool for k in ("optimize", "generate_sizes")):
                raise ValueError
            prepared = data.get("prepared_image")
            if prepared is not None and (
                not isinstance(prepared, dict) or set(prepared) != {"output_format", "quality", "max_width"}
                or prepared["output_format"] not in ("webp", "jpeg")
                or type(prepared["quality"]) is not int or not 1 <= prepared["quality"] <= 100
                or type(prepared["max_width"]) is not int or not 64 <= prepared["max_width"] <= 1024
            ):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return error("مشخصات آپلود نامعتبر است.")
        cleanup_expired(directory)
        ident = uuid.uuid4().hex
        path = directory / (ident + ".part")
        try:
            with path.open("xb"):
                pass
        except FileExistsError:
            return error("دوباره تلاش کنید.", 409)
        token = signing.dumps({"id": ident, "user": request.user.pk, "size": size, "name": name, "original_name": original_name, "image": image,
                               "optimize": data["optimize"], "generate_sizes": data["generate_sizes"],
                               "prepared_image": prepared},
                              salt=SALT)
        return JsonResponse({"token": token, "chunk_size": CHUNK_BYTES if image else FILE_CHUNK_BYTES})
    try:
        info = signing.loads(token, salt=SALT, max_age=LIFETIME)
        if info["user"] != request.user.pk:
            return denied(request)
        path = directory / (uuid.UUID(hex=info["id"]).hex + ".part")
    except (signing.BadSignature, ValueError, KeyError, TypeError):
        return error("نشست آپلود نامعتبر یا منقضی شده است.", 400)
    lock = path.with_suffix(".lock")
    receipt = path.with_suffix(".result")
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        os.close(fd)
    except FileExistsError:
        return error("آپلود هم‌زمان مجاز نیست.", 409)
    try:
        if request.method == "DELETE":
            if receipt.exists():
                media_id = uuid.UUID(receipt.read_text(encoding="ascii"))
                try:
                    delete_media(media_id)
                except Media.DoesNotExist:
                    pass
                receipt.unlink(missing_ok=True)
            path.unlink(missing_ok=True)
            return JsonResponse({"ok": True})
        if not path.exists():
            return error("نشست آپلود پیدا نشد.", 404)
        if request.method == "PUT":
            try:
                offset = int(request.headers.get("X-Upload-Offset", "-1"))
                length = int(request.META.get("CONTENT_LENGTH") or "0")
            except ValueError:
                return error("بخش آپلود نامعتبر است.")
            limit = CHUNK_BYTES if info.get("image", True) else FILE_CHUNK_BYTES
            if not 0 < length <= limit or offset != path.stat().st_size or offset + length > info["size"]:
                return error("اندازه یا ترتیب بخش آپلود نامعتبر است.", 409)
            content = request.body
            if len(content) != length:
                return error("بخش آپلود ناقص است.")
            with path.open("ab") as stream:
                stream.write(content)
            return JsonResponse({"received": offset + length})
        if path.stat().st_size != info["size"]:
            return error("آپلود کامل نشده است.", 409)
        try:
            with path.open("rb") as stream:
                upload = File(stream, name="upload")
                if info.get("image", True):
                    media = save_media(upload, optimize=info["optimize"],
                                       generate_sizes=info["generate_sizes"], uploaded_by=request.user,
                                       prepared=info.get("prepared_image"), original_name=info.get("original_name") or info["name"])
                else:
                    import json
                    try:
                        data = json.loads(request.body) if request.content_type == "application/json" and request.body else {}
                        if not isinstance(data, dict):
                            raise ValueError
                        thumbnail = data.get("thumbnail")
                        if thumbnail is not None and (not isinstance(thumbnail, str) or len(thumbnail) > 350000):
                            raise ValueError
                    except (ValueError, TypeError):
                        return error("پیش‌نمایش نامعتبر است.")
                    media = save_file(upload, info["name"], thumbnail, uploaded_by=request.user)
            receipt.write_text(str(media.pk), encoding="ascii")
            return JsonResponse(serialize(media), status=201)
        except MediaError as exc:
            return error(str(exc))
        finally:
            path.unlink(missing_ok=True)
    finally:
        lock.unlink(missing_ok=True)
