/* Progressive top-to-bottom resolution scan for upload previews. */
window.PanelUploadPreview = (() => {
    function uploadPreview(img, canvas) {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
            canvas.hidden = true;
            return {progress() {}, complete() { return Promise.resolve(); }, stop() {}};
        }
        const ctx = canvas.getContext("2d");
        const sizes = [12, 18, 26, 38, 64, 112];
        // The last interval scans through to the original image itself.
        const milestones = [0, .233, .466, .70, .80, .90, 1];
        const ditherMatrix = [
            0,48,12,60,3,51,15,63, 32,16,44,28,35,19,47,31,
            8,56,4,52,11,59,7,55, 40,24,36,20,43,27,39,23,
            2,50,14,62,1,49,13,61, 34,18,46,30,33,17,45,29,
            10,58,6,54,9,57,5,53, 42,26,38,22,41,25,37,21
        ];
        let layers = [], target = 0, shown = 0, frame = 0, previous = 0, finalized = false, finish;
        const finished = new Promise(resolve => { finish = resolve; });
        // Keep each sweep's random velocity profile stable across animation frames.
        const sweeps = Array.from({length:milestones.length-1}, () => {
            const speeds = Array.from({length:7}, (_, i) =>
                i % 2 ? .2 + Math.random() * .35 : 1.4 + Math.random() * 1.5);
            const areas = [0];
            for (let i = 0; i < speeds.length-1; i++) {
                areas.push(areas[i] + (speeds[i] + speeds[i+1]) / 2);
            }
            return {speeds, areas};
        });
        function sweepPosition(phase, sweep) {
            const {speeds, areas} = sweep;
            const segments = speeds.length-1;
            const position = Math.min(segments, phase * segments);
            const segment = Math.min(segments-1, Math.floor(position));
            const t = position - segment;
            // Integrate smoothly interpolated velocity so the scan never reverses.
            const area = areas[segment] + speeds[segment]*t +
                (speeds[segment+1]-speeds[segment]) * (t**3 - .5*t**4);
            return area / areas[segments];
        }

        function prepare() {
            if (finalized || layers.length || !img.naturalWidth) return;
            const ratio = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
            canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
            layers = sizes.map((size, index) => {
                const scale = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
                const layer = document.createElement("canvas");
                layer.width = Math.max(1, Math.round(img.naturalWidth * scale));
                layer.height = Math.max(1, Math.round(img.naturalHeight * scale));
                const context = layer.getContext("2d", {willReadFrequently:true});
                context.drawImage(img, 0, 0, layer.width, layer.height);
                const image = context.getImageData(0, 0, layer.width, layer.height);
                const data = image.data;
                for (let p = 0; p < data.length; p += 4) {
                    const x = (p/4) % layer.width, y = Math.floor(p/4/layer.width);
                    const threshold = (ditherMatrix[(y%8)*8+x%8] + .5) / 64;
                    if (index < 3) {
                        // Ordered grayscale dithering keeps the coarse checker pattern visible.
                        const levels = [1, 2, 3][index];
                        const luminance = (data[p]*.2126 + data[p+1]*.7152 + data[p+2]*.0722) / 255;
                        const gray = Math.min(levels, Math.floor(luminance*levels + threshold)) / levels;
                        const paper = [239, 234, 226], ink = [30, 28, 26];
                        for (let c = 0; c < 3; c++) data[p+c] = Math.round(ink[c] + gray*(paper[c]-ink[c]));
                    } else if (index < 5) {
                        // Colored dots gradually fill the paper as resolution increases.
                        const coverage = [.72, .82][index-3];
                        const contrast = [.18, .12][index-3];
                        const paper = [239, 234, 226];
                        const isInk = threshold < coverage;
                        for (let c = 0; c < 3; c++) {
                            const levels = c === 1 ? 63 : 31;
                            const sourceColor = data[p+c];
                            const delta = (paper[c] - sourceColor) * contrast;
                            const value = isInk ? sourceColor - delta*(1-coverage)/coverage : sourceColor + delta;
                            const bounded = Math.max(0, Math.min(255, value));
                            data[p+c] = Math.round(Math.round(bounded/255*levels)*255/levels);
                        }
                    } else {
                        for (let c = 0; c < 3; c++) {
                            const levels = c === 1 ? 63 : 31;
                            data[p+c] = Math.round(Math.round(data[p+c]/255*levels)*255/levels);
                        }
                    }
                }
                context.putImageData(image, 0, 0);
                return layer;
            });
            render();
        }

        function render() {
            if (!layers.length) return;
            let index = 0;
            while (index < sweeps.length-1 && shown >= milestones[index+1]) index++;
            const phase = Math.max(0, Math.min(1, (shown-milestones[index]) / (milestones[index+1]-milestones[index])));
            const scan = sweepPosition(phase, sweeps[index]);
            const {width, height} = canvas;
            ctx.clearRect(0, 0, width, height);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(layers[index], 0, 0, width, height);
            // The higher-resolution layer advances downwards over the previous one.
            const displayScale = Math.max(canvas.clientWidth / width, canvas.clientHeight / height) || 1;
            const visibleHeight = canvas.clientHeight ? Math.min(height, canvas.clientHeight / displayScale) : height;
            const boundary = Math.round((height - visibleHeight) / 2 + scan * visibleHeight);
            if (boundary > 0) {
                if (index === layers.length-1) {
                    // Reveal the DOM image directly, preserving its exact browser-rendered quality.
                    ctx.clearRect(0, 0, width, boundary);
                } else {
                    ctx.save();
                    ctx.beginPath();
                    ctx.rect(0, 0, width, boundary);
                    ctx.clip();
                    ctx.drawImage(layers[index+1], 0, 0, width, height);
                    ctx.restore();
                }
                if (scan < 1) {
                    // Keep the scan edge visible at roughly two screen pixels.
                    const lineHeight = Math.max(1, 2 / displayScale);
                    const edgeOpacity = Math.min(1, phase / .1, (1 - phase) / .1);
                    ctx.save();
                    ctx.globalAlpha = Math.max(0, edgeOpacity);
                    ctx.fillStyle = document.documentElement.dataset.theme === "light" ? "#000" : "#fff";
                    ctx.fillRect(0, boundary - lineHeight / 2, width, lineHeight);
                    ctx.restore();
                }
            }
        }

        function animate() {
            if (!frame && !finalized) frame = requestAnimationFrame(tick);
        }
        function tick(now) {
            frame = 0;
            if (finalized) return;
            if (!canvas.isConnected) { finalized = true; finish(); return; }
            const elapsed = previous ? Math.min(64, now-previous) : 16;
            previous = now;
            shown += (target-shown) * (1-Math.exp(-elapsed/180));
            if (target-shown < .0005) shown = target;
            render();
            if (shown >= 1) {
                finalized = true;
                canvas.hidden = true;
                finish();
            } else if (shown < target) animate();
        }
        img.addEventListener("load", prepare, {once:true});
        if (img.complete && img.naturalWidth) prepare();
        return {
            progress(value) {
                if (finalized) return;
                target = Math.max(target, Math.min(1, value));
                animate();
            },
            complete() { target = 1; animate(); return finished; },
            stop() { finalized = true; cancelAnimationFrame(frame); canvas.hidden = true; finish(); }
        };
    }
    return uploadPreview;
})();
