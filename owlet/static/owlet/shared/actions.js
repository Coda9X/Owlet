/* Shared icon actions and image interaction defaults. */
(() => {
    const trash = '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6m4-6v6"/></svg>';
    window.PanelActions = {trash};
    function prepare(root) {
        const selector = "button, a.btn";
        const nodes = [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
        for (const node of nodes) {
            if (node.matches('[data-modal-action], [data-delete-confirm]')) continue;
            if (node.dataset.trashReady) continue;
            const label = (node.getAttribute("aria-label") || node.textContent).trim();
            if (!/^(حذف|بله، حذف شود)/.test(label)) continue;
            node.dataset.trashReady = "1";
            if (!node.getAttribute("aria-label")) node.setAttribute("aria-label", label);
            node.dataset.tip = label;
            node.title = label;
            node.innerHTML = trash;
            node.classList.add("btn--icon");
        }
    }
    prepare(document);
    new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes)
            if (node instanceof Element && node.isConnected) prepare(node);
    }).observe(document.body, {childList:true, subtree:true});
    for (const type of ["contextmenu", "dragstart", "selectstart"]) {
        document.addEventListener(type, event => {
            if (event.target instanceof Element && event.target.closest("img")) event.preventDefault();
        }, true);
    }
})();
