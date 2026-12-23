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
    function settings(form, config, onUpload) {
        const values = {...defaults, ...config};
        const section = document.createElement("section");
        section.className = "gallery-opt-card video-settings";
        section.innerHTML = '<div class="video-settings__head"><div class="video-settings__heading">' +
            '<span class="video-settings__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3z"/></svg></span>' +
            '<div><h3>بهینه‌سازی ویدیو</h3><p>پردازش ویدیو در مرورگر پیش از آپلود</p></div></div>' +
            '<label class="video-settings__toggle"><input type="checkbox" name="video_enabled"> <span>خودکار</span></label></div>' +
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
            '<label>ویدیوی نمونه<input class="input" type="file" accept="video/*" data-video-sample></label>' +
            '<p role="status" data-video-status></p><video controls playsinline hidden data-video-output></video>' +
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
        let output, url, controller, generation = 0;
        function reset() {
            generation++; controller?.abort(); output = null;
            if (url) URL.revokeObjectURL(url);
            url = null; video.removeAttribute("src"); video.hidden = true;
            download.disabled = upload.disabled = true; run.disabled = !sample.files.length;
        }
        run.disabled = true;
        sample.onchange = () => { reset(); status.textContent = ""; if (sample.files.length) run.click(); };
        section.addEventListener("input", e => {
            if (e.target !== sample) { reset(); status.textContent = "برای دیدن تنظیمات جدید، پیش‌نمایش را اجرا کنید."; }
        });
        run.onclick = async () => {
            const file = sample.files[0]; if (!file) return;
            reset(); const current = generation; controller = new AbortController(); run.disabled = true;
            status.textContent = "در حال پردازش…";
            try {
                const blob = await convert(file, read(), p => { if (current === generation) status.textContent = Math.round(p*100)+"٪"; }, controller.signal);
                if (current !== generation) return;
                output = new File([blob], file.name.replace(/\.[^.]*$/, "")+".mp4", {type:"video/mp4"});
                url = URL.createObjectURL(output); video.src = url; video.hidden = false;
                status.textContent = (file.size/1048576).toFixed(2)+" MB → "+(output.size/1048576).toFixed(2)+" MB" +
                    (output.size >= file.size ? " · خروجی کوچک‌تر نشده است." : "");
                download.disabled = upload.disabled = false;
            } catch (e) { if (current === generation) status.textContent = e.message; }
            finally { if (current === generation) run.disabled = false; }
        };
        download.onclick = () => { if (output) { const a = document.createElement("a"); a.href = url; a.download = output.name; a.click(); } };
        upload.onclick = () => { if (output) onUpload(output); };
        return {read, dispose:reset};
    }
    return {defaults, convert, thumbnail, base64, settings};
})();
