function renderOperations(container) {
    container.replaceChildren(document.querySelector("#operationsTemplate").content.cloneNode(true));
    const module = container.querySelector(".queues-module");
    const syncTheme = () => {
        if (!module.isConnected) { observer.disconnect(); return; }
        module.dataset.theme = document.documentElement.dataset.theme || "light";
    };
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {attributes:true, attributeFilter:["data-theme"]});
    syncTheme();
    initializeQueues(module);
    // Keep the queue controls independent of the panel's delegated handlers.
    module.addEventListener("click", event => event.stopPropagation());
    module.addEventListener("keydown", event => event.stopPropagation());
}
