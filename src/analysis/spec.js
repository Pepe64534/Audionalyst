/* Spectrogram kernel: computes the pixel columns c0..c1 of one lane. Runs in the spectrogram workers
   (src/workers/spec.js) and, if workers are not available, on the page itself. Needs core/fft.js.
   job: x (Float32Array samples from sample index off), len (samples in the file), start, spp (view),
   c0, c1 (columns), N (FFT size), win (window type), per (FFTs per column), rows (Int32Array: bin range per pixel row),
   H (rows), range (dB), lut (Uint32Array colours). Returns Uint32Array pixels, (c1-c0) wide, H high. */
(function (AA) {
  'use strict';
  AA.specKernel = function (job) {
    const { x, off, len, start, spp, c0, c1, N, per, rows, H, range, lut } = job;
    const w = c1 - c0, px = new Uint32Array(w * H);
    const win = AA.dsp.getWindow(job.win, N), wd = win.data, fft = AA.dsp.getRealFFT(N), norm = 4 / (win.sum * win.sum);
    const buf = new Float64Array(N), pw = new Float64Array(N / 2 + 1), acc = new Float64Array(N / 2 + 1);
    const xl = x.length, scale = 255 / range;
    for (let col = c0; col < c1; col++) {
      const colStart = start + col * spp;
      acc.fill(0);
      let any = false;
      for (let f = 0; f < per; f++) {
        const center = Math.round(colStart + (f + 0.5) * spp / per);
        if (center < 0 || center >= len) continue;
        const o = center - N / 2 - off;
        if (o >= 0 && o + N <= xl) { for (let i = 0; i < N; i++) buf[i] = x[o + i] * wd[i]; }
        else { for (let i = 0; i < N; i++) { const idx = o + i, g = idx + off; buf[i] = idx >= 0 && idx < xl && g >= 0 && g < len ? x[idx] * wd[i] : 0; } }
        fft.power(buf, pw); any = true;
        for (let k = 0; k <= N / 2; k++) if (pw[k] > acc[k]) acc[k] = pw[k];
      }
      const cx = col - c0;
      for (let y = 0; y < H; y++) {
        const k0 = rows[2 * y], k1 = rows[2 * y + 1];
        let m = acc[k0]; for (let k = k0 + 1; k <= k1; k++) if (acc[k] > m) m = acc[k];
        const dbv = any && m > 0 ? 10 * Math.log10(m * norm) : -400;
        let ci = Math.round((dbv + range) * scale);
        ci = ci < 0 ? 0 : ci > 255 ? 255 : ci;
        px[y * w + cx] = lut[ci];
      }
    }
    return px;
  };

  /* Precomputed spectrogram of a whole channel (computed once when a file is loaded, then zoom and scroll only
     resample it). Frame f covers samples [f*hop, (f+1)*hop); its spectrum is the per-bin maximum of `sub` FFTs
     spread evenly over that span (so short events between frames are not lost). Stored as one byte per bin:
     level in dB = q * STEP + FLOOR, q = 0 means silence. */
  AA.SPEC_Q = { STEP: 0.8, FLOOR: -200 };
  AA.stftKernel = function (job) {
    const { x, off, len, hop, f0, f1, N, sub } = job;
    const bins = N / 2 + 1, out = new Uint8Array((f1 - f0) * bins);
    const win = AA.dsp.getWindow(job.win, N), wd = win.data, fft = AA.dsp.getRealFFT(N), norm = 4 / (win.sum * win.sum);
    const buf = new Float64Array(N), pw = new Float64Array(bins), acc = new Float64Array(bins);
    const xl = x.length, { STEP, FLOOR } = AA.SPEC_Q;
    for (let f = f0; f < f1; f++) {
      acc.fill(0); let any = false;
      for (let j = 0; j < sub; j++) {
        const center = Math.round(f * hop + (j + 0.5) * hop / sub);
        if (center >= len) continue;
        const o = center - N / 2 - off;
        if (o >= 0 && o + N <= xl) { for (let i = 0; i < N; i++) buf[i] = x[o + i] * wd[i]; }
        else { for (let i = 0; i < N; i++) { const idx = o + i, g = idx + off; buf[i] = idx >= 0 && idx < xl && g >= 0 && g < len ? x[idx] * wd[i] : 0; } }
        fft.power(buf, pw); any = true;
        for (let k = 0; k < bins; k++) if (pw[k] > acc[k]) acc[k] = pw[k];
      }
      if (!any) continue;
      const base = (f - f0) * bins;
      for (let k = 0; k < bins; k++) {
        const m = acc[k] * norm;
        if (m <= 0) continue;
        let q = Math.round((10 * Math.log10(m) - FLOOR) / STEP);
        out[base + k] = q < 1 ? 1 : q > 255 ? 255 : q;
      }
    }
    return out;
  };
  /* Whole-file spectrogram at screen size. specReduce: per frame, the maximum over the bins of each pixel row of a
     lane (rows: bin range per row), plus a pyramid over time (maximum of 4, 16, 64 ... frames). specRender then
     needs about H values per column instead of all frames x bins; the picture is the same as computing the maximum
     over all frames and bins of each pixel directly. Run in the spectrogram workers (or on the page). */
  AA.specReduce = function (data, F, B, rows, H) {
    const R = new Uint8Array(F * H);
    for (let f = 0; f < F; f++) {
      const b = f * B, o = f * H;
      for (let y = 0; y < H; y++) {
        const k0 = b + rows[2 * y], k1 = b + rows[2 * y + 1];
        let m = data[k0]; for (let k = k0 + 1; k <= k1; k++) if (data[k] > m) m = data[k];
        R[o + y] = m;
      }
    }
    const levels = [R];
    for (let prev = R, n = F; n > 4;) {
      const m = Math.ceil(n / 4), L = new Uint8Array(m * H);
      for (let i = 0; i < m; i++) {
        const o = i * H;
        for (let j = 4 * i, je = Math.min(n, 4 * i + 4); j < je; j++) { const p = j * H; for (let y = 0; y < H; y++) if (prev[p + y] > L[o + y]) L[o + y] = prev[p + y]; }
      }
      levels.push(L); prev = L; n = m;
    }
    return { F, H, levels, bytes: levels.reduce((a, l) => a + l.length, 0) };
  };
  /** Picture (iw x H colours) of view start/spp from a reduced spectrogram; qlut: colour per stored level. */
  AA.specRender = function (red, start, spp, iw, hop, len, qlut) {
    const { F, H, levels } = red, px = new Uint32Array(iw * H), colMax = new Uint8Array(H);
    for (let col = 0; col < iw; col++) {
      const s0 = start + col * spp, s1 = s0 + spp;
      if (s1 <= 0 || s0 >= len) { for (let y = 0; y < H; y++) px[y * iw + col] = qlut[0]; continue; }
      let f0 = Math.floor(Math.max(0, s0) / hop), f1 = Math.ceil(Math.min(len, s1) / hop) - 1;
      if (f1 < f0) f1 = f0;
      if (f0 > F - 1) f0 = F - 1; if (f1 > F - 1) f1 = F - 1;
      colMax.fill(0);
      for (let f = f0, e = f1 + 1; f < e;) {
        // the coarsest pyramid level whose block starts at f and ends within the column
        let k = 0, g = 1;
        while (k + 1 < levels.length && f % (g * 4) === 0 && f + g * 4 <= e) { g *= 4; k++; }
        const L = levels[k], o = (f / g) * H;
        for (let y = 0; y < H; y++) if (L[o + y] > colMax[y]) colMax[y] = L[o + y];
        f += g;
      }
      for (let y = 0; y < H; y++) px[y * iw + col] = qlut[colMax[y]];
    }
    return px;
  };
})(globalThis.AA = globalThis.AA || {});
