/* Measuring instruments for one video frame (the "Bild" tab): waveform monitor, vectorscope, histogram.
   Input: a picture { w, h, data (RGBA), yc } and the colour matrix of the file. yc = { Y, Cb, Cr } straight from the
   decoder (Y' 0..1 = black..white, values below black and above white kept, e.g. Y 4 = −5.5 %, Y 250 = 106.8 %).
   Without yc (small strip picture while playing) luma and colour difference are computed back from the RGB picture. */
(function (AA) {
  'use strict';
  const U = AA.ui;
  const BG = [20, 22, 26], GRID = 'rgba(150,158,170,.35)', TXT = 'rgba(170,176,186,.95)';
  const MAT = { '709': [0.2126, 0.0722], '601': [0.299, 0.114], '2020': [0.2627, 0.0593] };

  /** Matrix name from the stream's colour space; untagged: SD (up to 576 lines) 601, else 709, as players do.
      The decoder (film.js) converts to RGB with the same matrix. */
  function matrixOf(vs) {
    const cs = String((vs && vs.color_space) || '');
    if (/bt2020/.test(cs)) return '2020';
    if (/709/.test(cs)) return '709';
    if (/170m|470bg|601|fcc/.test(cs)) return '601';
    return (+(vs && vs.height) || 0) <= 576 ? '601' : '709';
  }
  /** Y (0..1) and Cb, Cr (-0.5..0.5) of every pixel. */
  function ycc(img, mat) {
    if (img.yc) return img.yc;
    const [kr, kb] = MAT[mat] || MAT['709'], kg = 1 - kr - kb, n = img.w * img.h, d = img.data;
    const Y = new Float32Array(n), Cb = new Float32Array(n), Cr = new Float32Array(n);
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      const r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255, y = kr * r + kg * g + kb * b;
      Y[p] = y; Cb[p] = (b - y) / (2 * (1 - kb)); Cr[p] = (r - y) / (2 * (1 - kr));
    }
    return { Y, Cb, Cr };
  }
  function tone(cnt, ref) { return cnt ? Math.min(1, Math.log1p(cnt) / Math.log1p(ref)) : 0; }

  // waveform scale: −7 % .. 109 % like broadcast monitors, so levels below black and above white stay visible
  const WLO = -0.07, WHI = 1.09, wy = (v) => (v - WLO) / (WHI - WLO);
  /** Waveform monitor. mode: 'luma' | 'rgb' (parade) | 'ycc' (parade Y, Cb, Cr). */
  function waveform(cv, img, mode, mat, comp) {
    const { ctx, w, h, dpr } = U.fitCanvas(cv);
    ctx.fillStyle = `rgb(${BG})`; ctx.fillRect(0, 0, w, h);
    const ml = 34, mt = 8, mb = 8, mr = 6, pw = w - ml - mr, ph = h - mt - mb;
    const PW = Math.max(8, Math.round(pw * dpr)), PH = Math.max(8, Math.round(ph * dpr));
    const nsec = mode === 'luma' ? 1 : 3, gap = nsec > 1 ? Math.round(4 * dpr) : 0, SW = Math.floor((PW - gap * (nsec - 1)) / nsec);
    const d = img.data, n = img.w * img.h, { Y, Cb, Cr } = comp || ycc(img, mat), M = MAT[mat] || MAT['709'];
    const cols = mode === 'luma' ? [[130, 235, 170]] : mode === 'rgb' ? [[240, 90, 90], [90, 220, 120], [100, 150, 255]] : [[225, 225, 225], [100, 150, 255], [240, 90, 90]];
    const im = ctx.createImageData(PW, PH), out = im.data;
    for (let q = 0; q < out.length; q += 4) { out[q] = BG[0]; out[q + 1] = BG[1]; out[q + 2] = BG[2]; out[q + 3] = 255; }
    const ref = Math.max(3, (img.h / PH) * 5);
    for (let s = 0; s < nsec; s++) {
      const cnt = new Float32Array(SW * PH), x0 = s * (SW + gap);
      for (let p = 0; p < n; p++) {
        const x = p % img.w;
        let v;
        if (mode === 'luma') v = Y[p];
        else if (mode === 'rgb') {
          if (img.yc) { const kr = M[0], kb = M[1], r = Y[p] + 2 * (1 - kr) * Cr[p], b = Y[p] + 2 * (1 - kb) * Cb[p]; v = s === 0 ? r : s === 2 ? b : (Y[p] - kr * r - kb * b) / (1 - kr - kb); }
          else v = d[p * 4 + s] / 255;
        }
        else v = s === 0 ? Y[p] : (s === 1 ? Cb[p] : Cr[p]) + 0.5;
        const xs = Math.floor(x * SW / img.w), ys = PH - 1 - Math.round(Math.max(0, Math.min(1, wy(v))) * (PH - 1));
        cnt[ys * SW + xs]++;
      }
      const c = cols[s];
      for (let y = 0; y < PH; y++) for (let x = 0; x < SW; x++) {
        const a = tone(cnt[y * SW + x], ref); if (!a) continue;
        const o = (y * PW + x0 + x) * 4;
        out[o] = BG[0] + (c[0] - BG[0]) * a; out[o + 1] = BG[1] + (c[1] - BG[1]) * a; out[o + 2] = BG[2] + (c[2] - BG[2]) * a;
      }
    }
    ctx.putImageData(im, Math.round(ml * dpr), Math.round(mt * dpr));
    ctx.strokeStyle = GRID; ctx.lineWidth = 1; ctx.fillStyle = TXT; ctx.font = '10px ' + U.cssVar('--mono'); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const pc of [0, 25, 50, 75, 100]) {
      const y = Math.round(mt + (1 - wy(pc / 100)) * (ph - 1)) + 0.5;
      ctx.beginPath(); ctx.moveTo(ml, y); ctx.lineTo(w - mr, y); ctx.stroke();
      ctx.fillText(pc + '%', ml - 4, y);
    }
    if (nsec > 1) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      const names = mode === 'rgb' ? ['R', 'G', 'B'] : ['Y', 'Cb', 'Cr'];
      for (let s = 0; s < 3; s++) ctx.fillText(names[s], ml + (s * (SW + gap)) / dpr + 4, mt + 2);
    }
  }

  /** Vectorscope (Cb to the right, Cr up) with the targets of 75 % colour bars and the skin tone line. */
  function vectorscope(cv, img, mat, comp) {
    const { ctx, w, h, dpr } = U.fitCanvas(cv);
    ctx.fillStyle = `rgb(${BG})`; ctx.fillRect(0, 0, w, h);
    const S = Math.min(w, h), cx = w / 2, cy = h / 2, R = S / 2 - 8;
    const PS = Math.max(16, Math.round(S * dpr)), PR = R * dpr, pc = PS / 2;
    const d = img.data, n = img.w * img.h, { Cb, Cr } = comp || ycc(img, mat);
    const cnt = new Float32Array(PS * PS), sr = new Float32Array(PS * PS), sg = new Float32Array(PS * PS), sb = new Float32Array(PS * PS);
    for (let p = 0; p < n; p++) {
      const x = Math.round(pc + Cb[p] * 2 * PR), y = Math.round(pc - Cr[p] * 2 * PR);
      if (x < 0 || y < 0 || x >= PS || y >= PS) continue;
      const q = y * PS + x; cnt[q]++; sr[q] += d[p * 4]; sg[q] += d[p * 4 + 1]; sb[q] += d[p * 4 + 2];
    }
    const im = ctx.createImageData(PS, PS), out = im.data, ref = Math.max(3, n / (PS * PS) * 40);
    for (let q = 0; q < cnt.length; q++) {
      const o = q * 4, a = tone(cnt[q], ref);
      let r = 230, g = 230, b = 230;
      if (cnt[q]) { r = sr[q] / cnt[q]; g = sg[q] / cnt[q]; b = sb[q] / cnt[q]; const m = Math.max(r, g, b, 1), k = 235 / m; r = 0.55 * r * k + 0.45 * 235; g = 0.55 * g * k + 0.45 * 235; b = 0.55 * b * k + 0.45 * 235; }
      out[o] = BG[0] + (r - BG[0]) * a; out[o + 1] = BG[1] + (g - BG[1]) * a; out[o + 2] = BG[2] + (b - BG[2]) * a; out[o + 3] = 255;
    }
    ctx.putImageData(im, Math.round((cx - S / 2) * dpr), Math.round((cy - S / 2) * dpr));
    // graticule
    ctx.strokeStyle = GRID; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    const sk = 123 * Math.PI / 180;
    ctx.strokeStyle = 'rgba(200,150,110,.6)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * Math.cos(sk), cy - R * Math.sin(sk)); ctx.stroke();
    const [kr, kb] = MAT[mat] || MAT['709'], kg = 1 - kr - kb;
    ctx.font = '10px ' + U.cssVar('--mono'); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    for (const [nm, rgb] of [['R', [1, 0, 0]], ['Mg', [1, 0, 1]], ['B', [0, 0, 1]], ['Cy', [0, 1, 1]], ['G', [0, 1, 0]], ['Yl', [1, 1, 0]]]) {
      const [r, g, b] = rgb.map(v => v * 0.75), y = kr * r + kg * g + kb * b, cb = (b - y) / (2 * (1 - kb)), cr = (r - y) / (2 * (1 - kr));
      const x = cx + cb * 2 * R, yy = cy - cr * 2 * R;
      ctx.strokeStyle = 'rgba(210,214,220,.75)'; ctx.strokeRect(x - 5, yy - 5, 10, 10);
      ctx.fillStyle = TXT; ctx.fillText(nm, x + 8, yy);
    }
  }

  /** Histogram of R, G, B (overlaid) or of luma. Returns luma statistics. */
  function histogram(cv, img, mode, mat, comp) {
    const { ctx, w, h } = U.fitCanvas(cv);
    ctx.fillStyle = `rgb(${BG})`; ctx.fillRect(0, 0, w, h);
    const d = img.data, n = img.w * img.h, { Y } = comp || ycc(img, mat);
    const bins = mode === 'luma' ? [new Float32Array(256)] : [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
    for (let p = 0; p < n; p++) {
      if (mode === 'luma') bins[0][Math.max(0, Math.min(255, Math.round(Y[p] * 255)))]++;
      else { bins[0][d[p * 4]]++; bins[1][d[p * 4 + 1]]++; bins[2][d[p * 4 + 2]]++; }
    }
    let mx = 1; for (const b of bins) for (let i = 2; i < 254; i++) mx = Math.max(mx, b[i]);
    const m = 6, pw = w - 2 * m, ph = h - 2 * m;
    ctx.strokeStyle = GRID; ctx.lineWidth = 1;
    for (const q of [0.25, 0.5, 0.75]) { const x = Math.round(m + q * pw) + 0.5; ctx.beginPath(); ctx.moveTo(x, m); ctx.lineTo(x, h - m); ctx.stroke(); }
    const cols = mode === 'luma' ? ['rgba(220,224,230,.85)'] : ['rgba(240,90,90,.55)', 'rgba(90,220,120,.55)', 'rgba(100,150,255,.6)'];
    ctx.globalCompositeOperation = 'lighter';
    bins.forEach((b, k) => {
      ctx.fillStyle = cols[k]; ctx.beginPath(); ctx.moveTo(m, h - m);
      for (let i = 0; i < 256; i++) ctx.lineTo(m + i / 255 * pw, h - m - Math.min(1, Math.sqrt(b[i] / mx)) * ph);
      ctx.lineTo(w - m, h - m); ctx.closePath(); ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
    let lo = 1, hi = 0, sum = 0, under = 0, over = 0;
    for (let p = 0; p < n; p++) { const y = Y[p]; if (y < lo) lo = y; if (y > hi) hi = y; sum += y; if (y <= 0.5 / 255) under++; if (y >= 254.5 / 255) over++; }
    return { min: lo, max: hi, mean: sum / Math.max(1, n), black: under / Math.max(1, n), white: over / Math.max(1, n) };
  }

  AA.scopes = { matrixOf, ycc, waveform, vectorscope, histogram };
})(globalThis.AA = globalThis.AA || {});
