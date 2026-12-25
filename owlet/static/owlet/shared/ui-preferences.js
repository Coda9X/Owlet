/* Panel appearance preferences, shared with the initial page paint. */
(() => {
    const key = "admin-ui-theme";
    const minSidebarWidth = 180, maxSidebarWidth = 260;
    function normalize(value) {
        if (typeof value === "string") value = {theme:value};
        if (!value || typeof value !== "object") value = {};
        const width = value.sidebarWidth;
        return {
            theme:value.theme === "dark" ? "dark" : "light",
            sidebarWidth:typeof width === "number" && Number.isFinite(width)
                ? Math.round(Math.max(minSidebarWidth, Math.min(maxSidebarWidth, width))) : null,
            sidebarCollapsed:value.sidebarCollapsed === true
        };
    }
    function read(storage) {
        try {
            const raw = storage.getItem(key);
            if (!raw) return normalize(null);
            if (raw === "dark" || raw === "light") return normalize(raw);
            return normalize(JSON.parse(raw));
        } catch (_) { return normalize(null); }
    }
    function write(storage, value) {
        const normalized = normalize(value);
        try { storage.setItem(key, JSON.stringify(normalized)); } catch (_) {}
        return normalized;
    }
    const api = {normalize, read, write, minSidebarWidth, maxSidebarWidth};
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (typeof window !== "undefined") {
        let storage;
        try { storage = window.localStorage; } catch (_) {}
        let state = read(storage);
        window.OwletUiPreferences = {
            ...api,
            get:() => ({...state}),
            update:patch => { state = write(storage, {...state, ...patch}); return {...state}; }
        };
        const root = document.documentElement;
        root.dataset.theme = state.theme;
        if (state.sidebarWidth !== null) root.style.setProperty("--sidebar-w", state.sidebarWidth + "px");
    }
})();
