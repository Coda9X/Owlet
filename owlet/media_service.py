"""Image decoding, metadata removal and local media storage."""
import io
import struct
import base64
import re
import uuid
import warnings

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import IntegrityError, transaction
from django.utils import timezone
from PIL import Image, ImageOps, UnidentifiedImageError

from .models import Media, MediaFileCleanup, MediaSettings
from .text_utils import single_line
import logging

logger = logging.getLogger(__name__)

MAX_BYTES = 20 * 1024 * 1024
MAX_PIXELS = 40_000_000
MAX_IMAGE_DIMENSION = 1024
MAX_FILE_BYTES = 512 * 1024 * 1024


def media_filename_prefix(created_at, ident):
    """Use one Unix-second timestamp and UUID for every variant of a media file."""
    return f"{int(created_at.timestamp())}_{ident}"
FORMATS = {"JPEG": "jpeg", "PNG": "png", "WEBP": "webp"}
EXTENSIONS = {"jpeg": "jpg", "png": "png", "webp": "webp"}


class MediaError(ValueError):
    pass


def clean_media_files(cleanup_id):
    """Retryable cleanup after the database deletion has committed."""
    try:
        cleanup = MediaFileCleanup.objects.filter(pk=cleanup_id).first()
        if not cleanup:
            return
        for key in cleanup.keys:
            default_storage.delete(key)
        cleanup.delete()
    except Exception:
        logger.exception("Media file cleanup %s failed; retry required", cleanup_id)


@transaction.atomic
def delete_media(pk):
    media = Media.objects.select_for_update().get(pk=pk)
    keys = {media.storage_key, media.thumbnail_key}
    keys.update(variant.get("key") for variant in media.variants.values() if isinstance(variant, dict))
    cleanup = MediaFileCleanup.objects.create(keys=sorted(key for key in keys if key))
    media.delete()
    transaction.on_commit(lambda: clean_media_files(cleanup.pk))
    return cleanup.pk


def validate_options(data):
    if not isinstance(data, dict):
        raise MediaError("تنظیمات نامعتبر است.")
    for key in ("optimize", "generate_sizes"):
        if type(data.get(key)) is not bool:
            raise MediaError("گزینه‌های تنظیمات نامعتبرند.")
    if data.get("output_format") not in EXTENSIONS:
        raise MediaError("قالب خروجی نامعتبر است.")
    for key, low, high in (("quality", 1, 100), ("max_width", 64, MAX_IMAGE_DIMENSION)):
        if type(data.get(key)) is not int or not low <= data[key] <= high:
            raise MediaError("کیفیت یا عرض نامعتبر است.")
    sizes = data.get("sizes")
    if not isinstance(sizes, list) or len(sizes) > 12:
        raise MediaError("حداکثر ۱۲ سایز مجاز است.")
    seen = {"original"}
    for size in sizes:
        if not isinstance(size, dict):
            raise MediaError("سایز نامعتبر است.")
        slug = size.get("slug", "")
        if not isinstance(slug, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,31}", slug) or slug in seen:
            raise MediaError("اسلاگ سایز باید یکتا و شامل حروف کوچک انگلیسی، عدد یا خط تیره باشد.")
        seen.add(slug)
        if type(size.get("width")) is not int or not 1 <= size["width"] <= 8192:
            raise MediaError("عرض سایز نامعتبر است.")
        if type(size.get("height")) is not int or not 0 <= size["height"] <= 8192:
            raise MediaError("ارتفاع سایز نامعتبر است.")
    result = {key: data[key] for key in ("optimize", "generate_sizes", "output_format", "quality", "max_width", "sizes")}
    if "video_options" in data:
        result["video_options"] = validate_video_options(data["video_options"])
    return result


def settings_data(obj):
    return {key: getattr(obj, key) for key in ("optimize", "generate_sizes", "output_format", "quality", "max_width", "sizes", "video_options")}


def validate_video_options(value):
    if not isinstance(value, dict) or set(value) != {"enabled", "engine", "height", "fps", "bitrate"}:
        raise MediaError("تنظیمات ویدیو نامعتبر است.")
    if (type(value["enabled"]) is not bool or value["engine"] not in ("webcodecs", "ffmpeg")
            or type(value["height"]) is not int or value["height"] not in (480, 720, 1080, 2160)
            or type(value["fps"]) is not int or value["fps"] not in (24, 25, 30, 60)
            or type(value["bitrate"]) is not int or not 250 <= value["bitrate"] <= 50000):
        raise MediaError("تنظیمات ویدیو نامعتبر است.")
    return value


@transaction.atomic
def save_file(upload, name, thumbnail=None, uploaded_by=None):
    """Store untrusted non-image files as opaque downloads."""
    if upload.size > MAX_FILE_BYTES:
        raise MediaError("حجم فایل بیش از حد مجاز است.")
    name = re.sub(r"[\x00-\x1f\x7f]", "", name.replace("\\", "/").split("/")[-1])[:255] or "file"
    head = upload.read(32)
    upload.seek(0)
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    video = ((ext in ("mp4", "mov", "m4v") and head[4:8] == b"ftyp")
             or (ext in ("webm", "mkv") and head.startswith(b"\x1a\x45\xdf\xa3"))
             or (ext == "avi" and head[:4] == b"RIFF" and head[8:12] == b"AVI ")
             or (ext == "ogv" and head.startswith(b"OggS")))
    audio = ((ext in ("mp3", "wav", "ogg", "flac", "m4a")))
    kind = "video" if video else "audio" if audio else "file"
    now = timezone.now()
    ident = uuid.uuid4()
    folder = f"{now.year:04d}/{now.month:02d}/{media_filename_prefix(now, ident)}"
    saved = []
    try:
        key = default_storage.save(folder + "-file.bin", upload)
        saved.append(key)
        thumb_key = ""
        if video and thumbnail:
            try:
                raw = base64.b64decode(thumbnail, validate=True)
                if len(raw) > 256 * 1024:
                    raise ValueError
                thumb, _ = decode_image(ContentFile(raw))
                thumb = resize(thumb, 640, 640)
            except (ValueError, TypeError) as exc:
                raise MediaError("پیش‌نمایش ویدیو نامعتبر است.") from exc
            thumb_key = default_storage.save(folder + "-thumb.webp", ContentFile(encode(thumb, "webp", 80, True)))
            saved.append(thumb_key)
        return Media.objects.create(id=ident, kind=kind, original_name=name, storage_key=key,
                                    thumbnail_key=thumb_key, uploaded_by=uploaded_by,
                                    width=0, height=0, size=upload.size,
                                    variants={"thumb": {"key": thumb_key}} if thumb_key else {})
    except Exception:
        for key in saved:
            default_storage.delete(key)
        raise


def decode_image(upload):
    if upload.size > MAX_BYTES:
        raise MediaError("حجم تصویر بیشتر از ۲۰ مگابایت است.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            image = Image.open(upload)
            fmt = FORMATS.get(image.format)
            if not fmt or getattr(image, "n_frames", 1) != 1:
                raise MediaError("فقط تصاویر ثابت JPEG، PNG و WebP پذیرفته می‌شوند.")
            if image.width * image.height > MAX_PIXELS:
                raise MediaError("ابعاد تصویر بیش از حد مجاز است.")
            image = ImageOps.exif_transpose(image)
            image.load()
            mode = "RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB"
            converted = image.convert(mode)
            # A fresh image has no EXIF, ICC, comments, XMP or PNG text chunks.
            clean = Image.frombytes(mode, converted.size, converted.tobytes())
            return clean, fmt
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError,
            Image.DecompressionBombWarning) as exc:
        raise MediaError("فایل تصویر معتبر نیست.") from exc


def resize(image, width, height=0):
    ratio = min(1, width / image.width, height / image.height if height else 1)
    if ratio == 1:
        return image.copy()
    return image.resize((max(1, round(image.width * ratio)), max(1, round(image.height * ratio))),
                        Image.Resampling.LANCZOS)


def encode(image, fmt, quality, optimize):
    output = io.BytesIO()
    if fmt == "jpeg":
        if image.mode == "RGBA":
            background = Image.new("RGB", image.size, "white")
            background.paste(image, mask=image.getchannel("A"))
            image = background
        image.save(output, "JPEG", quality=quality, optimize=optimize)
    elif fmt == "webp":
        image.save(output, "WEBP", quality=quality, method=4 if optimize else 0)
    else:
        image.save(output, "PNG", compress_level=9 if optimize else 0)
    return output.getvalue()


def clean_encoded_image(raw, fmt):
    """Keep only image data in browser-encoded WebP or baseline JPEG."""
    if fmt == "webp" and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        if len(raw) < 12 or int.from_bytes(raw[4:8], "little") + 8 != len(raw):
            return None
        chunks, pos = [], 12
        while pos + 8 <= len(raw):
            tag = raw[pos:pos + 4]
            size = int.from_bytes(raw[pos + 4:pos + 8], "little")
            end = pos + 8 + size
            padded = end + (size & 1)
            if padded > len(raw):
                return None
            if tag in (b"VP8 ", b"VP8L", b"ALPH", b"VP8X"):
                data = raw[pos + 8:end]
                if tag == b"VP8X":
                    if len(data) != 10 or data[0] & 2:
                        return None
                    data = bytes([data[0] & 0x10]) + data[1:]
                chunks.append(tag + struct.pack("<I", len(data)) + data + (b"\0" if len(data) & 1 else b""))
            elif tag not in (b"EXIF", b"XMP ", b"ICCP"):
                return None
            pos = padded
        if pos != len(raw) or not any(c[:4] in (b"VP8 ", b"VP8L") for c in chunks):
            return None
        body = b"WEBP" + b"".join(chunks)
        return b"RIFF" + struct.pack("<I", len(body)) + body
    if fmt == "jpeg" and raw.startswith(b"\xff\xd8") and raw.endswith(b"\xff\xd9"):
        out, pos, baseline = bytearray(raw[:2]), 2, False
        while pos + 4 <= len(raw) and raw[pos] == 255:
            marker = raw[pos + 1]
            length = int.from_bytes(raw[pos + 2:pos + 4], "big")
            end = pos + 2 + length
            if length < 2 or end > len(raw):
                return None
            if marker == 0xC0:
                baseline = True
            if marker == 0xDA:
                if not baseline:
                    return None
                # Only byte-stuffed entropy and restart markers may precede EOI.
                scan = raw[end:-2]
                if re.search(rb"\xff(?![\x00\xd0-\xd7])", scan):
                    return None
                return bytes(out) + raw[pos:]
            if marker not in (*range(0xE0, 0xF0), 0xFE):
                out.extend(raw[pos:end])
            pos = end
    return None


@transaction.atomic
def save_media(upload, alt="", optimize=None, generate_sizes=None, uploaded_by=None, prepared=False, original_name=None):
    name = original_name if original_name is not None else upload.name
    name = re.sub(r"[\x00-\x1f\x7f]", "", name.replace("\\", "/").split("/")[-1])[:255]
    alt = single_line(alt).strip()
    if len(alt) > 128:
        raise MediaError("متن جایگزین بیش از ۱۲۸ نویسه است.")
    config = MediaSettings.load()
    optimize = config.optimize if optimize is None else optimize
    generate_sizes = config.generate_sizes if generate_sizes is None else generate_sizes
    image, source_format = decode_image(upload)
    source_size = image.size
    fmt = config.output_format if optimize else source_format
    # Apply the dimension limit even when optional compression is disabled.
    image = resize(image, MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION)
    if optimize:
        image = resize(image, min(config.max_width, MAX_IMAGE_DIMENSION))
    quality = config.quality if optimize else 95
    original = None
    expected = {"output_format": config.output_format, "quality": config.quality, "max_width": config.max_width}
    if prepared == expected and optimize and image.size == source_size and source_format == fmt and fmt in ("webp", "jpeg"):
        upload.seek(0)
        raw = upload.read(MAX_BYTES + 1)
        # Removing orientation or a color profile without converting pixels changes appearance.
        with Image.open(io.BytesIO(raw)) as encoded:
            if encoded.getexif().get(274, 1) == 1 and not encoded.info.get("icc_profile") and encoded.mode in ("RGB", "RGBA", "L"):
                original = clean_encoded_image(raw, fmt)
    if original is None:
        original = encode(image, fmt, quality, optimize)
    outputs = {"original": (image.width, image.height, original)}
    if generate_sizes:
        for size in config.sizes:
            variant = resize(image, size["width"], size["height"])
            outputs[size["slug"]] = (variant.width, variant.height, encode(variant, fmt, quality, optimize))
    now = timezone.now()
    folder = f"{now.year:04d}/{now.month:02d}"
    saved = []
    try:
        for _ in range(10):
            ident = uuid.uuid4()
            prefix = media_filename_prefix(now, ident)
            keys = {slug: f"{folder}/{prefix}-{slug}.{EXTENSIONS[fmt]}" for slug in outputs}
            if Media.objects.filter(pk=ident).exists() or any(default_storage.exists(key) for key in keys.values()):
                continue
            try:
                with transaction.atomic():
                    media = Media.objects.create(id=ident, storage_key=keys["original"], original_name=name, alt=alt, uploaded_by=uploaded_by,
                                                 width=image.width, height=image.height,
                                                 size=len(outputs["original"][2]))
                break
            except IntegrityError:
                continue
        else:
            raise MediaError("ساخت شناسه یکتا ممکن نشد. دوباره تلاش کنید.")
        variants = {}
        for slug, (width, height, content) in outputs.items():
            key = default_storage.save(keys[slug], ContentFile(content))
            saved.append(key)
            if key != keys[slug]:
                raise MediaError("تداخل نام فایل رخ داد. دوباره تلاش کنید.")
            if slug != "original":
                variants[slug] = {"key": key, "width": width, "height": height, "size": len(content)}
        media.variants = variants
        media.thumbnail_key = variants.get("thumb", {}).get("key", media.storage_key)
        media.save(update_fields=["variants", "thumbnail_key"])
        return media
    except Exception:
        for key in saved:
            default_storage.delete(key)
        raise
