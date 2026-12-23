import {build} from "esbuild";
import {copyFile, mkdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../static/owlet/video");
await mkdir(out, {recursive:true});
await build({entryPoints:[path.join(here, "engine.js")], bundle:true, format:"esm",
    platform:"browser", target:"es2022", outfile:path.join(out, "video-engine.js")});
await build({entryPoints:[path.join(here, "node_modules/@ffmpeg/ffmpeg/dist/esm/worker.js")],
    bundle:true, format:"esm", platform:"browser", target:"es2022", outfile:path.join(out, "ffmpeg-worker.js")});
for (const name of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) {
    await copyFile(path.join(here, "node_modules/@ffmpeg/core/dist/esm", name), path.join(out, name));
}
for (const [source, destination] of [
    ["@ffmpeg/core/LICENSE", "LICENSE-ffmpeg-core.txt"],
    ["@ffmpeg/ffmpeg/LICENSE", "LICENSE-ffmpeg-wrapper.txt"],
    ["mediabunny/LICENSE", "LICENSE-mediabunny.txt"]
]) await copyFile(path.join(here, "node_modules", source), path.join(out, destination));
