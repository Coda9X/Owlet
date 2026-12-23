/* Shared, locally hosted Plyr enhancement for HTML5 videos. */
(() => {
    const assets = new URL("../vendor/plyr/", document.currentScript.src);
    const players = new Map();
    const pending = new WeakSet();
    let library;
    function load() {
        return library ||= new Promise((resolve, reject) => {
            if (window.Plyr) return resolve(window.Plyr);
            const script = document.createElement("script");
            script.src = new URL("plyr.min.js", assets).href;
            script.onload = () => window.Plyr ? resolve(window.Plyr) : reject(new Error("Plyr unavailable"));
            script.onerror = () => reject(new Error("Plyr unavailable"));
            document.head.append(script);
        }).catch(error => { library = null; throw error; });
    }
    async function enhance(video) {
        if (!(video instanceof HTMLVideoElement) || !video.isConnected || video.hidden ||
            (!video.getAttribute("src") && !video.querySelector("source[src]")) ||
            players.has(video) || pending.has(video)) return;
        pending.add(video);
        try {
            const Plyr = await load();
            if (!video.isConnected || video.hidden) return;
            const player = new Plyr(video, {
                iconUrl:new URL("plyr.svg", assets).href,
                blankVideo:"", loadSprite:false, clickToPlay:true,
                i18n:{play:"پخش", pause:"توقف", mute:"بی‌صدا", unmute:"با صدا", fullscreen:"تمام‌صفحه",
                    exitFullscreen:"خروج از تمام‌صفحه", settings:"تنظیمات", volume:"صدا",
                    seek:"جابه‌جایی", seekLabel:"{currentTime} از {duration}", speed:"سرعت",
                    normal:"عادی", captions:"زیرنویس", disabled:"خاموش", enabled:"روشن"}
            });
            players.set(video, player);
        } catch (error) {
            console.warn("Local video player could not be initialized", error);
            video.controls = true;
        } finally { pending.delete(video); }
    }
    function scan(node) {
        if (node instanceof HTMLVideoElement) enhance(node);
        else if (node instanceof Element || node === document)
            node.querySelectorAll("video").forEach(enhance);
    }
    function start() {
        scan(document);
        new MutationObserver(records => {
            for (const record of records) {
                if (record.type === "attributes") {
                    if (record.target instanceof HTMLVideoElement) {
                        const player = players.get(record.target);
                        if (player?.elements.container) player.elements.container.hidden = record.target.hidden;
                        enhance(record.target);
                    }
                    else if (record.target instanceof HTMLSourceElement) enhance(record.target.closest("video"));
                } else {
                    record.addedNodes.forEach(scan);
                    if (record.target instanceof HTMLVideoElement) enhance(record.target);
                }
            }
            for (const [video, player] of players) {
                if (!video.isConnected) { players.delete(video); player.destroy(); }
            }
        }).observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:["src", "hidden"]});
    }
    window.PanelVideoPlayer = {enhance};
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once:true});
    else start();
})();
