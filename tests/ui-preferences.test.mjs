import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../owlet/static/owlet/shared/ui-preferences.js", import.meta.url), "utf8");
function fixture(initial) {
    const values = new Map(initial ? [["admin-ui-theme", initial]] : []);
    const storage = {getItem:key => values.get(key) ?? null, setItem:(key, value) => values.set(key, value)};
    function load() {
        const properties = new Map();
        const root = {dataset:{}, style:{setProperty:(key, value) => properties.set(key, value)}};
        const window = {localStorage:storage};
        vm.runInNewContext(source, {window, document:{documentElement:root}});
        return {root, properties, preferences:window.OwletUiPreferences};
    }
    return {load, values};
}

test("legacy theme remains readable", () => {
    assert.equal(fixture("dark").load().root.dataset.theme, "dark");
    assert.equal(fixture("light").load().root.dataset.theme, "light");
});

test("theme, width and collapsed state survive reload and independent updates", () => {
    const f = fixture("dark");
    const {preferences} = f.load();
    preferences.update({sidebarWidth:214, sidebarCollapsed:true});
    preferences.update({theme:"light"});
    assert.deepEqual(JSON.parse(f.values.get("admin-ui-theme")),
        {theme:"light", sidebarWidth:214, sidebarCollapsed:true});
    const restored = f.load();
    assert.equal(restored.root.dataset.theme, "light");
    assert.equal(restored.properties.get("--sidebar-w"), "214px");
    assert.equal(restored.preferences.get().sidebarCollapsed, true);
    restored.preferences.update({sidebarCollapsed:false});
    assert.equal(f.load().preferences.get().sidebarWidth, 214);
});

test("invalid values and unavailable storage have safe defaults", () => {
    assert.equal(fixture("{broken").load().root.dataset.theme, "light");
    const {preferences} = fixture('{"sidebarWidth":9999,"sidebarCollapsed":"true"}').load();
    assert.equal(preferences.get().sidebarWidth, 260);
    assert.equal(preferences.get().sidebarCollapsed, false);
    const window = {get localStorage() { throw Error("unavailable"); }};
    const root = {dataset:{}, style:{setProperty() {}}};
    vm.runInNewContext(source, {window, document:{documentElement:root}});
    assert.doesNotThrow(() => window.OwletUiPreferences.update({theme:"dark"}));
});
