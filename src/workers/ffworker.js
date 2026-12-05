/* ffmpeg.wasm worker: loads ffmpeg-core (single-thread), runs ffprobe/ffmpeg, mounts Files without copying. */
let core = null, logs = [];
self.onmessage = async ({ data: { id, type, data } }) => {
  try {
    let res;
    if (type === 'load') {
      if (data.coreText) { // offline single file: code and wasm come as data
        const url = URL.createObjectURL(new Blob([data.coreText], { type: 'text/javascript' }));
        // WebKit/Safari: a worker on a file:// page may not load blob: URLs with importScripts ("Load failed").
        // Then the code is run directly; it defines the same global createFFmpegCore.
        try { importScripts(url); } catch (e) { (0, eval)(data.coreText); }
        core = await self.createFFmpegCore({ mainScriptUrlOrBlob: url + '#' + btoa(JSON.stringify({ wasmURL: '', workerURL: '' })), wasmBinary: data.wasmBinary });
      } else {
        importScripts(data.coreURL);
        core = await self.createFFmpegCore({ mainScriptUrlOrBlob: data.coreURL + '#' + btoa(JSON.stringify({ wasmURL: data.wasmURL, workerURL: '' })) });
      }
      core.setLogger((l) => { logs.push(l.message); });
      core.setProgress((p) => self.postMessage({ type: 'progress', data: p }));
      res = true;
    } else if (type === 'exec' || type === 'ffprobe') {
      logs = [];
      core.setTimeout(-1);
      if (type === 'exec') core.exec(...data.args); else core.ffprobe(...data.args);
      const ret = core.ret; core.reset();
      res = { ret, logs };
    } else if (type === 'mount') {
      try { core.FS.mkdir(data.dir); } catch (e) {}
      // WebKit/Safari on a file:// page cannot read the File inside the worker: then the page sends the bytes instead
      try { new FileReaderSync().readAsArrayBuffer(data.files[0].slice(0, 1)); }
      catch (e) { throw new Error('NOTREADABLE'); }
      core.FS.mount(core.FS.filesystems.WORKERFS, { files: data.files }, data.dir); res = true;
    } else if (type === 'unmount') {
      try { core.FS.unmount(data.dir); }
      catch (e) { try { for (const f of core.FS.readdir(data.dir)) if (f !== '.' && f !== '..') core.FS.unlink(data.dir + '/' + f); core.FS.rmdir(data.dir); } catch (x) {} }
      res = true;
    }
    else if (type === 'read') { res = core.FS.readFile(data.path); }
    else if (type === 'unlink') { core.FS.unlink(data.path); res = true; }
    else if (type === 'write') { const d = data.path.slice(0, data.path.lastIndexOf('/')); if (d) try { core.FS.mkdir(d); } catch (e) {} core.FS.writeFile(data.path, data.data); res = true; }
    self.postMessage({ id, type, data: res }, res instanceof Uint8Array ? [res.buffer] : []);
  } catch (e) { self.postMessage({ id, type: 'error', data: String(e && e.message || e) }); }
};
