/* Gallery UI. Image previews stay in the browser until an explicit upload. */
window.OwletGallery = (() => {
    // Enable local-only preview mode when testing the upload animation.
    const previewUploadsOnly = false;
    const brokenSprite = document.currentScript.dataset.brokenSprite;
    const defaults = {optimize:true, generate_sizes:true, output_format:"webp", quality:80,
        max_width:1024, sizes:[]};
    const mime = {webp:"image/webp", jpeg:"image/jpeg", png:"image/png"};
    const sampleSizes = [{slug:"thumb", width:320, height:0}, {slug:"medium", width:768, height:0}];
    const icon = path => '<svg class="gallery-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">' + path + '</svg>';
    const spriteIcon = name => '<svg class="gallery-icon panel-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' + brokenSprite + '#' + name + '"></use></svg>';
    const actionSpriteIcon = name => '<svg class="gallery-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' + brokenSprite + '#' + name + '"></use></svg>';
    const showCancelLabel = button => {
        button.innerHTML = actionSpriteIcon("close-circle") + '<span>کنسل کن</span>';
    };
    const uploadIcon = icon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><path d="M12 3v12"/>');
    async function showProtectedImage(image, url) {
        try {
            const response = await fetch(url, {credentials:"same-origin"});
            if (!response.ok) throw new Error("Image unavailable");
            const blob = await response.blob();
            if (!image.isConnected) return;
            const objectUrl = URL.createObjectURL(blob);
            image.addEventListener("load", () => URL.revokeObjectURL(objectUrl), {once:true});
            image.addEventListener("error", () => URL.revokeObjectURL(objectUrl), {once:true});
            image.src = objectUrl;
        } catch { image.removeAttribute("src"); }
    }
    const imageObserver = new IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting) {
            imageObserver.unobserve(entry.target);
            showProtectedImage(entry.target, entry.target.dataset.contentUrl);
            delete entry.target.dataset.contentUrl;
        }
    }, {rootMargin:"200px"});
    // Small, cached canvases keep the preview inexpensive even for large uploads.
    const uploadPreview = window.PanelUploadPreview;
    let fileIconSymbol;
    function loadFileIconSymbol() {
        if (!fileIconSymbol) fileIconSymbol = fetch(brokenSprite).then(response => {
            if (!response.ok) throw new Error("File icon unavailable");
            return response.text();
        }).then(source => {
            const symbol = new DOMParser().parseFromString(source, "image/svg+xml").getElementById("file-smile");
            if (!symbol) throw new Error("File icon unavailable");
            return symbol;
        }).catch(error => { fileIconSymbol = null; throw error; });
        return fileIconSymbol;
    }
    async function prepareDocumentPreview(image, signal) {
        // Rasterize the same placeholder used by gallery tiles for the shared scan renderer.
        const placeholder = document.createElement("span");
        placeholder.className = "gallery-file-placeholder";
        image.parentElement.append(placeholder);
        const style = getComputedStyle(placeholder);
        const background = style.backgroundColor, foreground = style.color;
        placeholder.remove();
        const symbol = await loadFileIconSymbol();
        if (signal.aborted) return false;
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", symbol.getAttribute("viewBox") || "0 0 24 24");
        svg.setAttribute("width", "128"); svg.setAttribute("height", "128");
        svg.setAttribute("color", foreground);
        for (const child of symbol.childNodes) svg.append(document.importNode(child, true));
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], {type:"image/svg+xml"}));
        try {
            const iconImage = new Image();
            iconImage.src = url;
            await iconImage.decode();
            if (signal.aborted) return false;
            const thumbnail = document.createElement("canvas");
            thumbnail.width = thumbnail.height = 512;
            const ctx = thumbnail.getContext("2d");
            ctx.fillStyle = background; ctx.fillRect(0, 0, 512, 512);
            ctx.drawImage(iconImage, 192, 192, 128, 128);
            image.src = thumbnail.toDataURL("image/png");
            await image.decode();
            return !signal.aborted;
        } finally { URL.revokeObjectURL(url); }
    }
    // Avoid flattening animation or changing embedded color profiles in Canvas.
    async function canPrepareImage(file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const view = new DataView(bytes.buffer);
        const tag = offset => String.fromCharCode(...bytes.subarray(offset, offset + 4));
        if (bytes[0] === 255 && bytes[1] === 216) {
            for (let p = 2; p + 4 <= bytes.length && bytes[p] === 255;) {
                const marker = bytes[p + 1];
                if (marker === 0xda || marker === 0xd9) return true;
                if (marker === 0xe2) return false;
                const length = view.getUint16(p + 2);
                if (length < 2) return false;
                p += length + 2;
            }
            return false;
        }
        if (tag(0) === "\x89PNG") {
            for (let p = 8; p + 12 <= bytes.length;) {
                const type = tag(p + 4), length = view.getUint32(p);
                if (["acTL","iCCP","cICP","gAMA","cHRM"].includes(type)) return false;
                p += length + 12;
            }
            return true;
        }
        if (tag(0) === "RIFF" && tag(8) === "WEBP") {
            for (let p = 12; p + 8 <= bytes.length;) {
                const type = tag(p), length = view.getUint32(p + 4, true);
                if (["ANIM","ANMF","ICCP"].includes(type)) return false;
                p += 8 + length + (length & 1);
            }
            return true;
        }
        return false;
    }
    async function prepareImage(file, config, signal) {
        const format = config.output_format;
        if (!["webp","jpeg"].includes(format) || !await canPrepareImage(file)) return null;
        // Canvas JPEG has no alpha channel. Keep non-JPEG inputs on the server path.
        if (format === "jpeg" && !/\.jpe?g$/i.test(file.name)) return null;
        if (signal.aborted) return null;
        let bitmap, canvas;
        try {
            bitmap = await createImageBitmap(file);
            if (signal.aborted || bitmap.width * bitmap.height > 40000000) return null;
            const ratio = Math.min(1, 1024 / bitmap.width, 1024 / bitmap.height, config.max_width / bitmap.width);
            canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
            canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
            const ctx = canvas.getContext("2d");
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, mime[format], config.quality / 100));
            if (signal.aborted || !blob || blob.type !== mime[format]) return null;
            const options = {output_format:format, quality:config.quality, max_width:config.max_width};
            if (blob.size >= file.size || blob.size > 20 * 1024 * 1024) {
                // Preserve the existing encoding when a new one offers no benefit.
                if (file.type === mime[format] && canvas.width === bitmap.width && canvas.height === bitmap.height)
                    return {file, options};
                return null;
            }
            return {file:new File([blob], file.name.replace(/\.[^.]*$/, "") + (format === "jpeg" ? ".jpg" : ".webp"), {type:mime[format]}),
                options};
        } finally {
            bitmap?.close();
            if (canvas) canvas.width = canvas.height = 0;
        }
    }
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
    function dialog(root, title, drawer = false) {
        const dlg = document.createElement("dialog");
        dlg.className = drawer ? "panel-drawer media-drawer" : "gallery-dialog";
        dlg.setAttribute("aria-label", title);
        dlg.innerHTML = '<header><h2></h2><button type="button" class="modal-close" data-close>' + PanelModals.closeIcon + '</button></header><div class="gallery-dialog__body' + (drawer ? ' panel-drawer__body' : '') + '"></div>';
        dlg.querySelector("h2").textContent = title;
        dlg.querySelector("[data-close]").setAttribute("aria-label", "بستن");
        dlg.querySelector("[data-close]").dataset.shortcut = "dismiss";
        dlg.querySelector("[data-close]").onclick = () => dlg.close();
        // Keep the closed dialog in the top layer until its shared exit transition ends.
        dlg.addEventListener("close", () => setTimeout(() => dlg.remove(), drawer ? 330 : 260), {once:true});
        root.append(dlg);
        dlg.showModal();
        return [dlg, dlg.querySelector(".gallery-dialog__body")];
    }
    function mediaDetails(body, media, canDelete) {
        const isImage = media.kind === "image";
        body.innerHTML = '<div class="media-details">' +
            (isImage ? '<div class="media-details__visual"><img class="media-details__preview" draggable="false">' +
                '<div class="media-details__preview-actions"><button type="button" class="btn btn--secondary btn--icon" disabled aria-label="ویرایش تصویر در آینده">' +
                actionSpriteIcon('pen') + '</button>' +
                '<button type="button" class="btn btn--secondary btn--icon" data-fullscreen aria-label="نمایش تمام‌صفحه" title="نمایش تمام‌صفحه">' +
                actionSpriteIcon('maximize-square-2') + '</button></div></div>' :
                media.kind === "video" ? '<div class="media-details__video"><video controls playsinline preload="metadata"></video></div>' : '') +
            '<form>' + (isImage ? '<label>Alt عکس<input type="text" class="input" data-single-line maxlength="128" name="alt"></label>' : '') +
            '<label>توضیحات<textarea class="input" rows="5" maxlength="1500" name="description"></textarea></label>' +
            '<div class="media-details__facts"></div><h3>لینک های فایل</h3>' +
            '<div class="media-details__files"></div><p class="gallery-error" role="alert"></p>' +
            '<div class="media-details__actions"><button class="btn btn--primary">ذخیره</button>' +
            (canDelete ? '<button type="button" class="btn btn--danger" data-delete aria-label="حذف فایل">حذف دائمی</button>' : '') + '</div></form></div>';
        const video = body.querySelector("video");
        if (video) {
            const stage = video.closest(".media-details__video");
            video.addEventListener("loadedmetadata", () => {
                if (video.videoWidth && video.videoHeight)
                    stage.style.setProperty("--media-ratio", video.videoWidth + " / " + video.videoHeight);
            });
            video.src = media.url;
        }
        const preview = body.querySelector("img");
        if (preview) {
            preview.alt = media.alt || "";
            queueMicrotask(() => showProtectedImage(preview, media.url));
            body.querySelector("[data-fullscreen]").onclick = () => {
                const popup = window.open("", "_blank", "popup,width=" + screen.availWidth + ",height=" + screen.availHeight + ",left=0,top=0");
                if (!popup) { body.querySelector(".gallery-error").textContent = "مرورگر پنجره نمایش را مسدود کرد."; return; }
                popup.document.title = "نمایش تصویر";
                const image = popup.document.createElement("img");
                image.alt = media.alt || ""; image.draggable = false;
                popup.document.body.style.cssText = "margin:0;background:#101114;display:grid;place-items:center;height:100vh;overflow:hidden";
                image.style.cssText = "max-width:100%;max-height:100vh;object-fit:contain;user-select:none;-webkit-user-drag:none";
                image.oncontextmenu = event => event.preventDefault();
                popup.document.body.replaceChildren(image);
                showProtectedImage(image, media.url);
            };
        }
        const form = body.querySelector("form");
        if (form.elements.alt) form.elements.alt.value = media.alt || "";
        form.elements.description.value = media.description || "";
        const facts = body.querySelector(".media-details__facts");
        const date = media.created_at ? new Intl.DateTimeFormat("fa-IR", {dateStyle:"medium", timeStyle:"short"}).format(new Date(media.created_at)) : "—";
        const values = [["آیدی", media.id], ["فرمت فایل", (media.name || media.storage_key).split(".").pop().toUpperCase()],
            ...(isImage ? [["ابعاد", media.width + " × " + media.height]] : [["نام فایل", media.name || "---"]]),
            ["حجم فایل", (media.size / 1024).toFixed(1) + " KB"],
            ["آپلودکننده", media.uploaded_by || "---"], ["تاریخ ثبت", date]];
        for (const [label, value] of values) {
            const row = document.createElement("div");
            const name = document.createElement("span"); name.textContent = label;
            const text = document.createElement("strong");
            const isolated = document.createElement("bdi"); isolated.textContent = value; text.append(isolated);
            row.append(name, text); facts.append(row);
        }
        const files = body.querySelector(".media-details__files");
        const download = document.createElement("a");
        download.className = "btn btn--secondary"; download.href = media.url;
        download.download = media.name || "file";
        download.innerHTML = actionSpriteIcon("download-minimalistic") + '<span>دریافت فایل</span>';
        files.append(download);
        for (const file of media.files || []) {
            const row = document.createElement("button");
            row.type = "button"; row.className = "media-file-copy";
            row.setAttribute("aria-label", "کپی مسیر " + file.key);
            const link = document.createElement("span");
            link.className = "media-file-copy__path";
            link.textContent = file.key; link.dir = "ltr";
            if (file.width && file.height) {
                const details = document.createElement("small");
                details.textContent = file.slug + " · " + file.width + " × " + file.height +
                    (file.size != null ? " · " + (file.size / 1024).toFixed(1) + " KB" : "");
                link.append(details);
            }
            const overlay = document.createElement("span");
            overlay.className = "media-file-copy__overlay";
            overlay.innerHTML = actionSpriteIcon('check') + '<span>کپی</span>';
            const check = overlay.querySelector('svg');
            const copyLabel = overlay.querySelector('span');
            overlay.setAttribute("aria-hidden", "true");
            let reset, checkMotion;
            row.onclick = async () => {
                try {
                    await navigator.clipboard.writeText(file.key);
                    copyLabel.textContent = "کپی شد"; row.classList.add("is-copied");
                    checkMotion?.cancel();
                    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    checkMotion = check.animate(reduced ? [{opacity:0}, {opacity:1}] : [
                        {opacity:0, transform:'scale(.55)'},
                        {opacity:1, transform:'scale(1.15)', offset:.65},
                        {opacity:1, transform:'scale(1)'}
                    ], {duration:reduced ? 150 : 350, easing:'ease-out'});
                    clearTimeout(reset);
                    reset = setTimeout(() => {
                        row.classList.remove("is-copied"); copyLabel.textContent = "کپی";
                    }, 1600);
                } catch { body.querySelector(".gallery-error").textContent = "کپی مسیر ممکن نشد."; }
            };
            row.append(link, overlay); files.append(row);
        }
        return form;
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
            '<label class="ui-switch-label"><input class="ui-switch" type="checkbox" role="switch" name="optimize"> بهینه‌سازی پیش‌فرض</label>' +
            '<div class="gallery-field"><span>فرمت خروجی</span><div class="gallery-format-group" role="group" aria-label="فرمت خروجی">' +
            '<input type="hidden" name="output_format">' +
            ["webp","jpeg","png"].map(f => '<button type="button" data-fmt="' + f + '" aria-pressed="false">' + f.toUpperCase().replace("WEBP","WebP") + '</button>').join("") +
            '</div></div><label><span class="gallery-range-head">کیفیت فشرده‌سازی <output></output></span>' +
            '<input name="quality" type="range" min="1" max="100"></label>' +
            '<label>حداکثر عرض تصویر (پیکسل)<input class="input" name="max_width" type="number" min="64" max="1024" required></label></section>' +
            '<section class="gallery-opt-card"><div class="gallery-card-head"><h3>سایزهای خودکار</h3>' +
            '<button type="button" class="btn btn--secondary" data-add-size>+ افزودن سایز</button></div>' +
            '<label class="ui-switch-label"><input class="ui-switch" type="checkbox" role="switch" name="generate_sizes"> ساخت سایزهای مختلف</label>' +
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
        const videoSettings = PanelVideo.settings(form, config.video_options, file => {
            root.dispatchEvent(new CustomEvent("gallery-upload-ready", {detail:file, bubbles:true}));
        });
        const grid = body.querySelector(".gallery-settings-grid");
        const imageCards = [...form.querySelectorAll(":scope > .gallery-opt-card:not(.video-settings)")];
        const videoCard = form.querySelector(".video-settings");
        const live = grid.querySelector(".gallery-live");
        const submit = form.querySelector('[type="submit"]');
        const navigation = document.createElement("div");
        navigation.className = "gallery-settings-nav";
        navigation.setAttribute("role", "tablist");
        navigation.setAttribute("aria-label", "نوع فایل");
        const indicator = document.createElement("span");
        indicator.className = "gallery-settings-nav__indicator";
        indicator.setAttribute("aria-hidden", "true");
        navigation.append(indicator);
        const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
        let indicatorMotion, activeCategory = 0, requestedCategory = -1, morph, morphVersion = 0;
        function positionIndicator(index, animate = false) {
            const button = panels[index]?.button;
            if (!button || !navigation.isConnected) return;
            const previous = indicator.getBoundingClientRect();
            indicatorMotion?.cancel();
            const navRect = navigation.getBoundingClientRect(), target = button.getBoundingClientRect();
            Object.assign(indicator.style, {
                left:(target.left - navRect.left) + "px", top:(target.top - navRect.top) + "px",
                width:target.width + "px", height:target.height + "px"
            });
            indicator.classList.add("is-positioned");
            if (animate && !reducedMotion.matches && previous.width && previous.height) {
                indicatorMotion = indicator.animate([
                    {transform:`translate(${previous.left-target.left}px, ${previous.top-target.top}px) scale(${previous.width/target.width}, ${previous.height/target.height})`},
                    {transform:"none"}
                ], {duration:250, easing:getComputedStyle(navigation).getPropertyValue("--ease-out").trim() || "ease-out"});
            }
        }
        const categories = [
            {id:"image", title:"تصویر", description:"فرمت، کیفیت و سایزها",
                glyph:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 16-6-6L3 20"/>',
                content:[...imageCards, live]},
            {id:"video", title:"ویدیو", description:"موتور و کیفیت پردازش",
                glyph:'<rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3z"/>',
                content:[videoCard]}
        ];
        const panels = categories.map(category => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "gallery-settings-nav__item";
            button.id = "gallery-settings-tab-" + category.id;
            button.setAttribute("role", "tab");
            button.setAttribute("aria-controls", "gallery-settings-panel-" + category.id);
            button.innerHTML = '<span class="gallery-settings-nav__icon">' + icon(category.glyph) +
                '</span><span><strong>' + category.title + '</strong><small>' + category.description + '</small></span>';
            const panel = document.createElement("div");
            panel.id = "gallery-settings-panel-" + category.id;
            panel.className = "gallery-settings-panel";
            panel.setAttribute("role", "tabpanel");
            panel.setAttribute("aria-labelledby", button.id);
            panel.append(...category.content);
            navigation.append(button);
            form.append(panel);
            return {button, panel};
        });
        function selectCategory(index, focus = false) {
            if (index === requestedCategory) {
                if (focus) panels[index].button.focus();
                return;
            }
            requestedCategory = index;
            const version = ++morphVersion;
            const apply = () => {
                if (version !== morphVersion) return;
                const changed = index !== activeCategory;
                activeCategory = index;
                panels.forEach(({button, panel}, i) => {
                    button.setAttribute("aria-selected", String(i === index));
                    button.tabIndex = i === index ? 0 : -1;
                    panel.hidden = i !== index;
                });
                positionIndicator(index, changed);
                if (focus) panels[index].button.focus();
            };
            if (reducedMotion.matches || !navigation.isConnected) {
                morph?.skipTransition();
                document.documentElement.classList.remove("gallery-settings-morphing");
                apply(); return;
            }
            morph?.skipTransition();
            if (document.startViewTransition) {
                document.documentElement.classList.add("gallery-settings-morphing");
                morph = document.startViewTransition(apply);
                morph.ready.catch(() => {});
                morph.finished.catch(() => {}).finally(() => {
                    if (version === morphVersion) document.documentElement.classList.remove("gallery-settings-morphing");
                });
            } else {
                apply();
                panels[index].panel.animate([
                    {opacity:0, transform:"translateY(6px) scale(.99)"},
                    {opacity:1, transform:"none"}
                ], {duration:250, easing:getComputedStyle(navigation).getPropertyValue("--ease-out").trim() || "ease-out"});
            }
        }
        panels.forEach(({button}, i) => {
            button.onclick = () => selectCategory(i);
            button.onkeydown = event => {
                if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === "Home" ? 0 : event.key === "End" ? panels.length - 1 :
                    (i + (event.key === "ArrowLeft" ? 1 : -1) + panels.length) % panels.length;
                selectCategory(next, true);
            };
        });
        selectCategory(0);
        const footer = document.createElement("div");
        footer.className = "gallery-settings-footer";
        footer.append(submit);
        form.append(footer);
        grid.prepend(navigation);
        positionIndicator(activeCategory);
        const navObserver = new ResizeObserver(() => {
            if (!navigation.isConnected) { navObserver.disconnect(); indicatorMotion?.cancel(); return; }
            positionIndicator(activeCategory);
        });
        navObserver.observe(navigation);
        fields.optimize.checked = config.optimize;
        fields.generate_sizes.checked = config.generate_sizes;
        fields.output_format.value = config.output_format;
        fields.quality.value = config.quality;
        fields.max_width.value = Math.min(config.max_width, 1024);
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
                PanelActions.trash + '</button>';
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
                max_width:Number(fields.max_width.value), video_options:videoSettings.read(),
                sizes:[...sizes.children].map(row => ({slug:row.querySelector("[data-slug]").value,
                    width:Number(row.querySelector("[data-width]").value), height:Number(row.querySelector("[data-height]").value)}))};
        }
        function preview() {
            const token = ++generation;
            clearTimeout(timer);
            form.querySelector("output").textContent = new Intl.NumberFormat("fa-IR").format(fields.quality.value) + "٪";
            timer = setTimeout(() => {
                if (!dlg.isConnected) return;
                const opt = options(), limit = opt.optimize ? Math.max(1, Math.min(1024, opt.max_width)) : 1024;
                const ratio = Math.min(1, limit / source.width, 1024 / source.height);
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
        dlg?.addEventListener("close", () => { clearTimeout(timer); source.close?.(); videoSettings.dispose(); });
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
            '<button type="button" role="tab" data-tab="library" aria-selected="true">' + spriteIcon('gallery-wide') + '<span class="gallery-tab-label">کتابخانه رسانه</span></button>' +
            '<button type="button" role="tab" data-tab="upload" aria-selected="false">' + spriteIcon('upload-minimalistic') + '<span class="gallery-tab-label">آپلود فایل</span><span data-queue-count hidden></span></button>' +
            '<button type="button" role="tab" data-tab="settings" aria-selected="false">' + spriteIcon('tuning') + '<span class="gallery-tab-label">تنظیمات بهینه‌سازی</span></button></div>' +
            '<section data-panel="library" class="gallery-library"><div class="gallery-toolbar">' +
            '<label class="gallery-search">' + spriteIcon('magnifier') + '<input class="input" type="search" placeholder="جستجو.." aria-label="جستجوی رسانه"></label>' +
            '<div class="gallery-selection-tools"><button type="button" class="btn btn--secondary gallery-selection-toggle" data-select-mode aria-label="انتخاب چندتایی" aria-pressed="false" data-tip="انتخاب چندتایی · Ctrl + کلیک یا کلیک و کشیدن موس">' + actionSpriteIcon('gallery-check') + '</button>' +
            '<div class="gallery-selection-reveal" inert aria-hidden="true"><button type="button" class="btn gallery-selection-delete" data-select-delete data-action-composed aria-label="حذف انتخاب‌شده‌ها" data-tip="حذف انتخاب‌شده‌ها">' + PanelActions.trash + '<span class="badge badge--plain badge--compact gallery-selection-count" aria-hidden="true" hidden>۰</span></button></div></div>' +
            '<div class="gallery-select"><select data-format aria-label="فرمت فایل"><option value="">همه فرمت‌ها</option><option value="webp">WebP</option><option value="jpeg">JPEG</option><option value="png">PNG</option><option value="video">ویدیو</option><option value="audio">صوت</option><option value="file">سایر فایل‌ها</option></select></div></div>' +
            '<div class="pager gallery-pager-top"></div><div class="gallery-grid"></div><div class="pager gallery-pager"></div></section>' +
            '<section data-panel="upload" class="gallery-upload" hidden><div class="gallery-upload-pad">' +
            '<div class="gallery-dropzone"><label class="gallery-dropzone__prompt">' +
            '<span class="gallery-dropzone__icon">' + uploadIcon + '</span>' +
            '<strong>فایل‌ها را اینجا رها کنید یا برای انتخاب کلیک کنید</strong><small>تصویر تا ۲۰ مگابایت، سایر فایل‌ها تا ۵۱۲ مگابایت</small>' +
            '<input type="file" multiple aria-label="انتخاب فایل"></label></div>' +
            '<div class="gallery-upload-options"><div class="gallery-toggle-row"><label class="ui-switch-label"><input class="ui-switch" type="checkbox" role="switch" data-optimize> <span data-opt-label>بهینه‌سازی</span></label>' +
            '<label class="ui-switch-label"><input class="ui-switch" type="checkbox" role="switch" data-sizes> <span data-size-label>ساخت سایز های مختلف</span></label>' +
            '<label class="ui-switch-label"><input class="ui-switch" type="checkbox" role="switch" data-video-optimize checked> بهینه‌سازی ویدیو</label></div>' +
            '</div><div class="gallery-upload-list" aria-live="polite"></div></div></section>' +
            '<section data-panel="settings" hidden></section><p class="gallery-error" role="alert"></p></section>';
        const root = app.querySelector(".gallery-page");
        const find = selector => root.querySelector(selector);
        const error = find(".gallery-error");
        const zone = find(".gallery-dropzone"), fileInput = zone.querySelector("input");
        const queue = find(".gallery-upload-list"), grid = find(".gallery-grid");
        const selectModeButton = find("[data-select-mode]"), selectDelete = find("[data-select-delete]");
        const selectReveal = find(".gallery-selection-reveal");
        const selectedMedia = new Set();
        const selectionEvents = new AbortController();
        let selectionMode = false, suppressTileClick = false, canDeleteSelection = false;
        function renderSelection() {
            selectModeButton.setAttribute("aria-pressed", String(selectionMode));
            grid.classList.toggle("is-selection-mode", selectionMode);
            const showDelete = selectionMode && canDeleteSelection;
            selectReveal.classList.toggle("is-open", showDelete);
            selectReveal.inert = !showDelete;
            selectReveal.setAttribute("aria-hidden", String(!showDelete));
            selectDelete.disabled = !selectedMedia.size;
            selectDelete.setAttribute("aria-label", "حذف " + fa(selectedMedia.size) + " رسانه انتخاب‌شده");
            const count = selectDelete.querySelector(".gallery-selection-count");
            count.textContent = fa(selectedMedia.size);
            count.hidden = !selectedMedia.size;
            const order = new Map(Array.from(selectedMedia, (id, index) => [id, index + 1]));
            grid.querySelectorAll(".gallery-tile-wrap[data-media-id]").forEach(tile => {
                const index = order.get(tile.dataset.mediaId);
                tile.classList.toggle("is-selected", Boolean(index));
                tile.querySelector(".gallery-tile").setAttribute("aria-pressed", String(Boolean(index)));
                tile.querySelector(".gallery-selection-index").textContent = index ? fa(index) : "";
            });
        }
        function toggleMedia(id) {
            selectionMode = true;
            if (selectedMedia.has(id)) selectedMedia.delete(id);
            else selectedMedia.add(id);
            renderSelection();
        }
        let selectionDrag = null;
        const updateSelectionModifier = event => {
            grid.classList.toggle("is-selection-modifier", event.ctrlKey || event.metaKey);
        };
        window.addEventListener("keydown", updateSelectionModifier, {signal:selectionEvents.signal});
        window.addEventListener("keyup", updateSelectionModifier, {signal:selectionEvents.signal});
        grid.addEventListener("pointermove", updateSelectionModifier);
        window.addEventListener("blur", () => grid.classList.remove("is-selection-modifier"), {signal:selectionEvents.signal});
        grid.addEventListener("pointerdown", event => {
            if (event.pointerType !== "mouse" || event.button !== 0 || event.target.closest(".gallery-tile__actions")) return;
            const tile = event.target.closest(".gallery-tile-wrap[data-media-id]");
            if (!tile) return;
            selectionDrag = {pointer:event.pointerId, x:event.clientX, y:event.clientY,
                initial:new Set(selectedMedia), active:false};
        });
        window.addEventListener("pointermove", event => {
            const drag = selectionDrag;
            if (!drag || drag.pointer !== event.pointerId || !root.isConnected) return;
            if (!drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
            if (!drag.active) {
                drag.active = true; selectionMode = true;
                grid.setPointerCapture(event.pointerId);
                grid.classList.add("is-selecting");
            }
            event.preventDefault();
            const left = Math.min(drag.x, event.clientX), right = Math.max(drag.x, event.clientX) + 1;
            const top = Math.min(drag.y, event.clientY), bottom = Math.max(drag.y, event.clientY) + 1;
            selectedMedia.clear();
            drag.initial.forEach(id => selectedMedia.add(id));
            grid.querySelectorAll(".gallery-tile-wrap[data-media-id]").forEach(tile => {
                const rect = tile.getBoundingClientRect();
                if (rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top)
                    selectedMedia.add(tile.dataset.mediaId);
            });
            renderSelection();
        }, {signal:selectionEvents.signal});
        function endSelectionDrag(event) {
            if (!selectionDrag || selectionDrag.pointer !== event.pointerId) return;
            if (selectionDrag.active) {
                suppressTileClick = true;
                setTimeout(() => { suppressTileClick = false; }, 0);
                grid.classList.remove("is-selecting");
                if (grid.hasPointerCapture(event.pointerId)) grid.releasePointerCapture(event.pointerId);
            }
            selectionDrag = null;
        }
        window.addEventListener("pointerup", endSelectionDrag, {signal:selectionEvents.signal});
        window.addEventListener("pointercancel", endSelectionDrag, {signal:selectionEvents.signal});
        root.addEventListener("keydown", event => {
            if (event.key === "Escape" && selectionMode && !document.querySelector("dialog[open]")) {
                selectionMode = false; selectedMedia.clear(); renderSelection();
                selectModeButton.focus();
            }
        });
        selectModeButton.onclick = () => {
            selectionMode = !selectionMode;
            if (!selectionMode) selectedMedia.clear();
            renderSelection();
        };
        selectDelete.onclick = () => {
            if (!selectedMedia.size) return;
            const ids = Array.from(selectedMedia);
            const confirm = PanelModals.createConfirm({title:"حذف رسانه‌ها", parent:root,
                message:"رسانه‌های انتخاب‌شده برای همیشه حذف می‌شوند. ادامه می‌دهید؟", confirmLabel:"حذف کن"});
            confirm.querySelector("[data-confirm]").onclick = async event => {
                const button = event.currentTarget;
                button.disabled = true;
                const failures = [];
                for (const id of ids) {
                    try { await api("media/" + id + "/", "DELETE"); selectedMedia.delete(id); }
                    catch (err) { failures.push(err.message); }
                }
                confirm.close();
                if (!selectedMedia.size) selectionMode = false;
                await load();
                renderSelection();
                if (failures.length) error.textContent = failures.join(" · ");
            };
        };
        function layoutTiles() {
            const columns = getComputedStyle(grid).gridTemplateColumns.split(" ");
            const base = parseFloat(columns[0]);
            if (!Number.isFinite(base) || base <= 0) return;
            grid.style.setProperty("--base-width", base + "px");
            grid.querySelectorAll(".gallery-tile-wrap").forEach(tile => {
                const span = Number(tile.style.getPropertyValue("--tile-span")) || 1;
                const width = Math.min(base * span, tile.getBoundingClientRect().width || base * span);
                const ratio = Number(tile.dataset.ratio) || 1;
                const height = Math.round(Math.max(base, Math.min(base * 2, width / ratio)));
                tile.style.setProperty("--tile-height", height + "px");
                tile.style.setProperty("--tile-rows", height + 10);
            });
        }
        let lastGridWidth = 0;
        const gridObserver = new ResizeObserver(() => {
            if (!root.isConnected) { gridObserver.disconnect(); return; }
            if (grid.clientWidth !== lastGridWidth) {
                lastGridWidth = grid.clientWidth;
                layoutTiles();
            }
        });
        gridObserver.observe(grid);
        function showLibrarySkeleton() {
            grid.setAttribute("aria-busy", "true");
            grid.classList.add("is-loading");
            grid.replaceChildren(...[190,260,210,175,245,225,165,250,200,185,235,195].map(height => {
                const h = Math.min(256, height);
                const tile = window.OwletSkeleton.box({
                    className:"gallery-skeleton", padding:0, gap:0,
                    children:[{shape:"rectangle", width:"100%", height:"100%", radius:12}]
                });
                tile.style.setProperty("--tile-height", h + "px");
                tile.style.setProperty("--tile-rows", h + 8);
                tile.style.setProperty("--tile-span", "1");
                return tile;
            }));
        }
        showLibrarySkeleton();
        const search = find(".gallery-search input"), pager = find(".gallery-pager"), topPager = find(".gallery-pager-top");
        const format = find("[data-format]");
        window.OwletSelect.enhance(format);
        const optimize = find("[data-optimize]"), sizes = find("[data-sizes]");
        let config = {...defaults, sizes:sampleSizes}, page = 1, revision = 0, searchTimer, count = 0;
        try {
            config = await api("media/settings/");
        } catch (_) { find('[data-tab="settings"]').hidden = true; }
        if (!root.isConnected) return;
        optimize.checked = config.optimize;
        sizes.checked = config.generate_sizes;
        const videoToggle = find("[data-video-optimize]");
        videoToggle.checked = config.video_options?.enabled ?? true;
        function updateUploadLabels() {
            find("[data-opt-label]").textContent = "بهینه سازی خودکار (" + (config.output_format === "webp" ? "WebP" : config.output_format.toUpperCase()) + "، کیفیت " + fa(config.quality) + "٪)";
            find("[data-size-label]").textContent = "ساخت سایز های مختلف (" + fa(config.sizes.length) + " سایز)";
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
                    videoToggle.checked = saved.video_options?.enabled ?? true;
                    updateUploadLabels();
                    settingsMounted = false; switchTab("library");
                }, true);
            }
        }
        root.querySelectorAll("[data-tab]").forEach(tab => { tab.onclick = () => switchTab(tab.dataset.tab); });
        async function load() {
            const token = ++revision;
            const loadingTimer = setTimeout(() => {
                if (root.isConnected && token === revision && !grid.classList.contains("is-loading")) showLibrarySkeleton();
            }, 180);
            try {
                const params = new URLSearchParams({page:String(page), search:search.value.trim(), format:format.value});
                const data = await api("media/?" + params.toString());
                if (!root.isConnected || token !== revision) return;
                canDeleteSelection = Boolean(data.can_delete);
                const visibleIds = new Set(data.items.map(item => String(item.id)));
                for (const id of selectedMedia) if (!visibleIds.has(id)) selectedMedia.delete(id);
                document.querySelector("#galleryHeaderCount").textContent = fa(data.total_media);
                grid.replaceChildren();
                grid.classList.remove("is-loading");
                grid.setAttribute("aria-busy", "false");
                for (const media of data.items) {
                    const card = document.createElement("button");
                    card.type = "button"; card.className = "gallery-tile";
                    card.setAttribute("aria-label", (media.alt || media.name || media.storage_key || "رسانه").trim());
                    const img = document.createElement("img");
                    img.width = media.width || 200; img.height = media.height || 200;
                    img.alt = media.alt || ""; img.draggable = false;
                    const visual = media.thumbnail_url ? img : document.createElement("span");
                    if (media.thumbnail_url) { img.dataset.contentUrl = media.thumbnail_url; imageObserver.observe(img); }
                    else { visual.className = "gallery-file-placeholder"; visual.innerHTML = spriteIcon("file-smile"); }
                    const overlay = document.createElement("span");
                    overlay.className = "gallery-tile__overlay";
                    const label = document.createElement("strong");
                    label.textContent = (media.name || "").trim();
                    const meta = document.createElement("small");
                    meta.textContent = (media.size / 1024).toFixed(1) + " KB" + (media.kind === "image" ? " · " + media.width + "×" + media.height : "");
                    if (label.textContent) overlay.append(label);
                    overlay.append(meta);
                    const fmt = document.createElement("span");
                    fmt.className = "badge badge--plain badge--compact badge--overlay badge--latin gallery-tile__format";
                    const formatLabel = document.createElement("span");
                    formatLabel.className = "badge__label";
                    formatLabel.textContent = (media.name || media.storage_key).split(".").pop().toUpperCase().slice(0, 10);
                    fmt.append(formatLabel);
                    card.append(visual, fmt, overlay);
                    if (media.kind === "image" && !media.alt) {
                        const warning = document.createElement("span");
                        warning.className = "badge badge--plain badge--small badge--overlay badge--warning badge--latin gallery-tile__warning";
                        warning.innerHTML = '<svg class="badge__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' + brokenSprite + '#danger-triangle"></use></svg><span class="badge__label">Alt</span>';
                        warning.querySelector("svg").classList.add("badge__icon");
                        card.append(warning);
                    }
                    function confirmMediaDelete(detailsDialog = null) {
                            const confirm = PanelModals.createConfirm({title:"حذف دائمی تصویر", parent:root,
                                message:"تصویر و تمام سایزهای آن برای همیشه حذف می‌شوند. ادامه می‌دهید؟", confirmLabel:"آره، حذف کن"});
                            const content = confirm;
                            content.querySelector("[data-confirm]").onclick = async event => {
                                const button = event.currentTarget;
                                button.disabled = true;
                                try {
                                    const result = await api("media/" + media.id + "/", "DELETE");
                                    confirm.close(); detailsDialog?.close();
                                    page = Math.min(page, Math.max(1, Math.ceil((data.total - 1) / data.page_size)));
                                    await load();
                                    if (result.cleanup_pending && root.isConnected)
                                        error.textContent = "رکورد حذف شد. پاک‌سازی فایل‌ها در انتظار تلاش مجدد است.";
                                } catch (err) {
                                    content.querySelector(".gallery-error").textContent = err.message;
                                    button.disabled = false;
                                }
                            };
                    }
                    card.onclick = event => {
                        if (suppressTileClick) return;
                        if (selectionMode || event.ctrlKey || event.metaKey) {
                            toggleMedia(String(media.id)); return;
                        }
                        const [dlg, body] = dialog(root, media.kind === "image" ? "جزئیات تصویر" : "جزئیات فایل", true);
                        const form = mediaDetails(body, media, data.can_delete);
                        const deleteButton = form.querySelector("[data-delete]");
                        if (deleteButton) deleteButton.onclick = () => confirmMediaDelete(dlg);
                        form.onsubmit = async event => {
                            event.preventDefault();
                            try { await api("media/" + media.id + "/", "POST", {...(form.elements.alt ? {alt:form.elements.alt.value} : {}), description:form.elements.description.value}); dlg.close(); load(); }
                            catch (err) { body.querySelector(".gallery-error").textContent = err.message; }
                        };
                    };
                    const tile = document.createElement("article");
                    tile.className = "gallery-tile-wrap";
                    tile.dataset.mediaId = String(media.id);
                    const selectionIndex = document.createElement("span");
                    selectionIndex.className = "badge badge--plain badge--compact gallery-selection-index";
                    selectionIndex.setAttribute("aria-hidden", "true");
                    card.append(selectionIndex);
                    const corners = document.createElement("span");
                    corners.className = "gallery-selection-corners";
                    corners.setAttribute("aria-hidden", "true");
                    corners.innerHTML = Array.from({length:4}, () =>
                        '<svg viewBox="0 0 30 30" fill="none"><path d="M1.5 28 V12 Q1.5 1.5 12 1.5 H28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>'
                    ).join("");
                    card.append(corners);
                    const ratio = Math.max(1, media.width || 1) / Math.max(1, media.height || 1);
                    tile.dataset.ratio = String(ratio);
                    tile.style.setProperty("--tile-span", ratio >= 1.5 ? "2" : "1");
                    tile.append(card);
                    const actions = document.createElement("div");
                    actions.className = "gallery-tile__actions";
                    const edit = document.createElement("button");
                    edit.type = "button"; edit.setAttribute("aria-label", "جزئیات و ویرایش"); edit.title = "ویرایش";
                    edit.innerHTML = actionSpriteIcon('pen');
                    edit.onclick = () => card.click();
                    actions.append(edit);
                    if (data.can_delete) {
                        const remove = document.createElement("button");
                        remove.type = "button"; remove.setAttribute("aria-label", "حذف فایل"); remove.dataset.tip = "حذف فایل"; remove.className = "is-danger";
                        remove.innerHTML = PanelActions.trash;
                        remove.onclick = () => confirmMediaDelete();
                        actions.append(remove);
                    }
                    tile.append(actions); grid.append(tile);
                }
                layoutTiles();
                renderSelection();
                if (!data.items.length) grid.innerHTML = '<div class="gallery-empty"><strong>تصویری با این مشخصات پیدا نشد</strong><span>عبارت جستجو را تغییر دهید یا تصویر جدیدی آپلود کنید.</span></div>';
                pager.innerHTML = pagerMarkup(page, data.total, data.page_size, "تصویر");
                if (!data.total) pager.querySelector(".pager__pill-info").textContent = fa(0) + " صفحه";
                topPager.innerHTML = pager.innerHTML;
            } catch (err) {
                if (root.isConnected && token === revision) {
                    grid.classList.remove("is-loading");
                    grid.setAttribute("aria-busy", "false");
                    grid.replaceChildren();
                    error.textContent = err.message;
                }
            } finally { clearTimeout(loadingTimer); }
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
        const releaseUploads = new Set();
        function addFiles(files, prepared = false) {
            error.textContent = "";
            for (const file of files) {
                const isImage = /\.(jpe?g|png|webp)$/i.test(file.name);
                const isVideo = /\.(mp4|mov|m4v|webm|mkv|avi|ogv)$/i.test(file.name);
                if (!file.size || file.size > (isImage ? 20 : 512) * 1024 * 1024) {
                    error.textContent = "حجم فایل نامعتبر است.";
                    continue;
                }
                const row = document.createElement("div");
                row.className = "gallery-upload-entry";
                row.dataset.state = "pending";
                row.innerHTML = '<div class="gallery-upload-preview upload-preview"><img alt=""><canvas aria-hidden="true"></canvas></div>' +
                    '<span></span><small role="status">در صف</small><span class="badge badge--plain badge--compact badge--overlay gallery-upload-badge" aria-hidden="true">در صف</span>' +
                    '<div class="gallery-upload-progress upload-progress" role="progressbar" aria-label="پیشرفت آپلود" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
                    '<button type="button" class="btn btn--secondary" data-retry hidden>تلاش مجدد</button>' +
                    '<button type="button" class="btn btn--secondary" data-original hidden>آپلود اصل</button>' +
                    '<button type="button" class="btn btn--secondary" data-remove hidden>بستن</button>';
                row.querySelector("span").textContent = file.name;
                row.setAttribute("aria-label", file.name);
                const img = row.querySelector("img");
                const canvas = row.querySelector("canvas");
                let preview = uploadPreview(img, canvas), uploadFile = file, thumb = null, imageEncoding = null;
                const imageConfig = {...config};
                const controller = new AbortController();
                let videoSettings;
                const optimizeVideo = isVideo && videoToggle.checked && !prepared && !previewUploadsOnly;
                videoSettings = {...PanelVideo.defaults, ...config.video_options};
                // Start after the tile is attached so document placeholder colors
                // resolve from the active theme before rasterizing the icon.
                const processing = Promise.resolve().then(async () => {
                    if (isVideo) {
                        if (optimizeVideo) row.dataset.state = "processing";
                        thumb = await PanelVideo.thumbnail(file);
                        if (controller.signal.aborted) return null;
                        if (thumb) {
                            const url = URL.createObjectURL(thumb);
                            img.addEventListener("load", () => URL.revokeObjectURL(url), {once:true});
                            img.src = url;
                        } else canvas.hidden = true;
                        if (optimizeVideo) {
                            row.dataset.state = "processing";
                            badgeUpdate("بهینه‌سازی…");
                            const blob = await PanelVideo.convert(file, videoSettings, p => {
                                badgeUpdate(Math.round(p*100)+"٪");
                                preview.progress(p * .45);
                            }, controller.signal);
                            if (controller.signal.aborted) return null;
                            uploadFile = new File([blob], file.name.replace(/\.[^.]*$/, "") + ".mp4", {type:"video/mp4"});
                        }
                    } else if (isImage) {
                        const url = URL.createObjectURL(file);
                        img.onload = img.onerror = () => URL.revokeObjectURL(url);
                        img.src = url;
                        if (optimize.checked && !previewUploadsOnly) {
                            row.dataset.state = "processing";
                            try {
                                const result = await prepareImage(file, imageConfig, controller.signal);
                                if (result) { uploadFile = result.file; imageEncoding = result.options; }
                            } catch { /* The server can process the original if Canvas is unavailable. */ }
                        }
                    } else {
                        row.classList.add("is-file-preview");
                        row.querySelector(".gallery-upload-preview").insertAdjacentHTML("beforeend", actionSpriteIcon("file-smile"));
                        let ready = false;
                        try { ready = await prepareDocumentPreview(img, controller.signal); } catch (_) {}
                        if (controller.signal.aborted) return null;
                        if (ready) {
                            row.classList.add("has-file-scan");
                        } else {
                            canvas.hidden = true; img.hidden = true;
                            row.classList.add("is-generic-file");
                        }
                    }
                    return null;
                }).catch(err => err);
                const progress = row.querySelector(".gallery-upload-progress");
                const badge = row.querySelector(".gallery-upload-badge");
                function badgeUpdate(value) { badge.textContent = value; }
                badge.textContent = "در صف";
                const removeRow = () => {
                    if (controller.signal.aborted) return;
                    controller.abort();
                    preview.stop();
                    releaseUploads.delete(removeRow); row.remove(); updateQueue();
                };
                releaseUploads.add(removeRow);
                row.querySelector("[data-remove]").onclick = removeRow;
                showCancelLabel(row.querySelector("[data-remove]"));
                row.querySelector("[data-remove]").hidden = false;
                row.querySelector("[data-original]").onclick = () => {
                    uploadFile = file; imageEncoding = null; row.querySelector("[data-original]").hidden = true;
                    row.querySelector("[data-retry]").click();
                };
                const settings = {optimize:optimize.checked, sizes:sizes.checked};
                const upload = async () => {
                    if (!root.isConnected || controller.signal.aborted) return;
                    const retry = row.querySelector("[data-retry]"), status = row.querySelector("small");
                    retry.hidden = true; row.dataset.state = "uploading"; status.textContent = "در حال آپلود…";
                    progress.style.setProperty("--progress", "0%");
                    progress.setAttribute("aria-valuenow", "0");
                    const endpoint = "/panel/api/media/upload/";
                    const headers = {"X-CSRFToken":csrf()};
                    let token = "";
                    async function send(method, body, extra = {}) {
                        const response = await fetch(endpoint, {method, credentials:"same-origin",
                            signal:method === "PUT" ? controller.signal : undefined,
                            headers:{...headers, ...extra, ...(token ? {"X-Upload-Token":token} : {})}, body});
                        const result = await response.json();
                        if (!response.ok) {
                            const error = new Error(result.error || "آپلود انجام نشد.");
                            error.status = response.status;
                            throw error;
                        }
                        return result;
                    }
                    try {
                        let stopWaiting;
                        const cancelled = new Promise(resolve => {
                            stopWaiting = () => resolve(null);
                            controller.signal.addEventListener("abort", stopWaiting, {once:true});
                        });
                        const processingError = await Promise.race([processing, cancelled]);
                        controller.signal.removeEventListener("abort", stopWaiting);
                        if (controller.signal.aborted) return;
                        if (processingError && uploadFile !== file) throw processingError;
                        if (processingError && !row.dataset.useOriginal) throw processingError;
                        if (previewUploadsOnly) {
                            const started = performance.now();
                            const duration = 20000;
                            while (root.isConnected && !controller.signal.aborted) {
                                const fraction = Math.min(1, (performance.now() - started) / duration);
                                const percent = Math.floor(fraction * 100);
                                status.textContent = fa(percent) + "٪ · پیش‌نمایش";
                                badge.textContent = "پیش‌نمایش · " + fa(percent) + "٪";
                                progress.style.setProperty("--progress", percent + "%");
                                progress.setAttribute("aria-valuenow", String(percent));
                                preview.progress(fraction);
                                if (fraction >= 1) break;
                                await new Promise(resolve => setTimeout(resolve, 100));
                            }
                            if (!root.isConnected || controller.signal.aborted) return;
                            await preview.complete();
                            if (!root.isConnected || controller.signal.aborted) return;
                            row.dataset.state = "preview";
                            status.textContent = "پیش‌نمایش آزمایشی، بدون آپلود";
                            showCancelLabel(row.querySelector("[data-remove]"));
                            updateQueue();
                            return;
                        }
                        row.dataset.state = "uploading";
                        const session = await send("POST", JSON.stringify({size:uploadFile.size, name:uploadFile.name, original_name:file.name,
                            optimize:settings.optimize, generate_sizes:settings.sizes, prepared_image:imageEncoding}), {"Content-Type":"application/json"});
                        token = session.token;
                        if (controller.signal.aborted) throw new Error("آپلود متوقف شد.");
                        const started = performance.now();
                        for (let offset = 0; offset < uploadFile.size;) {
                            if (!root.isConnected || controller.signal.aborted) throw new Error("آپلود متوقف شد.");
                            const end = Math.min(uploadFile.size, offset + session.chunk_size);
                            await send("PUT", uploadFile.slice(offset, end), {"Content-Type":"application/octet-stream",
                                "X-Upload-Offset":String(offset)});
                            offset = end;
                            const fraction = offset / uploadFile.size, percent = Math.floor(fraction * 100);
                            const elapsed = Math.max(.001, (performance.now() - started) / 1000);
                            const speed = (offset / 1024 / elapsed).toFixed(1);
                            const remaining = Math.ceil((uploadFile.size-offset) / Math.max(1, offset/elapsed));
                            badge.textContent = speed + " KB/s · " + remaining + "s";
                            status.textContent = fa(percent) + "٪";
                            progress.style.setProperty("--progress", percent + "%");
                            progress.setAttribute("aria-valuenow", String(percent));
                            preview.progress(fraction * .95);
                        }
                        badge.textContent = "پردازش…";
                        const thumbnail = await PanelVideo.base64(thumb);
                        if (controller.signal.aborted) throw new Error("آپلود متوقف شد.");
                        await send("POST", JSON.stringify({thumbnail}), {"Content-Type":"application/json"});
                        if (controller.signal.aborted) throw new Error("آپلود متوقف شد.");
                        progress.style.setProperty("--progress", "100%");
                        progress.setAttribute("aria-valuenow", "100");
                        await preview.complete();
                        if (controller.signal.aborted) throw new Error("آپلود متوقف شد.");
                        token = "";
                        row.dataset.state = "done"; status.textContent = "آپلود شد";
                        row.querySelector("[data-remove]").hidden = true;
                        badge.textContent = "۱۰۰٪";
                        updateQueue(); page = 1; await load();
                    } catch (err) {
                        if (token) {
                            for (let attempt = 0; attempt < 20; attempt++) {
                                try { await send("DELETE"); break; }
                                catch (cleanupError) {
                                    if (cleanupError.status !== 409) break;
                                    await new Promise(resolve => setTimeout(resolve, 250));
                                }
                            }
                        }
                        preview.stop();
                        if (controller.signal.aborted) return;
                        row.dataset.state = "error"; status.textContent = err.message; updateQueue();
                        retry.hidden = false; row.querySelector("[data-remove]").hidden = false;
                        if (isVideo && uploadFile === file) row.querySelector("[data-original]").hidden = false;
                    }
                };
                row.querySelector("[data-retry]").onclick = () => {
                    if (row.querySelector("[data-original]").hidden && uploadFile === file) row.dataset.useOriginal = "1";
                    row.querySelector("[data-remove]").hidden = false;
                    showCancelLabel(row.querySelector("[data-remove]"));
                    row.querySelector("[data-retry]").hidden = true;
                    canvas.hidden = false;
                    preview = uploadPreview(img, canvas);
                    uploads = uploads.then(upload);
                };
                queue.append(row);
                updateQueue();
                uploads = uploads.then(upload);
            }
        }
        root.addEventListener("gallery-upload-ready", event => { switchTab("upload"); addFiles([event.detail], true); });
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
            if (!root.isConnected) {
                drag.abort(); selectionEvents.abort(); releaseUploads.forEach(release => release()); cleanup.disconnect();
            }
        });
        cleanup.observe(app, {childList:true});
        await load();
    }
    return {mount};
})();
