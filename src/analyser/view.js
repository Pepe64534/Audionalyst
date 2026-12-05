/* Signal display: overview strip, waveform + spectrogram lanes, overlay (cursor, selection, playhead), time ruler. */
(function (AA) {
  'use strict';
  const U = AA.ui;
  const GUT = 56; // left gutter for scales
  const CH_NAMES = { 1: ['M'], 2: ['L', 'R'] };

  /* Workers for the spectrogram (one per spare CPU core, at most 4). null if workers cannot be started. */
  let specPoolObj;
  function specPool() {
    if (specPoolObj !== undefined) return specPoolObj;
    try {
      const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
      const ws = [], pend = new Map(); let id = 0, ready = null;
      const start = () => ready || (ready = AA.asset('spec-worker.js').then((url) => {
        for (let k = 0; k < n; k++) {
          const w = new Worker(url);
          w.onmessage = ({ data }) => { const p = pend.get(data.id); if (!p) return; pend.delete(data.id); data.err ? p.reject(new Error(data.err)) : p.resolve(data.px); };
          w.onerror = (e) => { for (const p of pend.values()) p.reject(new Error(e.message || 'Worker')); pend.clear(); };
          ws.push({ w, busy: 0 });
        }
      }));
      specPoolObj = {
        size: n,
        async run(job, transfer) {
          await start();
          const s = ws.reduce((a, b) => (b.busy < a.busy ? b : a));
          s.busy++;
          try { return await new Promise((resolve, reject) => { const k = ++id; job.id = k; pend.set(k, { resolve, reject }); s.w.postMessage(job, transfer); }); }
          finally { s.busy--; }
        },
      };
    } catch (e) { specPoolObj = null; }
    return specPoolObj;
  }

  class Display {
    constructor(app) {
      this.app = app;
      this.cvMain = U.$('cvMain'); this.cvOv = U.$('cvOv'); this.cvRuler = U.$('cvRuler'); this.cvOverview = U.$('cvOverview');
      this.doc = null;
      this.start = 0; this.spp = 1; this.mode = 'both';
      this.amp = 'lin'; this.gain = 1;
      this.spec = { size: 2048, window: 'blackmanharris', scale: 'lin', range: 120, map: 'inferno' };
      this.sel = null; this.cursor = 0; this.playhead = null; this.hover = null;
      // measuring cursors like on a scope: time A/B, level Y1/Y2 (linear amplitude), frequency F1/F2 (Hz)
      this.curs = { on: false, t: true, y: true, f: true, a: 0, b: 0, y1: 0.5, y2: -0.5, f1: 1000, f2: 10000 };
      this.specCache = new Map(); this.specGen = 0; this.specTimer = 0;
      this.overviewCache = null;
      this.raf = 0; this.dirty = { main: true, ov: true };
      this._bind();
      const ro = new ResizeObserver(() => { this.overviewCache = null; this.specCache.clear(); this.invalidate(); });
      ro.observe(U.$('stage')); this.ro = ro;
    }

    /* ---------- document ---------- */
    setDoc(doc) {
      this.doc = doc; this.sel = null; this.cursor = 0; this.playhead = null; this.hover = null;
      this.specCache.clear(); this.overviewCache = null;
      if (doc) { this.fit(); this.resetCursors(); }
      this.invalidate();
    }
    /** Put the time cursors at 1/3 and 2/3 of the visible range, frequency cursors at sensible values. */
    resetCursors() {
      if (!this.doc) return;
      const w = this.contentW(), c = this.curs, L = this.doc.length;
      c.a = Math.max(0, Math.min(L, Math.round(this.xToSample(GUT + w / 3))));
      c.b = Math.max(0, Math.min(L, Math.round(this.xToSample(GUT + 2 * w / 3))));
      const nyq = this.doc.sr / 2;
      c.f1 = Math.min(1000, nyq * 0.25); c.f2 = Math.min(10000, nyq * 0.75);
    }
    get names() {
      const d = this.doc; if (!d) return [];
      if (d.chNames && d.chNames.length === d.channels.length) return d.chNames;
      return CH_NAMES[d.channels.length] || d.channels.map((_, i) => String(i + 1));
    }
    contentW() { return Math.max(10, this.cvMain.getBoundingClientRect().width - GUT); }
    fit() { if (!this.doc) return; this.spp = this.doc.length / this.contentW(); this.start = 0; this.invalidate(); }
    clampView() {
      const d = this.doc; if (!d) return;
      const w = this.contentW();
      const maxSpp = Math.max(d.length / w, 1 / 64);
      this.spp = Math.min(Math.max(this.spp, 1 / 64), maxSpp * 1.0001);
      const maxStart = Math.max(0, d.length - w * this.spp);
      this.start = Math.min(Math.max(this.start, 0), maxStart);
    }
    zoomAt(factor, x) {
      if (!this.doc) return;
      const s = this.xToSample(x);
      this.spp *= factor; this.clampView();
      this.start = s - (x - GUT) * this.spp; this.clampView(); this.invalidate();
    }
    zoomTo(a, b) {
      if (!this.doc || b <= a) return;
      const w = this.contentW(), pad = (b - a) * 0.02;
      this.spp = (b - a + 2 * pad) / w; this.start = a - pad; this.clampView(); this.invalidate();
    }
    scrollBy(px) { this.start += px * this.spp; this.clampView(); this.invalidate(); }
    centerOn(s) { this.start = s - this.contentW() * this.spp / 2; this.clampView(); this.invalidate(); }
    xToSample(x) { return this.start + (x - GUT) * this.spp; }
    sampleToX(s) { return GUT + (s - this.start) / this.spp; }

    /* ---------- layout ---------- */
    lanes(h) {
      // channels switched off in the channel menu (doc.hidden, a Set) get no lanes; the others share the height
      const all = this.doc ? this.doc.channels.length : 2, hid = this.doc && this.doc.hidden;
      const vis = Array.from({ length: all }, (_, c) => c).filter(c => !(hid && hid.has(c)));
      const n = vis.length, out = [];
      if (!n) return out;
      const mode = this.mode;
      const waveH = mode === 'wave' ? h / n : mode === 'spec' ? 0 : (h * 0.42) / n;
      const specH = mode === 'spec' ? h / n : mode === 'wave' ? 0 : (h * 0.58) / n;
      let y = 0;
      if (waveH) for (const c of vis) { out.push({ type: 'wave', ch: c, y: Math.round(y), h: Math.round(y + waveH) - Math.round(y) }); y += waveH; }
      if (specH) for (const c of vis) { out.push({ type: 'spec', ch: c, y: Math.round(y), h: Math.round(y + specH) - Math.round(y) }); y += specH; }
      return out;
    }

    /* ---------- rendering ---------- */
    invalidate(what) {
      if (!what || what === 'main') this.dirty.main = true;
      this.dirty.ov = true;
      if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
    }
    draw() {
      if (!this.cvMain.offsetParent) return; // view hidden (other tool open): redrawn by the ResizeObserver when shown
      if (this.dirty.main) { this.drawMain(); this.drawRuler(); this.drawOverview(); this.app.onViewChanged && this.app.onViewChanged(); }
      this.drawOverlay();
      this.dirty.main = false; this.dirty.ov = false;
    }

    drawMain() {
      const { ctx, w, h } = U.fitCanvas(this.cvMain);
      const css = { lane: U.cssVar('--lane'), lane2: U.cssVar('--lane2'), grid: U.cssVar('--grid'), zero: U.cssVar('--zero'), wave: U.cssVar('--wave'), wave2: U.cssVar('--wave2'), ink2: U.cssVar('--ink2'), line: U.cssVar('--line'), panel2: U.cssVar('--panel2'), bad: U.cssVar('--bad'), ink: U.cssVar('--ink') };
      ctx.fillStyle = css.lane; ctx.fillRect(0, 0, w, h);
      if (!this.doc) return;
      this.clampView();
      const lanes = this.lanes(h);
      this._lanes = lanes;
      ctx.font = '11px ' + U.cssVar('--mono');
      if (!lanes.length) {
        ctx.fillStyle = css.ink2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '14px ' + U.cssVar('--font');
        ctx.fillText(AA.t('Alle Kanäle ausgeblendet. Im Menü „Kanäle“ wieder einschalten.'), w / 2, h / 2);
      }
      for (const ln of lanes) {
        if (ln.type === 'wave') this.drawWave(ctx, ln, w, css); else this.drawSpecLane(ctx, ln, w, css);
        // separator
        ctx.fillStyle = css.line; ctx.fillRect(0, ln.y + ln.h - 1, w, 1);
      }
      // gutter
      ctx.fillStyle = css.line; ctx.fillRect(GUT - 1, 0, 1, h);
      this.scheduleSpec();
    }

    ampToY(v, ln) {
      const mid = ln.y + ln.h / 2, half = ln.h / 2 - 3;
      if (this.amp === 'db') {
        const a = Math.abs(v); const r = 72;
        const d = a > 0 ? 20 * Math.log10(a) : -999;
        const m = Math.max(0, 1 + d / r);
        return mid - Math.sign(v) * Math.min(1, m) * half;
      }
      return mid - Math.max(-1.02, Math.min(1.02, v * this.gain)) * half;
    }

    /** Inverse of ampToY (for dragging level cursors). */
    yToAmp(y, ln) {
      const mid = ln.y + ln.h / 2, half = ln.h / 2 - 3, m = (mid - y) / half;
      if (this.amp === 'db') {
        const a = Math.min(1, Math.abs(m)); if (a <= 0) return 0;
        return Math.sign(m) * Math.pow(10, (a - 1) * 72 / 20);
      }
      return m / this.gain;
    }

    drawWave(ctx, ln, w, css) {
      const d = this.doc, x = d.channels[ln.ch], spp = this.spp;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, ln.y, w, ln.h - 1); ctx.clip();
      ctx.fillStyle = css.lane; ctx.fillRect(GUT, ln.y, w - GUT, ln.h);
      ctx.fillStyle = css.panel2; ctx.fillRect(0, ln.y, GUT - 1, ln.h);
      // grid + scale labels
      const marks = this.amp === 'db' ? [[1, '0'], [0.5012, '−6'], [0.2512, '−12'], [0.0631, '−24'], [0.004, '−48']] : [[1, U.num(1, 1)], [0.5, U.num(0.5, 1)]];
      ctx.fillStyle = css.grid;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (const [v, label] of marks) {
        if (this.amp === 'lin' && v * this.gain > 1.01) continue;
        for (const sgn of [1, -1]) {
          const y = Math.round(this.ampToY(sgn * v / (this.amp === 'lin' ? 1 : 1), ln)) + 0.5;
          ctx.fillStyle = css.grid; ctx.fillRect(GUT, y, w - GUT, 1);
          if (ln.h > 70) { ctx.fillStyle = css.ink2; ctx.fillText((sgn < 0 && this.amp === 'lin' ? '−' : '') + label, GUT - 6, Math.min(ln.y + ln.h - 8, Math.max(ln.y + 8, y))); }
        }
      }
      const zy = Math.round(ln.y + ln.h / 2) + 0.5;
      ctx.fillStyle = css.zero; ctx.fillRect(GUT, zy - 0.5, w - GUT, 1);
      if (ln.h > 40) { ctx.fillStyle = css.ink2; ctx.fillText('0', GUT - 6, zy); }

      const cw = w - GUT;
      const thr = this.app.settings ? Math.pow(10, this.app.settings.clipDb / 20) : 0.9989;
      if (spp >= 1) {
        const pyr = d.pyramid ? d.pyramid[ln.ch] : null;
        let lvl = null; if (pyr) for (const l of pyr) if (l.block <= spp) lvl = l;
        ctx.fillStyle = css.wave;
        const clips = [];
        for (let px = 0; px < cw; px++) {
          const s0 = Math.floor(this.start + px * spp), s1 = Math.min(d.length, Math.floor(this.start + (px + 1) * spp));
          if (s1 <= s0 || s0 >= d.length) continue;
          let mn = Infinity, mx = -Infinity;
          if (lvl) {
            const b = lvl.block, i0 = Math.floor(s0 / b), i1 = Math.ceil(s1 / b);
            for (let i = i0; i < i1; i++) { if (lvl.min[i] < mn) mn = lvl.min[i]; if (lvl.max[i] > mx) mx = lvl.max[i]; }
          } else {
            for (let i = s0; i < s1; i++) { const v = x[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
          }
          const y1 = this.ampToY(mx, ln), y2 = this.ampToY(mn, ln);
          ctx.fillRect(GUT + px, Math.floor(y1), 1, Math.max(1, Math.ceil(y2) - Math.floor(y1)));
          if (mx >= thr || mn <= -thr) clips.push(px);
        }
        ctx.fillStyle = css.bad;
        for (const px of clips) { ctx.fillRect(GUT + px, ln.y, 1, 3); ctx.fillRect(GUT + px, ln.y + ln.h - 4, 1, 3); }
      } else {
        const s0 = Math.max(0, Math.floor(this.start) - 1), s1 = Math.min(d.length, Math.ceil(this.start + cw * spp) + 2);
        ctx.strokeStyle = css.wave; ctx.lineWidth = 1.25; ctx.beginPath();
        for (let i = s0; i < s1; i++) { const px = this.sampleToX(i), py = this.ampToY(x[i], ln); i === s0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
        ctx.stroke();
        if (spp < 0.2) {
          ctx.fillStyle = css.wave;
          for (let i = s0; i < s1; i++) {
            const px = this.sampleToX(i), py = this.ampToY(x[i], ln);
            ctx.fillRect(px - 0.5, Math.min(py, zy), 1, Math.abs(py - zy)); // stem
            ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
            if (Math.abs(x[i]) >= thr) { ctx.fillStyle = css.bad; ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = css.wave; }
          }
        }
      }
      this.laneLabel(ctx, ln, css, this.names[ln.ch]);
      ctx.restore();
    }

    laneLabel(ctx, ln, css, text) {
      ctx.save();
      ctx.font = '600 12px ' + U.cssVar('--font');
      const tw = ctx.measureText(text).width + 14;
      ctx.fillStyle = css.panel2; ctx.strokeStyle = css.line;
      const x = GUT + 8, y = ln.y + 7;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, tw, 20, 4) : ctx.rect(x, y, tw, 20); ctx.fill(); ctx.stroke();
      ctx.fillStyle = css.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x + tw / 2, y + 10.5);
      ctx.restore();
    }

    /* ---------- spectrogram ---------- */
    specKey(ln, cw) { const s = this.spec; return [ln.ch, ln.h, cw, s.size, s.window, s.scale, s.range, s.map].join('|'); }

    freqToY(f, ln) {
      const nyq = this.doc.sr / 2, h = ln.h;
      if (this.spec.scale === 'log') { const fmin = Math.max(10, this.doc.sr / this.spec.size); const t = Math.log(Math.max(f, fmin) / fmin) / Math.log(nyq / fmin); return ln.y + h - t * h; }
      return ln.y + h - (f / nyq) * h;
    }
    yToFreq(y, ln) {
      const nyq = this.doc.sr / 2, t = 1 - (y - ln.y) / ln.h;
      if (this.spec.scale === 'log') { const fmin = Math.max(10, this.doc.sr / this.spec.size); return fmin * Math.pow(nyq / fmin, t); }
      return t * nyq;
    }

    drawSpecLane(ctx, ln, w, css) {
      const cw = w - GUT;
      ctx.fillStyle = '#000'; ctx.fillRect(GUT, ln.y, cw, ln.h);
      const c = this.specCache.get(ln.ch);
      if (c && c.key === this.specKey(ln, cw)) {
        // draw cached image transformed to the current view
        const sx = c.spp / this.spp, dx = GUT + (c.start - this.start) / this.spp;
        ctx.save(); ctx.beginPath(); ctx.rect(GUT, ln.y, cw, ln.h); ctx.clip();
        ctx.imageSmoothingEnabled = sx < 1;
        ctx.drawImage(c.canvas, 0, 0, c.canvas.width, c.canvas.height, dx, ln.y, c.canvas.width * sx, ln.h);
        ctx.restore();
      }
      // gutter + freq labels
      ctx.fillStyle = css.panel2; ctx.fillRect(0, ln.y, GUT - 1, ln.h);
      ctx.fillStyle = css.ink2; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const nyq = this.doc.sr / 2;
      let ticks = [];
      // log scale: most important first (decades), the rest only where there is room
      if (this.spec.scale === 'log') ticks = [1000, 100, 10000, 20, 200, 2000, 20000, 50, 500, 5000, 50000, 100000].filter(f => f < nyq);
      else { const st = U.niceStep(nyq, Math.max(2, Math.floor(ln.h / 28))); for (let f = st; f < nyq * 0.999; f += st) ticks.push(f); }
      const GAP = 13, used = []; // labels at least one text line apart, so they never overlap
      for (const f of ticks) {
        const y = this.freqToY(f, ln);
        if (y < ln.y + 7 || y > ln.y + ln.h - 6) continue;
        if (used.some(u => Math.abs(u - y) < GAP)) continue;
        used.push(y);
        ctx.fillText(U.hzShort(f), GUT - 6, y);
        ctx.fillRect(GUT - 4, Math.round(y), 3, 1);
      }
      this.laneLabel(ctx, ln, css, this.names[ln.ch]);
    }

    // continuous follow during playback: render ahead of the view so the scrolling image stays filled
    specAhead() { const a = this.app; return !!(a && a.player && a.player.playing && a.settings && a.settings.follow === 'center'); }
    specCovered() {
      const cw = Math.round(this.contentW());
      for (const ln of (this._lanes || [])) {
        if (ln.type !== 'spec') continue;
        const c = this.specCache.get(ln.ch);
        if (!c || c.stale || c.key !== this.specKey(ln, cw) || c.spp !== this.spp) return false;
        // visible range plus half a page of reserve must lie inside the cached image
        if (this.start < c.start || this.start + 1.5 * cw * this.spp > c.start + c.canvas.width * c.spp) return false;
      }
      return true;
    }
    scheduleSpec() {
      if (!this.doc || this.mode === 'wave') { clearTimeout(this.specTimer); return; }
      if (this.specAhead()) {
        // no debounce while following: the view moves every frame, so a reset timer would never fire
        if (this.specBusy || this.specTimer || this.specCovered()) return;
        this.specTimer = setTimeout(() => { this.specTimer = 0; this.computeSpec(); }, 0);
        return;
      }
      clearTimeout(this.specTimer);
      // short wait when the whole-file spectrogram is ready (drawing from it is quick), longer while zooming with live FFTs
      const d = this.doc, st = d && d.store && d.store.get(this.spec.size + '|' + this.spec.window);
      const quick = st && st.ch.every(c => c.done) && this.spp >= st.hop;
      this.specTimer = setTimeout(() => { this.specTimer = 0; this.computeSpec(); }, quick ? 12 : 90);
    }

    /** Whole-file spectrogram of the current file for the current FFT size and window (computed in the background,
        channel by channel, visible channels first). null if no workers are available. */
    ensureStore(pool) {
      const d = this.doc;
      if (!pool || !d || !d.store || !d.length) return null;
      const N = this.spec.size, win = this.spec.window, key = N + '|' + win;
      let st = d.store.get(key);
      if (st) return st;
      d.store.clear(); // keep only one (memory)
      const nch = d.channels.length, bins = N / 2 + 1, BUDGET = 64 * 1048576;
      let hop = N / 4;
      if (Math.ceil(d.length / hop) * bins * nch > BUDGET) hop = Math.ceil(d.length * bins * nch / BUDGET / 16) * 16;
      const F = Math.ceil(d.length / hop), sub = Math.min(4, Math.max(1, Math.ceil(hop / N)));
      st = { key, N, win, hop, sub, F, bins, ch: d.channels.map(() => ({ data: new Uint8Array(F * bins), left: 0, done: false })) };
      d.store.set(key, st);
      const hid = d.hidden || new Set();
      const order = d.channels.map((_, c) => c).sort((a, b) => (hid.has(a) ? 1 : 0) - (hid.has(b) ? 1 : 0));
      const chunkF = Math.max(16, Math.ceil(F / (pool.size * 4)));
      const tasks = [];
      for (const c of order) for (let f0 = 0; f0 < F; f0 += chunkF) { tasks.push({ c, f0, f1: Math.min(F, f0 + chunkF) }); st.ch[c].left++; }
      let i = 0;
      const live = () => d.store.get(key) === st;
      const next = async () => {
        while (i < tasks.length && live()) {
          const t = tasks[i++], x = d.channels[t.c];
          const s0 = Math.max(0, t.f0 * hop - N), s1 = Math.min(d.length, t.f1 * hop + N);
          const job = { type: 'stft', x: x.slice(s0, s1), off: s0, len: d.length, hop, f0: t.f0, f1: t.f1, N, win, sub };
          let out;
          try { out = await pool.run(job, [job.x.buffer]); } catch (e) { d.store.delete(key); return; }
          if (!live()) return;
          st.ch[t.c].data.set(out, t.f0 * st.bins);
          if (--st.ch[t.c].left === 0) {
            st.ch[t.c].done = true;
            if (this.doc && this.doc.store === d.store) { const ce = this.specCache.get(t.c); if (ce) ce.stale = true; this.scheduleSpec(); }
          }
        }
      };
      for (let k = 0; k < pool.size; k++) next();
      return st;
    }

    /** Lane picture from the whole-file spectrogram: per pixel the maximum over the frames and bins it covers. */
    renderFromStore(st, data, rows, H, iw, start, spp, range, lut) {
      const { STEP, FLOOR } = AA.SPEC_Q, B = st.bins, hop = st.hop, F = st.F, len = this.doc.length;
      const qlut = new Uint32Array(256);
      for (let q = 0; q < 256; q++) { let ci = q ? Math.round((q * STEP + FLOOR + range) / range * 255) : 0; qlut[q] = lut[ci < 0 ? 0 : ci > 255 ? 255 : ci]; }
      const px = new Uint32Array(iw * H), colMax = new Uint8Array(B);
      for (let col = 0; col < iw; col++) {
        const s0 = start + col * spp, s1 = s0 + spp;
        if (s1 <= 0 || s0 >= len) { for (let y = 0; y < H; y++) px[y * iw + col] = qlut[0]; continue; }
        let f0 = Math.floor(Math.max(0, s0) / hop), f1 = Math.ceil(Math.min(len, s1) / hop) - 1;
        if (f1 < f0) f1 = f0;
        if (f0 > F - 1) f0 = F - 1; if (f1 > F - 1) f1 = F - 1;
        if (f0 === f1) colMax.set(data.subarray(f0 * B, f0 * B + B));
        else {
          colMax.fill(0);
          for (let f = f0; f <= f1; f++) { const b = f * B; for (let k = 0; k < B; k++) { const v = data[b + k]; if (v > colMax[k]) colMax[k] = v; } }
        }
        for (let y = 0; y < H; y++) {
          const k0 = rows[2 * y], k1 = rows[2 * y + 1];
          let m = colMax[k0]; for (let k = k0 + 1; k <= k1; k++) if (colMax[k] > m) m = colMax[k];
          px[y * iw + col] = qlut[m];
        }
      }
      return px;
    }

    async computeSpec() {
      const gen = ++this.specGen;
      const lanes = (this._lanes || []).filter(l => l.type === 'spec');
      if (!lanes.length) return;
      const d = this.doc, cw = Math.round(this.contentW());
      const start = this.start, spp = this.spp;
      const ahead = this.specAhead(), iw = ahead ? cw * 3 : cw; // image width: three pages ahead while following
      const N = this.spec.size, range = this.spec.range, lut = U.colormap(this.spec.map);
      const per = spp > N ? Math.min(4, Math.ceil(spp / N)) : 1;
      const pool = specPool(), K = pool ? pool.size : 1;
      const store = this.ensureStore(pool);
      this.specBusy = true;
      try {
        const work = [];
        for (const ln of lanes) {
          const key = this.specKey(ln, cw);
          const cached = this.specCache.get(ln.ch);
          if (cached && !cached.partial && !cached.stale && cached.key === key && cached.start === start && cached.spp === spp && cached.canvas.width >= iw) continue;
          const H = ln.h, cv = document.createElement('canvas'); cv.width = iw; cv.height = H;
          const cx = cv.getContext('2d');
          // row -> bin range table
          const rows = new Int32Array(H * 2);
          for (let y = 0; y < H; y++) {
            const fa = this.yToFreq(ln.y + y + 1, ln), fb = this.yToFreq(ln.y + y, ln);
            let k0 = Math.round(fa / d.sr * N), k1 = Math.round(fb / d.sr * N);
            k0 = Math.max(0, Math.min(N / 2, k0)); k1 = Math.max(k0, Math.min(N / 2, k1));
            rows[2 * y] = k0; rows[2 * y + 1] = k1;
          }
          // whole file already computed (store) and not zoomed in further than its resolution: draw from it, no FFT needed
          const sc = store && store.ch[ln.ch];
          if (sc && sc.done && spp >= store.hop) {
            const px = this.renderFromStore(store, sc.data, rows, H, iw, start, spp, range, lut);
            cx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), iw, H), 0, 0);
            this.specCache.set(ln.ch, { key, start, spp, canvas: cv, partial: false, left: 0, fromStore: true });
            this.dirty.main = true; this.invalidate('main');
            continue;
          }
          // scrolled by whole pixels with the same zoom: keep the columns already computed, compute only the new ones
          let need = [[0, iw]];
          if (cached && !cached.partial && !cached.stale && !cached.fromStore && cached.key === key && cached.spp === spp) {
            const sh = (start - cached.start) / spp, r = Math.round(sh);
            if (Math.abs(sh - r) < 1e-6) {
              const a = Math.max(0, -r), b = Math.min(iw, cached.canvas.width - r);
              if (b - a > 0) {
                cx.drawImage(cached.canvas, a + r, 0, b - a, H, a, 0, b - a, H);
                need = [[0, a], [b, iw]].filter(([u, v]) => v > u);
              }
            }
          }
          const entry = { key, start, spp, canvas: cv, partial: true, left: 0 };
          this.specCache.set(ln.ch, entry);
          const chunk = Math.max(48, Math.ceil(iw / (K * 2)));
          for (const [u, v] of need) for (let c0 = u; c0 < v; c0 += chunk) {
            const c1 = Math.min(v, c0 + chunk);
            work.push({ ln, entry, cx, H, rows, c0, c1 }); entry.left++;
          }
          if (!entry.left) entry.partial = false;
        }
        const x = (ln) => d.channels[ln.ch];
        const job = (t) => {
          // samples this chunk needs (plus half an FFT on each side)
          const s0 = Math.max(0, Math.floor(start + t.c0 * spp) - N), s1 = Math.min(d.length, Math.ceil(start + t.c1 * spp) + N);
          return { x: x(t.ln).slice(s0, Math.max(s0, s1)), off: s0, len: d.length, start, spp, c0: t.c0, c1: t.c1, N, win: this.spec.window, per, rows: t.rows, H: t.H, range, lut };
        };
        const done = (t, px) => {
          if (gen !== this.specGen) return;
          const w = t.c1 - t.c0;
          t.cx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, t.H), t.c0, 0);
          if (--t.entry.left === 0) t.entry.partial = false;
          this.dirty.main = true; this.invalidate('main');
        };
        if (pool) {
          let i = 0;
          const next = async () => {
            while (i < work.length && gen === this.specGen) {
              const t = work[i++], j = job(t);
              const px = await pool.run(j, [j.x.buffer]);
              done(t, px);
            }
          };
          await Promise.all(Array.from({ length: K }, next));
        } else {
          // no workers: compute on the page, in small pieces so the page stays responsive
          for (const t of work) {
            if (gen !== this.specGen) return;
            done(t, AA.specKernel(job(t)));
            await new Promise(r => setTimeout(r, 0));
          }
        }
      } catch (e) {
        console.warn('Spektrogramm:', e);
        // workers failed (e.g. could not be started): compute on the page from now on
        if (pool && gen === this.specGen) { specPoolObj = null; this.specBusy = false; this.specCache.clear(); this.scheduleSpec(); }
      } finally { if (gen === this.specGen) this.specBusy = false; }
    }

    /** Level in dB at frequency f near sample s for hover readout. */
    specValueAt(ch, s, f) {
      const d = this.doc, N = this.spec.size, win = AA.dsp.getWindow(this.spec.window, N), fft = AA.dsp.getFFT(N);
      const buf = new Float64Array(N), pw = new Float64Array(N / 2 + 1), o = Math.round(s) - N / 2, x = d.channels[ch];
      for (let i = 0; i < N; i++) { const idx = o + i; buf[i] = idx >= 0 && idx < d.length ? x[idx] * win.data[i] : 0; }
      fft.power(buf, pw);
      const k = Math.max(0, Math.min(N / 2, Math.round(f / d.sr * N)));
      return 10 * Math.log10(pw[k] * 4 / (win.sum * win.sum) + 1e-40);
    }

    /* ---------- overlay ---------- */
    drawOverlay() {
      const { ctx, w, h } = U.fitCanvas(this.cvOv);
      ctx.clearRect(0, 0, w, h);
      if (!this.doc) return;
      const sel = this.sel;
      if (sel) {
        const x1 = Math.max(GUT, this.sampleToX(sel.a)), x2 = Math.min(w, this.sampleToX(sel.b));
        if (x2 > x1 - 1) {
          ctx.fillStyle = U.cssVar('--sel'); ctx.fillRect(x1, 0, Math.max(1, x2 - x1), h);
          ctx.fillStyle = U.cssVar('--selEdge');
          if (this.sampleToX(sel.a) >= GUT) ctx.fillRect(Math.round(x1), 0, 1, h);
          if (this.sampleToX(sel.b) <= w) ctx.fillRect(Math.round(x2), 0, 1, h);
        }
      }
      if (this.curs.on) this.drawCursors(ctx, w, h);
      const cx = this.sampleToX(this.cursor);
      if (cx >= GUT && cx <= w) { ctx.fillStyle = U.cssVar('--cursor'); ctx.fillRect(Math.round(cx), 0, 1, h); }
      if (this.playhead != null) {
        const px = this.sampleToX(this.playhead);
        if (px >= GUT && px <= w) { ctx.fillStyle = U.cssVar('--play'); ctx.fillRect(Math.round(px) - 1, 0, 2, h); }
      }
      if (this.hover && this.hover.x >= GUT) {
        ctx.strokeStyle = U.cssVar('--ink2'); ctx.globalAlpha = 0.45; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(Math.round(this.hover.x) + 0.5, 0); ctx.lineTo(Math.round(this.hover.x) + 0.5, h);
        if (this.hover.lane && this.hover.lane.type === 'spec') { ctx.moveTo(GUT, Math.round(this.hover.y) + 0.5); ctx.lineTo(w, Math.round(this.hover.y) + 0.5); }
        ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      // overview viewport
      this.drawOverviewViewport();
    }

    /* ---------- measuring cursors ---------- */
    drawCursors(ctx, w, h) {
      const c = this.curs, lanes = this._lanes || [];
      const colT = U.cssVar('--focus'), colY = U.cssVar('--warn'), colF = U.cssVar('--good');
      ctx.save();
      ctx.font = '600 10.5px ' + U.cssVar('--mono'); ctx.textBaseline = 'middle';
      const tag = (txt, x, y, col, align) => {
        const tw = ctx.measureText(txt).width + 8, bx = align === 'right' ? x - tw : x;
        ctx.fillStyle = col; ctx.fillRect(bx, y - 7, tw, 14);
        ctx.fillStyle = U.cssVar('--bg'); ctx.textAlign = 'left'; ctx.fillText(txt, bx + 4, y + 0.5);
      };
      // horizontal: level cursors in waveform lanes, frequency cursors in spectrogram lanes
      ctx.setLineDash([5, 3]); ctx.lineWidth = 1;
      for (const ln of lanes) {
        if (ln.type === 'wave' ? !c.y : !c.f) continue;
        const items = ln.type === 'wave' ? [['Y1', this.ampToY(c.y1, ln)], ['Y2', this.ampToY(c.y2, ln)]] : [['F1', this.freqToY(c.f1, ln)], ['F2', this.freqToY(c.f2, ln)]];
        const col = ln.type === 'wave' ? colY : colF;
        items.forEach(([name, y0], i) => {
          if (y0 < ln.y || y0 > ln.y + ln.h) return;
          const y = Math.round(y0) + 0.5;
          ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(GUT, y); ctx.lineTo(w, y); ctx.stroke();
          // second tag sits further left so the two never cover each other
          ctx.setLineDash([]); tag(name, w - 2 - i * 28, Math.min(ln.y + ln.h - 8, Math.max(ln.y + 8, y)), col, 'right'); ctx.setLineDash([5, 3]);
        });
      }
      ctx.setLineDash([]);
      // vertical: time cursors A and B
      for (const [name, smp] of c.t ? [['A', c.a], ['B', c.b]] : []) {
        const x = this.sampleToX(smp);
        if (x < GUT || x > w) continue;
        ctx.fillStyle = colT; ctx.fillRect(Math.round(x), 0, 1, h);
        tag(name, Math.round(x) + 1, 8, colT, 'left');
      }
      ctx.restore();
    }

    /** Which cursor is under the mouse (within a few pixels)? */
    hitCursor(p) {
      const c = this.curs; if (!c.on || !this.doc || p.x < GUT) return null;
      const da = Math.abs(this.sampleToX(c.a) - p.x), db = Math.abs(this.sampleToX(c.b) - p.x);
      if (c.t && Math.min(da, db) <= 5) return { k: db < da ? 'b' : 'a' };
      const ln = this.laneAt(p.y); if (!ln) return null;
      if (ln.type === 'wave' ? !c.y : !c.f) return null;
      if (ln.type === 'wave') { for (const k of ['y1', 'y2']) if (Math.abs(this.ampToY(c[k], ln) - p.y) <= 5) return { k, ln }; }
      else for (const k of ['f1', 'f2']) if (Math.abs(this.freqToY(c[k], ln) - p.y) <= 5) return { k, ln };
      return null;
    }
    moveCursor(hit, p) {
      const c = this.curs, d = this.doc;
      if (hit.k === 'a' || hit.k === 'b') c[hit.k] = Math.round(Math.min(Math.max(this.xToSample(p.x), 0), d.length));
      else if (hit.k[0] === 'y') c[hit.k] = Math.max(-1, Math.min(1, this.yToAmp(Math.min(Math.max(p.y, hit.ln.y), hit.ln.y + hit.ln.h), hit.ln)));
      else c[hit.k] = Math.max(0, Math.min(d.sr / 2, this.yToFreq(Math.min(Math.max(p.y, hit.ln.y), hit.ln.y + hit.ln.h), hit.ln)));
      this.app.onCursors && this.app.onCursors();
      this.invalidate('ov');
    }
    /** Set time cursor A or B at a sample position (keys A/B). */
    setTimeCursor(k, s) {
      if (!this.doc) return;
      this.curs[k] = Math.round(Math.min(Math.max(s, 0), this.doc.length));
      this.app.onCursors && this.app.onCursors(); this.invalidate('ov');
    }

    /* ---------- ruler ---------- */
    drawRuler() {
      const { ctx, w, h } = U.fitCanvas(this.cvRuler);
      ctx.fillStyle = U.cssVar('--panel2'); ctx.fillRect(0, 0, w, h);
      if (!this.doc) return;
      const sr = this.doc.sr, fmt = this.app.settings.timeFmt;
      const t0 = this.start / sr, t1 = (this.start + (w - GUT) * this.spp) / sr;
      ctx.font = '11px ' + U.cssVar('--mono'); ctx.fillStyle = U.cssVar('--ink2'); ctx.textBaseline = 'top';
      let step, minor;
      if (fmt === 'samples') { step = Math.max(1, U.niceStep((t1 - t0) * sr, Math.floor((w - GUT) / 110))); minor = step / 5; step /= sr; minor /= sr; }
      else { step = U.niceStep(t1 - t0, Math.floor((w - GUT) / 110)); minor = step / 5; }
      const first = Math.floor(t0 / minor) * minor;
      ctx.fillStyle = U.cssVar('--ink2');
      for (let t = first; t <= t1 + minor; t += minor) {
        const x = GUT + (t * sr - this.start) / this.spp; if (x < GUT) continue;
        const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
        ctx.fillRect(Math.round(x), 0, 1, major ? 9 : 4);
        if (major) {
          const dig = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : step >= 0.001 ? 3 : step >= 0.0001 ? 4 : 6;
          const label = fmt === 'samples' ? U.int(Math.round(t * sr)) : fmt === 'sec' ? U.num(t, dig) : U.time(t, 'hms', sr, Math.min(6, dig));
          ctx.fillText(label, Math.round(x) + 3, 11);
        }
      }
      ctx.fillStyle = U.cssVar('--line'); ctx.fillRect(GUT - 1, 0, 1, h);
    }

    /* ---------- overview ---------- */
    drawOverview() {
      const { ctx, w, h } = U.fitCanvas(this.cvOverview);
      ctx.fillStyle = U.cssVar('--lane2'); ctx.fillRect(0, 0, w, h);
      if (!this.doc) return;
      const d = this.doc;
      if (!this.overviewCache || this.overviewCache.w !== w) {
        const env = new Float32Array(w);
        const pyr = d.pyramid;
        for (let c = 0; c < d.channels.length; c++) {
          const levels = pyr ? pyr[c] : null;
          const spp = d.length / w;
          let lvl = null; if (levels) for (const l of levels) if (l.block <= spp) lvl = l;
          for (let px = 0; px < w; px++) {
            const s0 = Math.floor(px * spp), s1 = Math.max(s0 + 1, Math.floor((px + 1) * spp));
            let m = 0;
            if (lvl) { for (let i = Math.floor(s0 / lvl.block); i < Math.ceil(s1 / lvl.block); i++) m = Math.max(m, Math.abs(lvl.min[i] || 0), Math.abs(lvl.max[i] || 0)); }
            else { const x = d.channels[c]; for (let i = s0; i < Math.min(s1, d.length); i++) { const a = Math.abs(x[i]); if (a > m) m = a; } }
            if (m > env[px]) env[px] = m;
          }
        }
        this.overviewCache = { w, env };
      }
      const env = this.overviewCache.env, mid = h / 2;
      ctx.fillStyle = U.cssVar('--wave2');
      for (let px = 0; px < w; px++) { const a = Math.min(1, env[px]) * (h / 2 - 3); ctx.fillRect(px, mid - a, 1, Math.max(1, 2 * a)); }
      this._ovBase = ctx.getImageData(0, 0, this.cvOverview.width, this.cvOverview.height);
      this.drawOverviewViewport();
    }
    drawOverviewViewport() {
      if (!this.doc || !this._ovBase) return;
      const cv = this.cvOverview, ctx = cv.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.putImageData(this._ovBase, 0, 0);
      const dpr = window.devicePixelRatio || 1; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = cv.width / dpr, h = cv.height / dpr, L = this.doc.length;
      const a = this.start / L * w, b = (this.start + this.contentW() * this.spp) / L * w;
      ctx.strokeStyle = U.cssVar('--accent'); ctx.lineWidth = 1.5; ctx.fillStyle = U.cssVar('--sel');
      ctx.fillRect(a, 0, Math.max(2, b - a), h); ctx.strokeRect(a + 0.75, 0.75, Math.max(2, b - a) - 1.5, h - 1.5);
      if (this.playhead != null) { ctx.fillStyle = U.cssVar('--play'); ctx.fillRect(this.playhead / L * w, 0, 1.5, h); }
      if (this.sel) { ctx.fillStyle = U.cssVar('--selEdge'); ctx.globalAlpha = 0.5; ctx.fillRect(this.sel.a / L * w, h - 4, Math.max(1, (this.sel.b - this.sel.a) / L * w), 4); ctx.globalAlpha = 1; }
    }

    /* ---------- interaction ---------- */
    laneAt(y) { return (this._lanes || []).find(l => y >= l.y && y < l.y + l.h) || null; }

    _bind() {
      const ov = this.cvOv;
      let drag = null;
      const pos = (e) => { const r = ov.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      ov.addEventListener('pointerdown', (e) => {
        if (!this.doc || e.button !== 0) return;
        ov.focus({ preventScroll: true });
        const p = pos(e); if (p.x < GUT) return;
        ov.setPointerCapture(e.pointerId);
        const hit = this.hitCursor(p);
        if (hit) { drag = { cur: hit }; return; }
        const s = Math.round(Math.min(Math.max(this.xToSample(p.x), 0), this.doc.length));
        if (e.shiftKey) {
          const anchor = this.sel ? (Math.abs(s - this.sel.a) < Math.abs(s - this.sel.b) ? this.sel.b : this.sel.a) : this.cursor;
          drag = { anchor, x0: p.x, moved: true };
          this.setSel(anchor, s);
        } else drag = { anchor: s, x0: p.x, moved: false };
      });
      ov.addEventListener('pointermove', (e) => {
        if (!this.doc) return;
        const p = pos(e);
        if (drag && drag.cur) { this.moveCursor(drag.cur, p); }
        else if (drag) {
          if (Math.abs(p.x - drag.x0) > 3) drag.moved = true;
          if (drag.moved) {
            const s = Math.round(Math.min(Math.max(this.xToSample(p.x), 0), this.doc.length));
            this.setSel(drag.anchor, s);
            if (p.x > ov.clientWidth - 10) this.scrollBy(20); else if (p.x < GUT + 4) this.scrollBy(-20);
          }
        }
        if (!drag) { const hc = this.hitCursor(p); ov.style.cursor = !hc ? '' : (hc.k === 'a' || hc.k === 'b') ? 'ew-resize' : 'ns-resize'; }
        this.hover = { x: p.x, y: p.y, lane: this.laneAt(p.y) };
        this.app.onHover && this.app.onHover(this.hover);
        this.invalidate('ov');
      });
      const end = (e) => {
        if (!drag) return;
        if (drag.cur) { drag = null; return; }
        if (!drag.moved) { this.sel = null; this.setCursor(drag.anchor); this.app.onSelection && this.app.onSelection(null); }
        else { this.app.onSelection && this.app.onSelection(this.sel); }
        drag = null; this.invalidate('ov');
      };
      ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', end);
      ov.addEventListener('pointerleave', () => { this.hover = null; this.app.onHover && this.app.onHover(null); this.invalidate('ov'); });
      ov.addEventListener('dblclick', (e) => { if (!this.doc) return; this.setSel(0, this.doc.length); this.app.onSelection && this.app.onSelection(this.sel); });
      ov.addEventListener('wheel', (e) => {
        if (!this.doc) return;
        e.preventDefault();
        const p = pos(e);
        if (e.altKey && this.hover && this.hover.lane && this.hover.lane.type === 'wave' && this.amp === 'lin') {
          this.gain = Math.min(64, Math.max(1, this.gain * (e.deltaY < 0 ? 1.25 : 0.8))); this.invalidate(); return;
        }
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { this.scrollBy((e.shiftKey ? e.deltaY : e.deltaX) * (e.deltaMode ? 30 : 1)); return; }
        const f = Math.pow(1.0018, e.deltaY * (e.deltaMode ? 30 : 1));
        this.zoomAt(f, Math.max(GUT, p.x));
      }, { passive: false });

      // overview navigation
      const ovw = this.cvOverview;
      let odrag = false;
      const seek = (e) => {
        const r = ovw.getBoundingClientRect(); const t = (e.clientX - r.left) / r.width;
        this.centerOn(t * this.doc.length);
      };
      ovw.addEventListener('pointerdown', (e) => { if (!this.doc) return; odrag = true; ovw.setPointerCapture(e.pointerId); seek(e); });
      ovw.addEventListener('pointermove', (e) => { if (odrag) seek(e); });
      ovw.addEventListener('pointerup', () => { odrag = false; });
      ovw.addEventListener('wheel', (e) => { if (!this.doc) return; e.preventDefault(); this.zoomAt(Math.pow(1.0018, e.deltaY), GUT + this.contentW() / 2); }, { passive: false });
    }

    setSel(a, b) {
      if (a > b) [a, b] = [b, a];
      this.sel = b > a ? { a, b } : null;
      this.app.onSelectionLive && this.app.onSelectionLive(this.sel);
      this.invalidate('ov');
    }
    setCursor(s) { this.cursor = Math.max(0, Math.min(this.doc ? this.doc.length : 0, s)); this.app.onCursor && this.app.onCursor(this.cursor); this.invalidate('ov'); }
  }

  AA.Display = Display;
  AA.Display.GUT = GUT;
})(globalThis.AA = globalThis.AA || {});
