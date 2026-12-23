function initializeQueues(moduleRoot) {
const document = {
  get activeElement() { return window.document.activeElement; },
  getElementById: id => moduleRoot.querySelector('#' + CSS.escape(id)),
  querySelectorAll: selector => moduleRoot.querySelectorAll(selector),
  addEventListener: (type, handler) => moduleRoot.addEventListener(type, handler),
  createElement: tag => window.document.createElement(tag)
};

    (() => {
      const PAGE_SIZE = 10;
      const FA_DIGITS = ["۰","۱","۲","۳","۴","۵","۶","۷","۸","۹"];
      const toFa = (v) => String(v).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
      const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

      const STATUS_META = {
        processing: { label: "در حال اجرا", order: 1 },
        pending:    { label: "در انتظار",    order: 2 },
        paused:     { label: "متوقف‌شده",    order: 3 },
        failed:     { label: "خطا",          order: 4 },
        done:       { label: "انجام‌شده",    order: 5 }
      };

      let jobs = [
        {
          id: "9f3b8c12-4d21-4a7e-9c12-8b40f12a7c01",
          task_name: "media.sync_alt",
          status: "processing",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۱",
          run_label: "هم‌اکنون (در حال پردازش)",
          locked_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۱:۰۴",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۰:۵۸",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۱:۰۵",
          ageHours: 0.02,
          note: "به‌روزرسانی دسته‌ای ۵۰۰ پست...",
          payload: { media_id: "c1a9f021-88e4-43c1-b811-7e90a1d23f01", chunk_size: 500, targets: ["Post"] },
          last_error: ""
        },
        {
          id: "2d7e4a10-91b3-4f88-8c23-5a19e84b1002",
          task_name: "mail.send_verification",
          status: "pending",
          attempts: 0, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۳",
          run_label: "۲ دقیقه دیگر",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۰:۱۰",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۰:۱۰",
          ageHours: 0.04,
          note: "زمان‌بندی‌شده برای ارسال",
          payload: { user_id: 1482, recipient: "m.karimi@example.ir", template: "verify_email_fa" },
          last_error: ""
        },
        {
          id: "7a1c9b54-60f2-4d99-a411-3c88d21e4003",
          task_name: "media.generate_thumbnail",
          status: "failed",
          attempts: 3, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۰۵",
          run_label: "۱۶ دقیقه پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۷:۵۲:۱۲",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۰۵:۴۴",
          ageHours: 0.3,
          note: "Timeout reading source image from storage",
          payload: { media_id: "8b02d341-22c9-4e1a-9f44-6a12c30f8899", sizes: ["320x240", "800x600"], format: "webp" },
          last_error: "TimeoutError: Storage backend did not respond within 30s while reading 'uploads/2026/12/hero-banner.png'.\n  at generate_thumbnail (jobs/handlers/media.py:74)"
        },
        {
          id: "5e4f2d89-12a4-4c66-8b77-9d01a45c7004",
          task_name: "sitemap.rebuild",
          status: "paused",
          attempts: 0, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۰۰",
          run_label: "۲۱ دقیقه پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۷:۵۸:۰۰",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۰۲:۱۹",
          ageHours: 0.4,
          note: "متوقف‌شده توسط مدیر",
          payload: { include_posts: true, include_categories: true, locale: "fa" },
          last_error: ""
        },
        {
          id: "1b8a3f77-3e19-4b52-9d04-7f22c19a2005",
          task_name: "media.sync_alt",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۷:۴۰",
          run_label: "۴۱ دقیقه پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۷:۳۹:۵۵",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۷:۴۰:۰۲",
          ageHours: 0.7,
          note: "۱٬۲۴۰ ردیف به‌روزرسانی شد",
          payload: { media_id: "5f90a214-77b1-4a02-b310-1d44e67b2100", chunk_size: 500, targets: ["Post"] },
          last_error: ""
        },
        {
          id: "6c9d1e44-84b7-4a30-b122-4e55f08b9006",
          task_name: "post.scheduled_publish",
          status: "failed",
          attempts: 3, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۶:۱۵",
          run_label: "۲ ساعت پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۵:۵۰:۰۰",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۶:۱۵:۲۱",
          ageHours: 2.1,
          note: "DatabaseError: database is locked",
          payload: { post_id: 942, slug: "django-6-1-migration-guide", notify_subscribers: false },
          last_error: "django.db.utils.OperationalError: database is locked\n  at publish_post (blog/services/publishing.py:118)\nRetried 3 times with exponential backoff."
        },
        {
          id: "8a4e5b21-55d2-4f10-8a99-2c77d13f6007",
          task_name: "cleanup.temp_files",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۵:۰۰",
          run_label: "۳ ساعت پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۵:۰۰:۰۰",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۵:۰۰:۰۹",
          ageHours: 3.3,
          note: "۴۸ فایل موقت حذف شد",
          payload: { older_than_hours: 24, dry_run: false },
          last_error: ""
        },
        {
          id: "4f2c8d63-71e0-4c91-9b33-6a88b54e1008",
          task_name: "media.sync_alt",
          status: "pending",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۲۴",
          run_label: "۳ دقیقه دیگر",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۱۲:۳۰",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۸:۱۸:۴۲",
          ageHours: 0.2,
          note: "تلاش مجدد پس از تأخیر backoff",
          payload: { media_id: "3d11c409-19a8-4c55-8e22-9f00a71b4321", chunk_size: 500, targets: ["Post"] },
          last_error: "TransientError: Busy SQLite lock on batch #2, rescheduled."
        },
        {
          id: "3e7b1a92-29c5-4d44-a566-1d99e32c8009",
          task_name: "mail.send_verification",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۴:۱۰",
          run_label: "۴ ساعت پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۴:۱۰:۰۰",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۴:۱۰:۰۴",
          ageHours: 4.2,
          note: "ارسال موفق (SMTP 250 OK)",
          payload: { user_id: 1479, recipient: "s.rezaei@example.ir", template: "verify_email_fa" },
          last_error: ""
        },
        {
          id: "0d5f9c18-46a1-4b88-9c77-8e44a20d5010",
          task_name: "media.generate_thumbnail",
          status: "paused",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۳:۳۰",
          run_label: "۵ ساعت پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۱۰/۰۱ ۱۳:۲۰:۱۲",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۳:۳۱:۰۵",
          ageHours: 4.9,
          note: "متوقف‌شده برای بررسی حجم فایل",
          payload: { media_id: "9a77e120-50c3-4e11-b800-2c66d48f1100", sizes: ["800x600"], format: "webp" },
          last_error: ""
        },
        {
          id: "a1c4e829-08d7-4f22-b455-3f11c67e9011",
          task_name: "post.scheduled_publish",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۱۰/۰۱ ۱۲:۰۰",
          run_label: "۶ ساعت پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۳۰ ۲۲:۰۰:۰۰",
          updated_at: "۱۴۰۵/۱۰/۰۱ ۱۲:۰۰:۰۳",
          ageHours: 6.4,
          note: "منتشر شد",
          payload: { post_id: 938, slug: "local-media-storage-best-practices", notify_subscribers: true },
          last_error: ""
        },
        {
          id: "b2d5f930-19e8-4a33-c566-4a22d78f0012",
          task_name: "sitemap.rebuild",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۰۹/۳۰ ۲۳:۳۰",
          run_label: "دیروز",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۳۰ ۲۳:۳۰:۰۰",
          updated_at: "۱۴۰۵/۰۹/۳۰ ۲۳:۳۰:۰۷",
          ageHours: 19,
          note: "۴۱۲ آدرس تولید شد",
          payload: { include_posts: true, include_categories: true, locale: "fa" },
          last_error: ""
        },
        {
          id: "c3e6a041-2af9-4b44-d677-5b33e89a1013",
          task_name: "cleanup.temp_files",
          status: "failed",
          attempts: 3, max_attempts: 3,
          run_at: "۱۴۰۵/۰۹/۳۰ ۲۰:۱۲",
          run_label: "دیروز",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۳۰ ۲۰:۰۰:۰۰",
          updated_at: "۱۴۰۵/۰۹/۳۰ ۲۰:۱۲:۵۵",
          ageHours: 22,
          note: "PermissionError on /media/tmp",
          payload: { older_than_hours: 48, dry_run: false },
          last_error: "PermissionError: [Errno 13] Permission denied: '/media/tmp/orphaned_8821.part'"
        },
        {
          id: "d4f7b152-3b0a-4c55-e788-6c44f9ab2014",
          task_name: "media.sync_alt",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۰۹/۳۰ ۱۷:۲۰",
          run_label: "دیروز",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۳۰ ۱۷:۱۹:۵۰",
          updated_at: "۱۴۰۵/۰۹/۳۰ ۱۷:۲۰:۰۳",
          ageHours: 25,
          note: "۳۱۰ ردیف به‌روزرسانی شد",
          payload: { media_id: "7e22b810-44a0-4d19-9c10-5b88c01d3344", chunk_size: 500, targets: ["Post"] },
          last_error: ""
        },
        {
          id: "e5a8c263-4c1b-4d66-f899-7d55a0bc3015",
          task_name: "mail.send_verification",
          status: "paused",
          attempts: 2, max_attempts: 3,
          run_at: "۱۴۰۵/۰۹/۲۹ ۱۱:۱۰",
          run_label: "۲ روز پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۲۹ ۱۱:۰۰:۰۰",
          updated_at: "۱۴۰۵/۰۹/۲۹ ۱۱:۱۱:۱۸",
          ageHours: 55,
          note: "متوقف‌شده در انتظار رفع محدودیت SMTP",
          payload: { user_id: 1451, recipient: "a.hoseini@example.ir", template: "verify_email_fa" },
          last_error: "SMTPServerDisconnected: Connection unexpectedly closed by relay host."
        },
        {
          id: "f6b9d374-5d2c-4e77-a900-8e66b1cd4016",
          task_name: "media.generate_thumbnail",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۰۹/۲۸ ۰۹:۱۵",
          run_label: "۳ روز پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۲۸ ۰۹:۱۴:۴۸",
          updated_at: "۱۴۰۵/۰۹/۲۸ ۰۹:۱۵:۰۶",
          ageHours: 81,
          note: "تصاویر بندانگشتی ساخته شد",
          payload: { media_id: "1c44d900-63f1-4b28-a721-9e00c34a7788", sizes: ["320x240", "800x600"], format: "webp" },
          last_error: ""
        },
        {
          id: "07cad485-6e3d-4f88-b011-9f77c2de5017",
          task_name: "sitemap.rebuild",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۰۹/۲۶ ۱۹:۰۰",
          run_label: "۵ روز پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۲۶ ۱۹:۰۰:۰۰",
          updated_at: "۱۴۰۵/۰۹/۲۶ ۱۹:۰۰:۰۸",
          ageHours: 119,
          note: "۴۰۸ آدرس تولید شد",
          payload: { include_posts: true, include_categories: true, locale: "fa" },
          last_error: ""
        },
        {
          id: "18dbe596-7f4e-4a99-c122-0a88d3ef6018",
          task_name: "post.scheduled_publish",
          status: "done",
          attempts: 1, max_attempts: 3,
          run_at: "۱۴۰۵/۰۹/۲۴ ۰۸:۰۰",
          run_label: "۷ روز پیش",
          locked_at: "—",
          created_at: "۱۴۰۵/۰۹/۲۳ ۲۳:۰۰:۰۰",
          updated_at: "۱۴۰۵/۰۹/۲۴ ۰۸:۰۰:۰۲",
          ageHours: 178,
          note: "منتشر شد",
          payload: { post_id: 929, slug: "owlet-release-notes", notify_subscribers: true },
          last_error: ""
        }
      ];

      let state = {
        search: "",
        status: "all",
        task: "all",
        range: "all",
        sort: "newest",
        hasError: false,
        onlyPaused: false,
        onlyActive: false,
        page: 1,
        selected: new Set(),
        drawerId: null,
        live: true,
        flashes: new Map(),
        poppingDone: new Set()
      };

      const timers = new Map();

      const ICONS = {
        pause: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
        resume: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
        retry: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
        eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
        spin: `<svg class="q-spin-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`,
        check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
      };

      function renderStatusPill(status, opts = {}) {
        const meta = STATUS_META[status] || STATUS_META.pending;
        const popCls = (status === "done" && opts.popping) ? " is-popping" : "";
        let iconHtml = "";
        if (status === "processing") {
          iconHtml = `<span class="q-status__icon">${ICONS.spin}</span>`;
        } else if (status === "pending") {
          iconHtml = `<span class="q-status__icon"><span class="q-dot-pulse"></span></span>`;
        } else if (status === "paused") {
          iconHtml = `<span class="q-status__icon">${ICONS.pause}</span>`;
        } else if (status === "done") {
          iconHtml = `<span class="q-status__icon">${ICONS.check}</span>`;
        } else if (status === "failed") {
          iconHtml = `<span class="q-status__icon"><span class="q-dot-alert"></span></span>`;
        }
        const tone = {processing:"info", pending:"warning", paused:"neutral", done:"success", failed:"danger"}[status] || "neutral";
        const pill = `<span class="badge badge--plain badge--status badge--${tone} q-status q-status--${status}${popCls}">${iconHtml}<span>${meta.label}</span></span>`;
        if (opts.withProgress && status === "processing") {
          return `<div class="q-status-stack">${pill}<div class="q-prog" aria-hidden="true"><div class="q-prog__fill"></div></div></div>`;
        }
        return pill;
      }

      const toastStack = document.getElementById("toastStack");
      function showToast(message, type = "info") {
        const t = document.createElement("div");
        t.className = `toast toast--${type}`;
        const iconMap = {
          success: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="20 6 9 17 4 12"/></svg>`,
          warning: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
          danger: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
          info: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
        };
        t.innerHTML = `<span class="toast__icon">${iconMap[type] || iconMap.info}</span><span class="toast__msg">${esc(message)}</span><span class="toast__bar"></span>`;
        toastStack.appendChild(t);
        requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add("is-visible")));
        setTimeout(() => {
          t.classList.remove("is-visible");
          setTimeout(() => t.remove(), 260);
        }, 3000);
      }

      function nowFaTime() {
        const d = new Date();
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        const ss = String(d.getSeconds()).padStart(2, "0");
        return toFa(`۱۴۰۵/۱۰/۰۱ ${hh}:${mm}:${ss}`);
      }

      function clearJobTimers(id) {
        const list = timers.get(id);
        if (list) {
          list.forEach((tid) => clearTimeout(tid));
          timers.delete(id);
        }
      }

      function flashRow(id, kind) {
        state.flashes.set(id, kind);
        setTimeout(() => {
          if (state.flashes.get(id) === kind) state.flashes.delete(id);
        }, 820);
      }

      function pauseJob(id, silent = false) {
        const j = jobs.find((x) => x.id === id);
        if (!j || (j.status !== "pending" && j.status !== "processing")) return false;
        clearJobTimers(id);
        j.status = "paused";
        j.locked_at = "—";
        j.updated_at = nowFaTime();
        j.run_label = "هم‌اکنون";
        j.note = "متوقف‌شده توسط مدیر";
        flashRow(id, "warning");
        if (!silent) {
          showToast(`عملیات ${j.task_name} متوقف شد.`, "warning");
          render();
          if (state.drawerId === id) openDrawer(id);
        }
        return true;
      }

      function resumeJob(id, silent = false) {
        const j = jobs.find((x) => x.id === id);
        if (!j || j.status !== "paused") return false;
        clearJobTimers(id);
        j.status = "pending";
        j.updated_at = nowFaTime();
        j.run_label = "هم‌اکنون";
        j.note = "دوباره در صف اجرا قرار گرفت";
        flashRow(id, "success");
        const t1 = setTimeout(() => {
          if (j.status !== "pending") return;
          j.status = "processing";
          j.locked_at = nowFaTime();
          j.updated_at = nowFaTime();
          j.run_label = "هم‌اکنون (در حال پردازش)";
          j.note = "در حال اجرای مجدد توسط worker...";
          flashRow(id, "info");
          render();
          if (state.drawerId === id) openDrawer(id);
        }, 1100);
        const t2 = setTimeout(() => {
          if (j.status !== "processing") return;
          j.status = "done";
          j.locked_at = "—";
          j.attempts = Math.min(j.max_attempts, j.attempts + 1);
          j.updated_at = nowFaTime();
          j.run_label = "هم‌اکنون";
          j.note = "با موفقیت انجام شد";
          state.poppingDone.add(id);
          flashRow(id, "success");
          render();
          if (state.drawerId === id) openDrawer(id);
          setTimeout(() => state.poppingDone.delete(id), 500);
        }, 4200);
        timers.set(id, [t1, t2]);
        if (!silent) {
          showToast(`عملیات ${j.task_name} از سر گرفته شد.`, "success");
          render();
          if (state.drawerId === id) openDrawer(id);
        }
        return true;
      }

      function retryJob(id, silent = false) {
        const j = jobs.find((x) => x.id === id);
        if (!j || j.status !== "failed") return false;
        clearJobTimers(id);
        j.status = "pending";
        j.attempts = 0;
        j.locked_at = "—";
        j.updated_at = nowFaTime();
        j.run_label = "هم‌اکنون";
        j.note = "در حال راه‌اندازی مجدد...";
        flashRow(id, "info");
        const t1 = setTimeout(() => {
          if (j.status !== "pending") return;
          j.status = "processing";
          j.attempts = 1;
          j.locked_at = nowFaTime();
          j.updated_at = nowFaTime();
          j.run_label = "هم‌اکنون (در حال پردازش)";
          j.note = "در حال پردازش مجدد...";
          flashRow(id, "info");
          render();
          if (state.drawerId === id) openDrawer(id);
        }, 900);
        const t2 = setTimeout(() => {
          if (j.status !== "processing") return;
          j.status = "done";
          j.locked_at = "—";
          j.last_error = "";
          j.updated_at = nowFaTime();
          j.run_label = "هم‌اکنون";
          j.note = "پس از راه‌اندازی مجدد تکمیل شد";
          state.poppingDone.add(id);
          flashRow(id, "success");
          showToast(`عملیات ${j.task_name} با موفقیت انجام شد.`, "success");
          render();
          if (state.drawerId === id) openDrawer(id);
          setTimeout(() => state.poppingDone.delete(id), 500);
        }, 3900);
        timers.set(id, [t1, t2]);
        if (!silent) {
          showToast(`راه‌اندازی مجدد ${j.task_name} آغاز شد.`, "info");
          render();
          if (state.drawerId === id) openDrawer(id);
        }
        return true;
      }

      function getFiltered() {
        const q = state.search.trim().toLowerCase();
        let list = jobs.filter((j) => {
          if (q) {
            const hay = `${j.task_name} ${j.id} ${j.note} ${j.last_error} ${JSON.stringify(j.payload)}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          if (state.status !== "all" && j.status !== state.status) return false;
          if (state.task !== "all" && j.task_name !== state.task) return false;
          if (state.range === "1h" && j.ageHours > 1) return false;
          if (state.range === "24h" && j.ageHours > 24) return false;
          if (state.range === "7d" && j.ageHours > 168) return false;
          if (state.hasError && !j.last_error) return false;
          if (state.onlyPaused && j.status !== "paused") return false;
          if (state.onlyActive && j.status !== "pending" && j.status !== "processing") return false;
          return true;
        });

        if (state.sort === "newest") list.sort((a, b) => a.ageHours - b.ageHours);
        else if (state.sort === "oldest") list.sort((a, b) => b.ageHours - a.ageHours);
        else if (state.sort === "attempts") list.sort((a, b) => b.attempts - a.attempts);
        else if (state.sort === "status") list.sort((a, b) => (STATUS_META[a.status].order - STATUS_META[b.status].order));

        return list;
      }

      function updateFilterBadge() {
        let count = 0;
        if (state.status !== "all") count++;
        if (state.task !== "all") count++;
        if (state.range !== "all") count++;
        if (state.sort !== "newest") count++;
        if (state.hasError) count++;
        if (state.onlyPaused) count++;
        if (state.onlyActive) count++;
        const el = document.getElementById("activeFilterCount");
        el.textContent = toFa(count);
        el.classList.toggle("is-visible", count > 0);
      }

      function buildPagerHtml(total, totalPages, start, end) {
        if (total === 0) return "";
        const info = `<span class="pager__info tabular">نمایش <strong>${toFa(start + 1)}–${toFa(end)}</strong> از <strong>${toFa(total)}</strong></span>`;
        if (totalPages <= 1) return info;

        let btns = `<button type="button" class="pager__btn" data-page="${state.page - 1}" ${state.page === 1 ? "disabled" : ""} aria-label="قبلی">‹</button>`;
        if (totalPages <= 5) {
          for (let p = 1; p <= totalPages; p++) {
            btns += `<button type="button" class="pager__btn ${p === state.page ? "is-active" : ""}" data-page="${p}">${toFa(p)}</button>`;
          }
        } else {
          btns += `<button type="button" class="pager__btn ${state.page === 1 ? "is-active" : ""}" data-page="1">۱</button>`;
          btns += `<span class="pager__dots">…</span>`;
          btns += `<form class="pager__jump" data-jump-form><input type="text" inputmode="numeric" class="pager__input tabular" value="${state.page}" aria-label="شماره صفحه" /><button type="submit" class="pager__go">پرش</button></form>`;
          btns += `<span class="pager__dots">…</span>`;
          btns += `<button type="button" class="pager__btn ${state.page === totalPages ? "is-active" : ""}" data-page="${totalPages}">${toFa(totalPages)}</button>`;
        }
        btns += `<button type="button" class="pager__btn" data-page="${state.page + 1}" ${state.page === totalPages ? "disabled" : ""} aria-label="بعدی">›</button>`;
        return `${info}<div class="pager__controls">${btns}</div>`;
      }

      function bindPager(container, totalPages) {
        container.querySelectorAll("[data-page]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const p = Number(btn.dataset.page);
            if (!Number.isFinite(p) || p < 1 || p > totalPages || p === state.page) return;
            state.page = p;
            render();
          });
        });
        const form = container.querySelector("[data-jump-form]");
        if (form) {
          form.addEventListener("submit", (e) => {
            e.preventDefault();
            const raw = form.querySelector("input").value.replace(/[۰-۹]/g, (d) => FA_DIGITS.indexOf(d));
            const p = Math.max(1, Math.min(totalPages, parseInt(raw, 10) || 1));
            state.page = p;
            render();
          });
        }
      }

      function render() {
        const filtered = getFiltered();
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (state.page > totalPages) state.page = totalPages;

        const start = (state.page - 1) * PAGE_SIZE;
        const end = Math.min(start + PAGE_SIZE, total);
        const slice = filtered.slice(start, end);

        document.getElementById("totalJobsChip").textContent = toFa(jobs.length);
        updateFilterBadge();

        const tbody = document.getElementById("jobsBody");
        const empty = document.getElementById("emptyState");

        if (slice.length === 0) {
          tbody.innerHTML = "";
          empty.classList.add("is-visible");
        } else {
          empty.classList.remove("is-visible");
          tbody.innerHTML = slice.map((j) => {
            const shortId = j.id.slice(0, 8) + "…" + j.id.slice(-4);
            const checked = state.selected.has(j.id);
            const flash = state.flashes.get(j.id);
            const trClasses = [
              checked ? "is-selected" : "",
              flash ? `is-flash-${flash}` : ""
            ].filter(Boolean).join(" ");

            let actionBtn = "";
            if (j.status === "pending" || j.status === "processing") {
              actionBtn = `<button type="button" class="row-action-btn is-pause" data-action="pause" data-id="${j.id}" data-tip="متوقف کردن" aria-label="متوقف کردن">${ICONS.pause}</button>`;
            } else if (j.status === "paused") {
              actionBtn = `<button type="button" class="row-action-btn is-resume" data-action="resume" data-id="${j.id}" data-tip="از سر گیری" aria-label="از سر گیری">${ICONS.resume}</button>`;
            } else if (j.status === "failed") {
              actionBtn = `<button type="button" class="row-action-btn is-retry" data-action="retry" data-id="${j.id}" data-tip="راه‌اندازی مجدد" aria-label="راه‌اندازی مجدد">${ICONS.retry}</button>`;
            }

            const isMaxed = j.status === "failed" && j.attempts >= j.max_attempts;
            const subIsErr = j.status === "failed" || (!!j.last_error && j.status !== "done");

            return `
              <tr class="${trClasses}" data-row-id="${j.id}">
                <td style="text-align:center;">
                  <input class="checkbox row-check" type="checkbox" data-id="${j.id}" ${checked ? "checked" : ""} aria-label="انتخاب عملیات" />
                </td>
                <td>
                  <div class="task-cell" data-open-drawer="${j.id}">
                    <span class="task-name">${esc(j.task_name)}</span>
                    <div class="task-meta">
                      <span class="task-uuid">${esc(shortId)}</span>
                    </div>
                  </div>
                </td>
                <td style="text-align:center;">
                  ${renderStatusPill(j.status, { withProgress: true, popping: state.poppingDone.has(j.id) })}
                </td>
                <td style="text-align:center;">
                  <span class="attempts-badge${isMaxed ? " is-maxed" : ""}">${toFa(j.attempts)} / ${toFa(j.max_attempts)}</span>
                </td>
                <td>
                  <div class="time-cell">
                    <span class="time-main tabular">${esc(j.run_label)}</span>
                    <span class="time-sub${subIsErr ? " is-err" : ""}">${esc(j.note)}</span>
                  </div>
                </td>
                <td style="text-align:center;">
                  <div class="row-actions">
                    ${actionBtn}
                    <button type="button" class="row-action-btn" data-open-drawer="${j.id}" data-tip="جزئیات" aria-label="مشاهده جزئیات">${ICONS.eye}</button>
                  </div>
                </td>
              </tr>
            `;
          }).join("");
        }

        tbody.querySelectorAll(".row-check").forEach((cb) => {
          cb.addEventListener("change", () => {
            if (cb.checked) state.selected.add(cb.dataset.id);
            else state.selected.delete(cb.dataset.id);
            render();
          });
        });
        tbody.querySelectorAll("[data-open-drawer]").forEach((el) => {
          el.addEventListener("click", () => openDrawer(el.dataset.openDrawer));
        });
        tbody.querySelectorAll("[data-action]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const { action, id } = btn.dataset;
            if (action === "pause") pauseJob(id);
            else if (action === "resume") resumeJob(id);
            else if (action === "retry") retryJob(id);
          });
        });

        const checkAll = document.getElementById("checkAll");
        const visibleIds = slice.map((j) => j.id);
        const allChecked = visibleIds.length > 0 && visibleIds.every((id) => state.selected.has(id));
        const someChecked = visibleIds.some((id) => state.selected.has(id));
        checkAll.checked = allChecked;
        checkAll.indeterminate = !allChecked && someChecked;

        const bulkBar = document.getElementById("bulkBar");
        const selCount = state.selected.size;
        bulkBar.classList.toggle("is-open", selCount > 0);
        document.getElementById("bulkText").textContent = `${toFa(selCount)} مورد انتخاب شده`;

        const pHtml = buildPagerHtml(total, totalPages, start, end);
        const pTop = document.getElementById("pagerTop");
        const pBot = document.getElementById("pagerBottom");
        pTop.innerHTML = pHtml;
        pBot.innerHTML = pHtml;
        bindPager(pTop, totalPages);
        bindPager(pBot, totalPages);
      }

      document.getElementById("checkAll").addEventListener("change", (e) => {
        const filtered = getFiltered();
        const start = (state.page - 1) * PAGE_SIZE;
        const slice = filtered.slice(start, Math.min(start + PAGE_SIZE, filtered.length));
        slice.forEach((j) => {
          if (e.target.checked) state.selected.add(j.id);
          else state.selected.delete(j.id);
        });
        render();
      });

      document.getElementById("bulkClearBtn").addEventListener("click", () => {
        state.selected.clear();
        render();
      });
      document.getElementById("bulkPauseBtn").addEventListener("click", () => {
        let n = 0;
        state.selected.forEach((id) => { if (pauseJob(id, true)) n++; });
        state.selected.clear();
        render();
        showToast(n ? `${toFa(n)} عملیات متوقف شد.` : "مورد فعالی برای توقف انتخاب نشده است.", n ? "warning" : "info");
      });
      document.getElementById("bulkResumeBtn").addEventListener("click", () => {
        let n = 0;
        state.selected.forEach((id) => { if (resumeJob(id, true)) n++; });
        state.selected.clear();
        render();
        showToast(n ? `${toFa(n)} عملیات از سر گرفته شد.` : "مورد متوقف‌شده‌ای برای از سر گیری انتخاب نشده است.", n ? "success" : "info");
      });
      document.getElementById("bulkRetryBtn").addEventListener("click", () => {
        let n = 0;
        state.selected.forEach((id) => { if (retryJob(id, true)) n++; });
        state.selected.clear();
        render();
        showToast(n ? `راه‌اندازی مجدد ${toFa(n)} عملیات آغاز شد.` : "مورد دارای خطایی برای راه‌اندازی مجدد انتخاب نشده است.", n ? "info" : "info");
      });

      const drawer = document.getElementById("jobDrawer");
      let drawerReturnFocus = null;
      function openDrawer(id) {
        const j = jobs.find((x) => x.id === id);
        if (!j) return;
        const opening = !drawer.classList.contains("is-open");
        if (opening) drawerReturnFocus = document.activeElement;
        state.drawerId = id;
        document.getElementById("dTaskName").textContent = j.task_name;
        document.getElementById("dStatusWrap").innerHTML = renderStatusPill(j.status, { withProgress: false, popping: state.poppingDone.has(j.id) });
        document.getElementById("dUuid").textContent = j.id;
        document.getElementById("dAttempts").textContent = `${toFa(j.attempts)} / ${toFa(j.max_attempts)}`;
        document.getElementById("dRunAt").textContent = j.run_at;
        document.getElementById("dLockedAt").textContent = j.locked_at;
        document.getElementById("dCreatedAt").textContent = j.created_at;
        document.getElementById("dUpdatedAt").textContent = j.updated_at;
        document.getElementById("dPayload").textContent = JSON.stringify(j.payload, null, 2);

        const errSec = document.getElementById("dErrorSection");
        if (j.last_error) {
          errSec.style.display = "flex";
          document.getElementById("dError").textContent = j.last_error;
        } else {
          errSec.style.display = "none";
        }

        const foot = document.getElementById("dFooterActions");
        let primary = "";
        if (j.status === "pending" || j.status === "processing") {
          primary = `<button type="button" class="btn btn--warning-soft btn--sm" id="dPauseBtn">متوقف کردن</button>`;
        } else if (j.status === "paused") {
          primary = `<button type="button" class="btn btn--success-soft btn--sm" id="dResumeBtn">از سر گیری</button>`;
        } else if (j.status === "failed") {
          primary = `<button type="button" class="btn btn--primary btn--sm" id="dRetryBtn">راه‌اندازی مجدد</button>`;
        }
        foot.innerHTML = `<button type="button" class="btn btn--secondary btn--sm" data-close-drawer>بستن</button>${primary}`;
        foot.querySelector("[data-close-drawer]").addEventListener("click", closeDrawer);
        const pb = document.getElementById("dPauseBtn");
        const rb = document.getElementById("dResumeBtn");
        const tb = document.getElementById("dRetryBtn");
        if (pb) pb.addEventListener("click", () => pauseJob(j.id));
        if (rb) rb.addEventListener("click", () => resumeJob(j.id));
        if (tb) tb.addEventListener("click", () => retryJob(j.id));

        drawer.classList.add("is-open");
        drawer.setAttribute("aria-hidden", "false");
        if (opening) drawer.querySelector("button[data-close-drawer]").focus();
      }
      function closeDrawer() {
        drawer.classList.remove("is-open");
        if (drawerReturnFocus?.isConnected) drawerReturnFocus.focus();
        drawerReturnFocus = null;
        drawer.setAttribute("aria-hidden", "true");
        state.drawerId = null;
      }
      drawer.querySelectorAll("[data-close-drawer]").forEach((el) => el.addEventListener("click", closeDrawer));
      document.addEventListener("keydown", (e) => {
        if (e.key === "Tab" && drawer.classList.contains("is-open")) {
          const controls = [...drawer.querySelectorAll(".drawer__panel button:not([disabled]), .drawer__panel a[href], .drawer__panel input:not([disabled])")].filter(el => el.getClientRects().length);
          if (controls.length && ((e.shiftKey && document.activeElement === controls[0]) ||
              (!e.shiftKey && document.activeElement === controls[controls.length - 1]))) {
            e.preventDefault();
            controls[e.shiftKey ? controls.length - 1 : 0].focus();
          }
        }
        if (e.key === "Escape") {
          document.querySelectorAll(".cselect.is-open").forEach((s) => s.classList.remove("is-open"));
          if (drawer.classList.contains("is-open")) closeDrawer();
        }
      });

      function bindCopy(btnId, getText, defaultLabel) {
        const btn = document.getElementById(btnId);
        btn.addEventListener("click", () => {
          const text = getText();
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).catch(() => {});
          }
          btn.classList.add("is-copied");
          btn.textContent = "کپی شد ✓";
          setTimeout(() => {
            btn.classList.remove("is-copied");
            btn.textContent = defaultLabel;
          }, 1400);
        });
      }
      bindCopy("copyUuidBtn", () => document.getElementById("dUuid").textContent, "کپی");
      bindCopy("copyPayloadBtn", () => document.getElementById("dPayload").textContent, "کپی JSON");
      bindCopy("copyErrorBtn", () => document.getElementById("dError").textContent, "کپی خطا");

      document.getElementById("jobSearch").addEventListener("input", (e) => {
        state.search = e.target.value;
        state.page = 1;
        render();
      });

      const toggleFiltersBtn = document.getElementById("toggleFiltersBtn");
      const filtersCollapse = document.getElementById("filtersCollapse");
      toggleFiltersBtn.addEventListener("click", () => {
        const open = filtersCollapse.classList.toggle("is-open");
        toggleFiltersBtn.setAttribute("aria-expanded", String(open));
      });

      document.querySelectorAll(".cselect").forEach((sel) => {
        const trigger = sel.querySelector(".cselect__trigger");
        const valueEl = sel.querySelector(".cselect__value");
        const key = sel.dataset.filter;
        trigger.addEventListener("click", (e) => {
          e.stopPropagation();
          const wasOpen = sel.classList.contains("is-open");
          document.querySelectorAll(".cselect.is-open").forEach((o) => o.classList.remove("is-open"));
          if (!wasOpen) sel.classList.add("is-open");
        });
        sel.querySelectorAll(".cselect__option").forEach((opt) => {
          opt.addEventListener("click", () => {
            sel.querySelectorAll(".cselect__option").forEach((o) => o.classList.remove("is-selected"));
            opt.classList.add("is-selected");
            valueEl.textContent = opt.textContent;
            sel.classList.remove("is-open");
            if (key) {
              state[key] = opt.dataset.value;
              state.page = 1;
              render();
            }
          });
        });
      });
      document.addEventListener("click", () => {
        document.querySelectorAll(".cselect.is-open").forEach((o) => o.classList.remove("is-open"));
      });

      document.querySelectorAll("[data-bool]").forEach((cb) => {
        cb.addEventListener("change", () => {
          state[cb.dataset.bool] = cb.checked;
          state.page = 1;
          render();
        });
      });

      document.getElementById("resetFiltersBtn").addEventListener("click", () => {
        state.status = "all";
        state.task = "all";
        state.range = "all";
        state.sort = "newest";
        state.hasError = false;
        state.onlyPaused = false;
        state.onlyActive = false;
        state.page = 1;
        document.querySelectorAll(".cselect").forEach((sel) => {
          const first = sel.querySelector(".cselect__option");
          sel.querySelectorAll(".cselect__option").forEach((o) => o.classList.remove("is-selected"));
          if (first) {
            first.classList.add("is-selected");
            sel.querySelector(".cselect__value").textContent = first.textContent;
          }
        });
        document.querySelectorAll("[data-bool]").forEach((cb) => { cb.checked = false; });
        render();
        showToast("فیلترها پاک شدند.", "info");
      });

      const liveBtn = document.getElementById("liveToggleBtn");
      const liveLabel = document.getElementById("liveLabel");
      liveBtn.addEventListener("click", () => {
        state.live = !state.live;
        liveBtn.classList.toggle("is-live", state.live);
        liveBtn.setAttribute("aria-pressed", String(state.live));
        liveLabel.textContent = state.live ? "پایش زنده" : "پایش متوقف";
        showToast(state.live ? "پایش زنده وضعیت صف‌ها فعال شد." : "پایش زنده متوقف شد.", state.live ? "success" : "warning");
      });

      const refreshBtn = document.getElementById("refreshBtn");
      refreshBtn.addEventListener("click", () => {
        refreshBtn.classList.add("is-spinning");
        setTimeout(() => {
          refreshBtn.classList.remove("is-spinning");
          render();
          showToast("لیست صف‌ها به‌روزرسانی شد.", "info");
        }, 620);
      });

      render();
    })();
  

}
