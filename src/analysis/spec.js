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
})(globalThis.AA = globalThis.AA || {});
