/* Analysis worker: full-file measurements + waveform pyramid. Bundled after core/fft.js and analysis/measure.js. */
(function () {
  'use strict';
  const M = AA.measure;
  const LEVELS = [16, 256, 4096, 65536];

  function pyramid(x) {
    const out = [];
    let srcMin = x, srcMax = x, srcBlock = 1;
    for (const blk of LEVELS) {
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

  function full(d, post) {
    const { channels, sr } = d, o = d.opts || {};
    const res = {};
    post(0.02, 'Wellenform-Übersicht');
    res.pyramid = channels.map(pyramid);
    post(0.1, 'Pegel und Clipping');
    res.levels = M.levels(channels, { clipThresholdDb: o.clipDb, clipMinRun: o.clipRun, sourceBits: o.sourceBits });
    post(0.25, 'Lautheit (BS.1770-4)');
    res.loudness = M.loudness(channels, sr, { layout: o.layout });
    post(0.35, 'True Peak');
    res.truePeak = M.truePeak(channels, sr);
    post(0.7, 'Stereo und Stille');
    if (channels.length >= 2) res.stereo = M.stereo(channels[0], channels[1]);
    res.silence = M.edgeSilence(channels, sr, o.silenceDb != null ? o.silenceDb : -60);
    post(0.75, 'Langzeit-Spektrum');
    res.spectrum = M.spectrum(channels, sr, { size: 8192, window: 'blackmanharris', maxFrames: 300 });
    res.bandwidth = M.bandwidth(res.spectrum);
    if (o.md5Bits) {
      post(0.85, 'MD5-Prüfsumme (FLAC)');
      res.md5 = M.pcmMd5(channels, o.md5Bits);
    }
    post(1, 'fertig');
    return res;
  }

  function range(d) {
    const { channels, sr } = d, o = d.opts || {};
    const start = o.start, end = o.end;
    const res = {};
    res.levels = M.levels(channels, { start, end, clipThresholdDb: o.clipDb, clipMinRun: o.clipRun, sourceBits: o.sourceBits });
    res.truePeak = M.truePeak(channels, sr, { start, end });
    res.loudness = M.loudness(channels, sr, { start, end, layout: o.layout });
    if (channels.length >= 2) res.stereo = M.stereo(channels[0], channels[1], start, end);
    return res;
  }

  self.onmessage = ({ data: d }) => {
    const post = (p, label) => self.postMessage({ id: d.id, type: 'progress', p, label });
    try {
      if (d.type === 'full') {
        const res = full(d, post);
        const tr = [];
        for (const c of d.channels) tr.push(c.buffer);
        for (const p of res.pyramid) for (const l of p) tr.push(l.min.buffer, l.max.buffer);
        self.postMessage({ id: d.id, type: 'done', res, channels: d.channels }, tr);
      } else if (d.type === 'range') {
        const res = range(d);
        self.postMessage({ id: d.id, type: 'done', res });
      }
    } catch (e) {
      self.postMessage({ id: d.id, type: 'error', error: String(e && e.stack || e) });
    }
  };
})();
