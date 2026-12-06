/* Spectrogram worker: computes pixel columns with AA.specKernel, frames of the whole-file spectrogram with
   AA.stftKernel, and keeps reduced whole-file spectrograms (AA.specReduce) to draw views from (AA.specRender),
   so drawing a zoomed-out spectrogram does not hold up the page. Bundled after core/fft.js and analysis/spec.js. */
const views = new Map(); // key -> reduced spectrogram (a few, least recently used dropped)
let viewBytes = 0;
self.onmessage = ({ data }) => {
  try {
    if (data.type === 'reduce') {
      if (views.has(data.key)) { viewBytes -= views.get(data.key).bytes; views.delete(data.key); }
      const r = AA.specReduce(data.data, data.F, data.B, data.rows, data.H);
      views.set(data.key, r); viewBytes += r.bytes;
      for (const [k, v] of views) { if (views.size <= 1 || (views.size <= 4 && viewBytes <= 96 * 1048576)) break; views.delete(k); viewBytes -= v.bytes; }
      self.postMessage({ id: data.id, px: true });
    } else if (data.type === 'view') {
      const r = views.get(data.key);
      if (!r) { self.postMessage({ id: data.id, err: 'NOVIEW' }); return; }
      views.delete(data.key); views.set(data.key, r); // most recently used last
      const px = AA.specRender(r, data.start, data.spp, data.iw, data.hop, data.len, data.qlut);
      self.postMessage({ id: data.id, px }, [px.buffer]);
    } else {
      const px = data.type === 'stft' ? AA.stftKernel(data) : AA.specKernel(data);
      self.postMessage({ id: data.id, px }, [px.buffer]);
    }
  } catch (e) { self.postMessage({ id: data.id, err: String(e && e.message || e) }); }
};
