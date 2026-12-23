/* Gallery UI. Image previews stay in the browser until an explicit upload. */
window.OwletGallery = (() => {
    const defaults = {optimize:true, generate_sizes:true, output_format:"webp", quality:80,
        max_width:2560, sizes:[]};
    const mime = {webp:"image/webp", jpeg:"image/jpeg", png:"image/png"};
    const sampleSizes = [{slug:"thumb", width:320, height:0}, {slug:"medium", width:768, height:0}];
    const icon = path => '<svg class="gallery-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">' + path + '</svg>';
    const uploadIcon = icon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><path d="M12 3v12"/>');
    function sampleImage() {
        const canvas = document.createElement("canvas");
        canvas.width = 1200; canvas.height = 800;
        const ctx = canvas.getContext("2d");
        const sky = ctx.createLinearGradient(0, 0, 0, 800);
        sky.addColorStop(0, "#396894"); sky.addColorStop(1, "#e5bd9e");
        ctx.fillStyle = sky; ctx.fillRect(0, 0, 1200, 800);
        ctx.fillStyle = "#f4d8a4"; ctx.beginPath(); ctx.arc(900, 200, 74, 0, Math.PI * 2); ctx.fill();
        for (const [color, points] of [
            ["#567b88", [[0,570],[220,300],[430,480],[680,270],[960,520],[1200,330],[1200,800],[0,800]]],
            ["#294f61", [[0,650],[280,460],[500,610],[800,390],[1030,580],[1200,470],[1200,800],[0,800]]]
        ]) {
            ctx.fillStyle = color; ctx.beginPath();
            points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
            ctx.closePath(); ctx.fill();
        }
        return canvas;
    }
    function dialog(root, title) {
        const dlg = document.createElement("dialog");
        dlg.className = "gallery-dialog";
        dlg.setAttribute("aria-label", title);
        dlg.innerHTML = '<header><h2></h2><button type="button" class="btn btn--secondary" data-close>✕</button></header><div class="gallery-dialog__body"></div>';
        dlg.querySelector("h2").textContent = title;
        dlg.querySelector("[data-close]").setAttribute("aria-label", "بستن");
        dlg.querySelector("[data-close]").onclick = () => dlg.close();
        // Keep the closed dialog in the top layer until its shared exit transition ends.
        dlg.addEventListener("close", () => setTimeout(() => dlg.remove(), 260), {once:true});
        root.append(dlg);
        dlg.showModal();
        return [dlg, dlg.querySelector(".gallery-dialog__body")];
    }
    function settingsDialog(root, config, api, onSave, inline = false) {
        let dlg, body;
        if (inline) {
            dlg = document.createElement("section");
            body = document.createElement("div");
            body.className = "gallery-settings-inline";
            dlg.append(body); root.replaceChildren(dlg);
            dlg.close = () => { dlg.dispatchEvent(new Event("close")); dlg.remove(); };
        } else [dlg, body] = dialog(root, "تنظیمات بهینه‌سازی تصویر");
        body.innerHTML =
            '<div class="gallery-settings-grid"><form class="gallery-settings-form">' +
            '<section class="gallery-opt-card"><h3>تنظیمات خروجی و فشرده‌سازی</h3>' +
            '<label><input type="checkbox" name="optimize"> بهینه‌سازی پیش‌فرض</label>' +
            '<div class="gallery-field"><span>فرمت خروجی</span><div class="gallery-format-group" role="group" aria-label="فرمت خروجی">' +
            '<input type="hidden" name="output_format">' +
            ["webp","jpeg","png"].map(f => '<button type="button" data-fmt="' + f + '" aria-pressed="false">' + f.toUpperCase().replace("WEBP","WebP") + '</button>').join("") +
            '</div></div><label><span class="gallery-range-head">کیفیت فشرده‌سازی <output></output></span>' +
            '<input name="quality" type="range" min="1" max="100"></label>' +
            '<label>حداکثر عرض تصویر (پیکسل)<input class="input" name="max_width" type="number" min="64" max="8192" required></label></section>' +
            '<section class="gallery-opt-card"><div class="gallery-card-head"><h3>سایزهای خودکار</h3>' +
            '<button type="button" class="btn btn--secondary" data-add-size>+ افزودن سایز</button></div>' +
            '<label><input type="checkbox" name="generate_sizes"> ساخت سایزهای مختلف</label>' +
            '<div class="gallery-size-head"><span>اسلاگ (Slug)</span><span>عرض (px)</span><span>ارتفاع (px)</span><span></span></div>' +
            '<div class="gallery-sizes"></div><p class="gallery-error" role="alert"></p>' +
            '<button class="btn btn--primary" type="submit">ذخیره تنظیمات</button></section></form>' +
            '<section class="gallery-live gallery-opt-card"><div class="gallery-card-head"><h3>پیش‌نمایش زنده خروجی</h3>' +
            '<label class="btn btn--secondary gallery-sample-picker">تغییر تصویر نمونه<input type="file" accept="image/jpeg,image/png,image/webp"></label></div>' +
            '<div class="gallery-preview-stage"><canvas aria-label="پیش‌نمایش خروجی"></canvas></div>' +
            '<div class="gallery-preview-stats" aria-live="polite"><div><span>ابعاد خروجی</span><strong data-dims>—</strong></div>' +
            '<div><span>حجم تخمینی</span><strong data-bytes>—</strong></div><div><span>صرفه‌جویی</span><strong data-saving>—</strong></div></div>' +
            '<div class="gallery-preview-path">مسیر نمونه ذخیره‌سازی <code></code></div></section></div>';
        const form = body.querySelector("form"), fields = form.elements;
        fields.optimize.checked = config.optimize;
        fields.generate_sizes.checked = config.generate_sizes;
        fields.output_format.value = config.output_format;
        fields.quality.value = config.quality;
        fields.max_width.value = config.max_width;
        const formatButtons = [...form.querySelectorAll("[data-fmt]")];
        function setFormat(value) {
            fields.output_format.value = value;
            formatButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.fmt === value)));
        }
        setFormat(config.output_format);
        formatButtons.forEach(button => button.onclick = () => { setFormat(button.dataset.fmt); preview(); });
        const sizes = form.querySelector(".gallery-sizes");
        function addSize(size) {
            const row = document.createElement("div");
            row.className = "gallery-size-row";
            row.innerHTML = '<input class="input" data-slug placeholder="slug" required pattern="[a-z0-9][a-z0-9-]{0,31}">' +
                '<input class="input" data-width type="number" min="1" max="8192" required placeholder="عرض">' +
                '<input class="input" data-height type="number" min="0" max="8192" required placeholder="ارتفاع">' +
                '<button type="button" class="btn btn--secondary" aria-label="حذف سایز">' +
                icon('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6m4-6v6"/>') + '</button>';
            row.querySelector("[data-slug]").setAttribute("aria-label", "اسلاگ");
            row.querySelector("[data-width]").setAttribute("aria-label", "عرض");
            row.querySelector("[data-height]").setAttribute("aria-label", "ارتفاع");
            row.querySelector("[data-slug]").value = size.slug;
            row.querySelector("[data-width]").value = size.width;
            row.querySelector("[data-height]").value = size.height;
            row.querySelector("button").onclick = () => { row.remove(); preview(); };
            sizes.append(row);
        }
        config.sizes.forEach(addSize);
        form.querySelector("[data-add-size]").onclick = () => {
            if (sizes.children.length < 12) { addSize({slug:"", width:640, height:0}); preview(); }
        };
        let source = sampleImage(), sourceBytes = 0, generation = 0, timer;
        const initialSource = source;
        initialSource.toBlob(blob => { if (source === initialSource) { sourceBytes = blob?.size || 0; preview(); } }, "image/png");
        const canvas = body.querySelector("canvas");
        const error = form.querySelector(".gallery-error");
        function options() {
            return {optimize:fields.optimize.checked, generate_sizes:fields.generate_sizes.checked,
                output_format:fields.output_format.value, quality:Number(fields.quality.value),
                max_width:Number(fields.max_width.value),
                sizes:[...sizes.children].map(row => ({slug:row.querySelector("[data-slug]").value,
                    width:Number(row.querySelector("[data-width]").value), height:Number(row.querySelector("[data-height]").value)}))};
        }
        function preview() {
            const token = ++generation;
            clearTimeout(timer);
            form.querySelector("output").textContent = new Intl.NumberFormat("fa-IR").format(fields.quality.value) + "٪";
            timer = setTimeout(() => {
                if (!dlg.isConnected) return;
                const opt = options(), limit = opt.optimize ? Math.max(1, opt.max_width) : source.width;
                const ratio = Math.min(1, limit / source.width);
                const width = Math.max(1, Math.round(source.width * ratio)), height = Math.max(1, Math.round(source.height * ratio));
                const output = document.createElement("canvas");
                output.width = width; output.height = height;
                output.getContext("2d").drawImage(source, 0, 0, width, height);
                canvas.width = width; canvas.height = height;
                canvas.getContext("2d").drawImage(output, 0, 0);
                body.querySelector("[data-dims]").textContent = width + " × " + height;
                const now = new Date();
                const slug = opt.generate_sizes && opt.sizes[0]?.slug ? opt.sizes[0].slug : "original";
                body.querySelector(".gallery-preview-path code").textContent =
                    now.getFullYear() + "/" + String(now.getMonth()+1).padStart(2,"0") +
                    "/uuid-" + slug + "." + (opt.optimize ? opt.output_format : "webp");
                const format = opt.optimize ? mime[opt.output_format] : "image/png";
                output.toBlob(async blob => {
                    if (token !== generation || !blob) return;
                    body.querySelector("[data-bytes]").textContent = Math.ceil(blob.size / 1024) + " KB";
                    const baseline = sourceBytes;
                    body.querySelector("[data-saving]").textContent = baseline ? 
                        new Intl.NumberFormat("fa-IR").format(Math.round((1 - blob.size / baseline) * 100)) + "٪" : "—";
                    try {
                        const encoded = await createImageBitmap(blob);
                        if (token === generation) canvas.getContext("2d").drawImage(encoded, 0, 0);
                        encoded.close();
                    } catch (_) { /* Keep the uncompressed preview if decoding is unavailable. */ }
                }, format, opt.quality / 100);
            }, 120);
        }
        body.querySelector('.gallery-live input[type="file"]').onchange = async event => {
            const file = event.target.files[0];
            if (!file) return;
            if (file.size > 20 * 1024 * 1024) { error.textContent = "تصویر بیش از ۲۰ مگابایت است."; return; }
            try {
                const next = await createImageBitmap(file);
                if (next.width * next.height > 40000000) { next.close(); throw new Error(); }
                source.close?.(); source = next; sourceBytes = file.size; error.textContent = ""; preview();
            } catch (_) { error.textContent = "تصویر آزمایشی معتبر نیست."; }
        };
        form.addEventListener("input", preview);
        dlg.addEventListener("close", () => { clearTimeout(timer); source.close?.(); });
        form.onsubmit = async event => {
            event.preventDefault();
            try { const saved = await api("media/settings/", "POST", options()); onSave(saved); dlg.close(); }
            catch (err) { error.textContent = err.message; }
        };
        preview();
    }
    async function mount(app, {api, csrf, esc, fa, pagerMarkup}) {
        app.innerHTML = '<section class="gallery-page">' +
            '<div class="gallery-tabs" role="tablist" aria-label="بخش‌های گالری">' +
            '<button type="button" role="tab" data-tab="library" aria-selected="true">' + icon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>') + ' کتابخانه رسانه</button>' +
            '<button type="button" role="tab" data-tab="upload" aria-selected="false">' + uploadIcon + ' آپلود تصاویر <span data-queue-count hidden></span></button>' +
            '<button type="button" role="tab" data-tab="settings" aria-selected="false">' + icon('<path d="M4 3v7m0 4v7M12 3v5m0 4v9M20 3v11m0 4v3M1 12h6m2-2h6m2 6h6"/>') + ' تنظیمات بهینه‌سازی</button></div>' +
            '<section data-panel="library" class="gallery-library"><div class="gallery-toolbar">' +
            '<label class="gallery-search">' + icon('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>') + '<input class="input" type="search" placeholder="جستجو.." aria-label="جستجوی رسانه"></label>' +
            '<div class="gallery-select"><select data-format aria-label="فرمت تصویر"><option value="">همه فرمت‌ها</option><option value="webp">WebP</option><option value="jpeg">JPEG</option><option value="png">PNG</option></select></div></div>' +
            '<div class="pager gallery-pager-top"></div><div class="gallery-grid"></div><div class="pager gallery-pager"></div></section>' +
            '<section data-panel="upload" class="gallery-upload" hidden><div class="gallery-upload-pad">' +
            '<div class="gallery-dropzone"><label class="gallery-dropzone__prompt">' +
            '<span class="gallery-dropzone__icon">' + uploadIcon + '</span>' +
            '<strong>تصاویر را اینجا رها کنید یا برای انتخاب کلیک کنید</strong><small>حداکثر 20 مگابایت</small>' +
            '<input type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="انتخاب تصویر"></label></div>' +
            '<div class="gallery-upload-options"><div class="gallery-toggle-row"><label><input type="checkbox" data-optimize> <span data-opt-label>بهینه‌سازی</span></label>' +
            '<label><input type="checkbox" data-sizes> <span data-size-label>ساخت سایزها</span></label></div>' +
            '</div><div class="gallery-upload-list" aria-live="polite"></div></div></section>' +
            '<section data-panel="settings" hidden></section><p class="gallery-error" role="alert"></p></section>';
        const root = app.querySelector(".gallery-page");
        const find = selector => root.querySelector(selector);
        const error = find(".gallery-error");
        const zone = find(".gallery-dropzone"), fileInput = zone.querySelector("input");
        const queue = find(".gallery-upload-list"), grid = find(".gallery-grid");
        const search = find(".gallery-search input"), pager = find(".gallery-pager"), topPager = find(".gallery-pager-top");
        const format = find("[data-format]");
        const select = format.parentElement;
        const trigger = document.createElement("button");
        trigger.type = "button"; trigger.className = "gallery-select__trigger";
        trigger.setAttribute("role", "combobox"); trigger.setAttribute("aria-label", "فرمت تصویر");
        trigger.setAttribute("aria-expanded", "false");
        const list = document.createElement("div");
        list.className = "gallery-select__menu"; list.id = "galleryFormatOptions";
        list.setAttribute("role", "listbox"); list.hidden = true;
        trigger.setAttribute("aria-controls", list.id);
        const value = document.createElement("span");
        trigger.append(value);
        trigger.insertAdjacentHTML("beforeend", icon('<polyline points="6 9 12 15 18 9"/>'));
        const choices = [...format.options].map((option, index) => {
            const item = document.createElement("div");
            item.id = "galleryFormatOption" + index; item.setAttribute("role", "option");
            item.textContent = option.textContent; list.append(item);
            return item;
        });
        format.hidden = true; select.append(trigger, list);
        let active = 0;
        function highlight(index) {
            active = Math.max(0, Math.min(choices.length - 1, index));
            choices.forEach((item, i) => item.classList.toggle("is-focused", i === active));
            trigger.setAttribute("aria-activedescendant", choices[active].id);
        }
        function closeSelect() {
            list.hidden = true; trigger.setAttribute("aria-expanded", "false");
            trigger.removeAttribute("aria-activedescendant");
        }
        function openSelect() {
            list.hidden = false; trigger.setAttribute("aria-expanded", "true");
            highlight(format.selectedIndex);
        }
        function syncSelect() {
            value.textContent = format.selectedOptions[0].textContent;
            choices.forEach((item, i) => item.setAttribute("aria-selected", String(i === format.selectedIndex)));
        }
        function choose(index) {
            format.selectedIndex = index; syncSelect(); closeSelect();
            format.dispatchEvent(new Event("change")); trigger.focus();
        }
        choices.forEach((item, i) => { item.onpointerdown = event => event.preventDefault(); item.onclick = () => choose(i); });
        trigger.onclick = () => list.hidden ? openSelect() : closeSelect();
        trigger.onkeydown = event => {
            if (["ArrowDown","ArrowUp","Home","End","Enter"," ","Escape"].includes(event.key)) {
                if (event.key === "Escape") { if (!list.hidden) { event.preventDefault(); closeSelect(); } return; }
                event.preventDefault();
                if (list.hidden) { openSelect(); return; }
                if (event.key === "Enter" || event.key === " ") choose(active);
                else if (event.key === "Home") highlight(0);
                else if (event.key === "End") highlight(choices.length - 1);
                else highlight(active + (event.key === "ArrowDown" ? 1 : -1));
            } else if (event.key === "Tab") closeSelect();
        };
        select.addEventListener("focusout", event => { if (!select.contains(event.relatedTarget)) closeSelect(); });
        root.addEventListener("pointerdown", event => { if (!select.contains(event.target)) closeSelect(); });
        syncSelect();
        const optimize = find("[data-optimize]"), sizes = find("[data-sizes]");
        let config = {...defaults, sizes:sampleSizes}, page = 1, revision = 0, searchTimer, count = 0;
        try {
            config = await api("media/settings/");
        } catch (_) { find('[data-tab="settings"]').hidden = true; }
        if (!root.isConnected) return;
        optimize.checked = config.optimize;
        sizes.checked = config.generate_sizes;
        function updateUploadLabels() {
            find("[data-opt-label]").textContent = "بهینه‌سازی خودکار (" + (config.output_format === "webp" ? "WebP" : config.output_format.toUpperCase()) + "، کیفیت " + fa(config.quality) + "٪)";
            find("[data-size-label]").textContent = "ساخت سایزهای مختلف (" + fa(config.sizes.length) + " سایز)";
        }
        updateUploadLabels();
        let settingsMounted = false;
        function switchTab(name) {
            root.querySelectorAll("[data-panel]").forEach(panel => { panel.hidden = panel.dataset.panel !== name; });
            root.querySelectorAll("[data-tab]").forEach(tab => tab.setAttribute("aria-selected", String(tab.dataset.tab === name)));
            if (name === "settings" && !settingsMounted) {
                settingsMounted = true;
                settingsDialog(find('[data-panel="settings"]'), config, api, saved => {
                    config = saved; optimize.checked = saved.optimize; sizes.checked = saved.generate_sizes;
                    updateUploadLabels();
                    settingsMounted = false; switchTab("library");
                }, true);
            }
        }
        root.querySelectorAll("[data-tab]").forEach(tab => { tab.onclick = () => switchTab(tab.dataset.tab); });
        async function load() {
            const token = ++revision;
            try {
                const data = await api("media/?page=" + page + "&search=" + encodeURIComponent(search.value.trim()) + "&format=" + format.value);
                if (!root.isConnected || token !== revision) return;
                document.querySelector("#galleryHeaderCount").textContent = fa(data.total_media);
                grid.replaceChildren();
                for (const media of data.items) {
                    const card = document.createElement("button");
                    card.type = "button"; card.className = "gallery-tile";
                    const img = document.createElement("img");
                    img.width = media.width; img.height = media.height;
                    img.src = media.thumbnail_url; img.alt = media.alt || ""; img.loading = "lazy";
                    const overlay = document.createElement("span");
                    overlay.className = "gallery-tile__overlay";
                    const label = document.createElement("strong");
                    label.textContent = media.alt || "بدون متن جایگزین";
                    const meta = document.createElement("small");
                    meta.textContent = media.width + " × " + media.height + " · " + Math.ceil(media.size / 1024) + " KB";
                    overlay.append(label, meta);
                    const fmt = document.createElement("span");
                    fmt.className = "gallery-tile__format";
                    fmt.textContent = media.storage_key.split(".").pop().toUpperCase();
                    card.append(img, fmt, overlay);
                    if (!media.alt) {
                        const warning = document.createElement("span");
                        warning.className = "gallery-tile__warning"; warning.textContent = "بدون Alt"; card.append(warning);
                    }
                    card.onclick = () => {
                        const [dlg, body] = dialog(root, "جزئیات تصویر");
                        body.innerHTML = '<div class="gallery-detail-content"><img><form><label>متن جایگزین (alt)' +
                            '<textarea class="input" maxlength="500" name="alt"></textarea></label>' +
                            '<p class="gallery-error" role="alert"></p><button class="btn btn--primary">ذخیره</button>' +
                            (data.can_delete ? '<button type="button" class="btn btn--danger" data-delete>حذف تصویر</button>' : '') + '</form></div>';
                        body.querySelector("img").src = media.url;
                        body.querySelector("img").alt = media.alt || "";
                        const form = body.querySelector("form");
                        form.elements.alt.value = media.alt;
                        const deleteButton = form.querySelector("[data-delete]");
                        if (deleteButton) deleteButton.onclick = () => {
                            const [confirm, content] = dialog(root, "حذف دائمی تصویر");
                            content.innerHTML = '<p>تصویر و تمام سایزهای آن برای همیشه حذف می‌شوند. ادامه می‌دهید؟</p>' +
                                '<p class="gallery-error" role="alert"></p><div class="gallery-confirm-actions">' +
                                '<button type="button" class="btn btn--secondary" data-cancel>انصراف</button>' +
                                '<button type="button" class="btn btn--danger" data-confirm>حذف دائمی</button></div>';
                            content.querySelector("[data-cancel]").onclick = () => confirm.close();
                            content.querySelector("[data-confirm]").onclick = async event => {
                                const button = event.currentTarget;
                                button.disabled = true;
                                try {
                                    const result = await api("media/" + media.id + "/", "DELETE");
                                    confirm.close(); dlg.close();
                                    page = Math.min(page, Math.max(1, Math.ceil((data.total - 1) / data.page_size)));
                                    await load();
                                    if (result.cleanup_pending && root.isConnected)
                                        error.textContent = "رکورد حذف شد. پاک‌سازی فایل‌ها در انتظار تلاش مجدد است.";
                                } catch (err) {
                                    content.querySelector(".gallery-error").textContent = err.message;
                                    button.disabled = false;
                                }
                            };
                            content.querySelector("[data-cancel]").focus();
                        };
                        form.onsubmit = async event => {
                            event.preventDefault();
                            try { await api("media/" + media.id + "/", "POST", {alt:form.elements.alt.value}); dlg.close(); load(); }
                            catch (err) { body.querySelector(".gallery-error").textContent = err.message; }
                        };
                    };
                    const tile = document.createElement("article");
                    tile.className = "gallery-tile-wrap";
                    tile.append(card);
                    const actions = document.createElement("div");
                    actions.className = "gallery-tile__actions";
                    const edit = document.createElement("button");
                    edit.type = "button"; edit.textContent = "ویرایش";
                    edit.onclick = () => card.click();
                    actions.append(edit);
                    if (data.can_delete) {
                        const remove = document.createElement("button");
                        remove.type = "button"; remove.textContent = "حذف"; remove.className = "is-danger";
                        remove.onclick = () => { card.click(); root.querySelector("dialog[open] [data-delete]")?.click(); };
                        actions.append(remove);
                    }
                    tile.append(actions); grid.append(tile);
                }
                if (!data.items.length) grid.innerHTML = '<div class="gallery-empty"><strong>تصویری با این مشخصات پیدا نشد</strong><span>عبارت جستجو را تغییر دهید یا تصویر جدیدی آپلود کنید.</span></div>';
                pager.innerHTML = pagerMarkup(page, data.total, data.page_size, "تصویر");
                if (!data.total) pager.querySelector(".pager__pill-info").textContent = fa(0) + " صفحه";
                topPager.innerHTML = pager.innerHTML;
            } catch (err) { if (root.isConnected && token === revision) error.textContent = err.message; }
        }
        function navigatePage(event) {
            const pager = event.currentTarget;
            const button = event.target.closest("[data-go], [data-jump-btn]");
            if (!button || button.disabled) return;
            const next = Number(button.dataset.go || pager.querySelector(".pager__jump-input")?.value);
            if (Number.isInteger(next) && next >= 1) { page = next; load(); }
        }
        pager.onclick = topPager.onclick = navigatePage;
        format.onchange = () => { page = 1; load(); };
        search.oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { page = 1; load(); }, 300); };
        let uploads = Promise.resolve();
        function addFiles(files) {
            error.textContent = "";
            for (const file of files) {
                if (!Object.values(mime).includes(file.type) || file.size > 20 * 1024 * 1024) {
                    error.textContent = "فقط تصاویر JPEG، PNG و WebP تا ۲۰ مگابایت پذیرفته می‌شوند.";
                    continue;
                }
                const row = document.createElement("div");
                row.className = "gallery-upload-entry";
                row.dataset.state = "pending";
                row.innerHTML = '<img alt=""><span></span><small role="status">در صف</small>' +
                    '<button type="button" class="btn btn--secondary" data-retry hidden>تلاش مجدد</button>' +
                    '<button type="button" class="btn btn--secondary" data-remove hidden>بستن</button>';
                row.querySelector("span").textContent = "تصویر " + fa(++count);
                const img = row.querySelector("img"), url = URL.createObjectURL(file);
                img.onload = img.onerror = () => URL.revokeObjectURL(url);
                img.src = url;
                row.querySelector("[data-remove]").onclick = () => { row.remove(); updateQueue(); };
                const settings = {optimize:optimize.checked, sizes:sizes.checked};
                const upload = async () => {
                    if (!root.isConnected) return;
                    const retry = row.querySelector("[data-retry]"), status = row.querySelector("small");
                    retry.hidden = true; row.dataset.state = "uploading"; status.textContent = "در حال آپلود…";
                    const data = new FormData();
                    data.append("file", file);
                    data.append("optimize", String(settings.optimize));
                    data.append("generate_sizes", String(settings.sizes));
                    try {
                        const response = await fetch("/panel/api/media/", {method:"POST", credentials:"same-origin",
                            headers:{"X-CSRFToken":csrf()}, body:data});
                        const result = await response.json();
                        if (!response.ok) throw new Error(result.error || "آپلود انجام نشد.");
                        row.dataset.state = "done"; status.textContent = "آپلود شد";
                        updateQueue(); page = 1; await load();
                        setTimeout(() => { row.remove(); updateQueue(); }, 4000);
                    } catch (err) {
                        row.dataset.state = "error"; status.textContent = err.message; updateQueue();
                        retry.hidden = false; row.querySelector("[data-remove]").hidden = false;
                    }
                };
                row.querySelector("[data-retry]").onclick = () => {
                    row.querySelector("[data-remove]").hidden = true;
                    row.querySelector("[data-retry]").hidden = true;
                    uploads = uploads.then(upload);
                };
                queue.append(row);
                updateQueue();
                uploads = uploads.then(upload);
            }
        }
        function updateQueue() {
            const count = queue.querySelectorAll('[data-state="pending"], [data-state="uploading"]').length;
            const badge = find("[data-queue-count]");
            badge.textContent = fa(count); badge.hidden = !count;
        }
        updateQueue();
        fileInput.onchange = () => { addFiles(fileInput.files); fileInput.value = ""; };
        const drag = new AbortController();
        const isFileDrag = event => Array.from(event.dataTransfer?.types || []).includes("Files");
        const clearDrag = () => root.classList.remove("is-file-drag");
        let dragDepth = 0;
        const listen = (type, handler) => window.addEventListener(type, handler, {signal:drag.signal});
        listen("dragenter", event => {
            if (!isFileDrag(event)) return;
            event.preventDefault(); dragDepth++; root.classList.add("is-file-drag");
        });
        listen("dragover", event => {
            if (!isFileDrag(event)) return;
            event.preventDefault(); event.dataTransfer.dropEffect = "copy";
            root.classList.add("is-file-drag");
        });
        listen("dragleave", event => {
            if (!root.classList.contains("is-file-drag")) return;
            dragDepth = Math.max(0, dragDepth - 1);
            if (!dragDepth || (!event.relatedTarget && (event.clientX <= 0 || event.clientY <= 0 ||
                event.clientX >= window.innerWidth || event.clientY >= window.innerHeight))) clearDrag();
        });
        listen("drop", event => {
            if (!isFileDrag(event)) return;
            event.preventDefault(); dragDepth = 0; clearDrag();
            switchTab("upload"); addFiles(event.dataTransfer.files);
        });
        listen("dragend", () => { dragDepth = 0; clearDrag(); });
        listen("blur", () => { dragDepth = 0; clearDrag(); });
        const cleanup = new MutationObserver(() => {
            if (!root.isConnected) { drag.abort(); cleanup.disconnect(); }
        });
        cleanup.observe(app, {childList:true});
        await load();
    }
    return {mount};
})();
