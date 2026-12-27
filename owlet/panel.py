import json

from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.admin.models import ADDITION, CHANGE, DELETION, LogEntry
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.contrib.auth.password_validation import validate_password
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.utils import timezone
from datetime import datetime, time, timedelta
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from .models import Role, UserProfile

User = get_user_model()
FIELDS = ("username", "first_name", "last_name", "email", "is_active", "is_staff", "is_superuser")


USER_PAGE_SIZE = 20

def result(data, status=200):
    return JsonResponse(data, status=status)


def failure(message, status=400):
    return result({"error": message}, status)


def payload(request):
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return None
    return data if isinstance(data, dict) else None


def serialize(user):
    profile = getattr(user, "profile", None)
    role = Role.Code.DEV if user.is_superuser else (
        profile.role.code if profile and profile.role_id and profile.role.code != Role.Code.DEV
        else Role.Code.ADMIN if user.is_staff else Role.Code.USER
    )
    return {"id": user.pk,
            "date_joined": user.date_joined.isoformat() if user.date_joined else None,
            "last_login": user.last_login.isoformat() if user.last_login else None,
            "role": role, "role_level": 10 if user.is_superuser else None,
            "full_access": user.is_superuser, "phone": profile.phone if profile else "",
            "verification": profile.verification if profile else UserProfile.Verification.UNVERIFIED,
            **{field: getattr(user, field) for field in FIELDS}}


def permitted(request, permission=None):
    user = request.user
    return user.is_authenticated and user.is_active and user.is_staff and (
        permission is None or user.has_perm(f"auth.{permission}_user")
    )


def denied(request):
    return failure("Authentication required" if not request.user.is_authenticated else "Permission denied",
                   401 if not request.user.is_authenticated else 403)


def record(actor, user, action):
    LogEntry.objects.log_actions(
        user_id=actor.pk,
        queryset=[user],
        action_flag=action,
        single_object=True,
    )


@ensure_csrf_cookie
@require_http_methods(["GET"])
def shell(request):
    return render(request, "owlet/panel.html")


@require_http_methods(["GET", "POST", "DELETE"])
def session(request):
    if request.method == "GET":
        return result({"user": serialize(request.user) if permitted(request) else None})
    if request.method == "DELETE":
        if not permitted(request):
            return denied(request)
        logout(request)
        return result({"ok": True})
    data = payload(request)
    if data is None:
        return failure("Invalid JSON")
    if not isinstance(data.get("username"), str) or not isinstance(data.get("password"), str):
        return failure("Invalid credentials", 401)
    user = authenticate(request, username=data["username"], password=data["password"])
    if user is None or not user.is_active or not user.is_staff:
        return failure("Invalid credentials", 401)
    login(request, user)
    return result({"user": serialize(user)})


@require_http_methods(["POST"])
def own_password(request):
    if not permitted(request):
        return denied(request)
    data = payload(request)
    if not data or not isinstance(data.get("old_password"), str) or not request.user.check_password(data["old_password"]):
        return failure("Invalid current password")
    password = data.get("password")
    if not isinstance(password, str):
        return failure("Invalid password")
    try:
        validate_password(password, request.user)
    except ValidationError as error:
        return failure(error.messages)
    request.user.set_password(password)
    request.user.save(update_fields=["password"])
    update_session_auth_hash(request, request.user)
    return result({"ok": True})


@require_http_methods(["GET", "POST"])
def users(request):
    permission = "view" if request.method == "GET" else "add"
    if not permitted(request, permission):
        return denied(request)
    if request.method == "GET":
        try:
            page = min(1000000, max(1, int(request.GET.get("page", 1))))
        except ValueError:
            return failure("Invalid page")
        rows = User.objects.select_related("profile__role")
        search = request.GET.get("search", "").strip()[:100]
        if search:
            query = Q(username__icontains=search) | Q(first_name__icontains=search) | Q(last_name__icontains=search) | Q(email__icontains=search)
            parts = search.split()
            if len(parts) > 1:
                full_name = Q()
                for part in parts:
                    full_name &= Q(first_name__icontains=part) | Q(last_name__icontains=part)
                query |= full_name
            phone = search.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
            phone = "".join(phone.split())
            if phone and phone.isascii() and phone.isdigit():
                if phone.startswith("0098"):
                    phone = "0" + phone[4:]
                elif phone.startswith("98") and len(phone) > 2:
                    phone = "0" + phone[2:]
                query |= Q(profile__phone__icontains=phone)
            rows = rows.filter(query)
        verification = request.GET.get("verification")
        if verification in UserProfile.Verification.values:
            if verification == UserProfile.Verification.UNVERIFIED:
                rows = rows.filter(Q(profile__isnull=True) | Q(profile__verification=verification))
            else:
                rows = rows.filter(profile__verification=verification)
        match request.GET.get("status"):
            case "active": rows = rows.filter(is_active=True)
            case "inactive": rows = rows.filter(is_active=False)
        match request.GET.get("role"):
            case "dev": rows = rows.filter(is_superuser=True)
            case "admin" | "store_manager" | "customer" | "user" as code:
                rows = rows.filter(Q(profile__role__code=code) | (
                    Q(profile__role__isnull=True, is_superuser=False) &
                    (Q(is_staff=True) if code == "admin" else Q(is_staff=False) if code == "user" else Q(pk__in=[]))
                )).exclude(is_superuser=True)
        for key, field, choices in (("created", "date_joined", ("7", "30", "90")),
                                    ("lastSeen", "last_login", ("1", "7", "30"))):
            value = request.GET.get(key)
            if value in choices:
                rows = rows.filter(**{field + "__gte": timezone.now() - timedelta(days=int(value))})
        match request.GET.get("phone"):
            case "hasPhone": rows = rows.exclude(Q(profile__isnull=True) | Q(profile__phone=""))
            case "noPhone": rows = rows.filter(Q(profile__isnull=True) | Q(profile__phone=""))
        match request.GET.get("email"):
            case "hasEmail": rows = rows.exclude(email="")
            case "noEmail": rows = rows.filter(email="")
        ordering = {"newest": ("-date_joined", "-pk"), "oldest": ("date_joined", "pk"),
                    "lastSeen": ("-last_login", "-pk"), "name": ("first_name", "username")}
        total = rows.count()
        rows = rows.order_by(*ordering.get(request.GET.get("sort"), ("-date_joined", "-pk")))[(page - 1) * USER_PAGE_SIZE:page * USER_PAGE_SIZE]
        rows = list(rows)
        return result({"users": [serialize(user) for user in rows], "more": page * USER_PAGE_SIZE < total, "total": total, "page_size": USER_PAGE_SIZE})
    return save_user(request)


def save_user(request, user=None):
    from django.contrib.auth.forms import UserCreationForm
    data = payload(request)
    if data is None:
        return failure("Invalid JSON")
    allowed = FIELDS if request.user.is_superuser else FIELDS[:-1]
    if user is not None and user.is_superuser and not request.user.is_superuser:
        return failure("Permission denied", 403)
    if any(field in data and not isinstance(data[field], bool) for field in FIELDS[4:]):
        return failure("Invalid flags")
    if user is not None and "username" in data and data["username"] != user.username:
        return failure("Username cannot be changed")
    values = {field: data[field] for field in allowed if field in data}
    if any(not isinstance(values[field], str) for field in FIELDS[:4] if field in values):
        return failure("Invalid fields")
    role = data.get("role")
    if role is not None:
        if not request.user.is_superuser:
            return failure("Permission denied", 403)
        if role not in Role.Code.values:
            return failure("Invalid role")
        values["is_superuser"] = role == Role.Code.DEV
        values["is_staff"] = role in (Role.Code.DEV, Role.Code.STORE_MANAGER, Role.Code.ADMIN)
    verification = data.get("verification")
    if verification is not None and verification not in UserProfile.Verification.values:
        return failure("Invalid verification status")
    phone = data.get("phone")
    if phone is not None:
        if not isinstance(phone, str):
            return failure("Invalid phone")
        if phone:
            try:
                cleaned = UserProfile._meta.get_field("phone").clean(phone, None)
                if cleaned != phone:
                    return failure({"phone": ["شماره تلفن را با ارقام انگلیسی وارد کنید."]})
            except ValidationError as error:
                return failure({"phone": ["شماره تلفن معتبر وارد کنید."]})
    errors = {}
    excluded = user.pk if user else None
    username = values.get("username", user.username if user else "").strip()
    email = values.get("email", user.email if user else "").strip()
    if not username:
        errors["username"] = ["نام کاربری الزامی است."]
    elif User.objects.filter(username__iexact=username).exclude(pk=excluded).exists():
        errors["username"] = ["این نام کاربری تکراری است."]
    if email and User.objects.filter(email__iexact=email).exclude(pk=excluded).exists():
        errors["email"] = ["این ایمیل تکراری است."]
    if phone and UserProfile.objects.filter(phone=phone).exclude(user_id=excluded).exists():
        errors["phone"] = ["این شماره تلفن تکراری است."]
    if user is None and not data.get("password"):
        errors["password"] = ["رمز عبور الزامی است."]
    if "role" in data and role is None:
        errors["role"] = ["نقش کاربری الزامی است."]
    if "verification" in data and verification is None:
        errors["verification"] = ["وضعیت حساب الزامی است."]
    if errors:
        return failure(errors)
    if user is None:
        password = data.get("password")
        if not isinstance(password, str):
            return failure("Invalid password")
        form = UserCreationForm({"username": values.get("username", ""), "password1": password, "password2": password})
        if not form.is_valid():
            messages = {}
            for key, errors in form.errors.as_data().items():
                field = "password" if key in ("password1", "password2") else key
                messages[field] = [
                    "نام کاربری معتبر وارد کنید." if field == "username" else
                    message for error in errors for message in error.messages
                ]
            return failure(messages)
        user = form.save(commit=False)
        action = ADDITION
    else:
        action = CHANGE
    for field, value in values.items():
        setattr(user, field, value)
    try:
        if action == CHANGE and data.get("password"):
            password = data["password"]
            if not isinstance(password, str):
                return failure({"password": ["رمز عبور معتبر وارد کنید."]})
            try:
                validate_password(password, user)
            except ValidationError as error:
                return failure({"password": error.messages})
            user.set_password(password)
        user.full_clean()
        with transaction.atomic():
            if action == CHANGE and (values.get("is_superuser") is False or values.get("is_active") is False):
                original = User.objects.select_for_update().get(pk=user.pk)
                if is_last_active_admin(original):
                    return failure("دسترسی آخرین Dev فعال قابل کاهش نیست.", 409)
            user.save()
            if role is not None or phone is not None or verification is not None or action == ADDITION or "is_superuser" in values or "is_staff" in values:
                defaults = {}
                if role is not None or action == ADDITION or "is_superuser" in values or "is_staff" in values:
                    code = role or (Role.Code.DEV if user.is_superuser else Role.Code.ADMIN if user.is_staff else Role.Code.USER)
                    assigned, _ = Role.objects.get_or_create(code=code, defaults={"level": 10 if code == Role.Code.DEV else None})
                    defaults["role"] = assigned
                if phone is not None:
                    defaults["phone"] = phone
                if verification is not None:
                    defaults["verification"] = verification
                UserProfile.objects.update_or_create(user=user, defaults=defaults)
            record(request.user, user, action)
    except ValidationError as error:
        return failure({key: ["ایمیل معتبر وارد کنید."] if key == "email" else list(messages)
                        for key, messages in error.message_dict.items()})
    except IntegrityError:
        return failure("Duplicate user")
    return result({"user": serialize(user)}, 201 if action == ADDITION else 200)


def is_last_active_admin(user):
    if not user.is_superuser or not user.is_active:
        return False
    admins = list(User.objects.select_for_update().filter(is_superuser=True, is_active=True)
                  .order_by("pk").values_list("pk", flat=True))
    return admins == [user.pk]


@require_http_methods(["GET", "PATCH", "DELETE"])
def user_detail(request, pk):
    permission = {"GET": "view", "PATCH": "change", "DELETE": "delete"}[request.method]
    if not permitted(request, permission):
        return denied(request)
    user = User.objects.select_related("profile__role").filter(pk=pk).first()
    if user is None:
        return failure("User not found", 404)
    if request.method == "GET":
        return result({"user": serialize(user)})
    if user.is_superuser and not request.user.is_superuser:
        return failure("Permission denied", 403)
    if request.method == "PATCH":
        return save_user(request, user)
    with transaction.atomic():
        if is_last_active_admin(user):
            return failure("این کاربر قابل حذف نیست.", 409)
        if user.pk == request.user.pk:
            return failure("حساب فعلی قابل حذف نیست.", 409)
        record(request.user, user, DELETION)
        user.delete()
    return result({"ok": True})


@require_http_methods(["POST"])
def user_password(request, pk):
    if not permitted(request, "change"):
        return denied(request)
    user = User.objects.select_related("profile__role").filter(pk=pk).first()
    if user is None:
        return failure("User not found", 404)
    if user.is_superuser and not request.user.is_superuser:
        return failure("Permission denied", 403)
    data = payload(request)
    password = data.get("password") if data else None
    if not isinstance(password, str):
        return failure("Invalid password")
    try:
        validate_password(password, user)
    except ValidationError as error:
        return failure(error.messages)
    user.set_password(password)
    with transaction.atomic():
        user.save(update_fields=["password"])
        record(request.user, user, CHANGE)
    return result({"ok": True})


@require_http_methods(["GET"])
def user_history(request, pk):
    if not permitted(request, "view"):
        return denied(request)
    content_type = ContentType.objects.get_for_model(User)
    entries = LogEntry.objects.filter(content_type=content_type, object_id=str(pk)).order_by("-action_time")[:100]
    return result({"entries": [
        {"time": entry.action_time.isoformat(), "action": entry.get_action_flag_display(),
         "message": entry.change_message, "actor": entry.user_id}
        for entry in entries
    ]})




@require_http_methods(["GET"])
def dashboard(request):
    if not permitted(request, "view"):
        return denied(request)
    today = timezone.localdate()
    start = today - timedelta(days=6)
    counts = User.objects.aggregate(total=Count("pk"), active=Count("pk", filter=Q(is_active=True)),
                                    staff=Count("pk", filter=Q(is_staff=True)))
    start_at = timezone.make_aware(datetime.combine(start, time.min))
    end_at = timezone.make_aware(datetime.combine(today + timedelta(days=1), time.min))
    daily = dict(User.objects.filter(date_joined__gte=start_at, date_joined__lt=end_at)
                 .annotate(day=TruncDate("date_joined")).values("day").annotate(total=Count("pk"))
                 .values_list("day", "total"))
    days = [start + timedelta(days=index) for index in range(7)]
    recent = User.objects.select_related("profile__role").order_by("-date_joined")[:5]
    return result({"counts": counts, "daily": [{"date": day.isoformat(), "count": daily.get(day, 0)} for day in days],
                   "recent": [serialize(user) for user in recent]})





@require_http_methods(["GET", "POST"])
def notifications(request):
    if not permitted(request, "view"):
        return denied(request)
    content_type = ContentType.objects.get_for_model(User)
    entries = LogEntry.objects.filter(content_type=content_type).order_by("-pk")
    if request.method == "POST":
        latest = entries.values_list("pk", flat=True).first() or 0
        request.session["panel_notifications_read"] = latest
        return result({"ok": True})
    read = request.session.get("panel_notifications_read", 0)
    return result({"unread": entries.filter(pk__gt=read).count(), "entries": [
        {"id": entry.pk, "action": entry.get_action_flag_display(), "object": entry.object_repr,
         "time": entry.action_time.isoformat(), "read": entry.pk <= read}
        for entry in entries[:10]
    ]})
