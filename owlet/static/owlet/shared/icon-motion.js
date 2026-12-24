(() => {
    const libraryUrl = document.currentScript?.dataset.motionLibrary;
    let library;
    const sprites = new Map(), trashIcons = new WeakMap(), trashAnimations = new WeakMap();
    const motionLibrary = () => library ||= libraryUrl ? import(libraryUrl) : Promise.reject(Error("Motion library unavailable"));
    function trashSource(url) {
        if (!sprites.has(url)) sprites.set(url, fetch(url).then(response => {
            if (!response.ok) throw Error("Sprite unavailable");
            return response.text();
        }).then(text => new DOMParser().parseFromString(text, "image/svg+xml")));
        return sprites.get(url);
    }
    function prepareTrash(svg) {
        if (trashIcons.has(svg)) return trashIcons.get(svg);
        const use = svg.querySelector("use");
        if (!use) return Promise.resolve(null);
        const url = new URL(use.getAttribute("href"), document.baseURI);
        const id = decodeURIComponent(url.hash.slice(1));
        url.hash = "";
        const ready = Promise.all([trashSource(url.href), motionLibrary()]).then(([sprite, api]) => {
            const symbol = sprite.getElementById(id);
            if (!symbol) throw Error("Trash symbol unavailable");
            use.replaceWith(...Array.from(symbol.childNodes, node => document.importNode(node, true)));
            return api;
        }).catch(() => null);
        trashIcons.set(svg, ready);
        return ready;
    }
    function prepareTrashes(root) {
        if (root.matches?.("svg[data-trash-icon]")) prepareTrash(root);
        root.querySelectorAll("svg[data-trash-icon]").forEach(prepareTrash);
    }
    async function playTrash(svg, restart) {
        const api = await prepareTrash(svg);
        if (!svg.isConnected) return;
        const previous = trashAnimations.get(svg) || [];
        if (previous.some(animation => animation.playState === "running")) {
            if (!restart) return;
            previous.forEach(animation => animation.cancel());
        }
        const animations = api
            ? api.playMotion(svg, "trash-bin-minimalistic-linear", { reduced: reduced.matches })
            : [svg.animate(reduced.matches ? [{opacity:1},{opacity:.55},{opacity:1}] :
                [{transform:"rotate(0deg)"},{transform:"rotate(-10deg)"},{transform:"rotate(0deg)"}],
                {duration:350, easing:"ease-out"})];
        trashAnimations.set(svg, animations);
    }
    function trashInControl(target) {
        const control = target instanceof Element ? target.closest("button, a, [role=button]") : null;
        const icon = control?.querySelector("svg[data-trash-icon]");
        return icon ? { control, icon } : null;
    }
    prepareTrashes(document);
    new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
            if (node instanceof Element && node.isConnected) prepareTrashes(node);
    }).observe(document.body, { childList:true, subtree:true });
    const motions = {
        turn: [{ transform: "rotate(0deg)" }, { transform: "rotate(120deg)" }],
        bell: [
            { transform: "rotate(0deg)", transformOrigin: "50% 15%" },
            { transform: "rotate(20deg)", offset: 0.18 },
            { transform: "rotate(-17deg)", offset: 0.38 },
            { transform: "rotate(12deg)", offset: 0.56 },
            { transform: "rotate(-7deg)", offset: 0.75 },
            { transform: "rotate(0deg)" }
        ],
        search: [
            { transform: "translate(0, 0) rotate(0)" },
            { transform: "translate(-2px, 1px) rotate(12deg)", offset: 0.35 },
            { transform: "translate(1px, -1px) rotate(-8deg)", offset: 0.7 },
            { transform: "translate(0, 0) rotate(0)" }
        ]
    };
    const active = new WeakMap();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const selector = "[data-icon-motion]";

    function play(control, restart = false, name = control.dataset.iconMotion) {
        const icon = control.querySelector(":scope > svg:first-child");
        const frames = motions[name];
        if (!icon?.animate || !frames) return;
        const previous = active.get(icon);
        if (previous?.playState === "running") {
            if (!restart) return;
            previous.cancel();
        }
        const motion = icon.animate(
            reduced.matches ? [{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }] : frames,
            { duration: reduced.matches ? 180 : name === "bell" ? 1000 : 640, easing: "ease-in-out" }
        );
        active.set(icon, motion);
        return motion;
    }

    document.addEventListener("pointerover", event => {
        if (event.pointerType === "touch") return;
        const trash = trashInControl(event.target);
        if (trash && !(event.relatedTarget instanceof Node && trash.control.contains(event.relatedTarget)))
            playTrash(trash.icon, false);
        const control = event.target.closest(selector);
        if (control && !(event.relatedTarget instanceof Node && control.contains(event.relatedTarget))) play(control);
    });
    document.addEventListener("click", event => {
        const trash = trashInControl(event.target);
        if (trash) playTrash(trash.icon, true);
        const control = event.target.closest(selector);
        if (control) play(control, true);
    });

    const notification = document.querySelector("[data-notification-motion]");
    if (notification) {
        let unread = false, interval, pulseTimeout, notificationMotion;
        const pulse = () => {
            if (document.hidden || !unread) return;
            notificationMotion = play(notification, true, "bell");
            notification.classList.add("is-notifying");
            clearTimeout(pulseTimeout);
            pulseTimeout = setTimeout(() => notification.classList.remove("is-notifying"), 1500);
        };
        const stop = () => {
            clearInterval(interval);
            clearTimeout(pulseTimeout);
            interval = undefined;
            notification.classList.remove("is-notifying");
            if (active.get(notification.querySelector("svg")) === notificationMotion) notificationMotion?.cancel();
        };
        const start = () => {
            if (!unread || document.hidden || interval) return;
            pulse();
            interval = setInterval(pulse, 10000);
        };
        document.addEventListener("owlet:notification-unread", event => {
            if (event.target !== notification) return;
            const next = Boolean(event.detail);
            if (next === unread) return;
            unread = next;
            if (unread) start(); else stop();
        });
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) stop(); else start();
        });
        unread = notification.dataset.unread === "true";
        start();
    }
})();
