from django.core.management.base import BaseCommand

from owlet.media_service import clean_media_files
from owlet.models import MediaFileCleanup


class Command(BaseCommand):
    help = "Retry pending media file deletions."

    def handle(self, *args, **options):
        for pk in MediaFileCleanup.objects.values_list("pk", flat=True).iterator():
            clean_media_files(pk)
        self.stdout.write(f"Pending cleanups: {MediaFileCleanup.objects.count()}")
