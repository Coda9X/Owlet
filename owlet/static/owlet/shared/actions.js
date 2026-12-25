/* Shared icon actions and image interaction defaults. */
(() => {
    const sprite = document.currentScript.dataset.trashSprite;
    const trash = '<svg class="action-icon panel-icon" width="24" height="24" data-trash-icon viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' + sprite + '"></use></svg>';
    const pen = '<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' + document.currentScript.dataset.penSprite + '"></use></svg>';
    window.PanelActions = {trash, pen};
    function prepare(root) {
        const selector = "button, a.btn";
        const nodes = [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
        for (const node of nodes) {
            if (node.matches('[data-modal-action], [data-delete-confirm], [data-action-composed]')) continue;
            if (node.dataset.trashReady) continue;
            const label = (node.getAttribute("aria-label") || node.textContent).trim();
            if (!/^(حذف|بله، حذف شود)/.test(label)) continue;
            node.dataset.trashReady = "1";
            if (!node.getAttribute("aria-label")) node.setAttribute("aria-label", label);
            node.dataset.tip = label;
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
