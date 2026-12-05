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
      const ff = eng(), c = this.chunk(k);
      const S = this.a0 + k * CHUNK, E = S + CHUNK, first = k === 0, last = k === this.K - 1;
      const trim = first && last ? '' : `trim=${first ? '' : 'start=' + S.toFixed(6)}${!first && !last ? ':' : ''}${last ? '' : 'end=' + E.toFixed(6)},`;
      const out = '/film.raw', fpsTol = 1.5 / this.fps;
      // seek a little before the chunk (demuxers land on a key frame at or before the point); trim cuts exactly
      for (const margin of [3, 12, null]) {
        const seek = first || margin == null ? 0 : S - this.fmtStart - margin;
        const args = ['-hide_banner', '-loglevel', 'info', '-copyts'];
        if (seek > 0) args.push('-ss', seek.toFixed(3), '-noaccurate_seek');
        args.push('-i', this.mount.path, '-map', '0:' + this.vs.index, '-an', '-sn', '-dn', '-vsync', 'passthrough',
          '-vf', `${trim}scale=${this.TW}:${this.TH}:flags=area,format=rgb24,showinfo`, '-f', 'rawvideo', '-y', out);
        const r = await ff.exec(args);
        const ts = [];
        for (const l of r.logs || []) { const mm = l.match(/^\s*n:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.e+-]+)/); if (mm) ts.push(parseFloat(mm[1])); }
        let raw = null;
        try { raw = await ff.call('read', { path: out }); } catch (e) { raw = new Uint8Array(0); }
        ff.call('unlink', { path: out }).catch(() => { });
        // landed after the start of the chunk (inexact seeking, e.g. MPEG-TS): try again from further back
        if (seek > 0 && (!ts.length || ts[0] > S + fpsTol) && this.vStart < S) continue;
        const fb = this.TW * this.TH * 3, n = Math.min(ts.length, Math.floor(raw.byteLength / fb));
        // nothing decoded although the video runs here: the codec cannot be decoded (e.g. AV1, which this ffmpeg lacks)
        if (!n && (r.logs || []).some(l => /Error while decoding|Decoder .* not found|Conversion failed/.test(l)))
          throw new Error(AA.t('Video-Codec {c} lässt sich hier nicht dekodieren', { c: String(this.vs.codec_name || '?').toUpperCase() }));
        c.t = new Float64Array(n); c.y = new Float32Array(n);
        const rgba = new Uint8ClampedArray(n * this.TW * this.TH * 4);
        for (let i = 0; i < n; i++) {
          c.t[i] = ts[i] - this.a0;
          let sum = 0;
          for (let p = 0, q = i * fb, o = i * this.TW * this.TH * 4; p < this.TW * this.TH; p++, q += 3, o += 4) {
            const R = raw[q], G = raw[q + 1], B = raw[q + 2];
            rgba[o] = R; rgba[o + 1] = G; rgba[o + 2] = B; rgba[o + 3] = 255;
            sum += 0.2126 * R + 0.7152 * G + 0.0722 * B;
          }
          c.y[i] = sum / (this.TW * this.TH * 255);
        }
        c.sprite = toCanvas(rgba, n, this.TW, this.TH); c.used = performance.now(); spriteBytes += n * this.TW * this.TH * 4; sprites.add(c); c.bytes = n * this.TW * this.TH * 4;
        // for the zoomed-out view: each frame squeezed to one pixel column (average colour of every picture row); small, kept
        const prof = new Uint8ClampedArray(n * this.TH * 4);
        for (let i = 0; i < n; i++) for (let y = 0; y < this.TH; y++) {
          let R = 0, G = 0, B = 0;
          for (let x = 0, o = i * this.TW * this.TH * 4 + y * this.TW * 4; x < this.TW; x++, o += 4) { R += rgba[o]; G += rgba[o + 1]; B += rgba[o + 2]; }
          const q = (i * this.TH + y) * 4; prof[q] = R / this.TW; prof[q + 1] = G / this.TW; prof[q + 2] = B / this.TW; prof[q + 3] = 255;
        }
        c.prof = prof;
        // pictures kept for the zoomed-out view: one per calm stretch (new one when the picture changes, at least every 2 s)
        const keep = [], keepOf = new Int32Array(n), PB = this.TH * 4;
        for (let i = 0; i < n; i++) {
          const j = keep.length ? keep[keep.length - 1] : -1;
          if (j < 0 || c.t[i] - c.t[j] >= 2 || profDiff(prof, i * PB, prof, j * PB, PB) > 10) keep.push(i);
          keepOf[i] = keep.length - 1;
        }
        const fbr = this.TW * this.TH * 4, kr = new Uint8ClampedArray(keep.length * fbr);
        keep.forEach((i, m) => kr.set(rgba.subarray(i * fbr, (i + 1) * fbr), m * fbr));
        c.keepOf = keepOf; c.keepSprite = toCanvas(kr, keep.length, this.TW, this.TH);
        if (!c.data) { c.data = true; this.done++; }
        trimSprites();
        return;
      }
    }
    chunk(k) { let c = this.chunks.get(k); if (!c) { c = { k, data: false, sprite: null, prof: null, keepOf: null, keepSprite: null, t: null, y: null }; this.chunks.set(k, c); } return c; }

    /** Which chunk to decode next: visible ones first (with pictures when every frame is shown), then the rest in order. */
    pick() {
      const w = this.want; if (!w) return -1;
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
        if (this.state === 'new') { this.state = 'loading'; await this.init(); this.state = 'ready'; }
        const k = this.pick();
        if (k >= 0) { await this.decode(k); this.onUpdate && this.onUpdate(); }
      } catch (e) {
        console.warn('Bildleiste:', e);
        this.state = 'error'; this.err = (e && e.message) || String(e);
        try { await eng().restart(); } catch (x) { }
        if (this.mount) this.mount = null;
        this.onUpdate && this.onUpdate();
      } finally { engineBusy = false; }
      if (!this.closed && this.state !== 'error' && this.active && this.pick() >= 0) setTimeout(() => this.pump(), 0);
    }

    /** Frame at axis time t (seconds): { c, i } or null; only from decoded chunks. */
    frameAt(t) {
      for (const k of [Math.floor(t / CHUNK), Math.floor(t / CHUNK) - 1, Math.floor(t / CHUNK) + 1]) {
        const c = this.chunks.get(k); if (!c || !c.data || !c.t.length) continue;
        let lo = 0, hi = c.t.length - 1; if (t < c.t[0]) continue;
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
      ctx.fillText(this.state === 'error' ? '!' : p < 1 ? Math.floor(p * 100) + ' %' : U.num(this.fps, this.fps % 1 ? 3 : 0) + ' fps', GUT / 2, ln.y + ln.h / 2 + 8);
      ctx.beginPath(); ctx.rect(GUT, ln.y, cw, ln.h - 1); ctx.clip();
      const t0 = v.start / sr, t1 = (v.start + cw * v.spp) / sr, x = (t) => GUT + (t * sr - v.start) / v.spp;
      const fpx = sr / this.fps / v.spp, detail = fpx >= DETAIL_PX;
      this.want = { t0, t1, detail };
      const ty = ln.y + 4, H = ln.h - 19, tw = Math.round(H * this.TW / this.TH);
      ctx.imageSmoothingEnabled = true;
      ctx.font = '10px ' + U.cssVar('--mono'); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      if (this.state === 'error') {
        ctx.fillStyle = css.ink2; ctx.fillText(AA.t('Videobilder ließen sich nicht lesen: {e}', { e: this.err.split('\n')[0] }), GUT + 8, ln.y + ln.h / 2 + 4);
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
      if (lumaOn && this.state !== 'error') this.drawLuma(ctx, ln, w, v, t0, t1, x);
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

  AA.Film = Film;
})(globalThis.AA = globalThis.AA || {});
