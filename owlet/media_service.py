"""Image decoding, metadata removal and local media storage."""
import io
import re
import uuid
import warnings

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import IntegrityError, transaction
from django.utils import timezone
from PIL import Image, ImageOps, UnidentifiedImageError

from .models import Media, MediaFileCleanup, MediaSettings
import logging

logger = logging.getLogger(__name__)

MAX_BYTES = 20 * 1024 * 1024
MAX_PIXELS = 40_000_000
MAX_IMAGE_DIMENSION = 1024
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
    return {key: data[key] for key in ("optimize", "generate_sizes", "output_format", "quality", "max_width", "sizes")}


def settings_data(obj):
    return {key: getattr(obj, key) for key in ("optimize", "generate_sizes", "output_format", "quality", "max_width", "sizes")}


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


@transaction.atomic
def save_media(upload, alt="", optimize=None, generate_sizes=None):
    config = MediaSettings.load()
    optimize = config.optimize if optimize is None else optimize
    generate_sizes = config.generate_sizes if generate_sizes is None else generate_sizes
    image, source_format = decode_image(upload)
    fmt = config.output_format if optimize else source_format
    # Apply the dimension limit even when optional compression is disabled.
    image = resize(image, MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION)
    if optimize:
        image = resize(image, min(config.max_width, MAX_IMAGE_DIMENSION))
    quality = config.quality if optimize else 95
    outputs = {"original": (image.width, image.height, encode(image, fmt, quality, optimize))}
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
            keys = {slug: f"{folder}/{ident}-{slug}.{EXTENSIONS[fmt]}" for slug in outputs}
            if Media.objects.filter(pk=ident).exists() or any(default_storage.exists(key) for key in keys.values()):
                continue
            try:
                with transaction.atomic():
                    media = Media.objects.create(id=ident, storage_key=keys["original"], alt=alt,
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
