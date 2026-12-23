/* Shared tooltips for static and dynamically rendered controls. */
(() => {
    const tip = document.createElement("div");
    tip.className = "ui-tooltip";
    tip.id = "uiTooltip";
    tip.role = "tooltip";
    tip.hidden = true;
    document.body.append(tip);
    document.documentElement.classList.add("has-ui-tooltips");
    let active = null, pending = null, timer, hovered = null, focused = null, point = null;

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
    function hide() {
        clearTimeout(timer);
        pending = null;
        if (active) {
            const ids = (active.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== tip.id);
            if (ids.length) active.setAttribute("aria-describedby", ids.join(" "));
            else active.removeAttribute("aria-describedby");
        }
        active = null; point = null; tip.hidden = true;
    }
    function position() {
        if (!active || !active.isConnected || !active.getClientRects().length) { hide(); return; }
        const rect = active.getBoundingClientRect();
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
        tip.style.left = Math.max(8, Math.min(innerWidth - width - 8, x)) + "px";
        tip.style.top = Math.max(8, Math.min(innerHeight - height - 8, y)) + "px";
    }
    function show(node, options = {}) {
        hide();
        if (!node.isConnected) return;
        active = node; point = options.point || null;
        // Keep the tooltip in the active dialog's top layer when needed.
        const host = node.closest("dialog[open]") || document.body;
        host.append(tip);
        const label = options.label ?? (node.matches('label[for="sidebar-collapse"]')
            ? (document.querySelector("#sidebar-collapse").checked ? "باز کردن" : "بستن") : node.dataset.tip);
        tip.replaceChildren(document.createTextNode(label || ""));
        if (node.dataset.shortcut && window.PanelShortcuts?.catalog[node.dataset.shortcut])
            tip.append(PanelShortcuts.renderNamed(document.createElement("span"), node.dataset.shortcut));
        tip.hidden = false;
        const ids = (node.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
        node.setAttribute("aria-describedby", [...new Set([...ids, tip.id])].join(" "));
        position();
    }
    function update() {
        const next = hovered || focused;
        if (next && (next === active || next === pending)) return;
        hide();
        if (!next) return;
        pending = next;
        timer = setTimeout(() => { pending = null; if (next.isConnected && next.getClientRects().length) show(next); }, 300);
    }
    const target = node => {
        const match = node instanceof Element ? node.closest("[data-tip]:not([data-tip-manual])") : null;
        if (match?.hasAttribute("data-tip-rail") && !document.querySelector("#sidebar-collapse")?.checked) return null;
        return match;
    };
    document.addEventListener("pointerover", event => {
        if (event.pointerType !== "touch") { hovered = target(event.target); update(); }
    });
    document.addEventListener("pointerout", event => { hovered = target(event.relatedTarget); update(); });
    document.addEventListener("focusin", event => { focused = target(event.target); update(); });
    document.addEventListener("focusout", event => { focused = target(event.relatedTarget); update(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); }, true);
    document.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    document.addEventListener("click", hide, true);
    prepare(document.body);
    new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
            if (node instanceof Element && node !== tip) prepare(node);
        if (active && !active.isConnected) hide();
    }).observe(document.body, {childList:true, subtree:true});
    window.PanelTooltips = {show, hide, reposition(value) { if (value) point = value; position(); }};
})();
