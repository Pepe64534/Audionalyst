/* Signal display: overview strip, waveform + spectrogram lanes, overlay (cursor, selection, playhead), time ruler. */
(function (AA) {
  'use strict';
  const U = AA.ui;
  const GUT = 56; // left gutter for scales
  const CH_NAMES = { 1: ['M'], 2: ['L', 'R'] };
  const TILE_W = 256, TILE_BUDGET = 96 * 1048576; // spectrogram tiles: columns per tile, memory for kept tiles (bytes)

  /* Workers for the spectrogram (one per spare CPU core, at most 4). null if workers cannot be started. */
  let specPoolObj, storeUid = 0;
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
        async run(job, transfer, k) {
          await start();
          const s = k != null ? ws[k % ws.length] : ws.reduce((a, b) => (b.busy < a.busy ? b : a));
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
      this.waveShare = 0.42; this.filmH = 84; // row heights (dragged by the user, kept in the settings)
      this.tiles = new Map(); this.tileBytes = 0; this.tileBusy = new Set(); this.tileQ = []; this.tileFrame = 0;
      this.overviewCache = null;
      this.raf = 0; this.dirty = { main: true, ov: true };
      this._bind();
      // while the size changes (side bars folding, window dragged) the old spectrogram pictures are drawn stretched;
      // they are computed anew once the size has settled
      const ro = new ResizeObserver(() => { this.resizedAt = this.sizeFinal ? 0 : performance.now(); this.sizeFinal = false; this.overviewCache = null; this.specStale(); this.invalidate(); });
      ro.observe(U.$('stage')); this.ro = ro;
    }

    /* ---------- document ---------- */
    setDoc(doc) {
      this.doc = doc; this.sel = null; this.cursor = 0; this.playhead = null; this.hover = null;
      this.specCache.clear(); this.overviewCache = null;
      this.tiles.clear(); this.tileBytes = 0; this.tileQ = [];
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
      const out = [];
      // picture strip of a video file at the bottom (whole height for a video without audio); heights can be dragged
      // frame sizes / bitrate of a video file right above the picture strip (chosen in the track menu)
      const film = this.doc && this.doc.film && !(hid && hid.has('film'));
      const frames = this.doc && this.doc.film && hid && !hid.has('frames');
      const frH = frames ? Math.round(Math.max(56, Math.min(110, h * 0.22))) : 0; h -= frH;
      if (film) { const fh = Math.round(vis.length ? Math.max(40, Math.min(h - 60, this.filmH)) : h); h -= fh; out.push({ type: 'film', y: Math.round(h) + frH, h: fh }); }
      if (frames) out.push({ type: 'frames', y: Math.round(h), h: frH });
      const n = vis.length;
      if (!n) return out.sort((a, b) => a.y - b.y);
      const mode = this.mode, split = Math.max(0.08, Math.min(0.92, this.waveShare));
      const waveH = mode === 'wave' ? h / n : mode === 'spec' ? 0 : (h * split) / n;
      const specH = mode === 'spec' ? h / n : mode === 'wave' ? 0 : (h * (1 - split)) / n;
      let y = 0;
      if (waveH) for (const c of vis) { out.push({ type: 'wave', ch: c, y: Math.round(y), h: Math.round(y + waveH) - Math.round(y) }); y += waveH; }
      if (specH) for (const c of vis) { out.push({ type: 'spec', ch: c, y: Math.round(y), h: Math.round(y + specH) - Math.round(y) }); y += specH; }
      return out.sort((a, b) => a.y - b.y);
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
      this._lanes = lanes; this.tileFrame++;
      ctx.font = '11px ' + U.cssVar('--mono');
      const film = this.doc.film;
      if (film) film.active = lanes.some(l => l.type === 'film') || lanes.some(l => l.type === 'frames');
      if (!lanes.length) {
        ctx.fillStyle = css.ink2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '14px ' + U.cssVar('--font');
        ctx.fillText(AA.t('Alle Spuren ausgeblendet. Im Menü „Spuren“ wieder einschalten.'), w / 2, h / 2);
      }
      for (const ln of lanes) {
        if (ln.type === 'wave') this.drawWave(ctx, ln, w, css);
        else if (ln.type === 'film') { film.draw(ctx, ln, w, this, css, !this.doc.hidden.has('luma')); film.pump(); }
        else if (ln.type === 'frames') film.drawFrames(ctx, ln, w, this, css);
        else this.drawSpecLane(ctx, ln, w, css);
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
    /** Same picture content, possibly at another size (drawn stretched until the new one is there). */
    specBase(ln) { const s = this.spec; return [ln.ch, s.size, s.window, s.scale, s.range, s.map].join('|'); }
    specStale() { for (const c of this.specCache.values()) c.stale = true; }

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
      if (!this.storeFor(ln)) { ctx.save(); ctx.beginPath(); ctx.rect(GUT, ln.y, cw, ln.h); ctx.clip(); this.drawTiles(ctx, ln, cw); ctx.restore(); }
      else if (c && c.base === this.specBase(ln)) {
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
    /** Whole-file spectrogram for this lane if it is ready and fine enough for the current zoom, else null. */
    storeFor(ln) {
      const d = this.doc, st = d && d.store && d.store.get(this.spec.size + '|' + this.spec.window);
      return st && st.ch[ln.ch] && st.ch[ln.ch].done && this.spp >= st.hop ? st : null;
    }
    /** row -> bin range table of a lane */
    laneRows(ln) {
      const d = this.doc, N = this.spec.size, H = ln.h, rows = new Int32Array(H * 2);
      for (let y = 0; y < H; y++) {
        const fa = this.yToFreq(ln.y + y + 1, ln), fb = this.yToFreq(ln.y + y, ln);
        let k0 = Math.round(fa / d.sr * N), k1 = Math.round(fb / d.sr * N);
        k0 = Math.max(0, Math.min(N / 2, k0)); k1 = Math.max(k0, Math.min(N / 2, k1));
        rows[2 * y] = k0; rows[2 * y + 1] = k1;
      }
      return rows;
    }
    specCovered(lanes) {
      const cw = Math.round(this.contentW());
      for (const ln of lanes) {
        const c = this.specCache.get(ln.ch);
        if (!c || c.stale || c.key !== this.specKey(ln, cw) || c.spp !== this.spp) return false;
        // visible range plus half a page of reserve must lie inside the cached image
        if (this.start < c.start || this.start + (this.specAhead() ? 1.5 : 1) * cw * this.spp > c.start + c.canvas.width * c.spp + 1e-6) return false;
      }
      return true;
    }
    scheduleSpec() {
      if (!this.doc || this.mode === 'wave') { clearTimeout(this.specTimer); return; }
      const lanes = (this._lanes || []).filter(l => l.type === 'spec');
      const fromStore = lanes.filter(l => this.storeFor(l)), tiled = lanes.filter(l => !this.storeFor(l));
      if (tiled.length) this.planTiles(tiled);
      if (!fromStore.length) return;
      // drawing from the whole-file spectrogram takes a few milliseconds: redo it on the next tick when the picture
      // no longer covers the view (the old picture stays on screen until then, so nothing flickers)
      if (this.specTimer || this.specCovered(fromStore)) return;
      const wait = Math.max(0, (this.resizedAt || 0) + 150 - performance.now()); // size still changing: wait for it to settle
      this.specTimer = setTimeout(() => { this.specTimer = 0; if ((this.resizedAt || 0) + 150 > performance.now()) this.scheduleSpec(); else this.computeSpec(); }, wait);
    }

    /* ---------- spectrogram tiles ----------
       Zoomed in further than the whole-file spectrogram (or before it is ready), the picture is computed live in
       tiles of TILE_W columns on a fixed grid: tile i of level L covers samples [i*TILE_W*L, (i+1)*TILE_W*L).
       L is the power of two at or just below the current samples per pixel (at least N/32: finer steps add nothing,
       the FFT window is N samples long), so tiles are drawn at most 2x narrower (smoothed, no column is skipped)
       and zooming within a level and every scroll reuse the tiles already
       computed. Tiles are kept (up to a memory budget) and computed in the order they are needed: the visible ones
       from the middle outwards, then a page to the left and right (while following playback: two pages ahead).
       Work already started is never thrown away when the view moves. */
    tileLevel() { return Math.pow(2, Math.floor(Math.log2(Math.max(this.spp, this.spec.size / 32, 1)))); }
    tileKey(ln, L, i) { const s = this.spec; return [ln.ch, ln.h, s.size, s.window, s.scale, s.range, s.map, L, i].join('|'); }
    planTiles(lanes) {
      const d = this.doc, L = this.tileLevel(), span = TILE_W * L, cw = this.contentW();
      const pool = specPool();
      this.ensureStore(pool);
      const last = Math.floor((d.length - 1) / span);
      const a = Math.floor(this.start / span), b = Math.floor((this.start + cw * this.spp) / span), mid = (a + b) / 2;
      const vis = []; for (let i = a; i <= b; i++) vis.push(i);
      vis.sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid));
      const page = b - a + 1, extra = [];
      if (this.specAhead()) for (let k = 1; k <= 2 * page; k++) extra.push(b + k);
      else for (let k = 1; k <= page; k++) extra.push(b + k, a - k);
      const order = vis.concat(extra).filter(i => i >= 0 && i <= last);
      const q = [];
      for (const i of order) for (const ln of lanes) {
        const key = this.tileKey(ln, L, i), t = this.tiles.get(key);
        if ((t && t.fine) || this.tileBusy.has(key)) continue;
        q.push({ key, ln, L, i });
      }
      this.tileQ = q;
      this.pumpTiles();
    }
    pumpTiles() {
      // one new tile per task: each copies up to a few MB of samples for its worker, several at once would hold up
      // the page for a frame or more
      const pool = specPool(), max = pool ? pool.size * 2 : 1;
      while (this.tileBusy.size < max && this.tileQ.length) {
        const t = this.tileQ.shift();
        if (this.tileBusy.has(t.key)) continue;
        this.computeTile(t, pool);
        if (this.tileBusy.size < max && this.tileQ.length && !this.tilePumpT) this.tilePumpT = setTimeout(() => { this.tilePumpT = 0; this.pumpTiles(); }, 0);
        break;
      }
    }
    async computeTile(t, pool) {
      const d = this.doc, N = this.spec.size, H = t.ln.h, span = TILE_W * t.L, s = t.i * span;
      const s0 = Math.max(0, s - N), s1 = Math.min(d.length, s + span + N);
      const job = { x: d.channels[t.ln.ch].slice(s0, Math.max(s0, s1)), off: s0, len: d.length, start: s, spp: t.L, c0: 0, c1: TILE_W,
        N, win: this.spec.window, per: t.L > N ? Math.min(4, Math.ceil(t.L / N)) : 1, rows: this.laneRows(t.ln), H, range: this.spec.range, lut: U.colormap(this.spec.map) };
      this.tileBusy.add(t.key);
      let px;
      try {
        if (pool) px = await pool.run(job, [job.x.buffer]);
        else { await new Promise(r => setTimeout(r, 0)); px = AA.specKernel(job); }
      } catch (e) {
        console.warn('Spektrogramm:', e);
        if (pool) specPoolObj = null; // workers failed: compute on the page from now on
      } finally { this.tileBusy.delete(t.key); }
      if (this.doc !== d) { this.invalidate('main'); return; }
      if (!px) this.invalidate('main'); // asked again at the next drawing
      else {
        let tile = this.tiles.get(t.key);
        if (!tile) { tile = this.newTile(t.key, H); }
        tile.cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), TILE_W, H), 0, 0);
        tile.fine = true;
        this.dirty.main = true; this.invalidate('main');
      }
      this.pumpTiles();
    }
    newTile(key, H) {
      const cv = document.createElement('canvas'); cv.width = TILE_W; cv.height = H;
      const tile = { cv, fine: false, used: this.tileFrame, bytes: TILE_W * H * 4 };
      this.tiles.set(key, tile); this.tileBytes += tile.bytes;
      if (this.tileBytes > TILE_BUDGET) {
        // forget the tiles not drawn for the longest time (never the ones on screen now)
        const old = [...this.tiles.entries()].filter(([, v]) => v.used < this.tileFrame).sort((p, q) => p[1].used - q[1].used);
        for (const [k, v] of old) { if (this.tileBytes <= TILE_BUDGET * 0.8) break; this.tiles.delete(k); this.tileBytes -= v.bytes; }
      }
      return tile;
    }
    /** Draw a lane from tiles. A tile not computed yet is drawn from the whole-file spectrogram (coarser in time)
        or from tiles of a neighbouring zoom level, so the old picture stays until the new one is there. */
    drawTiles(ctx, ln, cw) {
      const d = this.doc, L = this.tileLevel(), span = TILE_W * L, frame = this.tileFrame;
      const x = (s) => Math.round(GUT + (s - this.start) / this.spp);
      const a = Math.max(0, Math.floor(this.start / span)), b = Math.min(Math.floor((d.length - 1) / span), Math.floor((this.start + cw * this.spp) / span));
      const st = d.store && d.store.get(this.spec.size + '|' + this.spec.window), sc = st && st.ch[ln.ch];
      let rows = null;
      ctx.imageSmoothingEnabled = true;
      for (let i = a; i <= b; i++) {
        const key = this.tileKey(ln, L, i);
        let t = this.tiles.get(key);
        if (!t || !t.fine) {
          // stand-in from another zoom level (finer first, then coarser), drawn underneath
          let drawn = false;
          for (const L2 of [L / 2, L * 2, L / 4, L * 4]) {
            if (L2 < 1) continue;
            const sp2 = TILE_W * L2, j0 = Math.floor(i * span / sp2), j1 = Math.floor(((i + 1) * span - 1) / sp2);
            let all = true;
            for (let j = j0; j <= j1; j++) { const u = this.tiles.get(this.tileKey(ln, L2, j)); if (!u || !u.fine) { all = false; break; } }
            if (!all) continue;
            ctx.save(); ctx.beginPath(); ctx.rect(x(i * span), ln.y, x((i + 1) * span) - x(i * span), ln.h); ctx.clip();
            for (let j = j0; j <= j1; j++) { const u = this.tiles.get(this.tileKey(ln, L2, j)); u.used = frame; ctx.drawImage(u.cv, x(j * sp2), ln.y, x((j + 1) * sp2) - x(j * sp2), ln.h); }
            ctx.restore(); drawn = true; break;
          }
          if (drawn) continue;
          if (!t && sc && sc.done) {
            // coarse stand-in from the whole-file spectrogram (cheap, no FFT)
            t = this.newTile(key, ln.h);
            rows = rows || this.laneRows(ln);
            const px = this.renderFromStore(st, sc.data, rows, ln.h, TILE_W, i * span, L, this.spec.range, U.colormap(this.spec.map));
            t.cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), TILE_W, ln.h), 0, 0);
          }
          if (!t) continue;
        }
        t.used = frame;
        ctx.drawImage(t.cv, x(i * span), ln.y, x((i + 1) * span) - x(i * span), ln.h);
      }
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
      for (let k = 0; k < pool.size; k++) setTimeout(next, 0); // separate tasks: each copies a part of the channel
      return st;
    }

    /** Lane picture from the whole-file spectrogram: per pixel the maximum over the frames and bins it covers. */
    renderFromStore(st, data, rows, H, iw, start, spp, range, lut) {
      const B = st.bins, hop = st.hop, F = st.F, len = this.doc.length, qlut = this.qlut(range, lut);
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

    /** Lanes drawn from the whole-file spectrogram: one picture per lane (three pages wide while following).
        Drawn in the spectrogram workers from a copy reduced to the lane's pixel rows (see storeView), on the page
        only if there are no workers. */
    async computeSpec() {
      const lanes = (this._lanes || []).filter(l => l.type === 'spec' && this.storeFor(l));
      if (!lanes.length) return;
      const cw = Math.round(this.contentW()), start = this.start, spp = this.spp, d = this.doc;
      const iw = this.specAhead() ? cw * 3 : cw;
      const sig = [d && d.id, cw, iw, start, spp].concat(lanes.map(l => this.specKey(l, cw))).join('|');
      if (this.specBusy && this.specSig === sig) return; // the same pictures are being drawn already
      const gen = ++this.specGen; this.specSig = sig;
      const range = this.spec.range, lut = U.colormap(this.spec.map), pool = specPool();
      this.specBusy = true;
      try {
        await Promise.all(lanes.map(async (ln) => {
          const st = this.storeFor(ln); if (!st) return;
          const key = this.specKey(ln, cw), cached = this.specCache.get(ln.ch);
          if (cached && !cached.stale && cached.key === key && cached.start === start && cached.spp === spp && cached.canvas.width >= iw) return;
          const H = ln.h, rows = this.laneRows(ln);
          let px = null;
          if (pool) { try { px = await this.storeView(pool, st, ln, rows, { start, spp, iw, hop: st.hop, len: d.length, qlut: this.qlut(range, lut) }); } catch (e) { console.warn('Spektrogramm:', e); } }
          if (!px) px = this.renderFromStore(st, st.ch[ln.ch].data, rows, H, iw, start, spp, range, lut);
          if (gen !== this.specGen || this.doc !== d) return;
          const cv = document.createElement('canvas'); cv.width = iw; cv.height = H;
          cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), iw, H), 0, 0);
          // the new picture replaces the old one only when it is complete (no flicker)
          this.specCache.set(ln.ch, { key, base: this.specBase(ln), start, spp, canvas: cv });
          this.dirty.main = true; this.invalidate('main');
        }));
      } finally { if (gen === this.specGen) this.specBusy = false; }
    }
    qlut(range, lut) {
      const { STEP, FLOOR } = AA.SPEC_Q, qlut = new Uint32Array(256);
      for (let q = 0; q < 256; q++) { let ci = q ? Math.round((q * STEP + FLOOR + range) / range * 255) : 0; qlut[q] = lut[ci < 0 ? 0 : ci > 255 ? 255 : ci]; }
      return qlut;
    }
    /** Picture of a lane from the whole-file spectrogram, drawn in a worker. The worker keeps a copy of the channel's
        spectrogram reduced to the lane's pixel rows (made once per lane height and scale), so zooming, scrolling and
        width changes only cost the drawing itself, away from the page. */
    async storeView(pool, st, ln, rows, v) {
      st.uid = st.uid || ++storeUid;
      st.views = st.views || new Map();
      const key = [st.uid, ln.ch, ln.h, this.spec.scale].join('|');
      for (let attempt = 0; attempt < 2; attempt++) {
        let e = st.views.get(key);
        if (!e) {
          const k = (st.views.size + ln.ch) % pool.size, data = st.ch[ln.ch].data.slice();
          e = { k, ready: pool.run({ type: 'reduce', key, data, F: st.F, B: st.bins, rows, H: ln.h }, [data.buffer], k) };
          st.views.set(key, e);
          e.ready.catch(() => st.views.delete(key));
        }
        await e.ready;
        try { return await pool.run(Object.assign({ type: 'view', key }, v), [], e.k); }
        catch (err) { if (!/NOVIEW/.test(err.message)) throw err; st.views.delete(key); } // dropped by the worker: once more
      }
      return null;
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
      // large picture of a tall picture strip: on top of everything (lines do not cross the picture)
      const film = this.doc.film;
      if (film && film.previewRect && (this._lanes || []).some(l => l.type === 'film')) film.drawPreview(ctx, film.previewRect, w, this);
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
        if (ln.type === 'film' || ln.type === 'frames' || (ln.type === 'wave' ? !c.y : !c.f)) continue;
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
      if (ln.type === 'film' || ln.type === 'frames' || (ln.type === 'wave' ? !c.y : !c.f)) return null;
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
    /** Border between the row groups (waveform | spectrogram, audio | picture) under the mouse, for dragging. */
    hitDivider(p) {
      const L = this._lanes || [];
      for (let i = 1; i < L.length; i++) {
        if (L[i].type === L[i - 1].type || L[i].type === 'frames') continue;
        if (Math.abs(p.y - L[i].y) <= 4) return { k: L[i].type === 'film' ? 'film' : 'split', y0: L[0].y, film: L.find(l => l.type === 'frames' || l.type === 'film') };
      }
      return null;
    }
    dragDivider(dv, p) {
      const h = this.cvMain.clientHeight;
      if (dv.k === 'film') this.filmH = Math.max(40, Math.min(h - 60, h - p.y));
      else { const audioH = dv.film ? dv.film.y : h; this.waveShare = Math.max(0.08, Math.min(0.92, p.y / audioH)); }
      this.resizedAt = performance.now(); this.specStale(); this.invalidate();
    }

    _bind() {
      const ov = this.cvOv;
      let drag = null;
      const pos = (e) => { const r = ov.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
      ov.addEventListener('pointerdown', (e) => {
        if (!this.doc || e.button !== 0) return;
        ov.focus({ preventScroll: true });
        const p0 = pos(e), dv = this.hitDivider(p0);
        if (dv) { ov.setPointerCapture(e.pointerId); drag = { div: dv }; return; }
        const p = p0; if (p.x < GUT) return;
        ov.setPointerCapture(e.pointerId);
        const hit = this.hitCursor(p);
        if (hit) { drag = { cur: hit }; return; }
        const s = Math.round(Math.min(Math.max(this.xToSample(p.x), 0), this.doc.length));
        if (e.shiftKey) {
          const anchor = this.sel ? (Math.abs(s - this.sel.a) < Math.abs(s - this.sel.b) ? this.sel.b : this.sel.a) : this.cursor;
          drag = { anchor, x0: p.x, moved: true };
          this.setSel(anchor, s);
        } else {
          // in the picture strip a click puts the cursor exactly at the start of the frame
          const ln = this.laneAt(p.y), fm = this.doc.film;
          let snap = null;
          if (ln && ln.type === 'film' && fm) { const f = fm.frameAt(s / this.doc.sr); if (f) snap = f.t0; }
          if (ln && ln.type === 'frames' && fm) { const i = fm.packetAt(s / this.doc.sr); if (i >= 0) snap = fm.pk.t[i]; }
          drag = { anchor: snap != null ? Math.max(0, Math.round(snap * this.doc.sr)) : s, x0: p.x, moved: false };
        }
      });
      ov.addEventListener('pointermove', (e) => {
        if (!this.doc) return;
        const p = pos(e);
        if (drag && drag.div) { this.dragDivider(drag.div, p); return; }
        if (drag && drag.cur) { this.moveCursor(drag.cur, p); }
        else if (drag) {
          if (Math.abs(p.x - drag.x0) > 3) drag.moved = true;
          if (drag.moved) {
            const s = Math.round(Math.min(Math.max(this.xToSample(p.x), 0), this.doc.length));
            this.setSel(drag.anchor, s);
            if (p.x > ov.clientWidth - 10) this.scrollBy(20); else if (p.x < GUT + 4) this.scrollBy(-20);
          }
        }
        if (!drag) { const hc = this.hitDivider(p) ? { k: 'row' } : this.hitCursor(p); ov.style.cursor = !hc ? '' : hc.k === 'row' ? 'row-resize' : (hc.k === 'a' || hc.k === 'b') ? 'ew-resize' : 'ns-resize'; }
        this.hover = { x: p.x, y: p.y, lane: this.laneAt(p.y) };
        const tip = this.hover.lane && this.hover.lane.type === 'frames' && this.doc.film ? this.doc.film.legendTip(p.x, p.y) : '';
        if (ov.title !== tip) ov.title = tip;
        this.app.onHover && this.app.onHover(this.hover);
        this.invalidate('ov');
      });
      const end = (e) => {
        if (!drag) return;
        if (drag.div) { drag = null; this.app.onRowsChanged && this.app.onRowsChanged(); return; }
        if (drag.cur) { drag = null; return; }
        if (!drag.moved) { this.sel = null; this.setCursor(drag.anchor); this.app.onSelection && this.app.onSelection(null); }
        else { this.app.onSelection && this.app.onSelection(this.sel); }
        drag = null; this.invalidate('ov');
      };
      ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', end);
      ov.addEventListener('pointerleave', () => { this.hover = null; this.app.onHover && this.app.onHover(null); this.invalidate('ov'); });
      ov.addEventListener('dblclick', (e) => { if (!this.doc) return; const dv = this.hitDivider(pos(e)); if (dv) { if (dv.k === 'film') this.filmH = 84; else this.waveShare = 0.42; this.specCache.clear(); this.invalidate(); this.app.onRowsChanged && this.app.onRowsChanged(); return; } this.setSel(0, this.doc.length); this.app.onSelection && this.app.onSelection(this.sel); });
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
