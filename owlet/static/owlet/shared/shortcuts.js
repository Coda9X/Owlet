/* Shared keycaps and panel keyboard shortcuts. */
window.PanelShortcuts = (() => {
    // Panel-wide shortcut catalog. Add new shortcuts here.
    const catalog = Object.freeze({
        search: ["Control", "K"],
        notifications: ["Control", "Alt", "N"],
        sidebar: ["Control", "B"],
        dismiss: ["Escape"],
        newUser: ["Control", "N"]
    });
    const bindings = new Map();
    const labels = {Control:"Ctrl", Alt:"Alt", Shift:"Shift", Meta:"Meta", ArrowUp:"↑", ArrowDown:"↓", Enter:"↵", Escape:"Esc"};
    const modifiers = ["Control", "Alt", "Shift", "Meta"];
    function render(element, keys) {
        element.classList.add("keycaps");
        element.dir = "ltr";
        element.setAttribute("aria-hidden", "true");
        element.replaceChildren(...keys.map(key => {
            const cap = document.createElement("kbd");
            cap.textContent = labels[key] || key;
            return cap;
        }));
        return element;
    }
    function hydrate(scope = document) {
        const nodes = [...scope.querySelectorAll("[data-keycaps]:not(.keycaps)")];
        if (scope.matches?.("[data-keycaps]:not(.keycaps)")) nodes.unshift(scope);
        nodes.forEach(node => render(node, node.dataset.keycaps.split(/\s+/)));
        const named = [...scope.querySelectorAll("[data-shortcut], [data-shortcut-keys]")];
        if (scope.matches?.("[data-shortcut], [data-shortcut-keys]")) named.unshift(scope);
        named.forEach(node => {
            const name = node.dataset.shortcut || node.dataset.shortcutKeys;
            if (!catalog[name]) return;
            if (node.dataset.shortcut) node.setAttribute("aria-keyshortcuts", catalog[name].join("+"));
            if (node.dataset.shortcutKeys && !node.classList.contains("keycaps")) renderNamed(node, name);
        });
    }
    function register(name, handler) {
        if (!catalog[name]) throw new Error("Unknown panel shortcut: " + name);
        bindings.set(catalog[name].join("+"), handler);
    }
    function renderNamed(element, name) {
        return render(element, catalog[name]);
    }
    document.addEventListener("keydown", event => {
        if (event.isComposing || event.defaultPrevented) return;
        const active = [event.ctrlKey, event.altKey, event.shiftKey, event.metaKey];
        const key = /^Key[A-Z]$/.test(event.code) ? event.code.slice(3) : event.key;
        const shortcut = [...modifiers.filter((_, i) => active[i]), key].join("+");
        const handler = bindings.get(shortcut);
        if (!handler) return;
        const action = handler(event);
        if (action) {
            event.preventDefault();
            if (!event.repeat) action();
        }
    });
    hydrate();
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
        if (node.nodeType === 1) hydrate(node);
    }))).observe(document.body, {childList:true, subtree:true});
    return {catalog, render, renderNamed, register};
})();
