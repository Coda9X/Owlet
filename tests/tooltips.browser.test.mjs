import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shared = path.join(root, "owlet/static/owlet/shared");
const edge = process.env.EDGE_PATH || [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
].find(existsSync);
const fixture = `<!doctype html><html data-theme="dark"><head>
<link rel="stylesheet" href="/tooltips.css">
<link rel="stylesheet" href="/drawers.css">
<link rel="stylesheet" href="/motion.css">
<style>
:root { --bg-surface:#182235; --text-primary:white; --border-default:#345; --backdrop:#0008 }
body { margin:0; min-height:100vh }
.panel-drawer > header { height:60px }
.modal-test { position:fixed; inset:20px; overflow:auto; z-index:2000; background:#182235 }
</style></head><body>
<button id="outside" data-tip="Outside">Outside</button>
<dialog id="drawer" class="panel-drawer">
  <header><button id="close" aria-label="بستن اعلان‌ها">×</button></header>
  <div class="panel-drawer__body"><div style="height:1200px"></div>
    <button id="inside" data-tip="جزئیات">Details</button>
  </div>
</dialog>
<div id="custom" class="modal-test" hidden><button id="customButton" data-tip="تأیید">Confirm</button></div>
<button id="trash" aria-label="حذف فایل">حذف فایل</button>
<script src="/tooltips.js"></script>
<script src="/actions.js" data-trash-sprite="/linear.svg#trash-bin-minimalistic"></script>
<script src="/icon-motion.js" data-motion-library="/motions.js"></script>
</body></html>`;

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function connect(url) {
    const socket = new WebSocket(url);
    await once(socket, "open");
    let id = 0;
    const requests = new Map();
    socket.addEventListener("message", event => {
        const message = JSON.parse(event.data);
        const request = requests.get(message.id);
        if (!request) return;
        requests.delete(message.id);
        if (message.error) request.reject(Error(message.error.message));
        else request.resolve(message.result);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const requestId = ++id;
        requests.set(requestId, { resolve, reject });
        socket.send(JSON.stringify({ id: requestId, method, params }));
    });
    const evaluate = async expression => {
        const result = await send("Runtime.evaluate", {
            expression, awaitPromise: true, returnByValue: true
        });
        if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
        return result.result.value;
    };
    return { send, evaluate, close: () => socket.close() };
}

test("shared tooltips and trash motion work across overlays", { timeout: 30000 }, async () => {
    assert.ok(edge, "Set EDGE_PATH to a Chromium browser executable");
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), "owlet-tooltip-test-"));
    const allowed = new Set(["tooltips.css", "tooltips.js", "drawers.css", "motion.css", "actions.js", "icon-motion.js",
        "panel.css", "panel-extra.css", "gallery.css", "actions.css", "icons.css"]);
    const server = http.createServer(async (req, res) => {
        const name = new URL(req.url, "http://localhost").pathname.slice(1);
        if (!name) { res.writeHead(200, { "Content-Type": "text/html" }); res.end(fixture); return; }
        const file = name === "linear.svg" ? path.join(root, "node_modules/@icons-d2/svg/sprite/linear.svg") :
            name === "motions.js" ? path.join(root, "node_modules/@icons-d2/animated/dist/motions.js") :
            allowed.has(name) ? path.join(shared, name) : null;
        if (!file) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { "Content-Type": name.endsWith(".js") ? "text/javascript" :
            name.endsWith(".svg") ? "image/svg+xml" : "text/css" });
        res.end(await fs.readFile(file));
    });
    let browser, client;
    try {
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        browser = spawn(edge, [
            "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
            "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"
        ], { stdio: "ignore" });
        let port;
        for (let i = 0; i < 100; i++) {
            try {
                port = (await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0];
                break;
            } catch { await pause(100); }
        }
        assert.ok(port, "Browser debugging endpoint did not start");
        const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        client = await connect(pages.find(page => page.type === "page").webSocketDebuggerUrl);
        await client.send("Page.enable");
        await client.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
        for (let i = 0; i < 100; i++) {
            if (await client.evaluate("Boolean(window.PanelTooltips)")) break;
            await pause(50);
        }
        const geometry = `({
            page:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
            drawer:[drawer.scrollWidth,drawer.scrollHeight],
            body:[drawer.querySelector('.panel-drawer__body').scrollWidth,drawer.querySelector('.panel-drawer__body').scrollHeight],
            scroll:[drawer.scrollTop,drawer.querySelector('.panel-drawer__body').scrollTop]
        })`;
        await client.evaluate("drawer.showModal()");
        await pause(400);
        const before = await client.evaluate(geometry);
        await client.evaluate("document.querySelector('#close').dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}))");
        await pause(350);
        const native = await client.evaluate(`(() => {
            const tip = document.querySelector('#uiTooltip'), r = tip.getBoundingClientRect();
            return { open:tip.matches(':popover-open'), inDialog:drawer.contains(tip),
                inViewport:r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
                described:document.querySelector('#close').getAttribute('aria-describedby').includes(tip.id) };
        })()`);
        assert.deepEqual(native, { open:true, inDialog:true, inViewport:true, described:true });
        assert.deepEqual(await client.evaluate(geometry), before);

        await client.send("Emulation.setDeviceMetricsOverride", {
            width:360, height:420, deviceScaleFactor:1, mobile:false
        });
        await pause(100);
        assert.equal(await client.evaluate(`(() => {
            const r = document.querySelector('#uiTooltip').getBoundingClientRect();
            return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
        })()`), true);
        await client.send("Emulation.clearDeviceMetricsOverride");

        await client.evaluate("drawer.querySelector('.panel-drawer__body').scrollTop = 10000");
        const scrolled = await client.evaluate(geometry);
        await client.evaluate("PanelTooltips.show(document.querySelector('#inside'))");
        assert.deepEqual(await client.evaluate(geometry), scrolled);
        await client.evaluate("drawer.close()");
        await pause(100);
        assert.equal(await client.evaluate("document.querySelector('#uiTooltip').hidden"), true);

        await client.evaluate("custom.hidden = false; PanelTooltips.show(customButton)");
        assert.equal(await client.evaluate("document.querySelector('#uiTooltip').matches(':popover-open')"), true);
        await client.evaluate("PanelTooltips.hide(); outside.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}))");
        await pause(350);
        assert.equal(await client.evaluate("document.querySelector('#uiTooltip').matches(':popover-open')"), true);
        await client.evaluate("PanelTooltips.hide()");
        assert.equal(await client.evaluate("document.querySelector('#uiTooltip').hidden"), true);

        for (let i = 0; i < 100; i++) {
            if (await client.evaluate("Boolean(trash.querySelector('svg path'))")) break;
            await pause(50);
        }
        assert.equal(await client.evaluate("Boolean(trash.querySelector('svg path'))"), true);
        await client.evaluate("trash.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}))");
        await pause(60);
        assert.equal(await client.evaluate("trash.querySelector('svg').getAnimations({subtree:true}).length >= 2"), true);
        await client.evaluate("trash.click()");
        await pause(30);
        assert.equal(await client.evaluate("trash.querySelector('svg').getAnimations({subtree:true}).length >= 2"), true);
        await client.send("Emulation.setEmulatedMedia", {
            features:[{name:"prefers-reduced-motion", value:"reduce"}]
        });
        await client.evaluate("trash.click()");
        await pause(30);
        assert.equal(await client.evaluate(`(() => {
            const animations = trash.querySelector('svg').getAnimations({subtree:true});
            return animations.length > 0 && animations.every(a =>
                a.effect.getKeyframes().every(frame => !frame.transform));
        })()`), true);

        const sizes = await client.evaluate(`(async () => {
            for (const name of ['panel.css','panel-extra.css','gallery.css','actions.css','icons.css']) {
                await new Promise((resolve,reject) => {
                    const link=document.createElement('link'); link.rel='stylesheet'; link.href='/'+name;
                    link.onload=resolve; link.onerror=reject; document.head.append(link);
                });
            }
            const holder=document.createElement('div');
            holder.innerHTML='<aside><nav><svg class="panel-icon"></svg></nav></aside>'+
                '<div id="app"><div class="gallery-tabs"><button><svg class="gallery-icon panel-icon"></svg></button></div>'+
                '<div class="row-actions"><svg class="action-icon panel-icon"></svg></div>'+
                '<div class="gallery-tile__actions"><button><svg class="action-icon panel-icon"></svg></button></div></div>'+
                '<div class="sidebar-search"><button class="icon-btn"><svg class="panel-icon"></svg></button></div>';
            document.body.append(holder);
            return Array.from(holder.querySelectorAll('svg'), svg => {
                const r=svg.getBoundingClientRect(); return [r.width,r.height];
            });
        })()`);
        assert.deepEqual(sizes, Array.from({length:5}, () => [24,24]));
        const alignment = await client.evaluate(`(() => {
            const holder=document.createElement('div');
            holder.innerHTML='<input id="sidebar-collapse" type="checkbox"><aside><nav><section><ul>'+
                '<li><a><svg class="panel-icon"></svg><span>A</span></a></li>'+
                '<li><details open><summary><svg class="panel-icon"></svg><span>B</span><svg class="chev"></svg></summary></details></li>'+
                '<li><a><svg class="panel-icon"></svg><span>C</span></a></li></ul></section></nav></aside>';
            document.body.append(holder);
            return Array.from(holder.querySelectorAll('svg.panel-icon'), svg => {
                const r=svg.getBoundingClientRect(), parent=svg.parentElement.getBoundingClientRect();
                return {x:r.x+r.width/2, dy:r.y+r.height/2-parent.y-parent.height/2, width:r.width};
            });
        })()`);
        assert.ok(alignment.every(item => Math.abs(item.x-alignment[0].x)<0.5 &&
            Math.abs(item.dy)<0.5 && item.width===24));
    } finally {
        client?.close();
        if (browser && browser.exitCode === null) {
            browser.kill();
            await Promise.race([once(browser, "exit"), pause(3000)]);
        }
        server.close();
        // Only remove the unique profile created by this test.
        if (path.dirname(profile) === path.resolve(os.tmpdir()) &&
            path.basename(profile).startsWith("owlet-tooltip-test-")) {
            await fs.rm(profile, { recursive:true, force:true, maxRetries:5, retryDelay:200 });
        }
    }
});
