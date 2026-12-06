/* Analysis jobs: one piece of work of the multi-core analysis (analysis/runner.js). Runs in the analysis workers
   (workers/analysis.js) and, if workers cannot be started, on the page. Each job gets copies of the samples it
   needs (x: samples from global index off on) and returns plain data; state that runs on from chunk to chunk
   (levels, K-filter, stereo sums, MD5) travels with the job. Needs core/fft.js and analysis/measure.js. */
(function (AA) {
  'use strict';
  const M = AA.measure;
  const PYR = [16, 256, 4096, 65536]; // waveform overview: min/max per block of this many samples

  /** Min/max pyramid of one chunk (the chunk starts at a multiple of 65536, so the blocks line up with the file). */
  function pyramid(x) {
    const out = [];
    let srcMin = x, srcMax = x, srcBlock = 1;
    for (const blk of PYR) {
      const f = blk / srcBlock, n = Math.ceil(x.length / blk);
      const mn = new Float32Array(n), mx = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let a = Infinity, b = -Infinity;
        const s = i * f, e = Math.min(srcMin.length, s + f);
        for (let j = s; j < e; j++) { if (srcMin[j] < a) a = srcMin[j]; if (srcMax[j] > b) b = srcMax[j]; }
        mn[i] = a; mx[i] = b;
      }
      out.push({ block: blk, min: mn, max: mx });
      srcMin = mn; srcMax = mx; srcBlock = blk;
    }
    return out;
  }

  function run(j) {
    const tr = [];
    switch (j.type) {
      case 'chan': { // one chunk of one channel: levels, K-filter, waveform overview, loud edges
        const r = { lv: M.levelsFeed(j.lv, j.x, j.off, j.from, j.to) };
        if (j.ld) r.ld = { st: j.ld.st, part: M.loudFilterFeed(j.ld.st, j.x, j.off, j.from, j.to, j.sr, j.start, j.end, j.ld.w) };
        if (j.pyr) { r.pyr = pyramid(j.x); for (const l of r.pyr) tr.push(l.min.buffer, l.max.buffer); }
        if (j.edgeDb != null) r.edge = M.edgeLoud(j.x, j.off, j.from, j.to, j.edgeDb);
        return { r, tr };
      }
      case 'stereo': return { r: M.stereoFeed(j.st, j.L, j.R, j.off, j.from, j.to), tr };
      case 'md5': { const m = AA.dsp.MD5.from(j.st); M.pcmMd5Feed(m, j.chans, j.off, j.from, j.to, j.bits); return { r: m.save(), tr }; }
      case 'tpgrid': {
        const pc = M.tpGrid(j.x, j.off, j.xl, j.start, j.end, j.j0, j.j1, j.L, j.T);
        for (const k of ['m', 'xm', 'gm', 'gp', 'comp']) tr.push(pc.info[k].buffer);
        return { r: pc, tr };
      }
      case 'tpref': { const r = M.tpRefine(j.x, j.off, j.xl, j.start, j.end, j.pc, j.L, j.T, j.lim); tr.push(r.val.buffer, r.pos.buffer); return { r, tr }; }
      case 'spec': { const r = M.spectrumOf(j.frames, j.sr, j.opts); tr.push(r.avg.buffer, r.max.buffer); return { r, tr }; }
      default: throw new Error('unknown job ' + j.type);
    }
  }
  AA.analysisJob = run;
  AA.analysisPyramidLevels = PYR;
})(globalThis.AA = globalThis.AA || {});
