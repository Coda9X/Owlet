# راهنمای معماری و بهینه‌سازی دیتابیس Owlet

این سند فقط مختص ساختار دیتابیس، ایندکس‌ها، قیدها، جریان ورودی/خروجی و قوانین توسعه‌ی ماژولار (وبلاگ ← CMS ← ERP) در پروژه‌ی **Owlet** است.

---

## ۱. موتور دیتابیس و تنظیمات بهینه‌سازی

- **فایل دیتابیس فعلی:** `db.sqlite3` (در ریشه پروژه)
- **تنظیمات اتصال SQLite:** در [owlet/apps.py](owlet/apps.py) از طریق سیگنال `connection_created` اعمال می‌شود تا در سرور، مایگریشن‌ها و تست‌ها یکسان باشد و در آینده با تغییر `DATABASES["default"]` به **PostgreSQL** نیازی به تغییر کد نباشد:

| PRAGMA | مقدار | هدف |
| --- | --- | --- |
| `foreign_keys` | `ON` | تضمین یکپارچگی ارجاعی (FK) |
| `journal_mode` | `WAL` | خواندن و نوشتن هم‌زمان بدون قفل شدن کل دیتابیس |
| `synchronous` | `NORMAL` | سرعت بالاتر نوشتن در حالت WAL با ایمنی مناسب |
| `temp_store` | `MEMORY` | مرتب‌سازی و گروه‌بندی سریع‌تر در حافظه |
| `cache_size` | `-16000` | اختصاص ۱۶ مگابایت کش در RAM به‌جای ۲ مگابایت پیش‌فرض |
| `mmap_size` | `67108864` | حافظه نگاشت‌شده ۶۴ مگابایتی برای خواندن سریع‌تر |
| `busy_timeout` | `20000` | جلوگیری از خطای `database is locked` تا ۲۰ ثانیه |

---

## ۲. جداول اصلی پروژه (`owlet_*` و `auth_*`)

### کاربران و دسترسی‌ها

1. **`auth_user`** (کاربر پایه جنگو)
   - فیلدهای کلیدی: `id`, `username`, `email`, `first_name`, `last_name`, `is_active`, `is_staff`, `is_superuser`, `date_joined`, `last_login`
   - ایندکس‌های اختصاصی ([0005_query_indexes.py](owlet/migrations/0005_query_indexes.py)):
     - `owlet_user_joined_idx` روی `(date_joined DESC, id DESC)` — برای مرتب‌سازی پیش‌فرض لیست کاربران و داشبورد
     - `owlet_user_email_ci_idx` روی `(email COLLATE NOCASE)` — بررسی یکتایی ایمیل بدون حساسیت به حروف
     - `owlet_user_name_ci_idx` روی `(username COLLATE NOCASE)` — بررسی یکتایی نام کاربری بدون حساسیت به حروف

2. **`owlet_userprofile`** (پروفایل سبک کاربر)
   - `user_id` (`OneToOneField` → `auth_user`, `CASCADE`)
   - `role_id` (`ForeignKey` → `owlet_role`, `PROTECT`, `null=True`)
   - `phone` (`CharField(11)`, قالب `09xxxxxxxxx` یا خالی)
   - `verification` (`verified` | `pending` | `rejected` | `unverified`)
   - قیدها (Constraints):
     - `profile_phone_format`: اعتبارسنجی regex شماره موبایل یا خالی بودن
     - `profile_verification_valid`: اعتبارسنجی مقادیر مجاز وضعیت تایید
     - `profile_phone_unique_nonempty`: **یکتایی سطح دیتابیس** برای شماره‌های غیرخالی (`WHERE phone != ''`)
   - ایندکس‌ها:
     - `owlet_profile_phone_idx` روی `(phone)`
     - `profile_verification_idx` روی `(verification)`

3. **`owlet_role` و `owlet_role_permissions`** (نقش‌ها و مجوزها)
   - کدهای نقش: `dev`, `store_manager`, `admin`, `customer`, `user`
   - `owlet_role.code` یکتاست.
   - مجوزها از طریق `ManyToManyField` به `auth_permission` متصل می‌شوند و در [owlet/backends.py](owlet/backends.py) خوانده می‌شوند.

### رسانه (Media)

4. **`owlet_media`** (کتابخانه فایل و تصاویر)
   - `id` (`UUID`, PK)
   - `kind` (`image` | `video` | `audio` | `file`)
   - `original_name`, `storage_key` (unique), `thumbnail_key`, `alt`, `description`
   - `uploaded_by_id` (`ForeignKey` → `auth_user`, `SET_NULL`, `null=True`)
   - `variants` (`JSONField`), `width`, `height`, `size`, `created_at`
   - ایندکس‌های ترکیبی:
     - `media_created_id_idx` روی `(-created_at, -id)` — مطابق مرتب‌سازی پیش‌فرض لیست رسانه
     - `media_kind_created_id_idx` روی `(kind, -created_at, -id)` — مطابق فیلتر نوع فایل + مرتب‌سازی

5. **`owlet_mediasettings`** (تنظیمات تک‌ردیفه رسانه — `pk=1`)
   - نگهداری تنظیمات بهینه‌سازی تصویر، فرمت خروجی، کیفیت، سایزها (`sizes`) و ویدیو (`video_options`).

6. **`owlet_mediafilecleanup`** (صف پاک‌سازی امن فایل‌ها)
   - پس از حذف رکورد از `owlet_media`، کلید فایل‌ها اینجا ذخیره می‌شود و در `transaction.on_commit` پاک می‌شود تا فایل یتیم باقی نماند.

### لاگ و نشست‌ها

7. **`django_admin_log`**
   - `owlet_log_history_idx` روی `(content_type_id, object_id, action_time DESC)` — تاریخچه کاربر
   - `owlet_log_notifications_idx` روی `(content_type_id, id DESC)` — اعلان‌های پنل

8. **`django_session`** — نگهداری نشست‌های ورود و وضعیت خوانده‌شدن اعلان‌ها.

---

## ۳. الگوی ورودی/خروجی (Query Discipline)

- لیست و جزئیات کاربران در [owlet/panel.py](owlet/panel.py) از `select_related("profile__role")` استفاده می‌کنند تا کوئری‌های تکراری (N+1) حذف شوند.
- لیست و جزئیات رسانه در [owlet/media_views.py](owlet/media_views.py) از `select_related("uploaded_by")` استفاده می‌کنند.
- عملیات حساس (تغییر/حذف آخرین `dev` فعال، ذخیره و حذف رسانه) داخل `transaction.atomic()` انجام می‌شوند.

---

## ۴. قوانین توسعه ماژولار (وبلاگ ← CMS ← ERP)

برای این‌که سیستم در آینده بدون دست‌کاری سنگین در هسته رشد کند:

1. **هر ماژول یک Django App مستقل باشد** (مثلاً `owlet_blog`, `owlet_cms`, `owlet_erp`).
2. **جدول `owlet_userprofile` را شلوغ نکنید.** فیلدهای اختصاصی هر ماژول (مثلاً بیوی نویسنده در وبلاگ یا کد پرسنلی در ERP) باید در جدول خود آن ماژول با `OneToOneField(settings.AUTH_USER_MODEL)` ذخیره شوند.
3. **ارجاع به رسانه فقط از طریق `ForeignKey("owlet.Media", on_delete=models.SET_NULL, null=True)`.**
4. **برای فیلتر + مرتب‌سازی‌های پرتکرار، ایندکس ترکیبی تعریف کنید** (مثل `(status, -published_at, -id)` در پست‌های وبلاگ).
5. **مجوزها را با سیستم `auth.Permission` و `owlet_role` متصل کنید** تا با نصب هر ماژول جدید، نقش‌ها بدون تغییر اسکیما گسترش یابند.
6. **مهاجرت به PostgreSQL در آینده:** به‌دلیل استفاده از ORM جنگو و `condition` در قیدها، برای ارتقا به PostgreSQL کافی است `DATABASES["default"]` را تغییر دهید و مایگریشن‌ها را اجرا کنید.

---

## ۵. دستورات کنترل و نگهداری سریع

```powershell
# بررسی سلامت پروژه
.\.venv\Scripts\python.exe manage.py check

# بررسی وضعیت مایگریشن‌ها
.\.venv\Scripts\python.exe manage.py showmigrations owlet

# اجرای مایگریشن‌ها
.\.venv\Scripts\python.exe manage.py migrate

# پاک‌سازی فایل‌های یتیم رسانه
.\.venv\Scripts\python.exe manage.py clean_media_files

# اجرای تست‌ها
.\.venv\Scripts\python.exe manage.py test owlet
```
