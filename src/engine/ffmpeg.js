/* Client for the ffmpeg.wasm worker (workers/ffworker.js). Files are mounted read-only via WORKERFS, never copied. */
(function (AA) {
  'use strict';

  class FFmpeg {
    constructor() {
      this.worker = null; this.n = 0; this.pending = new Map(); this.loaded = null; this.onProgress = null; this.mountN = 0;
      this.version = '';
    }
    async _start() {
      this.worker = new Worker(await AA.asset('ffworker.js'));
      this.worker.onmessage = ({ data }) => {
        if (data.type === 'progress') { if (this.onProgress) this.onProgress(data.data); return; }
        const p = this.pending.get(data.id); if (!p) return;
        this.pending.delete(data.id);
        data.type === 'error' ? p.reject(new Error(data.data)) : p.resolve(data.data);
      };
      this.worker.onerror = (e) => { for (const p of this.pending.values()) p.reject(new Error('ffmpeg-Worker: ' + (e.message || AA.t('Fehler')))); this.pending.clear(); };
    }
    call(type, data, transfer) {
      return new Promise((resolve, reject) => { const id = ++this.n; this.pending.set(id, { resolve, reject }); this.worker.postMessage({ id, type, data }, transfer || []); });
    }
    /** Stop the worker and free its memory (pending calls fail). */
    terminate() {
      try { this.worker && this.worker.terminate(); } catch (e) { }
      for (const p of this.pending.values()) p.reject(new Error(AA.t('Encoder neu gestartet')));
      this.pending.clear(); this.loaded = null;
    }
    load() {
      if (!this.loaded) {
        this.loaded = (async () => {
          await this._start();
          const coreText = await AA.assetData('ffmpeg-core.js');
          if (coreText != null) { // offline single file: hand the code to the worker directly
            const bin = await AA.assetData('ffmpeg-core.wasm');
            return this.call('load', { coreText: typeof coreText === 'string' ? coreText : new TextDecoder().decode(coreText), wasmBinary: bin });
          }
          return this.call('load', { coreURL: await AA.asset('ffmpeg-core.js'), wasmURL: await AA.asset('ffmpeg-core.wasm') });
        })()
          .then(async () => {
            const r = await this.call('exec', { args: ['-hide_banner', '-loglevel', 'info', '-version'] });
            const m = (r.logs || []).join('\n').match(/ffmpeg version (\S+)/); this.version = m ? m[1] : '?';
            const lib = (r.logs || []).find(l => /libavcodec/.test(l)); if (lib) this.libavcodec = lib.trim();
            return true;
          })
          .catch((e) => { this.loaded = null; try { this.worker.terminate(); } catch (x) { } throw e; });
      }
      return this.loaded;
    }
    /** Restart after a crash (ffmpeg.wasm state can be corrupted by an abort). */
    async restart() { try { this.worker.terminate(); } catch (e) { } this.loaded = null; return this.load(); }
    async mount(file) {
      const dir = '/in' + (++this.mountN);
      try { await this.call('mount', { dir, files: [file] }); }
      catch (e) {
        if (!/NOTREADABLE/.test(e.message)) throw e;
        // the worker may not read the file itself (WebKit/Safari, offline file): copy the bytes into ffmpeg's memory
        const buf = new Uint8Array(await file.arrayBuffer());
        await this.call('write', { path: dir + '/' + file.name, data: buf }, [buf.buffer]);
      }
      return { dir, path: dir + '/' + file.name };
    }
    unmount(dir) { return this.call('unmount', { dir }).catch(() => { }); }
    async probe(path) {
      const out = '/probe.json';
      await this.call('ffprobe', { args: ['-v', 'error', '-show_format', '-show_streams', '-show_chapters', '-of', 'json', path, '-o', out] });
      const raw = await this.call('read', { path: out });
      this.call('unlink', { path: out }).catch(() => { });
      return JSON.parse(new TextDecoder().decode(raw));
    }
    async exec(args) { return this.call('exec', { args }); }
    /**
     * Decode audio stream (index within audio streams) to planar Float32 without resampling or remixing.
     * opts: {stream, channels, maxSeconds}
     */
    async decode(path, opts) {
      const out = '/dec.raw';
      const args = ['-hide_banner', '-loglevel', 'info', '-i', path, '-map', '0:a:' + (opts.stream || 0), '-vn', '-sn', '-dn'];
      if (opts.maxSeconds) args.push('-t', String(opts.maxSeconds));
      args.push('-c:a', 'pcm_f32le', '-f', 'f32le', out);
      const r = await this.exec(args);
      let raw;
      try { raw = await this.call('read', { path: out }); }
      catch (e) { throw new Error('ffmpeg konnte nicht dekodieren:\n' + (r.logs || []).slice(-12).join('\n')); }
      this.call('unlink', { path: out }).catch(() => { });
      const nch = opts.channels, n = Math.floor(raw.byteLength / 4 / nch);
      const f = new Float32Array(raw.buffer, raw.byteOffset, n * nch);
      const ch = []; for (let c = 0; c < nch; c++) ch.push(new Float32Array(n));
      if (nch === 1) ch[0].set(f);
      else if (nch === 2) { const a = ch[0], b = ch[1]; for (let i = 0, j = 0; i < n; i++, j += 2) { a[i] = f[j]; b[i] = f[j + 1]; } }
      else for (let i = 0, j = 0; i < n; i++) for (let c = 0; c < nch; c++) ch[c][i] = f[j++];
      return { channels: ch, length: n, logs: r.logs, ret: r.ret };
    }
  }

  AA.FFmpeg = FFmpeg;
})(globalThis.AA = globalThis.AA || {});
