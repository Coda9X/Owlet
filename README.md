# Owlet

A Django admin panel and media library with a vanilla JS/CSS frontend.

## Getting Started

Make sure you have Python 3.13+ and Node.js installed.

```bash
# Python setup
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt

# Node dependencies (icons)
npm install

# Database & server
python manage.py migrate
python manage.py runserver
```

Open `http://127.0.0.1:8000/panel/` in your browser.

If you need a secret key locally, either set `DJANGO_SECRET_KEY` in your environment or place it in `.secret-key` at the project root. Other optional env vars:

- `DJANGO_DEBUG` (default: `true`)
- `DJANGO_ALLOWED_HOSTS` (default: `localhost,127.0.0.1,[::1]`)

### Video Build (optional)

The browser-side video bundle lives in `owlet/video-build/`. To rebuild it:

```bash
cd owlet/video-build
npm install
node build.mjs
```

## Features

- **Dashboard & Auth:** Custom authentication backend, session management, login/logout, and password change with strength checks.
- **Users & Roles:** User CRUD, role management, password resets, activity history, search, filters, and pagination.
- **Media Gallery:** Chunked file uploads, image optimization (WebP/JPEG/PNG, quality, max width, custom sizes), preview modal with download & copy-path buttons, and metadata editing (alt text, descriptions).
- **Notifications:** Unread counter in the page title, Web Audio chime for new alerts, and periodic reminders.
- **Shared UI:** Consistent modals, drawers, tooltips, keyboard shortcuts, badges, and loading skeletons across the panel.

## Management Commands

```bash
python manage.py clean_media_files
python manage.py bound_media_previews
```

## Tests

```bash
# Django tests
python manage.py test

# JS tests
node --test tests/*.test.mjs
```

## Dependencies

**Python (`requirements.txt`)**
- `Django` 6.1.4
- `Pillow` 13.0.0
- `asgiref` 3.14.0
- `sqlparse` 0.6.1
- `tzdata` 2026.6

**Node (`package.json`)**
- `@icons-d2/svg`
- `@icons-d2/animated`

**Video build (`owlet/video-build/package.json`)**
- `@ffmpeg/core`
- `@ffmpeg/ffmpeg`
- `esbuild`
- `mediabunny`

**Vendored / Frontend**
- Plyr (video player under `owlet/static/owlet/vendor/plyr/`)

## License

See [LICENSE](LICENSE).
