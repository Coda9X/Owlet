/* Shared upload preview progression. */
window.PanelUploadPreview = (() => {
    function uploadPreview(img, canvas) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            canvas.hidden = true;
            return {progress() {}, complete() { return Promise.resolve(); }, stop() {}};
        }
        const ctx = canvas.getContext("2d");
        const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
        let stages = [], target = 0, shown = 0, frame = 0, started = 0, finish;
        const finished = new Promise(resolve => { finish = resolve; });
        function prepare() {
            if (!img.naturalWidth) return;
            const ratio = Math.min(1, 32 / Math.max(img.naturalWidth, img.naturalHeight));
            const w = Math.max(1, Math.round(img.naturalWidth * ratio));
            const h = Math.max(1, Math.round(img.naturalHeight * ratio));
            canvas.width = w; canvas.height = h;
            const base = document.createElement("canvas");
            base.width = w; base.height = h;
            const baseCtx = base.getContext("2d", {willReadFrequently:true});
            baseCtx.drawImage(img, 0, 0, w, h);
            const pixels = baseCtx.getImageData(0, 0, w, h);
            stages = [2, 4, 16].map(levels => {
                const layer = document.createElement("canvas");
                layer.width = w; layer.height = h;
                const layerCtx = layer.getContext("2d");
                const data = layerCtx.createImageData(w, h);
                for (let i = 0; i < pixels.data.length; i += 4) {
                    const x = (i / 4) % w, y = Math.floor(i / 4 / w);
                    const luminance = (pixels.data[i]*.2126 + pixels.data[i+1]*.7152 + pixels.data[i+2]*.0722) / 255;
                    const threshold = (bayer[(y % 4)*4 + x % 4] + .5) / 16;
                    const value = Math.max(0, Math.min(levels-1, Math.floor(luminance*(levels-1) + threshold))) * 255 / (levels-1);
                    data.data[i] = data.data[i+1] = data.data[i+2] = value;
                    data.data[i+3] = 255;
                }
                layerCtx.putImageData(data, 0, 0);
                return layer;
            });
            stages.push(base);
            ctx.drawImage(stages[0], 0, 0);
            if (target > 0) animate();
        }
        function animate(now) {
            if (frame) return;
            frame = requestAnimationFrame(tick);
        }
        function tick(now) {
            frame = 0;
            if (!canvas.isConnected) { finish(); return; }
            if (!started) started = now;
            // Limit the visual speed while keeping the real transfer independent.
            shown = Math.min(target, Math.max(shown, (now-started) / 1400));
            if (stages.length) {
                const position = Math.min(3.999, shown * 4);
                const stage = Math.floor(position), fraction = position - stage;
                ctx.drawImage(stages[Math.max(0, stage-1)], 0, 0);
                const height = Math.round(canvas.height * (stage === 0 ? 1 : fraction));
                if (height) ctx.drawImage(stages[stage], 0, 0, canvas.width, height, 0, 0, canvas.width, height);
            }
            if (shown >= 1) { canvas.hidden = true; finish(); }
            else if (shown < target) animate();
        }
        img.addEventListener("load", prepare, {once:true});
        if (img.complete && img.naturalWidth) prepare();
        return {
            progress(value) { target = Math.max(target, Math.min(1, value)); animate(); },
            complete() { target = 1; animate(); return finished; },
            stop() { cancelAnimationFrame(frame); canvas.hidden = true; finish(); }
        };
    }
    return uploadPreview;
})();
