import io
import tempfile
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image, PngImagePlugin

from .media_service import MediaError, clean_encoded_image, save_file, save_media, settings_data, validate_options
from .models import Media, MediaFileCleanup, MediaSettings


def image_upload():
    buffer = io.BytesIO()
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text("private", "secret-location")
    Image.new("RGB", (800, 400), "red").save(buffer, "PNG", pnginfo=metadata)
    return SimpleUploadedFile("private-name.png", buffer.getvalue(), content_type="image/png")


class MediaTests(TestCase):
    def test_prepared_images_keep_encoded_pixels_and_remove_metadata(self):
        config = MediaSettings.load()
        for fmt in ("webp", "jpeg"):
            with self.subTest(format=fmt):
                config.output_format = fmt
                config.save()
                buffer = io.BytesIO()
                exif = Image.Exif()
                exif[270] = "private-data"
                Image.new("RGB", (200, 100), "red").save(
                    buffer, fmt.upper(), quality=config.quality, exif=exif)
                raw = buffer.getvalue()
                cleaned = clean_encoded_image(raw, fmt)
                self.assertIsNotNone(cleaned)
                self.assertNotIn(b"private-data", cleaned)
                options = {"output_format": fmt, "quality": config.quality, "max_width": config.max_width}
                upload = SimpleUploadedFile("sample." + fmt, raw)
                with patch("owlet.media_service.encode", side_effect=AssertionError("unexpected re-encode")):
                    media = save_media(upload, optimize=True, generate_sizes=False, prepared=options)
                self.assertEqual((Path(self.directory.name) / media.storage_key).read_bytes(), cleaned)

    def test_prepared_image_respects_dimension_limit_and_settings(self):
        config = MediaSettings.load()
        config.output_format = "webp"
        config.save()
        buffer = io.BytesIO()
        Image.new("RGB", (1500, 900), "blue").save(buffer, "WEBP")
        options = {"output_format": "webp", "quality": config.quality, "max_width": config.max_width}
        media = save_media(SimpleUploadedFile("sample.webp", buffer.getvalue()),
                           optimize=True, generate_sizes=False, prepared=options)
        with Image.open(Path(self.directory.name) / media.storage_key) as image:
            self.assertLessEqual(max(image.size), 1024)
            self.assertEqual(image.size, (media.width, media.height))

    def test_generic_upload_is_private_attachment_and_uses_generated_key(self):
        user = get_user_model().objects.create_superuser(username="file-admin", password="test-password")
        self.client.force_login(user)
        endpoint = "/panel/api/media/upload/"
        response = self.client.post(endpoint, data={"size": 20, "name": "example.html",
            "optimize": False, "generate_sizes": False}, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        token = response.json()["token"]
        headers = {"HTTP_X_UPLOAD_TOKEN": token, "HTTP_X_UPLOAD_OFFSET": "0"}
        self.assertEqual(self.client.put(endpoint, b"<script>bad()</script>", content_type="application/octet-stream", **headers).status_code, 409)
        self.client.delete(endpoint, HTTP_X_UPLOAD_TOKEN=token)
        payload = b"<script>bad()</script>"
        response = self.client.post(endpoint, data={"size": len(payload), "name": "example.html",
            "optimize": False, "generate_sizes": False}, content_type="application/json")
        token = response.json()["token"]
        headers["HTTP_X_UPLOAD_TOKEN"] = token
        self.assertEqual(self.client.put(endpoint, payload, content_type="application/octet-stream", **headers).status_code, 200)
        response = self.client.post(endpoint, HTTP_X_UPLOAD_TOKEN=token)
        self.assertEqual(response.status_code, 201)
        data = response.json()
        self.assertEqual(data["kind"], "file")
        self.assertTrue(data["storage_key"].endswith(".bin"))
        url = data["url"]
        download = self.client.get(url)
        self.assertEqual(download["Content-Type"], "application/octet-stream")
        self.assertIn("attachment", download["Content-Disposition"])
        self.assertIn("no-store", download["Cache-Control"])
        self.assertEqual(b"".join(download.streaming_content), payload)
        self.client.logout()
        self.assertIn(self.client.get(url).status_code, (401, 403))

    def test_video_thumbnail_is_decoded_and_invalid_thumbnail_rejected(self):
        import base64
        thumb = base64.b64encode(image_upload().read()).decode()
        video = b"\x00\x00\x00\x18ftypisom" + b"example"
        upload = SimpleUploadedFile("clip.mp4", video)
        media = save_file(upload, "clip.mp4", thumb)
        self.assertEqual(media.kind, "video")
        self.assertTrue(media.thumbnail_key.endswith(".webp"))
        prefix = media.storage_key.removesuffix("-file.bin")
        self.assertRegex(prefix, rf"^\d{{4}}/\d{{2}}/\d+_{media.pk}$")
        self.assertEqual(media.thumbnail_key, prefix + "-thumb.webp")
        with self.assertRaises(MediaError):
            save_file(SimpleUploadedFile("bad.mp4", video), "bad.mp4", "not-base64")
        self.assertEqual(Media.objects.count(), 1)

    def test_video_playback_requires_permission_and_supports_ranges(self):
        payload = b"\x00\x00\x00\x18ftypisom" + b"example video bytes"
        media = save_file(SimpleUploadedFile("clip.mp4", payload), "clip.mp4")
        from django.urls import reverse
        url = reverse("media-content", args=[media.pk, "original"])
        self.assertIn(self.client.get(url).status_code, (401, 403))
        user = get_user_model().objects.create_superuser(username="video-admin", password="test-password")
        self.client.force_login(user)
        response = self.client.get(url, HTTP_RANGE="bytes=4-10")
        self.assertEqual(response.status_code, 206)
        self.assertEqual(response["Content-Type"], "video/mp4")
        self.assertEqual(response["Content-Range"], f"bytes 4-10/{len(payload)}")
        self.assertEqual(b"".join(response.streaming_content), payload[4:11])
        self.assertEqual(self.client.get(url, HTTP_RANGE="bytes=9999-").status_code, 416)
        head = self.client.head(url)
        self.assertEqual(head["Content-Length"], str(len(payload)))
        self.assertEqual(head["Accept-Ranges"], "bytes")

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
        self.assertRegex(media.storage_key, rf"^\d{{4}}/\d{{2}}/\d+_{media.pk}-original\.webp$")
        prefix = media.storage_key.removesuffix("-original.webp")
        for slug, variant in media.variants.items():
            self.assertEqual(variant["key"], f"{prefix}-{slug}.webp")
        self.assertEqual(media.alt, "نمونه")
        self.assertEqual(media.original_name, "private-name.png")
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
        self.assertEqual(response.json()["uploaded_by"], user.get_username())
        ident = response.json()["id"]
        content_url = response.json()["url"]
        authenticated_image = self.client.get(content_url)
        self.assertEqual(authenticated_image.status_code, 200)
        authenticated_image.close()
        self.client.logout()
        public_image = self.client.get(content_url)
        self.assertEqual(public_image.status_code, 200)
        self.assertEqual(public_image["Cache-Control"], "public, max-age=31536000, immutable")
        public_image.close()
        self.client.force_login(user)
        response = self.client.post(f"/panel/api/media/{ident}/", '{"alt":"updated"}', content_type="application/json")
        self.assertEqual(response.json()["alt"], "updated")
        response = self.client.post(f"/panel/api/media/{ident}/", '{"description":"Example description"}', content_type="application/json")
        self.assertEqual(response.json()["description"], "Example description")
        self.assertEqual(response.json()["alt"], "updated")
        self.assertEqual(self.client.get(f"/panel/api/media/{ident}/").json()["description"], "Example description")
        response = self.client.post(f"/panel/api/media/{ident}/", '{"description":123}', content_type="application/json")
        self.assertEqual(response.status_code, 400)
        response = self.client.post(f"/panel/api/media/{ident}/", '{"alt":"first\\r\\nsecond\\u2028third"}', content_type="application/json")
        self.assertEqual(response.json()["alt"], "firstsecondthird")

    def test_paced_upload_requires_owner_and_ordered_chunks(self):
        user = get_user_model().objects.create_superuser(username="admin", password="test-password")
        self.client.force_login(user)
        endpoint = "/panel/api/media/upload/"
        content = image_upload().read()
        with patch("owlet.media_uploads.upload_dir", return_value=Path(self.directory.name)):
            response = self.client.post(endpoint, {
                "size": len(content), "name": "optimized.webp", "original_name": "my-photo.png",
                "optimize": False, "generate_sizes": False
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
            self.assertEqual(response.json()["name"], "my-photo.png")
            self.assertTrue(Media.objects.filter(pk=response.json()["id"]).exists())
            self.assertFalse(list(Path(self.directory.name).glob("*.part")))
            media_id = response.json()["id"]
            with self.captureOnCommitCallbacks(execute=True):
                cancelled = self.client.delete(endpoint, HTTP_X_UPLOAD_TOKEN=token)
                self.assertEqual(cancelled.status_code, 200)
                self.assertFalse(Media.objects.filter(pk=media_id).exists())
            self.assertFalse(list(Path(self.directory.name).glob("*.result")))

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
