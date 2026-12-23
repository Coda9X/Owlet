from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand

from owlet.media_service import MAX_IMAGE_DIMENSION, MediaError, decode_image, encode, resize
from owlet.models import Media


class Command(BaseCommand):
    help = "Create bounded previews for older oversized images, preserving originals."

    def handle(self, *args, **options):
        updated = 0
        rows = Media.objects.filter(width__gt=MAX_IMAGE_DIMENSION) | Media.objects.filter(height__gt=MAX_IMAGE_DIMENSION)
        for media in rows.iterator():
            if media.thumbnail_key.endswith("-bounded-preview.webp"):
                continue
            try:
                with default_storage.open(media.storage_key, "rb") as source:
                    image, _ = decode_image(source)
                preview = resize(image, 320, MAX_IMAGE_DIMENSION)
                folder = media.storage_key.rsplit("/", 1)[0]
                key = f"{folder}/{media.pk}-bounded-preview.webp"
                saved = default_storage.save(key, ContentFile(encode(preview, "webp", 80, True)))
                media.thumbnail_key = saved
                media.save(update_fields=["thumbnail_key"])
                updated += 1
            except (MediaError, OSError) as exc:
                self.stderr.write(f"{media.pk}: {exc}")
        self.stdout.write(f"Updated {updated} previews.")
