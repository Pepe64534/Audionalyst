/* Multi-core analysis: splits the measurements of a file (or of a selection) into jobs for a pool of workers and
   puts the results together. The results are the same, bit for bit, as one pass over the whole range
   (AA.measure.levels/loudness/truePeak/...): sums that run through the file (levels, loudness, stereo, MD5) are
   streamed through the workers chunk by chunk in sample order, the true peak is computed in pieces in parallel and
   merged as one pass would see it.
   The page keeps the samples; each job gets a copy of the part it needs, and only as many jobs are under way as
   there are workers, so memory stays bounded. */
(function (AA) {
  'use strict';
  const M = AA.measure;
  let CHUNK = 1 << 22;   // samples per job (multiple of 65536: waveform overview blocks, MD5 frames, true peak blocks)
  const HALO = 64;       // extra samples around a true peak piece (filter and refinement reach)

  /* ---------- workers ---------- */
  /** Pool of analysis workers (one per spare core, at least 1). Falls back to running the jobs on the page. */
  function makePool(url, n) {
    const ws = [], pend = new Map(); let id = 0, broken = false;
    for (let k = 0; k < n; k++) {
      const w = new Worker(url);
      w.onmessage = ({ data }) => { const p = pend.get(data.id); if (!p) return; pend.delete(data.id); data.err ? p.reject(new Error(data.err)) : p.resolve(data.r); };
      w.onerror = (e) => { broken = true; for (const p of pend.values()) p.reject(new Error(e.message || 'Worker')); pend.clear(); };
      ws.push({ w, busy: 0 });
    }
    return {
      size: n,
      get broken() { return broken; },
      run(job, transfer) {
        const s = ws.reduce((a, b) => (b.busy < a.busy ? b : a));
        s.busy++;
        return new Promise((resolve, reject) => { const k = ++id; job.id = k; pend.set(k, { resolve, reject }); s.w.postMessage(job, transfer); })
          .finally(() => { s.busy--; });
      },
    };
  }
  const inline = {
    size: 1, broken: false,
    run(job) { return new Promise((resolve, reject) => setTimeout(() => { try { resolve(AA.analysisJob(job).r); } catch (e) { reject(e); } }, 0)); },
  };
  let poolP = null;
  /** The shared pool (Promise). */
  AA.analysisPool = () => poolP || (poolP = (async () => {
    try {
      const n = Math.max(1, Math.min(12, (navigator.hardwareConcurrency || 2) - 1));
      return makePool(await AA.asset('analysis-worker.js'), n);
    } catch (e) { console.warn('analysis workers not available, running on the page', e); return inline; }
  })());

  /* ---------- scheduler ---------- */
  /** Runs tasks on the pool: a task is {ready(), make() -> [job, transfer], done(result), w (work units)}; tasks of a
      chain (chunks of one sum) become ready one after the other. At most pool.size jobs at a time. */
  function schedule(pool, tasks, onProgress) {
    const total = tasks.reduce((s, t) => s + (t.w || 1), 0) || 1;
    let doneW = 0, running = 0, failed = null, pumpT = 0;
    return new Promise((resolve, reject) => {
      const pump = () => {
        if (failed) return;
        while (running < pool.size) {
          const i = tasks.findIndex(t => !t.started && t.ready());
          if (i < 0) break;
          const t = tasks[i]; t.started = true; running++;
          let jt;
          try { jt = t.make(); } catch (e) { failed = e; reject(e); return; }
          if (!jt) { running--; t.finished = true; doneW += t.w || 1; continue; } // nothing to do after all
          pool.run(jt[0], jt[1] || []).then((r) => {
            running--; t.finished = true; doneW += t.w || 1;
            try { t.done(r); } catch (e) { failed = e; reject(e); return; }
            if (onProgress) onProgress(doneW / total);
            if (tasks.every(x => x.finished)) resolve(); else pump();
          }, (e) => { failed = e; reject(e); });
          // one job per task: making a job copies its samples, several in a row would hold up the page
          if (running < pool.size && !pumpT) pumpT = setTimeout(() => { pumpT = 0; pump(); }, 0);
          break;
        }
        if (!running && tasks.every(x => x.finished)) resolve();
      };
      pump();
    });
  }

  /** Copy of x[from, to) clamped to the channel, with the global index of its first sample. */
  function piece(x, from, to) {
    const a = Math.max(0, from), b = Math.min(x.length, to);
    return { x: x.slice(a, b), off: a };
  }

  /**
   * Measures channels over [start, end).
   * kind 'full' (whole file): pyramid, levels, loudness, truePeak, stereo, silence, spectrum, bandwidth, md5.
   * kind 'range' (selection): levels, truePeak, loudness, stereo.
   * o: {clipDb, clipRun, sourceBits, layout, silenceDb, md5Bits, start, end}
   */
  async function analyse(kind, channels, sr, o, onProgress, poolArg) {
    const pool = poolArg || await AA.analysisPool();
    const full = kind === 'full', nch = channels.length, n = channels[0].length;
    const start = full ? 0 : o.start, end = full ? n : o.end;
    const lvOpts = { start, clipThresholdDb: o.clipDb, clipMinRun: o.clipRun, sourceBits: o.sourceBits };
    const w = M.channelWeights(nch, o.layout);
    const L = M.tpFactor(sr), T = 32;
    const nChunks = Math.max(1, Math.ceil((end - start) / CHUNK));
    const cFrom = (q) => start + q * CHUNK, cTo = (q) => Math.min(end, start + (q + 1) * CHUNK);
    const tasks = [];
    const chain = (list) => { list.forEach((t, q) => { const prev = list[q - 1]; t.ready = prev ? () => prev.finished : () => true; tasks.push(t); }); };

    // spectrum (whole file): the frames are gathered here (small), the FFTs run in a worker
    let spectrum = null;
    if (full) {
      const SO = { size: 8192, window: 'blackmanharris', maxFrames: 300 };
      tasks.push({
        w: 1, ready: () => true,
        make: () => {
          const frames = M.spectrumFrames(start, end, SO.size, SO.maxFrames).map((f) => ({ valid: end - f, data: channels.map(x => x.slice(f, Math.min(end, f + SO.size))) }));
          return [{ type: 'spec', frames, sr, opts: SO }, frames.flatMap(f => f.data.map(d => d.buffer))];
        },
        done: (r) => { spectrum = r; },
      });
    }

    // per channel: levels, K-filter, overview, loud edges (one chain each)
    const lvSt = [], ldSt = [], ldParts = [], edges = [], pyr = [];
    for (let c = 0; c < nch; c++) {
      lvSt[c] = M.levelsInit(lvOpts); ldSt[c] = w[c] ? M.loudFilterInit() : null; ldParts[c] = [];
      if (full) pyr[c] = AA.analysisPyramidLevels.map(blk => ({ block: blk, min: new Float32Array(Math.ceil(n / blk)), max: new Float32Array(Math.ceil(n / blk)) }));
      const list = [];
      for (let q = 0; q < nChunks; q++) {
        list.push({
          w: 1,
          make: () => {
            const from = cFrom(q), to = cTo(q), x = channels[c].slice(from, to);
            const job = { type: 'chan', x, off: from, from, to, sr, start, end, lv: lvSt[c], ld: ldSt[c] ? { st: ldSt[c], w: w[c] } : null, pyr: full, edgeDb: full ? (o.silenceDb != null ? o.silenceDb : -60) : null };
            return [job, [x.buffer]];
          },
          done: (r) => {
            lvSt[c] = r.lv;
            if (r.ld) { ldSt[c] = r.ld.st; ldParts[c].push(r.ld.part); }
            if (r.edge) edges.push(r.edge);
            if (r.pyr) r.pyr.forEach((l, k) => { const at = cFrom(q) / l.block; pyr[c][k].min.set(l.min, at); pyr[c][k].max.set(l.max, at); });
          },
        });
      }
      chain(list);
    }
    // stereo sums (one chain)
    let stSt = null;
    if (nch >= 2) {
      stSt = M.stereoInit();
      const list = [];
      for (let q = 0; q < nChunks; q++) list.push({
        w: 1,
        make: () => { const from = cFrom(q), to = cTo(q), Lx = channels[0].slice(from, to), Rx = channels[1].slice(from, to); return [{ type: 'stereo', L: Lx, R: Rx, off: from, from, to, st: stSt }, [Lx.buffer, Rx.buffer]]; },
        done: (r) => { stSt = r; },
      });
      chain(list);
    }
    // FLAC MD5 (one chain)
    let md5St = null, md5 = null;
    if (full && o.md5Bits) {
      const list = [];
      for (let q = 0; q < nChunks; q++) list.push({
        w: 1,
        make: () => { const from = cFrom(q), to = cTo(q), chans = channels.map(x => x.slice(from, to)); return [{ type: 'md5', chans, off: from, from, to, bits: o.md5Bits, st: md5St }, chans.map(x => x.buffer)]; },
        done: (r) => { md5St = r; },
      });
      chain(list);
    }
    // true peak: grid pieces in parallel, then (per channel, once its grid is complete) the refinement pieces
    const nb = end > start ? Math.ceil((end - start) / M.TP_BS) : 0, perChunk = CHUNK / M.TP_BS;
    const tp = channels.map(() => ({ pieces: [], left: nChunks, best: 0, bestPos: start, lim: 0, refs: [] }));
    for (let c = 0; c < nch; c++) {
      const grid = [];
      for (let q = 0; q < nChunks; q++) {
        const t = {
          w: 3, ready: () => true,
          make: () => {
            const j0 = q * perChunk, j1 = Math.min(nb, (q + 1) * perChunk);
            const p = piece(channels[c], cFrom(q) - HALO, cTo(q) + HALO);
            return [{ type: 'tpgrid', x: p.x, off: p.off, xl: n, start, end, j0, j1, L, T }, [p.x.buffer]];
          },
          done: (r) => {
            tp[c].pieces[q] = r;
            if (--tp[c].left === 0 && L > 1) { const m = M.tpMerge(tp[c].pieces, start, L, T); tp[c].best = m.best; tp[c].bestPos = m.bestPos; tp[c].lim = M.tpLim(m.best); }
          },
        };
        grid.push(t); tasks.push(t);
      }
      if (L > 1) for (let q = 0; q < nChunks; q++) tasks.push({
        w: 1, ready: () => tp[c].left === 0,
        make: () => {
          const pc = tp[c].pieces[q];
          if (!M.tpPieceNeedsRefine(pc, tp[c].lim, L, T)) return null;
          const p = piece(channels[c], cFrom(q) - HALO, cTo(q) + HALO);
          return [{ type: 'tpref', x: p.x, off: p.off, xl: n, start, end, pc, L, T, lim: tp[c].lim }, [p.x.buffer]];
        },
        done: (r) => { tp[c].refs[q] = r; },
      });
    }

    await schedule(pool, tasks, onProgress);

    // put the results together
    const res = {};
    res.levels = lvSt.map(s => M.levelsDone(s, start, end));
    const G = M.loudGrid(sr, start, end), fine = new Float64Array(G.nFine);
    for (let c = 0; c < nch; c++) if (w[c]) for (const part of ldParts[c]) M.loudAdd(fine, part);
    res.loudness = M.loudnessDone(fine, sr, start, end, w);
    res.truePeak = tp.map((t) => {
      if (L === 1) { const m = M.tpMerge(t.pieces, start, 1, T); return M.tpResult(m.best, m.bestPos, 1); }
      return M.tpResult(t.best, t.bestPos, L, M.tpMergeRefine(t.refs, t.best, t.bestPos));
    });
    if (stSt) res.stereo = M.stereoDone(stSt, start, end);
    if (full) {
      res.pyramid = pyr;
      res.silence = M.edgeSilenceDone(edges, n, sr, o.silenceDb != null ? o.silenceDb : -60);
      res.spectrum = spectrum;
      res.bandwidth = M.bandwidth(spectrum);
      if (md5St) res.md5 = AA.dsp.MD5.from(md5St).hex();
    }
    return res;
  }

  AA.analysis = { analyse, inline, setChunk: (c) => { CHUNK = c; } }; // setChunk: tests only (multiple of 65536)
})(globalThis.AA = globalThis.AA || {});
