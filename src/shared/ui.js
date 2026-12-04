/* UI helpers: DOM, formatting, colour maps, settings storage. */
(function (AA) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Number formats follow the current language (de: 1.234,5  en: 1,234.5).
  let nfLoc = '', NF = [];
  function fmts() {
    const loc = AA.i18n ? AA.i18n.locale() : 'de-DE';
    if (loc !== nfLoc) { nfLoc = loc; NF = [0, 1, 2, 3, 4, 5, 6].map(d => new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d })); }
    return NF;
  }
  function num(v, d = 2) { if (v == null || Number.isNaN(v)) return '–'; if (v === -Infinity) return '−∞'; if (v === Infinity) return '∞'; return fmts()[d].format(v).replace('-', '−'); }
  function int(v) { return v == null ? '–' : fmts()[0].format(v); }
  function db(v, d = 2) { return num(v, d); }
  function bytes(n) {
    if (n == null) return '–';
    const u = ['Bytes', 'KiB', 'MiB', 'GiB']; let i = 0, v = n;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i ? num(v, 2) : int(v)) + ' ' + u[i] + (i ? ' (' + int(n) + ' Bytes)' : '');
  }
  function kbps(bps) { return bps ? num(bps / 1000, bps < 100000 ? 1 : 0) + ' kbit/s' : '–'; }
  function hz(v) {
    if (v < 1000) return num(v, 0) + ' Hz';
    const k = v / 1000; let d = 0; while (d < 3 && Math.abs(k * Math.pow(10, d) - Math.round(k * Math.pow(10, d))) > 1e-9) d++;
    return num(k, d) + ' kHz';
  }
  function hzShort(v) { fmts(); if (v < 1000) return Math.round(v) + ''; const s = (v / 1000).toFixed(v >= 10000 ? 0 : 1); return (nfLoc === 'de-DE' ? s.replace('.', ',') : s) + 'k'; }

  /** Time formatting. fmt: hms | sec | samples */
  function time(sec, fmt, sr, digits = 3) {
    if (sec == null || !isFinite(sec)) return '–';
    if (fmt === 'samples') return int(Math.round(sec * sr));
    if (fmt === 'sec') return num(sec, digits);
    const neg = sec < 0; sec = Math.abs(sec);
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec - h * 3600 - m * 60;
    const ss = s.toFixed(digits).padStart(digits ? digits + 3 : 2, '0');
    return (neg ? '−' : '') + h + ':' + String(m).padStart(2, '0') + ':' + ss;
  }
  function dur(sec) {
    if (sec == null || !isFinite(sec)) return '–';
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = Math.floor(sec % 60);
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }

  /* ---- colour maps (polynomial fits of matplotlib maps) ---- */
  const POLY = {
    inferno: [[0.0002189403691192265, 0.001651004631001012, -0.01948089843709184], [0.1065134194856116, 0.5639564367884091, 3.932712388889277], [11.60249308247187, -3.972853965665698, -15.9423941062914], [-41.70399613139459, 17.43639888205313, 44.35414519872813], [77.162935699427, -33.40235894210092, -81.80730925738993], [-71.31942824499214, 32.62606426397723, 73.20951985803202], [25.13112622477341, -12.24266895238567, -23.07032500287172]],
    magma: [[-0.002136485053939582, -0.000749655052795221, -0.005386127855323933], [0.2516605407371642, 0.6775232436837668, 2.494026599312351], [8.353717279216625, -3.577719514958484, 0.3144679030132573], [-27.66873308576866, 14.26473078096533, -13.64921318813922], [52.17613981234068, -27.94360607168351, 12.94416944238394], [-50.76852536473588, 29.04658282127291, 4.23415299384598], [18.65570506591883, -11.48977351997711, -5.601961508734096]],
    viridis: [[0.2777273272234177, 0.005407344544966578, 0.3340998053353061], [0.1050930431085774, 1.404613529898575, 1.384590162594685], [-0.3308618287255563, 0.214847559468213, 0.09509516302823659], [-4.634230498983486, -5.799100973351585, -19.33244095627987], [6.228269936347081, 14.17993336680509, 56.69055260068105], [4.776384997670288, -13.74514537774601, -65.35303263337234], [-5.435455855934631, 4.645852612178535, 26.3124352495832]],
  };
  const lutCache = {};
  /** 256-entry Uint32 LUT (ABGR little-endian for ImageData via Uint32Array). */
  function colormap(name) {
    if (lutCache[name]) return lutCache[name];
    const lut = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      const t = i / 255; let r, g, b;
      if (POLY[name]) {
        const c = POLY[name]; r = 0; g = 0; b = 0;
        for (let k = 6; k >= 0; k--) { r = r * t + c[k][0]; g = g * t + c[k][1]; b = b * t + c[k][2]; }
      } else if (name === 'gray') { r = g = b = t; }
      else { // spectrum: black-blue-cyan-green-yellow-red-white
        const st = [[0, 0, 0, 0], [0.15, 0, 0, 0.55], [0.3, 0, 0.45, 0.9], [0.45, 0, 0.8, 0.4], [0.6, 0.85, 0.9, 0], [0.8, 1, 0.25, 0], [1, 1, 1, 1]];
        let j = 0; while (j < st.length - 2 && t > st[j + 1][0]) j++;
        const a = st[j], z = st[j + 1], u = (t - a[0]) / (z[0] - a[0]);
        r = a[1] + (z[1] - a[1]) * u; g = a[2] + (z[2] - a[2]) * u; b = a[3] + (z[3] - a[3]) * u;
      }
      const cl = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
      lut[i] = (255 << 24) | (cl(b) << 16) | (cl(g) << 8) | cl(r);
    }
    return (lutCache[name] = lut);
  }

  /* ---- settings ---- */
  const KEY = 'audio-analyser-settings-v1';
  function loadSettings(defaults) {
    try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return Object.assign({}, defaults, s); } catch (e) { return Object.assign({}, defaults); }
  }
  function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { } }

  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  let toastT = 0;
  function toast(msg) { const t = $('toast'); t.textContent = AA.T ? AA.T(msg) : msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

  /** Size a canvas to its CSS box at device pixel ratio; returns {ctx, w, h, dpr}. */
  function fitCanvas(cv) {
    const dpr = window.devicePixelRatio || 1, r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h, dpr };
  }

  /** Nice tick step for a range. */
  function niceStep(span, maxTicks) {
    const raw = span / Math.max(1, maxTicks), p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
    return 10 * p;
  }

  AA.ui = { $, esc, num, int, db, bytes, kbps, hz, hzShort, time, dur, colormap, loadSettings, saveSettings, cssVar, toast, fitCanvas, niceStep };
})(globalThis.AA = globalThis.AA || {});
