/* Shared tooltips for static and dynamically rendered controls. */
(() => {
    const tip = document.createElement("div");
    tip.className = "ui-tooltip";
    tip.id = "uiTooltip";
    tip.role = "tooltip";
    tip.hidden = true;
    document.body.append(tip);
    document.documentElement.classList.add("has-ui-tooltips");
    const SHOW_DELAY = 250;
    const WARM_RESET_DELAY = 2000;
    let active = null, pending = null, timer, warmTimer = null, isWarm = false;
    let hovered = null, focused = null, point = null;
    let topLayer = false, fallbackDialog = null;
    const supportsPopover = typeof tip.showPopover === "function";

    function prepare(root) {
        const nodes = [root, ...root.querySelectorAll("[title], button[aria-label], label[aria-label], aside nav a, aside nav summary")];
        for (const node of nodes) {
            if (!(node instanceof Element)) continue;
            const title = node.getAttribute("title");
            if (title) {
                if (!node.dataset.tip) node.dataset.tip = title;
                node.removeAttribute("title");
            }
            if (!node.dataset.tip && node.matches("button[aria-label], label[aria-label]"))
                node.dataset.tip = node.getAttribute("aria-label");
            if (node.matches("aside nav a, aside nav summary") && !node.dataset.tip) {
                node.dataset.tip = node.textContent.trim();
                node.dataset.tipRail = "";
            }
        }
    }
    function clearWarmTimer() {
        clearTimeout(warmTimer);
        warmTimer = null;
    }
    function startWarmTimer() {
        if (!isWarm) return;
        clearWarmTimer();
        warmTimer = setTimeout(() => {
            warmTimer = null;
            isWarm = false;
        }, WARM_RESET_DELAY);
    }
    function hide() {
        clearTimeout(timer);
        pending = null;
        const wasActive = !!active;
        if (active) {
            const ids = (active.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== tip.id);
            if (ids.length) active.setAttribute("aria-describedby", ids.join(" "));
            else active.removeAttribute("aria-describedby");
        }
        if (topLayer) {
            try { tip.hidePopover(); } catch (_) {}
        }
        topLayer = false; fallbackDialog = null;
        active = null; point = null; tip.hidden = true;
        tip.classList.remove("ui-tooltip--in-dialog");
        tip.style.maxWidth = "";
        if (wasActive && isWarm) startWarmTimer();
    }
    function position() {
        if (!active || !active.isConnected || !active.getClientRects().length) { hide(); return; }
        const rect = active.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) {
            hide(); return;
        }
        const bounds = fallbackDialog ? fallbackDialog.getBoundingClientRect() :
            {left:0, top:0, right:innerWidth, bottom:innerHeight};
        const width = tip.offsetWidth, height = tip.offsetHeight;
        let x, y;
        if (active.hasAttribute("data-tip-rail")) {
            x = rect.left - width - 8;
            y = rect.top + (rect.height - height) / 2;
        } else if (point) {
            x = point.x - width - 12;
            y = point.y + 8;
        } else {
            x = rect.left + (rect.width - width) / 2;
            y = rect.bottom + 8;
            if (y + height > innerHeight - 8) y = rect.top - height - 8;
        }
        x = Math.max(bounds.left + 8, Math.min(bounds.right - width - 8, x));
        y = Math.max(bounds.top + 8, Math.min(bounds.bottom - height - 8, y));
        if (fallbackDialog) {
            x += fallbackDialog.scrollLeft - bounds.left - fallbackDialog.clientLeft;
            y += fallbackDialog.scrollTop - bounds.top - fallbackDialog.clientTop;
        }
        tip.style.left = x + "px";
        tip.style.top = y + "px";
    }
    function show(node, options = {}) {
        hide();
        if (!node.isConnected) return;
        clearWarmTimer();
        isWarm = true;
        active = node; point = options.point || null;
        // A popover enters the browser top layer while remaining a descendant of
        // the modal for accessibility. It cannot enlarge the dialog's scroll area.
        const dialog = node.closest("dialog[open]");
        const host = dialog || document.body;
        host.append(tip);
        const label = options.label ?? (node.matches('label[for="sidebar-collapse"]')
            ? (document.querySelector("#sidebar-collapse").checked ? "باز کردن" : "بستن") : node.dataset.tip);
        tip.replaceChildren(document.createTextNode(label || ""));
        if (node.dataset.shortcut && window.PanelShortcuts?.catalog[node.dataset.shortcut])
            tip.append(PanelShortcuts.renderNamed(document.createElement("span"), node.dataset.shortcut));
        tip.style.left = "8px"; tip.style.top = "8px";
        tip.hidden = false;
        if (supportsPopover) {
            try {
                tip.setAttribute("popover", "manual");
                tip.showPopover();
                topLayer = true;
            } catch (_) { tip.removeAttribute("popover"); }
        }
        if (!topLayer && dialog) {
            fallbackDialog = dialog;
            tip.classList.add("ui-tooltip--in-dialog");
            tip.style.maxWidth = Math.max(1, dialog.clientWidth - 16) + "px";
        }
        const ids = (node.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
        node.setAttribute("aria-describedby", [...new Set([...ids, tip.id])].join(" "));
        position();
    }
    function update() {
        const next = hovered || focused;
        if (next && (next === active || next === pending)) return;
        if (next && isWarm) {
            clearWarmTimer();
            if (next.isConnected && next.getClientRects().length) show(next);
            return;
        }
        hide();
        if (!next) return;
        clearWarmTimer();
        pending = next;
        timer = setTimeout(() => { pending = null; if (next.isConnected && next.getClientRects().length) show(next); }, SHOW_DELAY);
    }
    const target = node => {
        const match = node instanceof Element ? node.closest("[data-tip]:not([data-tip-manual])") : null;
        if (match?.hasAttribute("data-tip-rail") && !document.querySelector("#sidebar-collapse")?.checked) return null;
        return match;
    };
    document.addEventListener("pointerover", event => {
        if (event.pointerType !== "touch") { hovered = target(event.target); update(); }
    });
    document.addEventListener("pointerout", event => {
        if (hovered && event.relatedTarget instanceof Node && hovered.contains(event.relatedTarget)) return;
        hovered = target(event.relatedTarget);
        update();
    });
    document.addEventListener("focusin", event => { focused = target(event.target); update(); });
    document.addEventListener("focusout", event => {
        if (focused && event.relatedTarget instanceof Node && focused.contains(event.relatedTarget)) return;
        focused = target(event.relatedTarget);
        update();
    });
    document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); }, true);
    document.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    document.addEventListener("close", event => {
        if (active && event.target instanceof Element && event.target.contains(active)) hide();
    }, true);
    document.addEventListener("click", hide, true);
    prepare(document.body);
    new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
            if (node instanceof Element && node !== tip) prepare(node);
        if (active && !active.isConnected) hide();
    }).observe(document.body, {childList:true, subtree:true});
    window.PanelTooltips = {show, hide, reposition(value) { if (value) point = value; position(); }};
})();
