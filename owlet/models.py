import uuid

from django.conf import settings
from django.core.validators import RegexValidator
from django.db import models


class UserProfile(models.Model):
    class Verification(models.TextChoices):
        VERIFIED = "verified", "Verified"
        PENDING = "pending", "Pending"
        REJECTED = "rejected", "Rejected"
        UNVERIFIED = "unverified", "Unverified"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    role = models.ForeignKey("Role", null=True, blank=True, on_delete=models.PROTECT, related_name="profiles")
    phone = models.CharField(
        max_length=11, blank=True,
        validators=[RegexValidator(r"\A09[0-9]{9}\Z", "Phone must contain 11 digits beginning with 09.")],
    )
    verification = models.CharField(max_length=10, choices=Verification.choices, default=Verification.UNVERIFIED)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(phone="") | models.Q(phone__regex=r"^09[0-9]{9}$"), name="profile_phone_format"),
            models.CheckConstraint(condition=models.Q(verification__in=["verified", "pending", "rejected", "unverified"]), name="profile_verification_valid"),
            models.UniqueConstraint(fields=["phone"], condition=~models.Q(phone=""), name="profile_phone_unique_nonempty"),
        ]
        indexes = [
            models.Index(fields=["verification"], name="profile_verification_idx"),
        ]

class Role(models.Model):
    class Code(models.TextChoices):
        DEV = "dev", "Dev"
        STORE_MANAGER = "store_manager", "مدیر فروشگاه"
        ADMIN = "admin", "ادمین"
        CUSTOMER = "customer", "مشتری"
        USER = "user", "کاربر"

    code = models.CharField(max_length=20, choices=Code.choices, unique=True)
    level = models.PositiveSmallIntegerField(null=True, blank=True)
    permissions = models.ManyToManyField("auth.Permission", blank=True, related_name="owlet_roles")

    @property
    def full_access(self):
        return self.code == self.Code.DEV

    def save(self, *args, **kwargs):
        if self.full_access:
            self.level = 10
        super().save(*args, **kwargs)

    def __str__(self):
        return self.get_code_display()


def default_media_sizes():
    return [{"slug": "thumb", "width": 320, "height": 0},
            {"slug": "medium", "width": 768, "height": 0},
            {"slug": "large", "width": 1440, "height": 0}]


class MediaSettings(models.Model):
    video_options = models.JSONField(default=dict, blank=True)
    class Format(models.TextChoices):
        WEBP = "webp", "WebP"
        JPEG = "jpeg", "JPEG"
        PNG = "png", "PNG"

    optimize = models.BooleanField(default=True)
    generate_sizes = models.BooleanField(default=True)
    output_format = models.CharField(max_length=5, choices=Format.choices, default=Format.WEBP)
    quality = models.PositiveSmallIntegerField(default=80)
    max_width = models.PositiveIntegerField(default=1024)
    sizes = models.JSONField(default=default_media_sizes)

    @classmethod
    def load(cls):
        return cls.objects.get_or_create(pk=1)[0]


class Media(models.Model):
    kind = models.CharField(max_length=16, default="image", db_index=True)
    original_name = models.CharField(max_length=255, blank=True, default="")
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    storage_key = models.CharField(max_length=255, unique=True)
    thumbnail_key = models.CharField(max_length=255, blank=True)
    alt = models.CharField(max_length=500, blank=True)
    description = models.TextField(blank=True, default="")
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                    on_delete=models.SET_NULL, related_name="uploaded_media")
    variants = models.JSONField(default=dict, blank=True)
    width = models.PositiveIntegerField()
    height = models.PositiveIntegerField()
    size = models.PositiveBigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        indexes = [
            models.Index(fields=["-created_at", "-id"], name="media_created_id_idx"),
            models.Index(fields=["kind", "-created_at", "-id"], name="media_kind_created_id_idx"),
        ]


class MediaFileCleanup(models.Model):
    keys = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)
