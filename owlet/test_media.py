import io
import tempfile
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image, PngImagePlugin

from .media_service import MediaError, save_media, settings_data, validate_options
from .models import Media, MediaFileCleanup, MediaSettings


def image_upload():
    buffer = io.BytesIO()
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text("private", "secret-location")
    Image.new("RGB", (800, 400), "red").save(buffer, "PNG", pnginfo=metadata)
    return SimpleUploadedFile("private-name.png", buffer.getvalue(), content_type="image/png")


class MediaTests(TestCase):
    def test_gallery_format_filter_is_applied_before_pagination(self):
        user = get_user_model().objects.create_superuser(username="filter-admin", password="test-password")
        self.client.force_login(user)
        for extension in ("jpg", "JPEG", "png", "webp"):
            Media.objects.create(storage_key=f"test/file.{extension}", width=10, height=10, size=1)
        response = self.client.get("/panel/api/media/", {"format": "jpeg", "page": 1})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["total"], 2)
        self.assertEqual(response.json()["total_media"], 4)
        self.assertTrue(all(item["storage_key"].lower().endswith((".jpg", ".jpeg")) for item in response.json()["items"]))

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.override = override_settings(MEDIA_ROOT=self.directory.name)
        self.override.enable()
        self.addCleanup(self.directory.cleanup)
        self.addCleanup(self.override.disable)

    def test_default_upload_scrubs_and_creates_variants(self):
        media = save_media(image_upload(), alt="نمونه")
        self.assertRegex(media.storage_key, r"^\d{4}/\d{2}/[0-9a-f-]{36}-original\.webp$")
        self.assertEqual(media.alt, "نمونه")
        self.assertEqual(set(media.variants), {"thumb", "medium", "large"})
        with Image.open(Path(self.directory.name) / media.storage_key) as image:
            self.assertFalse(image.getexif())
            self.assertNotIn("private", image.info)
            self.assertNotIn("icc_profile", image.info)

    def test_no_optimization_or_variants_still_scrubs(self):
        media = save_media(image_upload(), optimize=False, generate_sizes=False)
        self.assertTrue(media.storage_key.endswith("-original.png"))
        self.assertEqual(media.variants, {})
        with Image.open(Path(self.directory.name) / media.storage_key) as image:
            self.assertNotIn("private", image.info)

    def test_dimension_limit_preserves_aspect_ratio_for_all_upload_modes(self):
        for size in ((44, 7290), (3000, 1500), (400, 200)):
            for optimize in (True, False):
                with self.subTest(size=size, optimize=optimize):
                    buffer = io.BytesIO()
                    Image.new("RGB", size, "red").save(buffer, "PNG")
                    upload = SimpleUploadedFile("test.png", buffer.getvalue(), content_type="image/png")
                    media = save_media(upload, optimize=optimize)
                    self.assertLessEqual(max(media.width, media.height), 1024)
                    self.assertAlmostEqual(media.width / media.height, size[0] / size[1],
                                           delta=max(.01, 1 / media.height))
                    for variant in media.variants.values():
                        self.assertLessEqual(max(variant["width"], variant["height"]), 1024)

    def test_invalid_file_and_collision(self):
        with self.assertRaises(MediaError):
            save_media(SimpleUploadedFile("x.jpg", b"not an image"))
        existing = save_media(image_upload())
        next_id = uuid4()
        with patch("owlet.media_service.uuid.uuid4", side_effect=[existing.pk, next_id]):
            created = save_media(image_upload(), generate_sizes=False)
        self.assertEqual(created.pk, next_id)
        self.assertEqual(Media.objects.count(), 2)

    def test_settings_validation(self):
        options = settings_data(MediaSettings.load())
        options["sizes"] = [{"slug":"original", "width":100, "height":0}]
        with self.assertRaises(MediaError):
            validate_options(options)

    def test_api_requires_permission_and_uploads(self):
        self.assertEqual(self.client.get("/panel/api/media/").status_code, 401)
        user = get_user_model().objects.create_superuser(username="admin", password="test-password")
        self.client.force_login(user)
        response = self.client.post("/panel/api/media/", {"file": image_upload(), "optimize":"false", "generate_sizes":"false"})
        self.assertEqual(response.status_code, 201)
        ident = response.json()["id"]
        response = self.client.post(f"/panel/api/media/{ident}/", '{"alt":"updated"}', content_type="application/json")
        self.assertEqual(response.json()["alt"], "updated")

    def test_paced_upload_requires_owner_and_ordered_chunks(self):
        user = get_user_model().objects.create_superuser(username="admin", password="test-password")
        self.client.force_login(user)
        endpoint = "/panel/api/media/upload/"
        content = image_upload().read()
        with patch("owlet.media_uploads.upload_dir", return_value=Path(self.directory.name)):
            response = self.client.post(endpoint, {
                "size": len(content), "optimize": False, "generate_sizes": False
            }, content_type="application/json")
            self.assertEqual(response.status_code, 200)
            token = response.json()["token"]
            headers = {"HTTP_X_UPLOAD_TOKEN": token, "HTTP_X_UPLOAD_OFFSET": "0"}
            self.assertEqual(self.client.post(endpoint, HTTP_X_UPLOAD_TOKEN=token).status_code, 409)
            response = self.client.put(endpoint, content, content_type="application/octet-stream", **headers)
            self.assertEqual(response.json()["received"], len(content))
            self.assertEqual(self.client.put(endpoint, content, content_type="application/octet-stream", **headers).status_code, 409)
            response = self.client.post(endpoint, HTTP_X_UPLOAD_TOKEN=token)
            self.assertEqual(response.status_code, 201)
            self.assertTrue(Media.objects.filter(pk=response.json()["id"]).exists())
            self.assertFalse(list(Path(self.directory.name).glob("*.part")))

    def test_delete_removes_record_and_all_files_after_commit(self):
        media = save_media(image_upload())
        keys = [media.storage_key, *[item["key"] for item in media.variants.values()]]
        user = get_user_model().objects.create_superuser(username="admin", password="test-password")
        self.client.force_login(user)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f"/panel/api/media/{media.pk}/")
            self.assertEqual(response.status_code, 200)
            self.assertFalse(Media.objects.filter(pk=media.pk).exists())
            self.assertTrue(all((Path(self.directory.name) / key).exists() for key in keys))
        self.assertTrue(all(not (Path(self.directory.name) / key).exists() for key in keys))
        self.assertFalse(MediaFileCleanup.objects.exists())

    def test_delete_requires_permission(self):
        media = save_media(image_upload())
        user = get_user_model().objects.create_user(username="staff", is_staff=True)
        self.client.force_login(user)
        self.assertEqual(self.client.delete(f"/panel/api/media/{media.pk}/").status_code, 403)
        self.assertTrue(Media.objects.filter(pk=media.pk).exists())

    def test_gallery_count_is_unfiltered(self):
        save_media(image_upload(), alt="first", generate_sizes=False)
        save_media(image_upload(), alt="second", generate_sizes=False)
        user = get_user_model().objects.create_superuser(username="admin", password="test-password")
        self.client.force_login(user)
        data = self.client.get("/panel/api/media/", {"search": "first"}).json()
        self.assertEqual(data["total"], 1)
        self.assertEqual(data["total_media"], 2)
