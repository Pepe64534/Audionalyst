/* Spectrogram worker: computes pixel columns with AA.specKernel (bundled after core/fft.js and analysis/spec.js). */
self.onmessage = ({ data }) => {
  try { const px = data.type === 'stft' ? AA.stftKernel(data) : AA.specKernel(data); self.postMessage({ id: data.id, px }, [px.buffer]); }
  catch (e) { self.postMessage({ id: data.id, err: String(e && e.message || e) }); }
};
