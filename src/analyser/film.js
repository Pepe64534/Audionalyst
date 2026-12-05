/* Picture strip for video files: the video frames under the audio lanes, each at its exact time stamp from the file,
   on the same time axis as the audio (for checking A/V sync by eye: flash frame against beep).
   Frames are decoded with a separate ffmpeg instance (so the analysis of other files is not held up) in chunks of
   CHUNK seconds, as small RGB pictures. The visible part is decoded first, the rest of the file in the background.
   Per frame we keep: time, brightness, and (for a while) its picture; and each frame squeezed to one pixel column for the zoomed-out view. */
(function (AA) {
  'use strict';
  const U = AA.ui;
  const CHUNK = 8;                 // seconds per decode job
  const TH_STRIP = 90, TH_FULL = 180; // picture height (pixels): strip under audio, video without audio
  const SPRITE_BUDGET = 128 * 1048576; // memory for full chunk pictures (bytes), oldest dropped first
  const DETAIL_PX = 28;            // from this frame width on screen every frame gets its own box
  const GRAB_W = 720;              // width of the picture for the measuring instruments (waveform monitor, vectorscope, histogram)
  const TYPE_CODE = { '?': 0, I: 1, P: 2, B: 3, S: 4, i: 5, p: 6, b: 7 }, TYPE_CHAR = ['?', 'I', 'P', 'B', 'S', 'i', 'p', 'b'];

  let engine = null, engineBusy = false;
  const eng = () => engine || (engine = new AA.FFmpeg());
  let spriteBytes = 0; const sprites = new Set(); // all full chunk pictures of all files (for the budget)

  class Film {
    /** doc: analyser document (probe, file, audioIndex, sr, length). vs: video stream from ffprobe. */
    constructor(doc, vs) {
      this.doc = doc; this.vs = vs; this.aIdx = doc.audioIndex || 0;
      const fmt = (doc.probe && doc.probe.format) || {};
      this.fmtStart = +fmt.start_time || 0;
      this.vStart = Number.isFinite(+vs.start_time) ? +vs.start_time : this.fmtStart;
      const rate = (r) => { const m = String(r || '').split('/'); const v = +m[0] / (+m[1] || 1); return Number.isFinite(v) && v > 0 ? v : 0; };
      this.fps = rate(vs.avg_frame_rate) || rate(vs.r_frame_rate) || 25;
      this.cfr = rate(vs.avg_frame_rate) > 0 && Math.abs(rate(vs.avg_frame_rate) - rate(vs.r_frame_rate)) < 1e-3;
      const sar = rate(vs.sample_aspect_ratio) || 1, w = +vs.width || 16, h = +vs.height || 9;
      const TH = this.TH = doc.noAudio ? TH_FULL : TH_STRIP;
      this.TW = Math.max(16, Math.min(TH * 4, Math.round(TH * w * sar / h / 2) * 2));
      this.dur = doc.length / doc.sr;
      this.K = Math.max(1, Math.ceil(this.dur / CHUNK));      // chunks 0 .. K-1 on the audio time axis
      this.chunks = new Map(); this.state = 'new'; this.err = ''; this.a0 = null; this.mount = null; this.done = 0;
      this.onUpdate = null; this.want = null;
    }
    static forDoc(doc) {
      const streams = (doc.probe && doc.probe.streams) || [];
      const vs = streams.find(s => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
      if (!vs || !doc.length) return null;
      if (!doc.film || doc.film.aIdx !== (doc.audioIndex || 0) || doc.film.dur !== doc.length / doc.sr) { if (doc.film) doc.film.close(); doc.film = new Film(doc, vs); }
      return doc.film;
    }
    close() {
      this.closed = true;
      for (const c of this.chunks.values()) dropSprite(c);
      if (this.mount && engine) engine.unmount(this.mount.dir);
      this.mount = null;
    }
    progress() { return this.K ? this.done / this.K : 0; }

    async init() {
      const ff = eng();
      await ff.load();
      this.mount = await ff.mount(this.doc.file);
      // time of the first decoded audio frame: the analyser's sample 0 (the audio is decoded without -copyts);
      // without audio the time axis starts at the first video frame
      if (this.doc.noAudio) { this.a0 = this.vStart; return; }
      const r = await ff.exec(['-hide_banner', '-loglevel', 'info', '-copyts', '-i', this.mount.path, '-map', '0:a:' + this.aIdx, '-af', 'ashowinfo', '-frames:a', '1', '-f', 'null', '-']);
      const m = (r.logs || []).join('\n').match(/n:\s*0\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.e+-]+)/);
      this.a0 = m ? parseFloat(m[1]) : this.fmtStart;
    }

    /** Decode chunk k (time CHUNK*k .. CHUNK*(k+1) on the audio axis). */
    async decode(k) {
      const c = this.chunk(k), first = k === 0, last = k === this.K - 1;
      const S = this.a0 + k * CHUNK, E = S + CHUNK;
      const r = await this.decodeRange(S, E, this.TW, this.TH, first, last);
      this.store(c, r);
      if (!c.data) { c.data = true; this.done++; }
      this.tagTypes(c);
      trimSprites();
    }
    /** Frames with time stamps in S..E (file time, seconds) as RGBA pictures of W×H. first/last: open start/end. */
    /** yuv: also deliver the pictures as Y'CbCr straight from the decoder (r.yc[i] = {Y, Cb, Cr}, Y' 0..1 from
        black to white, Cb/Cr ±0.5; values below black and above white are kept). For the measuring instruments. */
    async decodeRange(S, E, W, H, first, last, yuv) {
      return this.vs.codec_name === 'av1' ? this.decodeWC(S, E, W, H, first, last, yuv) : this.decodeFF(S, E, W, H, first, last, yuv);
    }
    /** Bit depth and range of the stream; yuv: false if the stream is not Y'CbCr (RGB sources keep the RGB path). */
    yuvFormat() {
      const pf = String(this.vs.pix_fmt || ''), m = pf.match(/p(9|10|12|14|16)(le|be)?$/), bits = m ? +m[1] : 8;
      const full = /^yuvj/.test(pf) || this.vs.color_range === 'pc';
      return { yuv: /^(yuv|nv|p0|p2|gray)/.test(pf), bits: bits > 8 ? Math.min(16, bits === 9 ? 10 : bits === 14 ? 16 : bits) : 8, full };
    }
    async decodeFF(S, E, W, H, first, last, yuv) {
      const yf = yuv ? this.yuvFormat() : null; if (yf && !yf.yuv) yuv = false;
      const ff = eng();
      const trim = first && last ? '' : `trim=${first ? '' : 'start=' + S.toFixed(6)}${!first && !last ? ':' : ''}${last ? '' : 'end=' + E.toFixed(6)},`;
      const out = '/film.raw', fpsTol = 1.5 / this.fps;
      // Y'CbCr: 4:4:4 in the bit depth of the stream, range unchanged (in_range = out_range), nothing clipped
      const rg = yuv ? (yf.full ? 'pc' : 'tv') : '', ofmt = yuv ? 'yuv444p' + (yf.bits > 8 ? yf.bits + 'le' : '') : '';
      const vf = yuv ? `${trim}scale=${W}:${H}:flags=area+accurate_rnd+full_chroma_int:in_range=${rg}:out_range=${rg},format=${ofmt},showinfo`
        : `${trim}scale=${W}:${H}:flags=area+accurate_rnd+full_chroma_int:in_color_matrix=${this.swsMatrix()},format=rgb24,showinfo`;
      // seek a little before the range (demuxers land on a key frame at or before the point); trim cuts exactly
      for (const margin of [3, 12, null]) {
        const seek = first || margin == null ? 0 : S - this.fmtStart - margin;
        const args = ['-hide_banner', '-loglevel', 'info', '-copyts'];
        if (seek > 0) args.push('-ss', seek.toFixed(3), '-noaccurate_seek');
        args.push('-i', this.mount.path, '-map', '0:' + this.vs.index, '-an', '-sn', '-dn', '-vsync', 'passthrough',
          '-vf', vf, '-f', 'rawvideo', '-y', out);
        const r = await ff.exec(args);
        const ts = [], types = [];
        for (const l of r.logs || []) {
          const mm = l.match(/^\s*n:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.e+-]+)/);
          if (mm) { ts.push(parseFloat(mm[1])); const ty = l.match(/\btype:([A-Z?])/); types.push(ty ? ty[1] : '?'); }
        }
        let raw = null;
        try { raw = await ff.call('read', { path: out }); } catch (e) { raw = new Uint8Array(0); }
        ff.call('unlink', { path: out }).catch(() => { });
        // landed after the start of the range (inexact seeking, e.g. MPEG-TS): try again from further back
        if (seek > 0 && (!ts.length || ts[0] > S + fpsTol) && this.vStart < S) continue;
        const bps = yuv && yf.bits > 8 ? 2 : 1, fb = W * H * 3 * bps, n = Math.min(ts.length, Math.floor(raw.byteLength / fb));
        // nothing decoded although the video runs here: the codec cannot be decoded by this ffmpeg
        if (!n && (r.logs || []).some(l => /Error while decoding|Decoder .* not found|Conversion failed/.test(l)))
          throw new Error(AA.t('Video-Codec {c} lässt sich hier nicht dekodieren', { c: String(this.vs.codec_name || '?').toUpperCase() }));
        if (yuv) {
          const P = W * H, src = bps === 2 ? new Uint16Array(raw.buffer, raw.byteOffset, (raw.byteLength >> 1)) : raw, yc = [];
          const rgba = new Uint8ClampedArray(n * P * 4), mat = AA.scopes.matrixOf(this.vs);
          for (let i = 0; i < n; i++) {
            const o = i * P * 3, c = ycNorm(src.subarray(o, o + P), src.subarray(o + P, o + 2 * P), src.subarray(o + 2 * P, o + 3 * P), yf.bits, yf.full);
            yc.push(c); yccToRgba(c, mat, rgba.subarray(i * P * 4, (i + 1) * P * 4));
          }
          return { n, ts: ts.slice(0, n), types: types.slice(0, n), rgba, yc, W, H };
        }
        const rgba = new Uint8ClampedArray(n * W * H * 4);
        for (let p = 0, q = 0, m = n * W * H; p < m; p++, q += 3) { const o = p * 4; rgba[o] = raw[q]; rgba[o + 1] = raw[q + 1]; rgba[o + 2] = raw[q + 2]; rgba[o + 3] = 255; }
        return { n, ts: ts.slice(0, n), types: types.slice(0, n), rgba, W, H };
      }
      return { n: 0, ts: [], types: [], rgba: new Uint8ClampedArray(0), W, H };
    }
    /** YCbCr matrix for the conversion to RGB, the same one the scopes use to compute back (untagged: SD BT.601,
        HD BT.709, as players do). Without full_chroma_int swscale converts 4:2:0 to RGB about 1 % too dark
        (white 253 instead of 255); accurate_rnd avoids further rounding errors. */
    swsMatrix() { return { '709': 'bt709', '601': 'bt601', '2020': 'bt2020' }[AA.scopes.matrixOf(this.vs)] || 'bt709'; }
    /** AV1 (not in this ffmpeg): ffmpeg only copies the packets into an IVF file, the browser decodes them (WebCodecs). */
    async decodeWC(S, E, W, H, first, last, yuv) {
      const ff = eng(), codec = await this.wcCodec(), fpsTol = 1.5 / this.fps;
      for (const margin of [3, 12, null]) {
        const seek = first || margin == null ? 0 : S - this.fmtStart - margin;
        const args = ['-hide_banner', '-loglevel', 'error', '-copyts'];
        if (seek > 0) args.push('-ss', seek.toFixed(3), '-noaccurate_seek');
        if (!last) args.push('-t', (E - this.fmtStart - Math.max(0, seek) + 1).toFixed(3));
        args.push('-i', this.mount.path, '-map', '0:' + this.vs.index, '-c:v', 'copy', '-an', '-sn', '-dn', '-f', 'ivf', '-y', '/film.ivf');
        await ff.exec(args);
        let ivf = null;
        try { ivf = await ff.call('read', { path: '/film.ivf' }); } catch (e) { ivf = new Uint8Array(0); }
        ff.call('unlink', { path: '/film.ivf' }).catch(() => { });
        const keep = (t) => (first || t >= S - 1e-6) && (last || t < E - 1e-6);
        const fr = await wcDecodeIvf(ivf, codec, W, H, keep, yuv ? AA.scopes.matrixOf(this.vs) : null);
        if (seek > 0 && (!fr.length || fr[0].t > S + fpsTol) && this.vStart < S) continue;
        const n = fr.length, rgba = new Uint8ClampedArray(n * W * H * 4);
        fr.forEach((f, i) => rgba.set(f.px, i * W * H * 4));
        return { n, ts: fr.map(f => f.t), types: fr.map(f => f.key ? 'I' : '?'), rgba, yc: yuv ? fr.map(f => f.yc || null) : undefined, W, H };
      }
      return { n: 0, ts: [], types: [], rgba: new Uint8ClampedArray(0), W, H };
    }
    async wcCodec() {
      if (this._wc) return this._wc;
      const no = () => new Error(AA.t('Video-Codec {c} lässt sich hier nicht dekodieren', { c: 'AV1' }) + ' – ' + AA.t('dieser Browser kann AV1 nicht abspielen'));
      if (typeof VideoDecoder === 'undefined') throw no();
      const vs = this.vs, bd = /12/.test(vs.pix_fmt || '') ? '12' : /10/.test(vs.pix_fmt || '') ? '10' : '08';
      const prof = /high/i.test(vs.profile || '') ? 1 : /prof/i.test(vs.profile || '') ? 2 : 0, lv = String(Math.max(0, Math.min(31, +vs.level >= 0 ? +vs.level : 8))).padStart(2, '0');
      for (const codec of [`av01.${prof}.${lv}M.${bd}`, `av01.${prof}.${lv}H.${bd}`, 'av01.0.08M.' + bd, 'av01.0.08M.08', 'av01.0.15M.10']) {
        try { const s = await VideoDecoder.isConfigSupported({ codec, codedWidth: +vs.width || undefined, codedHeight: +vs.height || undefined }); if (s && s.supported) return (this._wc = codec); } catch (e) { }
      }
      throw no();
    }
    /** One frame (the one shown at axis time t) in a larger size, for the measuring instruments. */
    async grab(t) {
      const f = this.frameAt(t); if (!f) return null;
      const vs = this.vs, sar = (() => { const m = String(vs.sample_aspect_ratio || '1:1').split(':'); return (+m[0] / (+m[1] || 1)) || 1; })();
      const w0 = Math.round((+vs.width || 640) * sar), h0 = +vs.height || 360;
      const W = Math.max(16, Math.min(GRAB_W, Math.round(w0 / 2) * 2)), H = Math.max(16, Math.round(W * h0 / w0 / 2) * 2);
      const T = f.t0 + this.a0, d = 0.4 / this.fps;
      const r = await this.decodeRange(T - d, T + d, W, H, false, false, true);
      if (!r.n) return null;
      let best = 0; for (let i = 1; i < r.n; i++) if (Math.abs(r.ts[i] - T) < Math.abs(r.ts[best] - T)) best = i;
      // yc: Y'CbCr straight from the decoder (exact, below black / above white kept); without it the scopes compute back from RGB
      return { t0: f.t0, w: W, h: H, data: r.rgba.slice(best * W * H * 4, (best + 1) * W * H * 4), yc: r.yc ? r.yc[best] || null : null, type: r.types[best], full: [+vs.width, +vs.height] };
    }
    /** Packet list of the video stream (time, size, key frame): frame sizes and bitrate. Only reads the file, no decoding. */
    async loadPackets() {
      const ff = eng(), out = '/pk.csv';
      await ff.call('ffprobe', { args: ['-v', 'error', '-select_streams', String(this.vs.index), '-show_entries', 'packet=pts,dts,size,flags', '-of', 'csv=p=0', this.mount.path, '-o', out] });
      let raw; try { raw = await ff.call('read', { path: out }); } catch (e) { raw = new Uint8Array(0); }
      ff.call('unlink', { path: out }).catch(() => { });
      const tbm = String(this.vs.time_base || '1/1000').split('/'), tb = +tbm[0] / (+tbm[1] || 1);
      const rows = [];
      for (const l of new TextDecoder().decode(raw).split('\n')) {
        const p = l.split(','); if (p.length < 4) continue;
        const ts = p[0] !== 'N/A' ? +p[0] : +p[1]; if (!Number.isFinite(ts)) continue;
        rows.push([ts * tb - this.a0, +p[2] || 0, p[3].indexOf('K') >= 0 ? 1 : 0]);
      }
      rows.sort((a, b) => a[0] - b[0]);
      const n = rows.length, pk = { n, t: new Float64Array(n), size: new Uint32Array(n), key: new Uint8Array(n), type: new Uint8Array(n), cum: new Float64Array(n + 1), maxSize: 1, maxRate: 1 };
      rows.forEach((r, i) => { pk.t[i] = r[0]; pk.size[i] = r[1]; pk.key[i] = r[2]; pk.cum[i + 1] = pk.cum[i] + r[1]; if (r[1] > pk.maxSize) pk.maxSize = r[1]; });
      this.pk = pk;
      for (let tt = 0; tt < this.dur; tt += 0.25) pk.maxRate = Math.max(pk.maxRate, this.rateAt(tt));
      for (const c of this.chunks.values()) if (c.data) this.tagTypes(c);
    }
    /** Video bitrate (bit/s) over one second around axis time t, from the packet sizes. */
    rateAt(t) {
      const pk = this.pk; if (!pk || !pk.n) return 0;
      const a = lowerBound(pk.t, t - 0.5), b = lowerBound(pk.t, t + 0.5);
      return (pk.cum[b] - pk.cum[a]) * 8;
    }
    /** Packet index of the frame shown at axis time t (-1: none). */
    packetAt(t) {
      const pk = this.pk; if (!pk || !pk.n) return -1;
      const i = lowerBound(pk.t, t + 1e-6) - 1;
      return i >= 0 && t - pk.t[i] < 2 / this.fps + 1 ? i : -1;
    }
    /** Frame types (I/P/B) come from the decoder: copy them to the packets of chunk c. */
    tagTypes(c) {
      const pk = this.pk; if (!pk || !c.ft) return;
      const tol = 0.4 / this.fps;
      for (let i = 0; i < c.t.length; i++) {
        const j = lowerBound(pk.t, c.t[i] - tol);
        if (j < pk.n && Math.abs(pk.t[j] - c.t[i]) <= tol) pk.type[j] = c.ft[i];
      }
    }
    /** HDR data of the first frame (mastering display, content light level, HDR10+, Dolby Vision). */
    async loadHdr() {
      const ff = eng(), out = '/hdr.json';
      try {
        await ff.call('ffprobe', { args: ['-v', 'error', '-select_streams', String(this.vs.index), '-read_intervals', '%+#1', '-show_frames', '-of', 'json', this.mount.path, '-o', out] });
        const raw = await ff.call('read', { path: out }); ff.call('unlink', { path: out }).catch(() => { });
        const j = JSON.parse(new TextDecoder().decode(raw)), fr = (j.frames || [])[0];
        this.hdr = (fr && fr.side_data_list) || [];
      } catch (e) { this.hdr = []; }
      this.onInfo && this.onInfo();
    }
    /** Keep the decoded pictures of a range in chunk c (small pictures, brightness, squeezed columns). */
    store(c, r) {
      const { n, W: TW, H: TH, rgba } = r;
      dropSprite(c);
      c.t = new Float64Array(n); c.y = new Float32Array(n); c.ft = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        c.t[i] = r.ts[i] - this.a0; c.ft[i] = TYPE_CODE[r.types[i]] || 0;
        let sum = 0;
        for (let p = 0, o = i * TW * TH * 4; p < TW * TH; p++, o += 4) sum += 0.2126 * rgba[o] + 0.7152 * rgba[o + 1] + 0.0722 * rgba[o + 2];
        c.y[i] = sum / (TW * TH * 255);
      }
      c.sprite = toCanvas(rgba, n, TW, TH); c.used = performance.now(); spriteBytes += n * TW * TH * 4; sprites.add(c); c.bytes = n * TW * TH * 4;
      // for the zoomed-out view: each frame squeezed to one pixel column (average colour of every picture row); small, kept
      const prof = new Uint8ClampedArray(n * TH * 4);
      for (let i = 0; i < n; i++) for (let y = 0; y < TH; y++) {
        let R = 0, G = 0, B = 0;
        for (let x = 0, o = i * TW * TH * 4 + y * TW * 4; x < TW; x++, o += 4) { R += rgba[o]; G += rgba[o + 1]; B += rgba[o + 2]; }
        const q = (i * TH + y) * 4; prof[q] = R / TW; prof[q + 1] = G / TW; prof[q + 2] = B / TW; prof[q + 3] = 255;
      }
      c.prof = prof;
      // pictures kept for the zoomed-out view: one per calm stretch (new one when the picture changes, at least every 2 s)
      const keep = [], keepOf = new Int32Array(n), PB = TH * 4;
      for (let i = 0; i < n; i++) {
        const j = keep.length ? keep[keep.length - 1] : -1;
        if (j < 0 || c.t[i] - c.t[j] >= 2 || profDiff(prof, i * PB, prof, j * PB, PB) > 10) keep.push(i);
        keepOf[i] = keep.length - 1;
      }
      const fbr = TW * TH * 4, kr = new Uint8ClampedArray(keep.length * fbr);
      keep.forEach((i, m) => kr.set(rgba.subarray(i * fbr, (i + 1) * fbr), m * fbr));
      c.keepOf = keepOf; c.keepSprite = toCanvas(kr, keep.length, TW, TH);
    }
    chunk(k) { let c = this.chunks.get(k); if (!c) { c = { k, data: false, sprite: null, prof: null, keepOf: null, keepSprite: null, t: null, y: null }; this.chunks.set(k, c); } return c; }

    /** Which chunk to decode next: visible ones first (with pictures when every frame is shown), then the rest in order. */
    pick() {
      const w = this.want; if (!w || this.noDecode) return -1;
      const k0 = Math.max(0, Math.floor(w.t0 / CHUNK)), k1 = Math.min(this.K - 1, Math.floor(w.t1 / CHUNK));
      const vis = []; for (let k = k0; k <= k1; k++) vis.push(k);
      const mid = (k0 + k1) / 2; vis.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
      for (const k of vis) { const c = this.chunks.get(k); if (!c || !c.data || (w.detail && !c.sprite)) return k; }
      // one page left and right, then the whole file
      const span = k1 - k0 + 1;
      for (let d = 1; d <= span; d++) for (const k of [k1 + d, k0 - d]) { if (k < 0 || k >= this.K) continue; const c = this.chunks.get(k); if (!c || !c.data || (w.detail && !c.sprite)) return k; }
      for (let k = 0; k < this.K; k++) { const c = this.chunks.get(k); if (!c || !c.data) return k; }
      return -1;
    }
    /** Keep the (one) decoder busy while there is something to do for the strip that is on screen. */
    async pump() {
      if (engineBusy || this.closed || this.state === 'error') return;
      engineBusy = true;
      try {
        if (this.state === 'new') { this.state = 'loading'; await this.init(); this.state = 'ready'; await this.loadHdr(); }
        if (this.vs.codec_name === 'av1' && !this.wcChecked) { this.wcChecked = true; try { await this.wcCodec(); } catch (e) { this.noDecode = e.message; this.onUpdate && this.onUpdate(); } }
        if (this.wantPk && !this.pk) {
          try { await this.loadPackets(); } catch (e) { console.warn('Frame-Liste:', e); this.pk = { n: 0 }; }
          this.onUpdate && this.onUpdate();
        } else if (this.grabReq) {
          const g = this.grabReq; this.grabReq = null; let img = null;
          try { img = await this.grab(g.t); } catch (e) { console.warn('Messbild:', e); }
          g.resolve(img);
        } else {
          const k = this.pick();
          if (k >= 0) { await this.decode(k); this.onUpdate && this.onUpdate(); }
        }
      } catch (e) {
        console.warn('Bildleiste:', e);
        this.state = 'error'; this.err = (e && e.message) || String(e);
        try { await eng().restart(); } catch (x) { }
        if (this.mount) this.mount = null;
        if (this.grabReq) { this.grabReq.resolve(null); this.grabReq = null; }
        this.onUpdate && this.onUpdate();
      } finally { engineBusy = false; }
      if (!this.closed && this.state !== 'error' && (this.grabReq || (this.wantPk && !this.pk) || (this.active && this.pick() >= 0))) setTimeout(() => this.pump(), 0);
    }
    failed() { return this.state === 'error' || !!this.noDecode; }
    errText() { return String(this.err || this.noDecode || '').split('\n')[0]; }
    /** Ask for a large picture of the frame at axis time t (for the measuring instruments); an older request is dropped. */
    requestGrab(t) {
      if (this.grabReq) this.grabReq.resolve(null);
      if (this.state === 'error' || this.noDecode) return Promise.resolve(null);
      return new Promise((resolve) => { this.grabReq = { t, resolve }; this.pump(); });
    }
    /** Type letter (I, P, B …) of packet i; '' when not known yet. */
    typeOf(i) { const pk = this.pk; if (!pk || i < 0) return ''; const ty = pk.type[i]; return ty ? TYPE_CHAR[ty] : pk.key[i] ? 'I' : ''; }

    /** Frame at axis time t (seconds): { c, i } or null; only from decoded chunks. */
    frameAt(t) {
      for (const k of [Math.floor(t / CHUNK), Math.floor(t / CHUNK) - 1, Math.floor(t / CHUNK) + 1]) {
        const c = this.chunks.get(k); if (!c || !c.data || !c.t.length) continue;
        let lo = 0, hi = c.t.length - 1;
        // before the very first frame (the video starts a little after the audio, e.g. 5 ms): show the first frame
        if (t < c.t[0]) { if (c.k === 0 && t >= 0 && c.t[0] - t < 1 / this.fps) hi = 0; else continue; }
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c.t[m] <= t) lo = m; else hi = m - 1; }
        const end = lo + 1 < c.t.length ? c.t[lo + 1] : this.nextStart(c);
        if (t < end) return { c, i: lo, t0: c.t[lo], t1: end };
      }
      return null;
    }
    nextStart(c) { const n = this.chunks.get(c.k + 1); return n && n.data && n.t.length ? n.t[0] : c.t[c.t.length - 1] + 1 / this.fps; }
    frameNo(t) { return Math.round((t + this.a0 - this.vStart) * this.fps); }
    label(t) { return this.cfr ? '#' + this.frameNo(t) : U.num(t, 3) + ' s'; }

    /** Draw the strip into lane ln. v: the display (time axis), lumaOn: brightness line. */
    draw(ctx, ln, w, v, css, lumaOn) {
      const GUT = AA.Display.GUT, sr = this.doc.sr, cw = w - GUT;
      // a tall lane (video without audio, or dragged high): large picture of the current frame on top, the strip below
      if (ln.h > 320 && AA.FILM_PREVIEW !== false) {
        const band = Math.round(Math.min(220, ln.h * 0.32)), top = { y: ln.y, h: ln.h - band };
        this.previewRect = top; // drawn on the overlay (it follows the mouse and the play line without redrawing the lanes)
        ln = { type: 'film', y: ln.y + top.h, h: band };
      } else this.previewRect = null;
      ctx.save();
      ctx.fillStyle = css.lane2 || css.lane; ctx.fillRect(GUT, ln.y, cw, ln.h);
      ctx.fillStyle = css.panel2; ctx.fillRect(0, ln.y, GUT - 1, ln.h);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = css.ink; ctx.font = '600 12px ' + U.cssVar('--font');
      ctx.fillText(AA.t('Bild'), GUT / 2, ln.y + ln.h / 2 - 7);
      ctx.fillStyle = css.ink2; ctx.font = '10px ' + U.cssVar('--mono');
      const p = this.progress();
      ctx.fillText(this.failed() ? '!' : p < 1 ? Math.floor(p * 100) + ' %' : U.num(this.fps, this.fps % 1 ? 3 : 0) + ' fps', GUT / 2, ln.y + ln.h / 2 + 8);
      ctx.beginPath(); ctx.rect(GUT, ln.y, cw, ln.h - 1); ctx.clip();
      const t0 = v.start / sr, t1 = (v.start + cw * v.spp) / sr, x = (t) => GUT + (t * sr - v.start) / v.spp;
      const fpx = sr / this.fps / v.spp, detail = fpx >= DETAIL_PX;
      this.want = { t0, t1, detail };
      const ty = ln.y + 4, H = ln.h - 19, tw = Math.round(H * this.TW / this.TH);
      ctx.imageSmoothingEnabled = true;
      ctx.font = '10px ' + U.cssVar('--mono'); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      if (this.failed()) {
        ctx.fillStyle = css.ink2; ctx.fillText(AA.t('Videobilder ließen sich nicht lesen: {e}', { e: this.errText() }), GUT + 8, ln.y + ln.h / 2 + 4);
      } else if (detail) {
        // every frame in its own box, from its time stamp to the next one
        for (let k = Math.max(0, Math.floor(t0 / CHUNK) - 1); k <= Math.min(this.K - 1, Math.floor(t1 / CHUNK)); k++) {
          const c = this.chunks.get(k); if (!c || !c.data) continue;
          if (c.sprite) c.used = performance.now();
          for (let i = 0; i < c.t.length; i++) {
            const a = c.t[i], b = i + 1 < c.t.length ? c.t[i + 1] : this.nextStart(c);
            if (b < t0 || a > t1) continue;
            const x0 = x(a), x1 = x(b), bw = x1 - x0 - 2;
            if (c.sprite) {
              const h = Math.min(H, bw * this.TH / this.TW), iw = h * this.TW / this.TH;
              const [sx, sy] = spritePos(i, this.TW, this.TH);
              ctx.drawImage(c.sprite, sx, sy, this.TW, this.TH, x0 + 1 + (bw - iw) / 2, ty + (H - h) / 2, iw, h);
            }
            ctx.fillStyle = css.ink2; ctx.fillRect(Math.round(x0), ln.y, 1, ln.h);
            if (bw > 30) ctx.fillText(this.label(a), x0 + 4, ln.y + ln.h - 4);
          }
        }
      } else {
        // zoomed out: picture strip, every pixel column shows the brightest frame of its time span squeezed to one
        // column, so no frame is skipped (a single flash frame becomes a bright line, a cut a change of colour)
        const nc = Math.ceil(cw), best = new Float32Array(nc).fill(-1), from = new Array(nc), idx = new Int32Array(nc), chunkOf = new Map();
        for (let k = Math.max(0, Math.floor(t0 / CHUNK) - 1); k <= Math.min(this.K - 1, Math.floor(t1 / CHUNK)); k++) {
          const c = this.chunks.get(k); if (!c || !c.data) continue;
          chunkOf.set(c.prof, c);
          for (let i = 0; i < c.t.length; i++) {
            const a = c.t[i], b = i + 1 < c.t.length ? c.t[i + 1] : this.nextStart(c);
            if (b < t0 || a > t1) continue;
            const p0 = Math.max(0, Math.floor(x(a) - GUT)), p1 = Math.min(cw, Math.max(p0 + 1, Math.ceil(x(b) - GUT)));
            for (let q = p0; q < p1; q++) if (c.y[i] > best[q]) { best[q] = c.y[i]; from[q] = c.prof; idx[q] = i; }
          }
        }
        // calm stretches (the same picture over many columns, e.g. an info card or black) are shown as pictures,
        // only the changes in between (flash frames, cuts) as squeezed columns
        const W = Math.max(1, nc), im = new ImageData(W, this.TH), dd = im.data, PB = this.TH * 4, slit = new Uint8Array(W);
        const runs = [];
        for (let q = 0; q < W;) {
          if (!from[q]) { q++; continue; }
          let e = q + 1;
          while (e < W && from[e] && profDiff(from[e], idx[e] * PB, from[q], idx[q] * PB, PB) <= 10) e++;
          if (e - q >= 24) runs.push([q, e]); else for (let u = q; u < e; u++) slit[u] = 1;
          q = e;
        }
        for (let q = 0; q < W; q++) {
          if (!slit[q]) continue;
          const pr = from[q];
          for (let y = 0, s0 = idx[q] * PB; y < this.TH; y++) { const sI = s0 + y * 4, dI = (y * W + q) * 4; dd[dI] = pr[sI]; dd[dI + 1] = pr[sI + 1]; dd[dI + 2] = pr[sI + 2]; dd[dI + 3] = 255; }
        }
        const tmp = this._strip || (this._strip = document.createElement('canvas'));
        tmp.width = W; tmp.height = this.TH; tmp.getContext('2d').putImageData(im, 0, 0);
        ctx.imageSmoothingEnabled = false; ctx.drawImage(tmp, GUT, ln.y + 1, W, ln.h - 3); ctx.imageSmoothingEnabled = true;
        const H2 = ln.h - 3, tw2 = Math.max(8, Math.round(H2 * this.TW / this.TH));
        for (const [qa, qe] of runs) {
          ctx.save(); ctx.beginPath(); ctx.rect(GUT + qa, ln.y + 1, qe - qa, H2); ctx.clip();
          for (let px = qa; px < qe; px += tw2 + 1) {
            const c = chunkOf.get(from[px]), exact = !!c.sprite, [sx, sy] = spritePos(exact ? idx[px] : c.keepOf[idx[px]], this.TW, this.TH);
            ctx.drawImage(exact ? c.sprite : c.keepSprite, sx, sy, this.TW, this.TH, GUT + px, ln.y + 1, tw2, H2);
          }
          ctx.restore();
          ctx.fillStyle = css.line; ctx.fillRect(GUT + qa, ln.y + 1, 1, H2);
        }
      }
      if (lumaOn && !this.failed()) this.drawLuma(ctx, ln, w, v, t0, t1, x);
      ctx.restore();
    }
    drawLuma(ctx, ln, w, v, t0, t1, x) {
      const GUT = AA.Display.GUT, cw = Math.ceil(w - GUT), top = ln.y + 6, H = ln.h - 24;
      const mx = new Float32Array(cw).fill(-1);
      for (let k = Math.max(0, Math.floor(t0 / CHUNK) - 1); k <= Math.min(this.K - 1, Math.floor(t1 / CHUNK)); k++) {
        const c = this.chunks.get(k); if (!c || !c.data) continue;
        for (let i = 0; i < c.t.length; i++) {
          const a = c.t[i], b = i + 1 < c.t.length ? c.t[i + 1] : this.nextStart(c);
          if (b < t0 || a > t1) continue;
          const p0 = Math.max(0, Math.floor(x(a) - GUT)), p1 = Math.min(cw, Math.max(p0 + 1, Math.ceil(x(b) - GUT)));
          for (let p = p0; p < p1; p++) if (c.y[i] > mx[p]) mx[p] = c.y[i];
        }
      }
      ctx.strokeStyle = U.cssVar('--warn') || '#f5c542'; ctx.lineWidth = 1.5; ctx.beginPath();
      let on = false;
      for (let p = 0; p < cw; p++) {
        if (mx[p] < 0) { on = false; continue; }
        const yy = top + H - mx[p] * H;
        if (on) ctx.lineTo(GUT + p, yy); else { ctx.moveTo(GUT + p, yy); on = true; }
      }
      ctx.stroke();
    }
    /** Large picture of the frame at the play line (while playing), else under the mouse, else at the cursor. */
    drawPreview(ctx, r, w, v) {
      const GUT = AA.Display.GUT, sr = this.doc.sr, cw = w - GUT, css = { panel2: U.cssVar('--panel2'), line: U.cssVar('--line') };
      ctx.save();
      ctx.fillStyle = '#000'; ctx.fillRect(GUT, r.y, cw, r.h);
      ctx.fillStyle = css.panel2; ctx.fillRect(0, r.y, GUT - 1, r.h);
      ctx.fillStyle = css.line; ctx.fillRect(0, r.y + r.h - 1, w, 1);
      const s = v.playhead != null ? v.playhead : v.hover && v.hover.x >= GUT ? v.xToSample(v.hover.x) : v.cursor;
      const f = this.frameAt(s / sr);
      if (f) {
        const c = f.c, pic = c.sprite || c.keepSprite, i = c.sprite ? f.i : c.keepOf[f.i];
        const [sx, sy] = spritePos(i, this.TW, this.TH);
        const pad = 10, H = r.h - 2 * pad - 18, W = cw - 2 * pad, sc = Math.min(W / this.TW, H / this.TH);
        const dw = this.TW * sc, dh = this.TH * sc, dx = GUT + (cw - dw) / 2, dy = r.y + pad;
        ctx.imageSmoothingEnabled = true; ctx.drawImage(pic, sx, sy, this.TW, this.TH, dx, dy, dw, dh);
        ctx.fillStyle = '#bbb'; ctx.font = '11px ' + U.cssVar('--mono'); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText((this.cfr ? AA.t('Frame {n}', { n: this.frameNo(f.t0) }) + ' · ' : '') + U.num(f.t0, 3) + ' s', GUT + cw / 2, r.y + r.h - 7);
      }
      ctx.restore();
    }
    /** Frames lane: every frame as a bar of its size (I red, P blue, B grey), with the bitrate over one second as a line. */
    drawFrames(ctx, ln, w, v, css) {
      const GUT = AA.Display.GUT, sr = this.doc.sr, cw = w - GUT, pk = this.pk;
      this.wantPk = true;
      const col = { I: U.cssVar('--bad') || '#d9534f', P: css.wave, B: css.ink2, '': css.wave2 || css.ink2 };
      ctx.save();
      ctx.fillStyle = css.lane2 || css.lane; ctx.fillRect(GUT, ln.y, cw, ln.h);
      ctx.fillStyle = css.panel2; ctx.fillRect(0, ln.y, GUT - 1, ln.h);
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = css.ink; ctx.font = '600 12px ' + U.cssVar('--font'); ctx.fillText(AA.t('Frames'), GUT / 2, ln.y + 16);
      ctx.font = '10px ' + U.cssVar('--mono'); ctx.fillStyle = css.ink2;
      ctx.beginPath(); ctx.rect(0, ln.y, w, ln.h - 1); ctx.clip();
      if (!pk || !pk.n) {
        ctx.textAlign = 'left';
        ctx.fillText(pk === null && this.state === 'error' ? AA.t('Videobilder ließen sich nicht lesen: {e}', { e: this.errText() }) : !pk ? AA.t('Frame-Liste wird gelesen …') : AA.t('Keine Frame-Daten in der Datei'), GUT + 8, ln.y + ln.h / 2 + 4);
        ctx.restore(); if (!pk) this.pump(); return;
      }
      const top = ln.y + 22, H = ln.h - 26, base = top + H;
      const x = (t) => GUT + (t * sr - v.start) / v.spp, t0 = v.start / sr, t1 = (v.start + cw * v.spp) / sr;
      // size scale (left, kB) with two dashed lines
      const step = niceStep(pk.maxSize / 2.2);
      ctx.strokeStyle = css.grid || css.line; ctx.setLineDash([2, 3]); ctx.textAlign = 'right';
      for (let s = step; s <= pk.maxSize; s += step) {
        const y = Math.round(base - s / pk.maxSize * H) + 0.5; if (y < top + 4) break;
        ctx.beginPath(); ctx.moveTo(GUT, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillText(sizeText(s), GUT - 4, y + 3.5);
      }
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.rect(GUT, ln.y, cw, ln.h - 1); ctx.clip();
      const fpx = sr / this.fps / v.spp;
      const i0 = Math.max(0, lowerBound(pk.t, t0 - 2)), i1 = Math.min(pk.n, lowerBound(pk.t, t1 + 1));
      if (fpx >= 3) {
        const gap = fpx > 8 ? 2 : 1;
        for (let i = i0; i < i1; i++) {
          const x0 = x(pk.t[i]), hh = Math.max(1, pk.size[i] / pk.maxSize * H), ty = this.typeOf(i);
          ctx.fillStyle = col[ty] || col.P; ctx.fillRect(x0 + gap / 2, base - hh, Math.max(1, fpx - gap), hh);
          if (fpx >= 14 && ty) { ctx.fillStyle = css.ink2; ctx.textAlign = 'center'; ctx.fillText(ty, x0 + fpx / 2, Math.max(top + 8, base - hh - 3)); }
        }
      } else {
        // zoomed out: per pixel column the largest frame; red where a key frame lies in the column
        const n = Math.ceil(cw), mx = new Float32Array(n), key = new Uint8Array(n);
        for (let i = i0; i < i1; i++) {
          const q = Math.floor(x(pk.t[i]) - GUT); if (q < 0 || q >= n) continue;
          if (pk.size[i] > mx[q]) mx[q] = pk.size[i];
          if (pk.key[i]) key[q] = 1;
        }
        ctx.fillStyle = col.P; ctx.globalAlpha = 0.75;
        for (let q = 0; q < n; q++) if (mx[q] && !key[q]) { const hh = Math.max(1, mx[q] / pk.maxSize * H); ctx.fillRect(GUT + q, base - hh, 1, hh); }
        ctx.globalAlpha = 1; ctx.fillStyle = col.I;
        for (let q = 0; q < n; q++) if (key[q]) { const hh = Math.max(1, mx[q] / pk.maxSize * H); ctx.fillRect(GUT + q, base - hh, 1, hh); }
      }
      // bitrate over one second
      ctx.strokeStyle = css.ink; ctx.lineWidth = 1.25; ctx.beginPath();
      const stepPx = 2; let started = false;
      for (let q = 0; q <= cw; q += stepPx) {
        const t = (v.start + q * v.spp) / sr; if (t < 0 || t > this.dur) { started = false; continue; }
        const y = base - this.rateAt(t) / pk.maxRate * H * 0.95;
        if (started) ctx.lineTo(GUT + q, y); else { ctx.moveTo(GUT + q, y); started = true; }
      }
      ctx.stroke(); ctx.lineWidth = 1;
      // legend (top right)
      ctx.font = '11px ' + U.cssVar('--font'); ctx.textAlign = 'left';
      const items = [['I', 'I'], ['P', 'P'], ['B', 'B']], lab = AA.t('Bitrate (1 s), max. {r}', { r: U.kbps(pk.maxRate) });
      let lx = w - 12 - ctx.measureText(lab).width - 22 - items.length * 30;
      // hover hints for the legend (see legendTip)
      const hit = this.legendHits = [{ x0: 0, x1: GUT, y0: ln.y, y1: ln.y + ln.h, tip: TIPS.lane }];
      for (const [k, txt] of items) { ctx.fillStyle = col[k]; ctx.fillRect(lx, ln.y + 6, 9, 9); ctx.fillStyle = css.ink2; ctx.fillText(txt, lx + 12, ln.y + 15); hit.push({ x0: lx - 3, x1: lx + 26, y0: ln.y, y1: ln.y + 20, tip: TIPS[k] }); lx += 30; }
      ctx.strokeStyle = css.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(lx, ln.y + 10.5); ctx.lineTo(lx + 16, ln.y + 10.5); ctx.stroke();
      ctx.fillStyle = css.ink2; ctx.fillText(lab, lx + 22, ln.y + 15);
      hit.push({ x0: lx - 3, x1: w, y0: ln.y, y1: ln.y + 20, tip: TIPS.rate });
      ctx.restore();
    }
    /** Explanation for the legend item under the mouse (shown as a tooltip), or ''. */
    legendTip(x, y) { const h = (this.legendHits || []).find(r => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1); return h ? AA.t(h.tip) : ''; }
    /** Status bar text over the frames lane. */
    framesHover(t) {
      const i = this.packetAt(t); if (i < 0) return '';
      const ty = this.typeOf(i);
      return AA.t('Frame {n}', { n: i }) + (ty ? ' · ' + ty + '-Frame' : '') + ' · ' + sizeText(this.pk.size[i]) + ' · ' + AA.t('Bitrate {r}', { r: U.kbps(this.rateAt(this.pk.t[i])) });
    }
    /** Text for the status bar when the mouse is over the strip at axis time t. */
    hoverText(t) {
      const f = this.frameAt(t); if (!f) return '';
      return (this.cfr ? AA.t('Frame {n}', { n: this.frameNo(f.t0) }) + ' · ' : '') + U.num(f.t0, 3) + ' s · ' + AA.t('Helligkeit {p} %', { p: Math.round(f.c.y[f.i] * 100) });
    }
  }

  // the pictures sit in a grid (browsers limit canvas width, Firefox to 32767 px): frame i at spritePos(i, TW)
  const SPRITE_W = 8192;
  const perRow = (TW) => Math.max(1, Math.floor(SPRITE_W / TW));
  function spritePos(i, TW, TH) { const k = perRow(TW); return [(i % k) * TW, Math.floor(i / k) * TH]; }
  function toCanvas(rgba, n, TW, TH) {
    const k = perRow(TW), cols = Math.max(1, Math.min(n, k)), rows = Math.max(1, Math.ceil(n / k));
    const cv = document.createElement('canvas'); cv.width = cols * TW; cv.height = rows * TH;
    if (n) {
      const W = cols * TW, im = new ImageData(W, rows * TH), d = im.data, fb = TW * TH * 4, row = TW * 4;
      for (let i = 0; i < n; i++) {
        const [sx, sy] = spritePos(i, TW, TH);
        for (let y = 0; y < TH; y++) d.set(rgba.subarray(i * fb + y * row, i * fb + (y + 1) * row), ((sy + y) * W + sx) * 4);
      }
      cv.getContext('2d').putImageData(im, 0, 0);
    }
    return cv;
  }
  /** Mean difference of two picture-row profiles (0..255). */
  function profDiff(a, ia, b, ib, len) { let d = 0; for (let k = 0; k < len; k += 4) d += Math.abs(a[ia + k] - b[ib + k]) + Math.abs(a[ia + k + 1] - b[ib + k + 1]) + Math.abs(a[ia + k + 2] - b[ib + k + 2]); return d / (len * 0.75); }
  function dropSprite(c) { if (c.sprite) { spriteBytes -= c.bytes; sprites.delete(c); c.sprite = null; } }
  function trimSprites() {
    if (spriteBytes <= SPRITE_BUDGET) return;
    const all = [...sprites].sort((a, b) => a.used - b.used);
    for (const c of all) { if (spriteBytes <= SPRITE_BUDGET * 0.8) break; dropSprite(c); }
  }

  const TIPS = {
    lane: 'Frames: jeder Balken ist ein Bild des Videos, seine Höhe ist die Datenmenge (kB). Ein Klick setzt den Cursor auf den Anfang des Frames.',
    I: 'I-Frame (Keyframe): enthält das komplette Bild und ist ein Einsprungpunkt (zum Beispiel beim Spulen). Deshalb ist es am größten.',
    P: 'P-Frame: speichert nur die Änderungen zum vorherigen Bild.',
    B: 'B-Frame: nutzt das vorherige und das folgende Bild. Meist am kleinsten.',
    rate: 'Bitrate: Datenmenge des Videos pro Sekunde, gemittelt über 1 Sekunde. „max.“ ist der höchste Wert in der Datei.',
  };
  function sizeText(b) { return b < 1000 ? b + ' B' : U.num(b / 1000, b < 1e5 ? 1 : 0) + ' kB'; }
  function niceStep(v) { const e = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1)))), m = v / e; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e; }
  function lowerBound(a, v) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  /** Does this AV1 temporal unit carry a sequence header (then it starts with a key frame)? */
  function hasSeqHeader(d) {
    for (let o = 0; o < d.length;) {
      const h = d[o], type = (h >> 3) & 15, ext = h & 4, hasSize = h & 2; o += 1 + (ext ? 1 : 0);
      if (type === 1) return true;
      if (!hasSize) return false;
      let sz = 0; for (let k = 0; k < 8; k++) { const b = d[o++]; sz += (b & 127) * 2 ** (7 * k); if (!(b & 128)) break; }
      o += sz;
    }
    return false;
  }
  /** Decode the frames of an IVF file (AV1) with the browser's decoder (WebCodecs); keep(t) picks the frames to keep. */
  async function wcDecodeIvf(b, codec, W, H, keep, ycMat) {
    const out = []; if (!b || b.byteLength < 44) return out;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const hl = dv.getUint16(6, true), rate = dv.getUint32(16, true) || 1, scale = dv.getUint32(20, true) || 1;
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
    const g = cv.getContext('2d', { willReadFrequently: true });
    const keys = new Set(), pending = []; let err = null, started = false;
    const dec = new VideoDecoder({
      output: (f) => {
        const t = f.timestamp / 1e6;
        if (!keep(t)) { f.close(); return; }
        const key = keys.has(f.timestamp);
        // measuring picture: the planes themselves (the browser's own RGB conversion is not exact everywhere)
        if (ycMat) pending.push(frameYcc(f, W, H).then((yc) => { try { if (yc) { const px = new Uint8ClampedArray(W * H * 4); yccToRgba(yc, ycMat, px); out.push({ t, px, yc, key }); } else { g.drawImage(f, 0, 0, W, H); out.push({ t, px: g.getImageData(0, 0, W, H).data, key }); } } finally { f.close(); } }, () => { try { g.drawImage(f, 0, 0, W, H); out.push({ t, px: g.getImageData(0, 0, W, H).data, key }); } finally { f.close(); } }));
        else { try { g.drawImage(f, 0, 0, W, H); out.push({ t, px: g.getImageData(0, 0, W, H).data, key }); } finally { f.close(); } }
      },
      error: (e) => { err = e; },
    });
    dec.configure({ codec, optimizeForLatency: true });
    for (let o = hl; o + 12 <= b.byteLength && !err;) {
      const sz = dv.getUint32(o, true), pts = dv.getUint32(o + 4, true) + dv.getInt32(o + 8, true) * 4294967296;
      const data = b.subarray(o + 12, Math.min(b.byteLength, o + 12 + sz)), firstPk = o === hl; o += 12 + sz;
      const key = hasSeqHeader(data) || (!started && firstPk);
      if (!started && !key) continue;
      started = true;
      const ts = Math.round(pts * scale / rate * 1e6);
      if (key) keys.add(ts);
      dec.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: ts, data }));
      while (dec.decodeQueueSize > 12 && !err) await new Promise(r => setTimeout(r, 2));
    }
    if (!err) { try { await dec.flush(); } catch (e) { err = e; } }
    await Promise.all(pending);
    try { dec.close(); } catch (e) { }
    if (err && !out.length) throw new Error(AA.t('Video-Codec {c} lässt sich hier nicht dekodieren', { c: 'AV1' }) + ': ' + (err.message || err));
    return out.sort((a, b2) => a.t - b2.t);
  }

  /* ---------- Y'CbCr for the measuring instruments ---------- */
  /** Normalise 4:4:4 planes (codes of `bits` bits) to Y' 0..1 (black..white) and Cb/Cr ±0.5. Nothing is clipped. */
  function ycNorm(y, u, v, bits, full) {
    const n = y.length, Y = new Float32Array(n), Cb = new Float32Array(n), Cr = new Float32Array(n), s = Math.pow(2, bits - 8);
    const y0 = full ? 0 : 16 * s, ys = full ? Math.pow(2, bits) - 1 : 219 * s, c0 = full ? Math.pow(2, bits - 1) : 128 * s, cs = full ? Math.pow(2, bits) - 1 : 224 * s;
    for (let i = 0; i < n; i++) { Y[i] = (y[i] - y0) / ys; Cb[i] = (u[i] - c0) / cs; Cr[i] = (v[i] - c0) / cs; }
    return { Y, Cb, Cr };
  }
  /** RGB picture (clipped to 0..255) from Y'CbCr with the given matrix ('709', '601', '2020'). */
  function yccToRgba(c, mat, out) {
    const [kr, kb] = { '709': [0.2126, 0.0722], '601': [0.299, 0.114], '2020': [0.2627, 0.0593] }[mat] || [0.2126, 0.0722], kg = 1 - kr - kb;
    const n = c.Y.length;
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      const y = c.Y[i], r = y + 2 * (1 - kr) * c.Cr[i], b = y + 2 * (1 - kb) * c.Cb[i], g = (y - kr * r - kb * b) / kg;
      out[o] = r * 255 + 0.5; out[o + 1] = g * 255 + 0.5; out[o + 2] = b * 255 + 0.5; out[o + 3] = 255;
    }
    return out;
  }
  /** Y'CbCr of a WebCodecs VideoFrame, reduced to W×H by averaging (box filter). null if the pixel format is unknown. */
  async function frameYcc(f, W, H) {
    const fmt = String(f.format || ''), m = fmt.match(/^(I420|I422|I444)(A)?(P10|P12)?$/), nv = fmt === 'NV12';
    if (!m && !nv) return null;
    const bits = m && m[3] ? +m[3].slice(1) : 8, sx = nv || m[1] !== 'I444' ? 1 : 0, sy = nv || m[1] === 'I420' ? 1 : 0;
    const vr = f.visibleRect || { x: 0, y: 0, width: f.codedWidth, height: f.codedHeight };
    const buf = new Uint8Array(f.allocationSize()), lay = await f.copyTo(buf);
    const arr = bits > 8 ? new Uint16Array(buf.buffer) : buf, div = bits > 8 ? 2 : 1;
    const pl = lay.map(l => ({ o: l.offset / div, s: l.stride / div }));
    const cs = f.colorSpace || {}, full = !!cs.fullRange;
    const SW = vr.width, SH = vr.height, n = W * H, Yp = new Float64Array(n), Up = new Float64Array(n), Vp = new Float64Array(n), cnt = new Float64Array(n);
    for (let y = 0; y < SH; y++) {
      const oy = Math.min(H - 1, Math.floor(y * H / SH)), Y0 = pl[0].o + (y + vr.y) * pl[0].s, cy = (y + vr.y) >> sy;
      for (let x = 0; x < SW; x++) {
        const ox = Math.min(W - 1, Math.floor(x * W / SW)), q = oy * W + ox, cx = (x + vr.x) >> sx;
        Yp[q] += arr[Y0 + x + vr.x];
        if (nv) { const i = pl[1].o + cy * pl[1].s + 2 * cx; Up[q] += arr[i]; Vp[q] += arr[i + 1]; }
        else { Up[q] += arr[pl[1].o + cy * pl[1].s + cx]; Vp[q] += arr[pl[2].o + cy * pl[2].s + cx]; }
        cnt[q]++;
      }
    }
    for (let q = 0; q < n; q++) { const c = cnt[q] || 1; Yp[q] /= c; Up[q] /= c; Vp[q] /= c; }
    return ycNorm(Yp, Up, Vp, bits, full);
  }

  AA.Film = Film;
})(globalThis.AA = globalThis.AA || {});
