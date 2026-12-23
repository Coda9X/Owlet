# Browser video engines

Run `npm ci` and `node build.mjs` in this directory to rebuild the local browser assets.
The WebCodecs engine uses Mediabunny. The FFmpeg engine loads its single-threaded
WebAssembly core on demand in a worker. No third-party CDN is used at runtime.

Mediabunny is MPL-2.0. The FFmpeg wrapper is MIT. The published `@ffmpeg/core`
package is GPL-2.0-or-later and includes FFmpeg and external codecs. Review
distribution obligations before shipping the bundled binary. Corresponding build
sources and build scripts are maintained at
https://github.com/ffmpegwasm/ffmpeg.wasm and
https://github.com/FFmpeg/FFmpeg. Package versions are pinned by package-lock.json.
