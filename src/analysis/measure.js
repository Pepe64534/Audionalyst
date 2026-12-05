/* Level, loudness (ITU-R BS.1770-4 / EBU R128 / EBU Tech 3342), true peak, clipping, bit usage,
   stereo and spectral measurements. Pure functions over Float32Array channels; runs in a worker or Node. */
(function (AA) {
  'use strict';
  const dB = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
  const dBp = (x) => (x > 0 ? 10 * Math.log10(x) : -Infinity);

  /* ---------------- Basic levels ---------------- */
  /**
   * opts: {start, end, clipThresholdDb (default -0.01), clipMinRun (3), sourceBits (int bits if lossless int source)}
   */
  function levels(channels, opts = {}) {
    const start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    const thr = Math.pow(10, (opts.clipThresholdDb != null ? opts.clipThresholdDb : -0.01) / 20);
    const minRun = opts.clipMinRun || 3;
    const bits = opts.sourceBits || 0;
    const out = [];
    for (const x of channels) {
      let peak = 0, peakPos = start, min = Infinity, max = -Infinity, sum = 0, sum2 = 0;
      let run = 0, clipEvents = 0, clipSamples = 0, overs = 0, zeros = 0, tzMin = 64, nonInt = 0, nonZero = 0;
      const clipPos = [];
      const scale = bits ? Math.pow(2, bits - 1) : 0;
      for (let i = start; i < end; i++) {
        const v = x[i], a = v < 0 ? -v : v;
        if (a > peak) { peak = a; peakPos = i; }
        if (v < min) min = v; if (v > max) max = v;
        sum += v; sum2 += v * v;
        if (a >= thr) { run++; if (run === minRun) { clipEvents++; clipSamples += minRun; if (clipPos.length < 500) clipPos.push(i - minRun + 1); } else if (run > minRun) clipSamples++; }
        else run = 0;
        if (a > 1) overs++;
        if (v === 0) zeros++;
        else if (scale) {
          nonZero++;
          const q = v * scale;
          if (q !== Math.round(q)) nonInt++;
          else if (tzMin > 0) { let t = 0, iq = Math.abs(q) | 0; while (t < bits && !(iq & 1)) { iq >>= 1; t++; } if (t < tzMin) tzMin = t; }
        }
      }
      const n = Math.max(1, end - start);
      const rms = Math.sqrt(sum2 / n), dc = sum / n;
      const r = {
        peak, peakDb: dB(peak), peakPos, min, max, rms, rmsDb: dB(rms), dc, dcDb: dB(Math.abs(dc)),
        crestDb: dB(peak) - dB(rms), clipEvents, clipSamples, clipPos, overs, digitalZeros: zeros,
      };
      if (scale) r.usedBits = nonInt ? null : (nonZero ? bits - tzMin : 0), r.nonIntegerSamples = nonInt;
      out.push(r);
    }
    return out;
  }

  /* ---------------- Stereo ---------------- */
  function stereo(L, R, start = 0, end = L.length) {
    let sl = 0, sr = 0, slr = 0, sm = 0, ss = 0, ident = true, inv = true;
    for (let i = start; i < end; i++) {
      const l = L[i], r = R[i];
      sl += l * l; sr += r * r; slr += l * r;
      const m = (l + r) * 0.5, s = (l - r) * 0.5; sm += m * m; ss += s * s;
      if (ident && l !== r) ident = false;
      if (inv && l !== -r) inv = false;
    }
    const corr = sl > 0 && sr > 0 ? slr / Math.sqrt(sl * sr) : 0;
    return { correlation: corr, balanceDb: dBp(sl) - dBp(sr), midDb: dBp(sm / (end - start)), sideDb: dBp(ss / (end - start)), identical: ident, inverted: inv && sl > 0 };
  }

  /* ---------------- True peak (BS.1770-4 Annex 2 method, longer filter) ---------------- */
  function besselI0(x) { let s = 1, t = 1; for (let k = 1; k < 50; k++) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; if (t < 1e-12 * s) break; } return s; }
  const tpCache = new Map();
  function tpFilter(L, T) {
    const key = L + ':' + T; let f = tpCache.get(key);
    if (f) return f;
    const N = L * T, beta = 9, c = N / 2; // phase 0 is then exactly the input sample
    const h = new Float64Array(N);
    for (let n = 0; n < N; n++) {
      const t = (n - c) / L;
      const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
      const r = (n - c) / c;
      h[n] = sinc * besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / besselI0(beta);
    }
    const phases = [], absSum = [];
    for (let p = 0; p < L; p++) {
      const ph = new Float64Array(T); let s = 0, a = 0;
      for (let k = 0; k < T; k++) { ph[k] = h[p + k * L]; s += ph[k]; }
      for (let k = 0; k < T; k++) { ph[k] /= s; a += Math.abs(ph[k]); } // unity DC gain per phase
      phases.push(ph); absSum.push(a);
    }
    f = { phases, bound: Math.max(...absSum), T, L };
    tpCache.set(key, f);
    return f;
  }
  function tpFactor(sr) { return sr < 96000 ? 4 : sr < 192000 ? 2 : 1; }

  /** Returns per channel {truePeak, truePeakDb, pos (sample index, fractional)}. */
  function truePeak(channels, sr, opts = {}) {
    const L = opts.factor || tpFactor(sr), T = opts.taps || 32;
    const start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    const res = [];
    for (const x of channels) {
      // sample peak is a lower bound for the true peak
      let best = 0, bestPos = start;
      for (let i = start; i < end; i++) { const a = Math.abs(x[i]); if (a > best) { best = a; bestPos = i; } }
      if (L === 1) { res.push({ truePeak: best, truePeakDb: dB(best), pos: bestPos, factor: 1 }); continue; }
      const f = tpFilter(L, T), half = T >> 1, BS = 512, xl = x.length;
      for (let b = start; b < end; b += BS) {
        const be = Math.min(end, b + BS);
        let m = 0;
        for (let i = Math.max(0, b - half); i < Math.min(xl, be + half); i++) { const a = Math.abs(x[i]); if (a > m) m = a; }
        if (m * f.bound <= best) continue; // exact bound: interpolation cannot exceed this
        for (let i = b; i < be; i++) {
          for (let p = 1; p < L; p++) { // phase 0 equals the sample itself (within filter accuracy)
            const ph = f.phases[p]; let y = 0;
            for (let k = 0; k < T; k++) {
              const idx = i + half - k;
              if (idx >= 0 && idx < xl) y += ph[k] * x[idx];
            }
            const a = Math.abs(y);
            if (a > best) { best = a; bestPos = i + p / L; }
          }
        }
      }
      // Refinement beyond the standard: the 4x grid can under-read by up to ~0.7 dB. Re-evaluate every grid
      // point within 0.75 dB of the maximum with a continuous windowed-sinc interpolator at 1/64-sample steps.
      let fine = best, finePos = bestPos;
      if (opts.refine !== false) {
        const lim = best * Math.pow(10, -0.75 / 20), cand = [];
        for (let b = start; b < end && cand.length < 4000; b += BS) {
          const be = Math.min(end, b + BS); let m = 0;
          for (let i = Math.max(0, b - half); i < Math.min(xl, be + half); i++) { const a = Math.abs(x[i]); if (a > m) m = a; }
          if (m * f.bound < lim) continue;
          for (let i = b; i < be && cand.length < 4000; i++) {
            for (let p = 0; p < L; p++) {
              let y;
              if (p === 0) y = x[i]; else { const ph = f.phases[p]; y = 0; for (let k = 0; k < T; k++) { const idx = i + half - k; if (idx >= 0 && idx < xl) y += ph[k] * x[idx]; } }
              if (Math.abs(y) >= lim) { cand.push(i + p / L); break; }
            }
          }
        }
        for (const c of cand) {
          const i0 = Math.floor(c) - 1, S = 32; // scan [i0, i0+2] at 1/32 sample, then parabolic refinement
          let bi = 0, bv = -1; const v = new Float64Array(2 * S + 1);
          for (let s = 0; s <= 2 * S; s++) { v[s] = Math.abs(sincAt(x, i0 + s / S, 32)); if (v[s] > bv) { bv = v[s]; bi = s; } }
          let t = i0 + bi / S, a = bv;
          if (bi > 0 && bi < 2 * S) {
            const d = 0.5 * (v[bi - 1] - v[bi + 1]) / (v[bi - 1] - 2 * v[bi] + v[bi + 1] || 1e-30);
            if (Math.abs(d) < 1) { const tt = t + d / S, aa = Math.abs(sincAt(x, tt, 32)); if (aa > a) { a = aa; t = tt; } }
          }
          if (a > fine) { fine = a; finePos = t; }
        }
      }
      res.push({ truePeak: best, truePeakDb: dB(best), pos: bestPos, factor: L, finePeak: fine, finePeakDb: dB(fine), finePos });
    }
    return res;
  }
  // Kaiser window lookup over r^2 in [0,1]
  const KW = new Float64Array(8193);
  { const I0B = besselI0(9); for (let i = 0; i <= 8192; i++) KW[i] = besselI0(9 * Math.sqrt(1 - i / 8192)) / I0B; }
  function sincAt(x, t, H) {
    const k0 = Math.floor(t); let y = 0;
    const sp = Math.sin(Math.PI * (t - k0)) / Math.PI; // sin(pi*d) alternates sign with k
    for (let k = k0 - H + 1; k <= k0 + H; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = t - k, r2 = (d / H) * (d / H);
      if (r2 >= 1) continue;
      const sinc = Math.abs(d) < 1e-12 ? 1 : (((k0 - k) & 1) ? -sp : sp) / d;
      y += x[k] * sinc * KW[Math.round(r2 * 8192)];
    }
    return y;
  }

  /* ---------------- Loudness ---------------- */
  function kFilterCoefs(fs) {
    let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
    let K = Math.tan(Math.PI * f0 / fs), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
    let a0 = 1 + K / Q + K * K;
    const s1 = { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
    f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / fs);
    a0 = 1 + K / Q + K * K;
    const s2 = { b: [1, -2, 1], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
    return [s1, s2];
  }

  /** Channel weights from a layout list like ['FL','FR','FC','LFE','BL','BR'] or channel count. */
  function channelWeights(n, layout) {
    const names = layout && layout.length === n ? layout : (n === 5 ? ['FL', 'FR', 'FC', 'BL', 'BR'] : n === 6 ? ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR'] : n === 8 ? ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'SL', 'SR'] : null);
    const w = [];
    for (let c = 0; c < n; c++) {
      const nm = names ? names[c] : '';
      if (/LFE/i.test(nm)) w.push(0);
      else if (/^(BL|BR|SL|SR|LS|RS|SBL|SBR|LB|RB)$/i.test(nm)) w.push(1.41);
      else w.push(1);
    }
    return w;
  }

  /**
   * Full BS.1770-4 loudness. Returns {integrated, momentaryMax, shortTermMax, lra, lraLow, lraHigh, relGate,
   *   momentary: Float32Array (100 ms hop, 400 ms window), shortTerm: Float32Array (100 ms hop, 3 s window)}
   */
  function loudness(channels, sr, opts = {}) {
    const start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    const w = opts.weights || channelWeights(channels.length, opts.layout);
    const [s1, s2] = kFilterCoefs(sr);
    const nSub = Math.floor((end - start) * 10 / sr); // number of complete 100 ms sub-blocks
    const sub = new Float64Array(nSub); // weighted sum of channel energies per sub-block (sum, not mean)
    const bounds = new Float64Array(nSub + 1);
    for (let k = 0; k <= nSub; k++) bounds[k] = start + Math.round(k * sr / 10);
    // 10 ms fine blocks (10 per sub-block, same edges) for the maxima: EBU Tech 3341 cases 10/13 need the
    // true maximum, a 100 ms hop under-reads short bursts by up to 0.45 dB (M) / 0.07 dB (S)
    const nFine = nSub * 10, fine = new Float64Array(nFine), fb = new Float64Array(nFine + 1);
    for (let k = 0; k <= nFine; k++) fb[k] = start + Math.round(k * sr / 100);
    for (let c = 0; c < channels.length; c++) {
      if (!w[c]) continue;
      const x = channels[c];
      let z1 = 0, z2 = 0, y1 = 0, y2 = 0; // DF2T states
      const [b0, b1, b2] = s1.b, [a1, a2] = s1.a, [c1, c2] = s2.a;
      let k = 0, next = fb[1], acc = 0;
      const stop = nSub ? bounds[nSub] : start;
      for (let i = start; i < stop; i++) {
        const v = x[i];
        const o1 = b0 * v + z1; z1 = b1 * v - a1 * o1 + z2; z2 = b2 * v - a2 * o1;
        const o2 = o1 + y1; y1 = -2 * o1 - c1 * o2 + y2; y2 = o1 - c2 * o2;
        acc += o2 * o2;
        if (i + 1 === next) { fine[k] += w[c] * acc; acc = 0; k++; next = fb[k + 1]; }
      }
    }
    for (let k = 0; k < nFine; k++) sub[(k / 10) | 0] += fine[k];
    const fineMax = (count) => { // highest loudness of a sliding window of count fine blocks, 10 ms hop
      let e = 0, best = -Infinity;
      for (let j = 0; j < nFine; j++) {
        e += fine[j]; if (j >= count) e -= fine[j - count];
        if (j >= count - 1) { const v = -0.691 + dBp(Math.max(0, e) / (fb[j + 1] - fb[j + 1 - count])); if (v > best) best = v; }
      }
      return best;
    };
    const blockLoud = (from, count) => {
      let e = 0; for (let j = from; j < from + count; j++) e += sub[j];
      const len = bounds[from + count] - bounds[from];
      return -0.691 + dBp(e / len);
    };
    const mN = Math.max(0, nSub - 3), sN = Math.max(0, nSub - 29);
    const mom = new Float32Array(mN), st = new Float32Array(sN);
    const momE = new Float64Array(mN);
    let mMax = -Infinity, sMax = -Infinity;
    for (let j = 0; j < mN; j++) {
      let e = 0; for (let q = j; q < j + 4; q++) e += sub[q];
      momE[j] = e / (bounds[j + 4] - bounds[j]);
      mom[j] = -0.691 + dBp(momE[j]);
      if (mom[j] > mMax) mMax = mom[j];
    }
    for (let j = 0; j < sN; j++) { st[j] = blockLoud(j, 30); if (st[j] > sMax) sMax = st[j]; }
    if (mN) mMax = Math.max(mMax, fineMax(40));
    if (sN) sMax = Math.max(sMax, fineMax(300));
    // Integrated (gated)
    let I = -Infinity, relGate = -Infinity;
    {
      let s = 0, n = 0;
      for (let j = 0; j < mN; j++) if (mom[j] > -70) { s += momE[j]; n++; }
      if (n) {
        relGate = -0.691 + dBp(s / n) - 10;
        let s2 = 0, n2 = 0;
        for (let j = 0; j < mN; j++) if (mom[j] > -70 && mom[j] > relGate) { s2 += momE[j]; n2++; }
        if (n2) I = -0.691 + dBp(s2 / n2);
      }
    }
    // LRA (EBU Tech 3342)
    let lra = 0, lraLow = -Infinity, lraHigh = -Infinity;
    {
      const abs = []; for (let j = 0; j < sN; j++) if (st[j] > -70) abs.push(st[j]);
      if (abs.length) {
        let e = 0; for (const v of abs) e += Math.pow(10, (v + 0.691) / 10);
        const gate = -0.691 + dBp(e / abs.length) - 20;
        const g = abs.filter(v => v > gate).sort((a, b) => a - b);
        if (g.length) {
          const pct = (p) => g[Math.min(g.length - 1, Math.max(0, Math.round((g.length - 1) * p)))];
          lraLow = pct(0.10); lraHigh = pct(0.95); lra = lraHigh - lraLow;
        }
      }
    }
    return { integrated: I, relGate, momentaryMax: mMax, shortTermMax: sMax, lra, lraLow, lraHigh, momentary: mom, shortTerm: st, weights: w };
  }

  /* ---------------- Spectrum ---------------- */
  /**
   * Averaged spectrum over [start,end) of one channel or the mean power of several.
   * Values: dBFS such that a sine of amplitude A reads 20*log10(A) (peak), with chosen window.
   * mode: 'avg' (power average) or 'max' (peak hold). maxFrames caps the work for long ranges.
   */
  function spectrum(channels, sr, opts = {}) {
    const n = opts.size || 8192, win = AA.dsp.getWindow(opts.window || 'blackmanharris', n), fft = AA.dsp.getFFT(n);
    const start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    const len = end - start;
    const avg = new Float64Array(n / 2 + 1), mx = new Float64Array(n / 2 + 1), p = new Float64Array(n / 2 + 1);
    const buf = new Float64Array(n);
    const maxFrames = opts.maxFrames || 400;
    let frames = Math.max(1, Math.floor((len - n) / (n / 2)) + 1);
    if (len < n) frames = 1;
    const step = frames > maxFrames ? (len - n) / (maxFrames - 1) : n / 2;
    if (frames > maxFrames) frames = maxFrames;
    const norm = 4 / (win.sum * win.sum);
    let count = 0;
    for (let f = 0; f < frames; f++) {
      const o = start + Math.round(f * step);
      for (const x of channels) {
        for (let i = 0; i < n; i++) { const idx = o + i; buf[i] = idx < end ? x[idx] * win.data[i] : 0; }
        fft.power(buf, p);
        for (let k = 0; k <= n / 2; k++) { const v = p[k] * (k === 0 || k === n / 2 ? norm / 4 : norm); avg[k] += v; if (v > mx[k]) mx[k] = v; }
        count++;
      }
    }
    for (let k = 0; k <= n / 2; k++) avg[k] /= count;
    return { size: n, sr, binHz: sr / n, avg, max: mx, frames: count, enbw: win.enbw };
  }

  /** Estimate the upper band limit (encoder low-pass / upsampling) from an averaged power spectrum. */
  function bandwidth(spec) {
    const p = spec.avg, n = p.length;
    // smooth in dB over ~1/24 octave-ish bins, find the highest frequency that is >= floor+15 dB and
    // where the level drops steeply afterwards
    const d = new Float64Array(n);
    for (let k = 0; k < n; k++) d[k] = dBp(p[k] + 1e-30);
    const sm = new Float64Array(n), W = Math.max(2, Math.round(n / 400));
    for (let k = 0; k < n; k++) { let s = 0, c = 0; for (let j = Math.max(1, k - W); j <= Math.min(n - 1, k + W); j++) { s += d[j]; c++; } sm[k] = s / c; }
    let ref = -Infinity; for (let k = 1; k < n; k++) if (sm[k] > ref) ref = sm[k];
    const floor = [...sm.slice(Math.floor(n * 0.98))].reduce((a, b) => a + b, 0) / Math.max(1, n - Math.floor(n * 0.98));
    if (!(ref > -140)) return { hz: 0, nyquist: spec.sr / 2, ratio: 0, floorDb: floor, refDb: ref }; // no signal
    // A band limit is a cliff: the level just below it lies at least STEP dB above everything above it (up to
    // Nyquist). A spectrum that only falls gradually (music, pink noise, full-band hi-res) has no such cliff and
    // counts as full bandwidth. Highest such point = band limit; the edge itself is where the smoothed level
    // crosses the middle between the two sides (a box-smoothed step crosses its middle exactly at the step).
    const STEP = 20;
    const tailMax = new Float64Array(n + 1).fill(-Infinity);
    for (let k = n - 1; k >= 0; k--) tailMax[k] = Math.max(sm[k], tailMax[k + 1]);
    const drop = new Float64Array(n), lev = new Float64Array(n);
    let maxDrop = 0;
    // compared with the level from a little above on (4 % of the frequency): codec low-passes fall over a few
    // hundred Hz, a gradually falling spectrum loses only a fraction of a dB over that distance
    const gapOf = (k) => Math.max(2 * W, Math.round(k * 0.04));
    for (let k = 2 * W; k < n - 1 - gapOf(k); k++) {
      let lo = 0; for (let j = k - W; j <= k; j++) lo += sm[j]; lo /= W + 1;
      lev[k] = lo; drop[k] = lo > ref - 90 ? lo - tailMax[k + gapOf(k)] : 0;
      if (drop[k] > maxDrop) maxDrop = drop[k];
    }
    // the highest cliff that is about as deep as the deepest one (a small step in the noise near Nyquist
    // above a real codec cut-off does not count)
    let edge = n - 1;
    if (maxDrop >= STEP) {
      const need = Math.max(STEP, maxDrop - 15);
      for (let k = n - 2; k >= 2 * W; k--) {
        if (!(drop[k] >= need)) continue;
        const mid = (lev[k] + tailMax[k + gapOf(k)]) / 2;
        let e = k; while (e < n - 1 && sm[e] > mid) e++;
        const a = sm[e - 1], b = sm[e];
        edge = e - 1 + (a !== b ? (a - mid) / (a - b) : 0);
        break;
      }
    }
    const hz = Math.min(spec.sr / 2, edge * spec.binHz);
    return { hz, nyquist: spec.sr / 2, ratio: hz / (spec.sr / 2), floorDb: floor, refDb: ref };
  }

  /* ---------------- FLAC MD5 ---------------- */
  /** MD5 over interleaved little-endian signed integers of `bits` bits, as FLAC defines it. */
  function pcmMd5(channels, bits, onProgress) {
    const md5 = new AA.dsp.MD5();
    const bps = Math.ceil(bits / 8), nch = channels.length, n = channels[0].length, scale = Math.pow(2, bits - 1);
    const CH = 4096, buf = new Uint8Array(CH * nch * bps);
    const lo = -scale, hi = scale - 1;
    for (let o = 0; o < n; o += CH) {
      const m = Math.min(CH, n - o); let p = 0;
      for (let i = 0; i < m; i++) for (let c = 0; c < nch; c++) {
        let v = Math.round(channels[c][o + i] * scale); if (v < lo) v = lo; if (v > hi) v = hi;
        for (let b = 0; b < bps; b++) { buf[p++] = v & 255; v >>= 8; }
      }
      md5.update(m === CH ? buf : buf.subarray(0, p));
      if (onProgress && (o & 0xfffff) === 0) onProgress(o / n);
    }
    return md5.hex();
  }

  /* ---------------- Silence at edges ---------------- */
  function edgeSilence(channels, sr, thrDb = -60) {
    const t = Math.pow(10, thrDb / 20), n = channels[0].length;
    const loud = (i) => channels.some(x => Math.abs(x[i]) > t);
    let a = 0; while (a < n && !loud(a)) a++;
    let b = n - 1; while (b > a && !loud(b)) b--;
    return { leading: a / sr, trailing: (n - 1 - b) / sr, thresholdDb: thrDb };
  }

  AA.measure = { levels, stereo, truePeak, tpFactor, loudness, channelWeights, kFilterCoefs, spectrum, bandwidth, pcmMd5, edgeSilence, dB, dBp };
})(globalThis.AA = globalThis.AA || {});
