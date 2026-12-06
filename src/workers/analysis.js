/* Analysis worker: runs jobs of the multi-core analysis (analysis/jobs.js, analysis/runner.js). Several of these
   workers run at the same time, one per spare CPU core. Bundled after core/fft.js, analysis/measure.js, analysis/jobs.js. */
self.onmessage = ({ data: j }) => {
  try {
    const { r, tr } = AA.analysisJob(j);
    self.postMessage({ id: j.id, r }, tr);
  } catch (e) {
    self.postMessage({ id: j.id, err: String(e && e.stack || e) });
  }
};
