/* Radix-2 FFT, analysis windows with exact coherent/noise gains, and an MD5 for FLAC verification. */
(function (AA) {
  'use strict';

  class FFT {
    constructor(n) {
      if (n & (n - 1)) throw new Error('FFT-Größe muss Zweierpotenz sein');
      this.n = n;
      this.rev = new Uint32Array(n);
      const bits = Math.log2(n);
      for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
      this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2);
      for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = -Math.sin(2 * Math.PI * i / n); }
      this.re = new Float64Array(n); this.im = new Float64Array(n);
    }
    /** Transform real input (already windowed) of length n; result in this.re/this.im. */
    real(input) {
      const n = this.n, re = this.re, im = this.im, rev = this.rev;
      for (let i = 0; i < n; i++) { re[rev[i]] = input[i]; im[rev[i]] = 0; }
      for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1, step = n / size;
        for (let i = 0; i < n; i += size) {
          for (let j = 0, k = 0; j < half; j++, k += step) {
            const a = i + j, b = a + half;
            const tr = re[b] * this.cos[k] - im[b] * this.sin[k];
            const ti = re[b] * this.sin[k] + im[b] * this.cos[k];
            re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          }
        }
      }
    }
    /** Power spectrum |X|^2 for bins 0..n/2 into out (Float64Array n/2+1). */
    power(input, out) {
      this.real(input);
      const h = this.n / 2;
      for (let i = 0; i <= h; i++) out[i] = this.re[i] * this.re[i] + this.im[i] * this.im[i];
      return out;
    }
  }

  /** Power spectrum of a real signal with a complex FFT of half the size (about twice as fast as FFT.power).
      Same result as FFT.power up to rounding. Used by the spectrogram. */
  class RealFFT {
    constructor(n) {
      if (n < 4 || (n & (n - 1))) throw new Error('FFT-Größe muss Zweierpotenz sein');
      const m = n / 2; this.n = n; this.m = m;
      this.rev = new Uint32Array(m); const bits = Math.log2(m);
      for (let i = 0; i < m; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
      this.cos = new Float64Array(m / 2 || 1); this.sin = new Float64Array(m / 2 || 1);
      for (let i = 0; i < m / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / m); this.sin[i] = -Math.sin(2 * Math.PI * i / m); }
      this.wc = new Float64Array(m); this.ws = new Float64Array(m); // twiddles e^{-2πik/n}
      for (let k = 0; k < m; k++) { this.wc[k] = Math.cos(2 * Math.PI * k / n); this.ws[k] = -Math.sin(2 * Math.PI * k / n); }
      this.re = new Float64Array(m); this.im = new Float64Array(m);
    }
    power(input, out) {
      const m = this.m, re = this.re, im = this.im, rev = this.rev, C = this.cos, S = this.sin;
      for (let i = 0; i < m; i++) { const r = rev[i]; re[r] = input[2 * i]; im[r] = input[2 * i + 1]; }
      for (let size = 2; size <= m; size <<= 1) {
        const half = size >> 1, step = m / size;
        for (let i = 0; i < m; i += size) {
          for (let j = 0, k = 0; j < half; j++, k += step) {
            const a = i + j, b = a + half, c = C[k], sn = S[k];
            const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c;
            re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          }
        }
      }
      // split: X[k] = E[k] + W^k O[k], E = (Z[k] + conj Z[m-k]) / 2, O = (Z[k] - conj Z[m-k]) / 2i
      out[0] = (re[0] + im[0]) * (re[0] + im[0]); out[m] = (re[0] - im[0]) * (re[0] - im[0]);
      for (let k = 1; k < m; k++) {
        const ar = re[k], ai = im[k], br = re[m - k], bi = -im[m - k];
        const er = (ar + br) / 2, ei = (ai + bi) / 2, or = (ai - bi) / 2, oi = -(ar - br) / 2;
        const c = this.wc[k], sn = this.ws[k];
        const xr = er + or * c - oi * sn, xi = ei + or * sn + oi * c;
        out[k] = xr * xr + xi * xi;
      }
      return out;
    }
  }
  const rfftCache = new Map();
  function getRealFFT(n) { let f = rfftCache.get(n); if (!f) { f = new RealFFT(n); rfftCache.set(n, f); } return f; }

  const fftCache = new Map();
  function getFFT(n) { let f = fftCache.get(n); if (!f) { f = new FFT(n); fftCache.set(n, f); } return f; }

  const WINDOWS = {
    hann: { name: 'Hann', f: (i, N) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N) },
    hamming: { name: 'Hamming', f: (i, N) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / N) },
    blackmanharris: { name: 'Blackman-Harris (4-Term)', f: (i, N) => { const x = 2 * Math.PI * i / N; return 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x); } },
    flattop: { name: 'Flat-Top (amplitudengenau)', f: (i, N) => { const x = 2 * Math.PI * i / N; return 0.21557895 - 0.41663158 * Math.cos(x) + 0.277263158 * Math.cos(2 * x) - 0.083578947 * Math.cos(3 * x) + 0.006947368 * Math.cos(4 * x); } },
    rect: { name: 'Rechteck', f: () => 1 },
  };
  const winCache = new Map();
  /** Periodic window plus gains. coherent = sum(w); enbw in bins. */
  function getWindow(type, n) {
    const key = type + n;
    let w = winCache.get(key);
    if (!w) {
      const data = new Float64Array(n); let s = 0, s2 = 0;
      const f = (WINDOWS[type] || WINDOWS.hann).f;
      for (let i = 0; i < n; i++) { data[i] = f(i, n); s += data[i]; s2 += data[i] * data[i]; }
      w = { data, sum: s, sum2: s2, enbw: n * s2 / (s * s) };
      winCache.set(key, w);
    }
    return w;
  }

  /* ---------- MD5 (incremental, for FLAC STREAMINFO verification) ---------- */
  const K = new Int32Array(64), S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  class MD5 {
    constructor() { this.h = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]); this.buf = new Uint8Array(64); this.bufLen = 0; this.len = 0; this.w = new Int32Array(16); }
    block(b, o) {
      const w = this.w;
      for (let i = 0; i < 16; i++) w[i] = b[o + i * 4] | (b[o + i * 4 + 1] << 8) | (b[o + i * 4 + 2] << 16) | (b[o + i * 4 + 3] << 24);
      let [a, bb, c, d] = this.h;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (bb & c) | (~bb & d); g = i; }
        else if (i < 32) { f = (d & bb) | (~d & c); g = (5 * i + 1) & 15; }
        else if (i < 48) { f = bb ^ c ^ d; g = (3 * i + 5) & 15; }
        else { f = c ^ (bb | ~d); g = (7 * i) & 15; }
        const t = d; d = c; c = bb;
        const x = (a + f + K[i] + w[g]) | 0;
        bb = (bb + ((x << S[i]) | (x >>> (32 - S[i])))) | 0; a = t;
      }
      this.h[0] = (this.h[0] + a) | 0; this.h[1] = (this.h[1] + bb) | 0; this.h[2] = (this.h[2] + c) | 0; this.h[3] = (this.h[3] + d) | 0;
    }
    update(u8) {
      let i = 0; this.len += u8.length;
      if (this.bufLen) { while (i < u8.length && this.bufLen < 64) this.buf[this.bufLen++] = u8[i++]; if (this.bufLen === 64) { this.block(this.buf, 0); this.bufLen = 0; } }
      for (; i + 64 <= u8.length; i += 64) this.block(u8, i);
      while (i < u8.length) this.buf[this.bufLen++] = u8[i++];
    }
    /** State as plain data (to continue the hash in another worker) and back. */
    save() { return { h: this.h.slice(), buf: this.buf.slice(), bufLen: this.bufLen, len: this.len }; }
    static from(st) { const m = new MD5(); if (st) { m.h.set(st.h); m.buf.set(st.buf); m.bufLen = st.bufLen; m.len = st.len; } return m; }
    hex() {
      const bits = this.len * 8, pad = new Uint8Array(((this.bufLen < 56) ? 56 : 120) - this.bufLen + 8);
      pad[0] = 0x80;
      const lo = bits >>> 0, hi = Math.floor(bits / 4294967296);
      const p = pad.length - 8;
      for (let i = 0; i < 4; i++) { pad[p + i] = (lo >>> (8 * i)) & 255; pad[p + 4 + i] = (hi >>> (8 * i)) & 255; }
      this.update(pad);
      let s = '';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += ((this.h[i] >>> (8 * j)) & 255).toString(16).padStart(2, '0');
      return s;
    }
  }

  AA.dsp = AA.dsp || {};
  Object.assign(AA.dsp, { FFT, getFFT, RealFFT, getRealFFT, WINDOWS, getWindow, MD5 });
})(globalThis.AA = globalThis.AA || {});
