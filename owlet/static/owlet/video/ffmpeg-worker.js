// owlet/video-build/node_modules/@ffmpeg/ffmpeg/dist/esm/const.js
var CORE_VERSION = "0.13.0";
var CORE_URL = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/umd/ffmpeg-core.js`;
var CORE_JSPI_URL = CORE_URL.replace(/\.js$/, "-jspi.js");
var CORE_MT_URL = CORE_URL.replace("@ffmpeg/core@", "@ffmpeg/core-mt@");
var FFMessageType;
(function(FFMessageType2) {
  FFMessageType2["LOAD"] = "LOAD";
  FFMessageType2["EXEC"] = "EXEC";
  FFMessageType2["FFPROBE"] = "FFPROBE";
  FFMessageType2["OPEN"] = "OPEN";
  FFMessageType2["READ"] = "READ";
  FFMessageType2["WRITE"] = "WRITE";
  FFMessageType2["CLOSE"] = "CLOSE";
  FFMessageType2["WRITE_FILE"] = "WRITE_FILE";
  FFMessageType2["READ_FILE"] = "READ_FILE";
  FFMessageType2["DELETE_FILE"] = "DELETE_FILE";
  FFMessageType2["RENAME"] = "RENAME";
  FFMessageType2["CREATE_DIR"] = "CREATE_DIR";
  FFMessageType2["LIST_DIR"] = "LIST_DIR";
  FFMessageType2["DELETE_DIR"] = "DELETE_DIR";
  FFMessageType2["ERROR"] = "ERROR";
  FFMessageType2["DOWNLOAD"] = "DOWNLOAD";
  FFMessageType2["PROGRESS"] = "PROGRESS";
  FFMessageType2["LOG"] = "LOG";
  FFMessageType2["MOUNT"] = "MOUNT";
  FFMessageType2["UNMOUNT"] = "UNMOUNT";
})(FFMessageType || (FFMessageType = {}));

// owlet/video-build/node_modules/@ffmpeg/ffmpeg/dist/esm/utils.js
var toTransferList = (data, transfer = true) => transfer && data instanceof Uint8Array && data.buffer instanceof ArrayBuffer && data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? [data.buffer] : [];

// owlet/video-build/node_modules/@ffmpeg/ffmpeg/dist/esm/errors.js
var ERROR_UNKNOWN_MESSAGE_TYPE = new Error("unknown message type");
var ERROR_NOT_LOADED = new Error("ffmpeg is not loaded, call `await ffmpeg.load()` first");
var ERROR_TERMINATED = new Error("called FFmpeg.terminate()");
var ERROR_IMPORT_FAILURE = new Error("failed to import ffmpeg-core.js");
var ERROR_NOT_ISOLATED = new Error("@ffmpeg/core-mt needs SharedArrayBuffer: serve the page with the headers Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp (or credentialless), or use the single-threaded @ffmpeg/core");
var ERROR_WORKER = new Error("ffmpeg worker failed, most likely its script could not be loaded (network, CORS/CORP or 404)");
var ERROR_CRASHED = new Error("ffmpeg-core crashed; call load() to start a new one");

// owlet/video-build/node_modules/@ffmpeg/ffmpeg/dist/esm/worker.js
var ffmpeg;
var queue = Promise.resolve();
var load = async ({ coreURL: _coreURL, wasmURL: _wasmURL, threads }) => {
  if (ffmpeg)
    return false;
  const isBuiltinCore = !_coreURL || _coreURL === CORE_URL || _coreURL === CORE_JSPI_URL || _coreURL === CORE_MT_URL;
  _coreURL = _coreURL ?? CORE_URL;
  try {
    importScripts(_coreURL);
  } catch {
    if (isBuiltinCore)
      _coreURL = _coreURL.replace("/umd/", "/esm/");
    self.createFFmpegCore = (await import(
      /* @vite-ignore */
      /* turbopackIgnore: true */
      _coreURL
    )).default;
    if (!self.createFFmpegCore) {
      throw ERROR_IMPORT_FAILURE;
    }
  }
  const coreURL = _coreURL;
  const wasmURL = _wasmURL ? _wasmURL : _coreURL.replace(/.js$/g, ".wasm");
  const mainScriptUrlOrBlob = `${coreURL}#${btoa(JSON.stringify({ wasmURL }))}`;
  try {
    ffmpeg = await self.createFFmpegCore(coreURL.startsWith("file:") ? { locateFile: (path, prefix) => path.endsWith(".wasm") ? wasmURL : prefix + path } : { mainScriptUrlOrBlob });
  } catch (e) {
    if (e instanceof WebAssembly.CompileError || /magic/i.test(String(e))) {
      throw new Error(`${wasmURL} is not a WebAssembly file (${String(e)})`, { cause: e });
    }
    if (String(e).includes("not cross-origin isolated"))
      throw ERROR_NOT_ISOLATED;
    throw e;
  }
  if (threads !== void 0)
    ffmpeg.setThreads(threads);
  ffmpeg.setLogger((data) => self.postMessage({ type: FFMessageType.LOG, data }));
  ffmpeg.setProgress((data) => self.postMessage({
    type: FFMessageType.PROGRESS,
    data
  }));
  return true;
};
var exec = async ({ args, timeout = -1, abortFlag }) => {
  ffmpeg.setTimeout(timeout);
  if (abortFlag)
    ffmpeg.setAbortFlag(abortFlag);
  try {
    await ffmpeg.exec(...args);
    return ffmpeg.ret;
  } finally {
    ffmpeg.reset();
  }
};
var ffprobe = async ({ args, timeout = -1, abortFlag }) => {
  ffmpeg.setTimeout(timeout);
  if (abortFlag)
    ffmpeg.setAbortFlag(abortFlag);
  try {
    await ffmpeg.ffprobe(...args);
    return ffmpeg.ret;
  } finally {
    ffmpeg.reset();
  }
};
var writeFile = ({ path, data }) => {
  ffmpeg.FS.writeFile(path, data);
  return true;
};
var open = ({ path, flags }) => ffmpeg.FS.open(path, flags).fd;
var read = ({ fd, length, position }) => {
  const buffer = new Uint8Array(length);
  const count = ffmpeg.FS.read(ffmpeg.FS.getStreamChecked(fd), buffer, 0, length, position);
  return count < length ? buffer.slice(0, count) : buffer;
};
var write = ({ fd, data, position }) => ffmpeg.FS.write(ffmpeg.FS.getStreamChecked(fd), data, 0, data.length, position);
var close = ({ fd }) => {
  ffmpeg.FS.close(ffmpeg.FS.getStreamChecked(fd));
  return true;
};
var readFile = ({ path, encoding }) => ffmpeg.FS.readFile(path, { encoding });
var deleteFile = ({ path }) => {
  ffmpeg.FS.unlink(path);
  return true;
};
var rename = ({ oldPath, newPath }) => {
  ffmpeg.FS.rename(oldPath, newPath);
  return true;
};
var createDir = ({ path }) => {
  ffmpeg.FS.mkdir(path);
  return true;
};
var listDir = ({ path }) => {
  const names = ffmpeg.FS.readdir(path);
  const nodes = [];
  for (const name of names) {
    const stat = ffmpeg.FS.stat(`${path}/${name}`);
    const isDir = ffmpeg.FS.isDir(stat.mode);
    nodes.push({ name, isDir });
  }
  return nodes;
};
var deleteDir = ({ path }) => {
  ffmpeg.FS.rmdir(path);
  return true;
};
var mount = ({ fsType, options, mountPoint }) => {
  if (!Object.hasOwn(ffmpeg.FS.filesystems, fsType))
    return false;
  const fs = ffmpeg.FS.filesystems[fsType];
  ffmpeg.FS.mount(fs, options, mountPoint);
  return true;
};
var unmount = ({ mountPoint }) => {
  ffmpeg.FS.unmount(mountPoint);
  return true;
};
var ERRNO = {
  2: "EACCES: permission denied",
  8: "EBADF: bad file descriptor",
  10: "EBUSY: resource busy",
  20: "EEXIST: file already exists",
  28: "EINVAL: invalid argument",
  31: "EISDIR: is a directory",
  44: "ENOENT: no such file or directory",
  54: "ENOTDIR: not a directory",
  55: "ENOTEMPTY: directory not empty",
  63: "EPERM: operation not permitted"
};
var toError = (e) => {
  const errno = e?.errno;
  if (errno !== void 0)
    return new Error(`ErrnoError: ${ERRNO[errno] ?? `errno ${errno}`}`);
  if (e instanceof Error) {
    if (e.name === "RuntimeError")
      return new Error(`RuntimeError: ${e.message}`);
    return e;
  }
  return new Error(String(e));
};
var handleMessage = async ({ data: { id, type, data: _data } }) => {
  let data;
  try {
    if (type !== FFMessageType.LOAD && !ffmpeg)
      throw ERROR_NOT_LOADED;
    switch (type) {
      case FFMessageType.LOAD:
        data = await load(_data);
        break;
      case FFMessageType.EXEC:
        data = await exec(_data);
        break;
      case FFMessageType.FFPROBE:
        data = await ffprobe(_data);
        break;
      case FFMessageType.OPEN:
        data = open(_data);
        break;
      case FFMessageType.READ:
        data = read(_data);
        break;
      case FFMessageType.WRITE:
        data = write(_data);
        break;
      case FFMessageType.CLOSE:
        data = close(_data);
        break;
      case FFMessageType.WRITE_FILE:
        data = writeFile(_data);
        break;
      case FFMessageType.READ_FILE:
        data = readFile(_data);
        break;
      case FFMessageType.DELETE_FILE:
        data = deleteFile(_data);
        break;
      case FFMessageType.RENAME:
        data = rename(_data);
        break;
      case FFMessageType.CREATE_DIR:
        data = createDir(_data);
        break;
      case FFMessageType.LIST_DIR:
        data = listDir(_data);
        break;
      case FFMessageType.DELETE_DIR:
        data = deleteDir(_data);
        break;
      case FFMessageType.MOUNT:
        data = mount(_data);
        break;
      case FFMessageType.UNMOUNT:
        data = unmount(_data);
        break;
      default:
        throw ERROR_UNKNOWN_MESSAGE_TYPE;
    }
  } catch (e) {
    const error = toError(e);
    try {
      self.postMessage({
        id,
        type: FFMessageType.ERROR,
        data: error
      });
    } catch {
      self.postMessage({
        id,
        type: FFMessageType.ERROR,
        data: error.message || error.toString()
      });
    }
    return;
  }
  self.postMessage({ id, type, data }, toTransferList(data));
};
self.onmessage = (event) => {
  queue = queue.then(() => handleMessage(event)).catch(() => {
  });
};
