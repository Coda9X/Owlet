(() => {
    const tip = document.createElement("div");
    tip.className = "ui-tooltip";
    tip.id = "uiTooltip";
    tip.role = "tooltip";
    tip.hidden = true;
    document.body.append(tip);
    document.documentElement.classList.add("has-ui-tooltips");
    let active = null;
    let pending = null;
    let timer;
    let hovered = null;
    let focused = null;

    function prepare(root) {
        const nodes = [root, ...root.querySelectorAll("[title], button[aria-label], label[aria-label]")];
        for (const node of nodes) {
            if (!(node instanceof Element)) continue;
            const title = node.getAttribute("title");
            if (title) {
                if (!node.dataset.tip) node.dataset.tip = title;
                node.removeAttribute("title");
            }
            if (!node.dataset.tip && node.matches("button[aria-label], label[aria-label]"))
                node.dataset.tip = node.getAttribute("aria-label");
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
        active = null;
        tip.hidden = true;
    }

    function position() {
        if (!active || !active.isConnected || !active.getClientRects().length) { hide(); return; }
        const rect = active.getBoundingClientRect();
        const width = tip.offsetWidth;
        const height = tip.offsetHeight;
        const x = Math.max(8, Math.min(innerWidth - width - 8, rect.left + (rect.width - width) / 2));
        const below = rect.bottom + 8;
        const y = below + height <= innerHeight - 8 ? below : Math.max(8, rect.top - height - 8);
        tip.style.left = x + "px";
        tip.style.top = y + "px";
    }

    function update() {
        const next = hovered || focused;
        if (next && (next === active || next === pending)) return;
        hide();
        if (!next) return;
        pending = next;
        timer = setTimeout(() => {
            pending = null;
            if (!next.isConnected || !next.getClientRects().length) return;
            active = next;
            const label = next.matches('label[for="sidebar-collapse"]')
                ? (document.querySelector("#sidebar-collapse").checked ? "باز کردن" : "بستن")
                : next.dataset.tip;
            tip.replaceChildren(document.createTextNode(label || ""));
            if (next.dataset.shortcut && window.PanelShortcuts?.catalog[next.dataset.shortcut]) {
                tip.append(PanelShortcuts.renderNamed(document.createElement("span"), next.dataset.shortcut));
            }
            tip.hidden = false;
            const ids = (next.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
            next.setAttribute("aria-describedby", [...new Set([...ids, tip.id])].join(" "));
            position();
        }, 300);
    }

    const target = node => node instanceof Element ? node.closest("[data-tip]") : null;
    document.addEventListener("pointerover", event => {
        if (event.pointerType === "touch") return;
        hovered = target(event.target);
        update();
    });
    document.addEventListener("pointerout", event => {
        hovered = target(event.relatedTarget);
        update();
    });
    document.addEventListener("focusin", event => { focused = target(event.target); update(); });
    document.addEventListener("focusout", event => { focused = target(event.relatedTarget); update(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
    document.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    document.addEventListener("click", hide, true);
    prepare(document.body);
    new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
            if (node instanceof Element && node !== tip) prepare(node);
        if (active && !active.isConnected) hide();
    }).observe(document.body, {childList:true, subtree:true});
})();
