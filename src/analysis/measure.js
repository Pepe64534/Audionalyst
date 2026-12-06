/* Level, loudness (ITU-R BS.1770-4 / EBU R128 / EBU Tech 3342), true peak, clipping, bit usage,
   stereo and spectral measurements. Pure functions over Float32Array channels; runs in a worker or Node. */
(function (AA) {
  'use strict';
  const dB = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
  const dBp = (x) => (x > 0 ? 10 * Math.log10(x) : -Infinity);

  /* ---------------- Basic levels ---------------- */
  /* Incremental form (levelsInit / levelsFeed / levelsDone): the same loop, fed piece by piece in sample order, so
     the analysis can stream a long channel through a worker in chunks. levels() feeds the whole range at once.
     Feed: x holds the samples from global index off on; [from, to) are global indices. */
  function levelsInit(opts = {}) {
    return {
      thr: Math.pow(10, (opts.clipThresholdDb != null ? opts.clipThresholdDb : -0.01) / 20), minRun: opts.clipMinRun || 3, bits: opts.sourceBits || 0,
      peak: 0, peakPos: opts.start || 0, min: Infinity, max: -Infinity, sum: 0, sum2: 0,
      run: 0, clipEvents: 0, clipSamples: 0, overs: 0, zeros: 0, tzMin: 64, nonInt: 0, nonZero: 0, clipPos: [],
    };
  }
  function levelsFeed(s, x, off, from, to) {
    let { peak, peakPos, min, max, sum, sum2, run, clipEvents, clipSamples, overs, zeros, tzMin, nonInt, nonZero } = s;
    const { thr, minRun, bits, clipPos } = s;
    const scale = bits ? Math.pow(2, bits - 1) : 0;
    for (let j = from - off, je = to - off; j < je; j++) {
      const v = x[j], a = v < 0 ? -v : v;
      if (a > peak) { peak = a; peakPos = j + off; }
      if (v < min) min = v; if (v > max) max = v;
      sum += v; sum2 += v * v;
      if (a >= thr) { run++; if (run === minRun) { clipEvents++; clipSamples += minRun; if (clipPos.length < 500) clipPos.push(j + off - minRun + 1); } else if (run > minRun) clipSamples++; }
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
    Object.assign(s, { peak, peakPos, min, max, sum, sum2, run, clipEvents, clipSamples, overs, zeros, tzMin, nonInt, nonZero });
    return s;
  }
  function levelsDone(s, start, end) {
    const { peak, peakPos, min, max, sum, sum2, clipEvents, clipSamples, clipPos, overs, zeros, tzMin, nonInt, nonZero, bits } = s;
    const scale = bits ? Math.pow(2, bits - 1) : 0;
    const n = Math.max(1, end - start);
    const rms = Math.sqrt(sum2 / n), dc = sum / n;
    const r = {
      peak, peakDb: dB(peak), peakPos, min, max, rms, rmsDb: dB(rms), dc, dcDb: dB(Math.abs(dc)),
      crestDb: dB(peak) - dB(rms), clipEvents, clipSamples, clipPos, overs, digitalZeros: zeros,
    };
    if (scale) r.usedBits = nonInt ? null : (nonZero ? bits - tzMin : 0), r.nonIntegerSamples = nonInt;
    return r;
  }
  /**
   * opts: {start, end, clipThresholdDb (default -0.01), clipMinRun (3), sourceBits (int bits if lossless int source)}
   */
  function levels(channels, opts = {}) {
    const start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    return channels.map((x) => levelsDone(levelsFeed(levelsInit(opts), x, 0, start, end), start, end));
  }

  /* ---------------- Stereo ---------------- */
  function stereoInit() { return { sl: 0, sr: 0, slr: 0, sm: 0, ss: 0, ident: true, inv: true }; }
  function stereoFeed(st, L, R, off, from, to) {
    let { sl, sr, slr, sm, ss, ident, inv } = st;
    for (let j = from - off, je = to - off; j < je; j++) {
      const l = L[j], r = R[j];
      sl += l * l; sr += r * r; slr += l * r;
      const m = (l + r) * 0.5, s = (l - r) * 0.5; sm += m * m; ss += s * s;
      if (ident && l !== r) ident = false;
      if (inv && l !== -r) inv = false;
    }
    Object.assign(st, { sl, sr, slr, sm, ss, ident, inv });
    return st;
  }
  function stereoDone(st, start, end) {
    const { sl, sr, slr, sm, ss, ident, inv } = st;
    const corr = sl > 0 && sr > 0 ? slr / Math.sqrt(sl * sr) : 0;
    return { correlation: corr, balanceDb: dBp(sl) - dBp(sr), midDb: dBp(sm / (end - start)), sideDb: dBp(ss / (end - start)), identical: ident, inverted: inv && sl > 0 };
  }
  function stereo(L, R, start = 0, end = L.length) { return stereoDone(stereoFeed(stereoInit(), L, R, 0, start, end), start, end); }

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
  const TP_BS = 512; // block size of the skip test

  /* The true peak is computed in pieces of whole blocks (block j covers [start + j*512, start + (j+1)*512) within
     [start, end)), so that several workers can share one channel; tpMerge() then gives exactly the result of one
     pass over the whole range. x holds the samples from global index off on (at least 64 samples beyond the
     piece on both sides, where the channel has them), xl is the length of the whole channel.
     Per block the piece keeps: m (largest |sample| within the filter's reach), comp (block interpolated),
     gm/gp (largest |interpolated value| of phases 1..L-1 and where it first occurs), xm (largest |sample| in the
     block). A block is interpolated unless m * bound <= the piece's own sample peak: such a block cannot exceed the
     channel's sample peak, so the single pass skips it as well. tpMerge() replays the single pass's skip test with
     its running maximum, so the result is the same, bit for bit. */
  function tpPieceInfo(nb) { return { m: new Float64Array(nb), xm: new Float64Array(nb), gm: new Float64Array(nb), gp: new Float64Array(nb), comp: new Uint8Array(nb) }; }
  function tpGrid(x, off, xl, start, end, j0, j1, L, T) {
    const from = start + j0 * TP_BS, to = Math.min(end, start + j1 * TP_BS);
    let sp = 0, spPos = start;
    for (let i = from; i < to; i++) { const a = Math.abs(x[i - off]); if (a > sp) { sp = a; spPos = i; } }
    const nb = j1 - j0, info = tpPieceInfo(L === 1 ? 0 : nb);
    const res = { j0, j1, sp, spPos, info };
    if (L === 1) return res;
    const f = tpFilter(L, T), half = T >> 1, ph = f.phases, bound = f.bound;
    const p1 = ph[1], p2 = ph[2], p3 = ph[3];
    for (let jb = 0; jb < nb; jb++) {
      const b = start + (j0 + jb) * TP_BS, be = Math.min(end, b + TP_BS);
      let m = 0;
      for (let i = Math.max(0, b - half), ie = Math.min(xl, be + half); i < ie; i++) { const a = Math.abs(x[i - off]); if (a > m) m = a; }
      info.m[jb] = m;
      if (m * bound <= sp) continue;
      let gm = -1, gp = 0, xm = 0;
      for (let i = b; i < be; i++) {
        const a0 = Math.abs(x[i - off]); if (a0 > xm) xm = a0;
        const top = i + half; // the filter reads x[top - k], k = 0..T-1
        if (top - (T - 1) >= 0 && top < xl) {
          const base = top - off;
          if (L === 4) { // the three phases in one pass; each sum still runs over k in order, as below
            let y1 = 0, y2 = 0, y3 = 0;
            for (let k = 0; k < T; k++) { const v = x[base - k]; y1 += p1[k] * v; y2 += p2[k] * v; y3 += p3[k] * v; }
            let a = Math.abs(y1); if (a > gm) { gm = a; gp = i + 1 / L; }
            a = Math.abs(y2); if (a > gm) { gm = a; gp = i + 2 / L; }
            a = Math.abs(y3); if (a > gm) { gm = a; gp = i + 3 / L; }
          } else {
            for (let p = 1; p < L; p++) {
              const q = ph[p]; let y = 0;
              for (let k = 0; k < T; k++) y += q[k] * x[base - k];
              const a = Math.abs(y); if (a > gm) { gm = a; gp = i + p / L; }
            }
          }
        } else {
          for (let p = 1; p < L; p++) { // near the ends of the channel: only the samples that exist
            const q = ph[p]; let y = 0;
            for (let k = 0; k < T; k++) { const idx = top - k; if (idx >= 0 && idx < xl) y += q[k] * x[idx - off]; }
            const a = Math.abs(y); if (a > gm) { gm = a; gp = i + p / L; }
          }
        }
      }
      info.comp[jb] = 1; info.gm[jb] = gm; info.gp[jb] = gp; info.xm[jb] = xm;
    }
    return res;
  }
  /** Pieces (in order, covering all blocks) -> {best, bestPos}, as one pass with a running maximum gives it. */
  function tpMerge(pieces, start, L, T) {
    let best = 0, bestPos = start;
    for (const pc of pieces) if (pc.sp > best) { best = pc.sp; bestPos = pc.spPos; } // sample peak: lower bound
    if (L === 1) return { best, bestPos };
    const bound = tpFilter(L, T).bound;
    for (const pc of pieces) {
      const { m, comp, gm, gp } = pc.info;
      for (let jb = 0; jb < comp.length; jb++) {
        if (!comp[jb] || m[jb] * bound <= best) continue; // exact bound: interpolation cannot exceed this
        if (gm[jb] > best) { best = gm[jb]; bestPos = gp[jb]; }
      }
    }
    return { best, bestPos };
  }
  /** Can this piece hold a refinement candidate (some grid value >= lim)? Decided from the grid pass alone. */
  function tpPieceNeedsRefine(pc, lim, L, T) {
    const bound = tpFilter(L, T).bound, { m, comp, gm, xm } = pc.info;
    for (let jb = 0; jb < comp.length; jb++) {
      if (comp[jb] ? (gm[jb] >= lim || xm[jb] >= lim) && m[jb] * bound >= lim : m[jb] * bound >= lim) return true;
    }
    return false;
  }
  /* Refinement beyond the standard: the 4x grid can under-read by up to ~0.7 dB. Every grid point within 0.75 dB
     of the maximum (lim) is re-evaluated with a continuous windowed-sinc interpolator at 1/64-sample steps, at most
     4000 points in time order. Per piece: its candidates in order (at most 4000) with value and position. */
  function tpRefine(x, off, xl, start, end, pc, L, T, lim) {
    const f = tpFilter(L, T), half = T >> 1, bound = f.bound, { m, comp, gm, xm } = pc.info;
    const cand = [];
    for (let jb = 0, nb = pc.j1 - pc.j0; jb < nb && cand.length < 4000; jb++) {
      if (comp[jb] && gm[jb] < lim && xm[jb] < lim) continue; // no grid value of this block reaches lim
      if (m[jb] * bound < lim) continue;
      const b = start + (pc.j0 + jb) * TP_BS, be = Math.min(end, b + TP_BS);
      for (let i = b; i < be && cand.length < 4000; i++) {
        for (let p = 0; p < L; p++) {
          let y;
          if (p === 0) y = x[i - off]; else { const ph = f.phases[p]; y = 0; for (let k = 0; k < T; k++) { const idx = i + half - k; if (idx >= 0 && idx < xl) y += ph[k] * x[idx - off]; } }
          if (Math.abs(y) >= lim) { cand.push(i + p / L); break; }
        }
      }
    }
    const val = new Float64Array(cand.length), pos = new Float64Array(cand.length);
    const S = 32, v = new Float64Array(2 * S + 1);
    for (let ci = 0; ci < cand.length; ci++) {
      const c = cand[ci], i0 = Math.floor(c) - 1; // scan [i0, i0+2] at 1/32 sample, then parabolic refinement
      let bi = 0, bv = -1;
      for (let s = 0; s <= 2 * S; s++) { v[s] = Math.abs(sincAt(x, off, xl, i0 + s / S, 32)); if (v[s] > bv) { bv = v[s]; bi = s; } }
      let t = i0 + bi / S, a = bv;
      if (bi > 0 && bi < 2 * S) {
        const d = 0.5 * (v[bi - 1] - v[bi + 1]) / (v[bi - 1] - 2 * v[bi] + v[bi + 1] || 1e-30);
        if (Math.abs(d) < 1) { const tt = t + d / S, aa = Math.abs(sincAt(x, off, xl, tt, 32)); if (aa > a) { a = aa; t = tt; } }
      }
      val[ci] = a; pos[ci] = t;
    }
    return { val, pos };
  }
  /** Refinement results of all pieces (in order) -> {fine, finePos}: the first 4000 candidates of the channel count. */
  function tpMergeRefine(refs, best, bestPos) {
    let fine = best, finePos = bestPos, left = 4000;
    for (const r of refs) {
      if (!r) continue;
      for (let ci = 0; ci < r.val.length && left > 0; ci++, left--) if (r.val[ci] > fine) { fine = r.val[ci]; finePos = r.pos[ci]; }
    }
    return { fine, finePos };
  }
  const tpLim = (best) => best * Math.pow(10, -0.75 / 20);
  function tpResult(best, bestPos, L, fine) {
    if (L === 1) return { truePeak: best, truePeakDb: dB(best), pos: bestPos, factor: 1 };
    return { truePeak: best, truePeakDb: dB(best), pos: bestPos, factor: L, finePeak: fine.fine, finePeakDb: dB(fine.fine), finePos: fine.finePos };
  }

  /** Returns per channel {truePeak, truePeakDb, pos (sample index, fractional)}. */
  function truePeak(channels, sr, opts = {}) {
    const L = opts.factor || tpFactor(sr), T = opts.taps || 32;
    const start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    const nb = end > start ? Math.ceil((end - start) / TP_BS) : 0;
    return channels.map((x) => {
      const pc = tpGrid(x, 0, x.length, start, end, 0, nb, L, T);
      const { best, bestPos } = tpMerge([pc], start, L, T);
      if (L === 1) return tpResult(best, bestPos, 1);
      const fine = opts.refine !== false ? tpMergeRefine([tpRefine(x, 0, x.length, start, end, pc, L, T, tpLim(best))], best, bestPos) : { fine: best, finePos: bestPos };
      return tpResult(best, bestPos, L, fine);
    });
  }
  // Kaiser window lookup over r^2 in [0,1]
  const KW = new Float64Array(8193);
  { const I0B = besselI0(9); for (let i = 0; i <= 8192; i++) KW[i] = besselI0(9 * Math.sqrt(1 - i / 8192)) / I0B; }
  function sincAt(x, off, xl, t, H) {
    const k0 = Math.floor(t); let y = 0;
    const sp = Math.sin(Math.PI * (t - k0)) / Math.PI; // sin(pi*d) alternates sign with k
    for (let k = k0 - H + 1; k <= k0 + H; k++) {
      if (k < 0 || k >= xl) continue;
      const d = t - k, r2 = (d / H) * (d / H);
      if (r2 >= 1) continue;
      const sinc = Math.abs(d) < 1e-12 ? 1 : (((k0 - k) & 1) ? -sp : sp) / d;
      y += x[k - off] * sinc * KW[Math.round(r2 * 8192)];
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

  /* The K-filter runs per channel and sums the filtered energy into 10 ms fine blocks; incremental form
     (loudFilterInit / loudFilterFeed) so a channel can be streamed through a worker in chunks. The fine blocks of
     all channels are then added in channel order (loudnessDone), as in a single pass. */
  const loudGridCache = new Map();
  function loudGrid(sr, start, end) {
    const key = sr + ':' + start + ':' + end; let g = loudGridCache.get(key);
    if (g) return g;
    const nSub = Math.floor((end - start) * 10 / sr); // number of complete 100 ms sub-blocks
    const bounds = new Float64Array(nSub + 1);
    for (let k = 0; k <= nSub; k++) bounds[k] = start + Math.round(k * sr / 10);
    // 10 ms fine blocks (10 per sub-block, same edges) for the maxima: EBU Tech 3341 cases 10/13 need the
    // true maximum, a 100 ms hop under-reads short bursts by up to 0.45 dB (M) / 0.07 dB (S)
    const nFine = nSub * 10, fb = new Float64Array(nFine + 1);
    for (let k = 0; k <= nFine; k++) fb[k] = start + Math.round(k * sr / 100);
    g = { nSub, bounds, nFine, fb, stop: nSub ? bounds[nSub] : start };
    if (loudGridCache.size > 8) loudGridCache.clear();
    loudGridCache.set(key, g);
    return g;
  }
  function loudFilterInit() { return { k: 0, acc: 0, z1: 0, z2: 0, y1: 0, y2: 0 }; }
  /** Filters x over [from, to) (global indices, x from off on) with channel weight wc. Returns the completed
      fine blocks as {k0, vals} (vals[i] = weighted energy of fine block k0 + i). */
  function loudFilterFeed(st, x, off, from, to, sr, start, end, wc) {
    const G = loudGrid(sr, start, end), fb = G.fb;
    const [s1, s2] = kFilterCoefs(sr);
    const [b0, b1, b2] = s1.b, [a1, a2] = s1.a, [c1, c2] = s2.a;
    if (from < start) from = start; if (to > G.stop) to = G.stop;
    const k0 = st.k, vals = new Float64Array(Math.max(0, Math.ceil((to - from) * 100 / sr) + 2));
    let { k, acc, z1, z2, y1, y2 } = st, next = fb[k + 1], nv = 0;
    for (let i = from; i < to; i++) {
      const v = x[i - off];
      const o1 = b0 * v + z1; z1 = b1 * v - a1 * o1 + z2; z2 = b2 * v - a2 * o1;
      const o2 = o1 + y1; y1 = -2 * o1 - c1 * o2 + y2; y2 = o1 - c2 * o2;
      acc += o2 * o2;
      if (i + 1 === next) { vals[nv++] = wc * acc; acc = 0; k++; next = fb[k + 1]; }
    }
    Object.assign(st, { k, acc, z1, z2, y1, y2 });
    return { k0, vals: vals.subarray(0, nv) };
  }
  /** Adds one channel's fine blocks into fine (call in channel order). */
  function loudAdd(fine, part) {
    const { k0, vals } = part;
    for (let i = 0; i < vals.length; i++) { const k = k0 + i; if (k < fine.length) fine[k] += vals[i]; }
  }

  /**
   * Full BS.1770-4 loudness. Returns {integrated, momentaryMax, shortTermMax, lra, lraLow, lraHigh, relGate,
   *   momentary: Float32Array (100 ms hop, 400 ms window), shortTerm: Float32Array (100 ms hop, 3 s window)}
   */
  function loudness(channels, sr, opts = {}) {
    const start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    const w = opts.weights || channelWeights(channels.length, opts.layout);
    const G = loudGrid(sr, start, end), fine = new Float64Array(G.nFine);
    for (let c = 0; c < channels.length; c++) {
      if (!w[c]) continue;
      loudAdd(fine, loudFilterFeed(loudFilterInit(), channels[c], 0, start, G.stop, sr, start, end, w[c]));
    }
    return loudnessDone(fine, sr, start, end, w);
  }
  /** Loudness values from the summed fine blocks. */
  function loudnessDone(fine, sr, start, end, w) {
    const { nSub, bounds, nFine, fb } = loudGrid(sr, start, end);
    const sub = new Float64Array(nSub); // weighted sum of channel energies per sub-block (sum, not mean)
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
    const n = opts.size || 8192, start = opts.start || 0, end = opts.end != null ? opts.end : channels[0].length;
    const frames = spectrumFrames(start, end, n, opts.maxFrames || 400).map((o) => ({ valid: end - o, data: channels.map(x => x.subarray(o, Math.min(end, o + n))) }));
    return spectrumOf(frames, sr, opts);
  }
  /** Start positions of the analysed frames (maxFrames caps the work for long ranges). */
  function spectrumFrames(start, end, n, maxFrames) {
    const len = end - start;
    let frames = Math.max(1, Math.floor((len - n) / (n / 2)) + 1);
    if (len < n) frames = 1;
    const step = frames > maxFrames ? (len - n) / (maxFrames - 1) : n / 2;
    if (frames > maxFrames) frames = maxFrames;
    const out = [];
    for (let f = 0; f < frames; f++) out.push(start + Math.round(f * step));
    return out;
  }
  /** Spectrum of gathered frames: [{valid, data: [per channel the samples from the frame start on]}]; a sample
      counts if its index in the frame is below valid (the end of the range), otherwise it is 0. */
  function spectrumOf(frameList, sr, opts = {}) {
    const n = opts.size || 8192, win = AA.dsp.getWindow(opts.window || 'blackmanharris', n), fft = AA.dsp.getFFT(n);
    const avg = new Float64Array(n / 2 + 1), mx = new Float64Array(n / 2 + 1), p = new Float64Array(n / 2 + 1);
    const buf = new Float64Array(n);
    const norm = 4 / (win.sum * win.sum);
    let count = 0;
    for (const fr of frameList) {
      const valid = fr.valid;
      for (const x of fr.data) {
        for (let i = 0; i < n; i++) buf[i] = i < valid ? x[i] * win.data[i] : 0;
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
    pcmMd5Feed(md5, channels, 0, 0, channels[0].length, bits, onProgress);
    return md5.hex();
  }
  /** Feeds frames [from, to) (global; channels hold the samples from off on) into md5. from: multiple of 4096. */
  function pcmMd5Feed(md5, channels, off, from, to, bits, onProgress) {
    const bps = Math.ceil(bits / 8), nch = channels.length, scale = Math.pow(2, bits - 1);
    const CH = 4096, buf = new Uint8Array(CH * nch * bps);
    const lo = -scale, hi = scale - 1;
    for (let o = from; o < to; o += CH) {
      const m = Math.min(CH, to - o); let p = 0;
      for (let i = 0; i < m; i++) for (let c = 0; c < nch; c++) {
        let v = Math.round(channels[c][o - off + i] * scale); if (v < lo) v = lo; if (v > hi) v = hi;
        for (let b = 0; b < bps; b++) { buf[p++] = v & 255; v >>= 8; }
      }
      md5.update(m === CH ? buf : buf.subarray(0, p));
      if (onProgress && (o & 0xfffff) === 0) onProgress(o / to);
    }
    return md5;
  }

  /* ---------------- Silence at edges ---------------- */
  function edgeSilence(channels, sr, thrDb = -60) {
    const n = channels[0].length, e = channels.map(x => edgeLoud(x, 0, 0, n, thrDb));
    return edgeSilenceDone(e, n, sr, thrDb);
  }
  /** First and last index in [from, to) with |x| above the threshold (-1 if none). */
  function edgeLoud(x, off, from, to, thrDb) {
    const t = Math.pow(10, thrDb / 20);
    let a = from; while (a < to && !(Math.abs(x[a - off]) > t)) a++;
    if (a === to) return { first: -1, last: -1 };
    let b = to - 1; while (b > a && !(Math.abs(x[b - off]) > t)) b--;
    return { first: a, last: b };
  }
  /** Pieces (per channel, or per chunk) -> leading/trailing silence of the whole file. */
  function edgeSilenceDone(pieces, n, sr, thrDb) {
    let a = n, b = -1;
    for (const p of pieces) if (p.first >= 0) { if (p.first < a) a = p.first; if (p.last > b) b = p.last; }
    if (a === n) b = n - 1; // nothing above the threshold
    return { leading: a / sr, trailing: (n - 1 - b) / sr, thresholdDb: thrDb };
  }

  AA.measure = {
    levels, stereo, truePeak, tpFactor, loudness, channelWeights, kFilterCoefs, spectrum, bandwidth, pcmMd5, edgeSilence, dB, dBp,
    // pieces for the multi-core analysis (analysis/runner.js): same arithmetic as the functions above
    levelsInit, levelsFeed, levelsDone, stereoInit, stereoFeed, stereoDone,
    TP_BS, tpGrid, tpMerge, tpPieceNeedsRefine, tpRefine, tpMergeRefine, tpLim, tpResult,
    loudGrid, loudFilterInit, loudFilterFeed, loudAdd, loudnessDone,
    spectrumFrames, spectrumOf, pcmMd5Feed, edgeLoud, edgeSilenceDone,
  };
})(globalThis.AA = globalThis.AA || {});
