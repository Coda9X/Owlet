/* Browser video processing. Heavy engines load only when requested. */
window.PanelVideo = (() => {
    const base = new URL("../video/", document.currentScript.src);
    const defaults = {enabled:true, engine:"webcodecs", height:720, fps:30, bitrate:2500};
    let engine;
    const load = () => engine ||= import(new URL("video-engine.js", base).href).catch(error => {
        engine = null; throw error;
    });
    let tail = Promise.resolve();
    const convert = (file, options, progress, signal) => {
        const job = tail.then(async () => {
            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            return (await load()).convertVideo(file, options, progress, signal);
        });
        tail = job.catch(() => {});
        return job;
    };
    async function thumbnail(file) {
        return new Promise(resolve => {
            const video = document.createElement("video"), url = URL.createObjectURL(file);
            let done = false;
            const finish = blob => {
                if (done) return;
                done = true; clearTimeout(timer);
                video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); resolve(blob);
            };
            const timer = setTimeout(() => finish(null), 8000);
            video.muted = true; video.preload = "auto"; video.playsInline = true;
            video.onerror = () => finish(null);
            video.onloadeddata = () => {
                try {
                    if (!video.videoWidth || !video.videoHeight) return finish(null);
                    const canvas = document.createElement("canvas");
                    const ratio = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
                    canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
                    canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
                    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
                    canvas.toBlob(finish, "image/webp", .8);
                } catch { finish(null); }
            };
            video.src = url;
        });
    }
    function base64(blob) {
        if (!blob) return Promise.resolve(null);
        return new Promise(resolve => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
        });
    }
    function inspectVideo(file) {
        return new Promise(resolve => {
            const video = document.createElement("video"), url = URL.createObjectURL(file);
            let finished = false;
            const finish = details => {
                if (finished) return;
                finished = true; clearTimeout(timer);
                video.onloadedmetadata = video.onerror = null;
                video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url);
                resolve(details);
            };
            const timer = setTimeout(() => finish(null), 8000);
            video.preload = "metadata";
            video.onloadedmetadata = () => finish({
                width:video.videoWidth, height:video.videoHeight,
                duration:Number.isFinite(video.duration) ? video.duration : null
            });
            video.onerror = () => finish(null);
            video.src = url;
        });
    }
    function showComparison(section, original, result, before, after) {
        const format = new Intl.NumberFormat("fa-IR", {maximumFractionDigits:2});
        const size = bytes => format.format(bytes / 1048576) + " MB";
        const duration = seconds => {
            if (!Number.isFinite(seconds)) return "—";
            const total = Math.round(seconds);
            return Math.floor(total / 60).toLocaleString("fa-IR", {minimumIntegerDigits:2}) + ":" +
                (total % 60).toLocaleString("fa-IR", {minimumIntegerDigits:2});
        };
        for (const [key, file, meta] of [["before", original, before], ["after", result, after]]) {
            const card = section.querySelector('[data-video-comparison="' + key + '"]');
            const put = (field, value) => card.querySelector('[data-field="' + field + '"]').textContent = value;
            put("size", size(file.size));
            put("dimensions", meta?.width && meta?.height ? meta.width + " × " + meta.height : "—");
            put("duration", duration(meta?.duration));
            put("bitrate", meta?.duration > 0 ? format.format(file.size * 8 / meta.duration / 1000) + " kb/s" : "—");
            put("format", file.name.split(".").pop().toUpperCase());
        }
        const delta = original.size ? (result.size - original.size) / original.size * 100 : 0;
        const change = section.querySelector("[data-video-change]");
        change.textContent = delta === 0 ? "حجم تغییری نکرده است." :
            "حجم " + format.format(Math.abs(delta)) + "٪ " + (delta < 0 ? "کمتر" : "بیشتر") + " شده است.";
        change.dataset.state = delta < 0 ? "smaller" : delta > 0 ? "larger" : "same";
        section.querySelector("[data-video-compare]").hidden = false;
    }
    function settings(form, config, onUpload) {
        const values = {...defaults, ...config};
        const section = document.createElement("section");
        section.className = "gallery-opt-card video-settings";
        section.innerHTML = '<div class="video-settings__head"><div class="video-settings__heading">' +
            '<span class="video-settings__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3z"/></svg></span>' +
            '<div><h3>بهینه‌سازی ویدیو</h3><p>پردازش ویدیو در مرورگر پیش از آپلود</p></div></div>' +
            '<label class="ui-switch-label"><input class="ui-switch" type="checkbox" role="switch" name="video_enabled"> <span>خودکار</span></label></div>' +
            '<fieldset class="video-settings__engines"><legend>موتور پردازش</legend>' +
            '<label><input type="radio" name="video_engine" value="webcodecs"><span><strong>WebCodecs</strong><small>استفاده از امکانات مرورگر</small></span></label>' +
            '<label><input type="radio" name="video_engine" value="ffmpeg"><span><strong>FFmpeg.wasm</strong><small>پردازش با موتور WebAssembly</small></span></label></fieldset>' +
            '<details class="video-settings__details" open><summary>تنظیمات پیشرفته</summary><div class="video-settings__advanced">' +
            '<label>حداکثر ارتفاع<select class="input" name="video_height">' +
            [480,720,1080,2160].map(n => '<option>'+n+'</option>').join("") + '</select></label>' +
            '<label>نرخ فریم<select class="input" name="video_fps">' +
            [24,25,30,60].map(n => '<option>'+n+'</option>').join("") + '</select></label>' +
            '<label>بیت‌ریت (kb/s)<input class="input" name="video_bitrate" type="number" min="250" max="50000" step="1" required></label></div></details>' +
            '<div class="video-settings__preview"><h4>پیش‌نمایش خروجی</h4>' +
            '<div class="video-preview-stage"><label class="video-sample-picker"><input type="file" accept="video/*" data-video-sample aria-label="انتخاب ویدیو">' +
            '<span class="video-sample-picker__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3z"/></svg></span>' +
            '<strong data-video-picker-title>انتخاب ویدیو</strong></label><video controls playsinline hidden data-video-output></video></div>' +
            '<button type="button" class="btn btn--secondary video-preview-change" data-video-change-file hidden>تغییر ویدیو</button>' +
            '<div class="progress-meter" data-video-progress hidden><div class="progress-meter__head"><span>پردازش ویدیو</span><span data-video-percent>۰٪</span></div>' +
            '<div class="progress-meter__track" role="progressbar" aria-label="پردازش ویدیو" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="progress-meter__fill"></div></div></div>' +
            '<p role="status" data-video-status></p>' +
            '<div class="video-comparison" data-video-compare hidden>' +
            ["before", "after"].map((key, index) => '<section class="video-comparison__card" data-video-comparison="' + key + '">' +
                '<h5>' + (index ? "بعد از پردازش" : "قبل از پردازش") + '</h5><dl>' +
                [["size","حجم"],["dimensions","ابعاد"],["duration","مدت"],["bitrate","بیت‌ریت میانگین"],["format","فرمت"]]
                    .map(([field, label]) => '<div><dt>' + label + '</dt><dd data-field="' + field + '" dir="ltr">—</dd></div>').join("") +
                '</dl></section>').join("") + '<p class="video-comparison__change" data-video-change></p></div>' +
            '<div class="video-settings__advanced"><button type="button" class="btn btn--secondary" data-video-run>پیش‌نمایش خروجی</button>' +
            '<button type="button" class="btn btn--secondary" data-video-download disabled>دریافت خروجی</button>' +
            '<button type="button" class="btn btn--primary" data-video-upload disabled>آپلود خروجی</button></div></div>';
        form.querySelector('[type="submit"]').closest("section").before(section);
        const fields = form.elements;
        fields.video_enabled.checked = values.enabled; fields.video_engine.value = values.engine;
        fields.video_height.value = values.height; fields.video_fps.value = values.fps;
        fields.video_bitrate.value = values.bitrate;
        const read = () => ({enabled:fields.video_enabled.checked, engine:fields.video_engine.value,
            height:Number(fields.video_height.value), fps:Number(fields.video_fps.value), bitrate:Number(fields.video_bitrate.value)});
        const status = section.querySelector("[data-video-status]"), video = section.querySelector("video");
        const download = section.querySelector("[data-video-download]"), upload = section.querySelector("[data-video-upload]");
        const run = section.querySelector("[data-video-run]"), sample = section.querySelector("[data-video-sample]");
        const changeFile = section.querySelector("[data-video-change-file]"), comparison = section.querySelector("[data-video-compare]");
        const picker = section.querySelector(".video-sample-picker");
        changeFile.onclick = () => sample.click();
        const progress = section.querySelector("[data-video-progress]"), track = progress.querySelector('[role="progressbar"]');
        const percent = progress.querySelector("[data-video-percent]"), fill = progress.querySelector(".progress-meter__fill");
        const setProgress = value => {
            const n = Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 100);
            track.setAttribute("aria-valuenow", n);
            percent.textContent = n.toLocaleString("fa-IR") + "٪";
            fill.style.width = n + "%";
        };
        let output, url, controller, generation = 0;
        function reset() {
            generation++; controller?.abort(); output = null;
            progress.hidden = true; setProgress(0);
            if (url) URL.revokeObjectURL(url);
            url = null; video.pause(); video.removeAttribute("src"); video.hidden = true;
            picker.hidden = false;
            changeFile.hidden = comparison.hidden = true;
            download.disabled = upload.disabled = true; run.disabled = !sample.files.length;
        }
        run.disabled = true;
        sample.onchange = () => {
            section.querySelector("[data-video-picker-title]").textContent = sample.files[0]?.name || "انتخاب ویدیو";
            reset(); status.textContent = ""; if (sample.files.length) run.click();
        };
        section.addEventListener("input", e => {
            if (e.target.matches('[name="video_enabled"], [name="video_engine"], [name="video_height"], [name="video_fps"], [name="video_bitrate"]')) {
                reset(); status.textContent = "";
            }
        });
        run.onclick = async () => {
            const file = sample.files[0]; if (!file) return;
            reset(); const current = generation; controller = new AbortController(); run.disabled = true;
            status.textContent = ""; progress.hidden = false;
            const before = inspectVideo(file);
            try {
                const blob = await convert(file, read(), p => { if (current === generation) setProgress(p); }, controller.signal);
                if (current !== generation) return;
                setProgress(1); progress.hidden = true;
                output = new File([blob], file.name.replace(/\.[^.]*$/, "")+".mp4", {type:"video/mp4"});
                url = URL.createObjectURL(output); video.src = url; video.hidden = false;
                picker.hidden = true;
                changeFile.hidden = false;
                download.disabled = upload.disabled = false;
                const result = output;
                showComparison(section, file, result, null, null);
                Promise.all([before, inspectVideo(result)]).then(([originalInfo, resultInfo]) => {
                    if (current === generation) showComparison(section, file, result, originalInfo, resultInfo);
                });
            } catch (e) { if (current === generation) { progress.hidden = true; status.textContent = e.message; } }
            finally { if (current === generation) run.disabled = false; }
        };
        download.onclick = () => { if (output) { const a = document.createElement("a"); a.href = url; a.download = output.name; a.click(); } };
        upload.onclick = () => { if (output) onUpload(output); };
        return {read, dispose:reset};
    }
    return {defaults, convert, thumbnail, base64, settings};
})();
