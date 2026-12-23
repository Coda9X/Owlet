import {Input, BlobSource, ALL_FORMATS, Output, BufferTarget, Mp4OutputFormat, Conversion, Quality} from "mediabunny";
import {FFmpeg} from "@ffmpeg/ffmpeg";

export async function convertVideo(file, options, progress, signal) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    const height = Number(options.height), fps = Number(options.fps), bitrate = Number(options.bitrate);
    if (![480,720,1080,2160].includes(height) || ![24,25,30,60].includes(fps) ||
        !Number.isInteger(bitrate) || bitrate < 250 || bitrate > 50000) throw new Error("تنظیمات نامعتبر است.");
    if (options.engine === "ffmpeg") {
        if (file.size > 256 * 1024 * 1024) throw new Error("حداکثر حجم ورودی FFmpeg برابر ۲۵۶ مگابایت است.");
        const ff = new FFmpeg();
        const abort = () => ff.terminate();
        signal.addEventListener("abort", abort, {once:true});
        ff.on("progress", e => progress(Math.max(0, Math.min(1, e.progress || 0))));
        try {
            const base = new URL(".", import.meta.url);
            await ff.load({classWorkerURL:new URL("ffmpeg-worker.js", base).href,
                coreURL:new URL("ffmpeg-core.js", base).href, wasmURL:new URL("ffmpeg-core.wasm", base).href});
            await ff.writeFile("input", new Uint8Array(await file.arrayBuffer()));
            const code = await ff.exec(["-i","input","-vf","scale=-2:trunc(min("+height+"\\,ih)/2)*2",
                "-r",String(fps),"-c:v","libx264","-preset","ultrafast","-b:v",bitrate+"k",
                "-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-movflags","+faststart","output.mp4"]);
            if (code !== 0) throw new Error("پردازش FFmpeg ناموفق بود.");
            const data = await ff.readFile("output.mp4");
            progress(1);
            return new Blob([data], {type:"video/mp4"});
        } finally { signal.removeEventListener("abort", abort); ff.terminate(); }
    }
    if (options.engine !== "webcodecs" || !globalThis.VideoEncoder)
        throw new Error("WebCodecs در این مرورگر در دسترس نیست. روش FFmpeg را انتخاب کنید.");
    const input = new Input({source:new BlobSource(file), formats:ALL_FORMATS});
    let conversion;
    const abort = () => { conversion?.cancel(); };
    signal.addEventListener("abort", abort, {once:true});
    try {
        const track = await input.getPrimaryVideoTrack();
        if (!track) throw new Error("مسیر ویدیویی پیدا نشد.");
        const sourceHeight = await track.getDisplayHeight();
        const target = new BufferTarget();
        const output = new Output({format:new Mp4OutputFormat({fastStart:"in-memory"}), target});
        conversion = await Conversion.init({input, output, tracks:"primary",
            video:{height:Math.min(height, sourceHeight), frameRate:fps, codec:"avc",
                quality:new Quality({bitrate:bitrate*1000})}});
        if (!conversion.isValid) throw new Error("کدک خروجی پشتیبانی نمی‌شود. روش FFmpeg را انتخاب کنید.");
        conversion.onProgress = progress;
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        await conversion.execute();
        if (!target.buffer) throw new Error("خروجی ویدیو ساخته نشد.");
        return new Blob([target.buffer], {type:"video/mp4"});
    } finally { signal.removeEventListener("abort", abort); input.dispose(); }
}
