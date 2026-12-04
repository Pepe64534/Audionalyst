const fs = require('fs'), { execFileSync } = require('child_process');
global.AA = {};
for (const f of ['core/bytes.js','core/fft.js','analysis/measure.js']) require('../src/' + f);
const M = AA.measure;
function decode(file) {
  const probe = JSON.parse(execFileSync('ffprobe', ['-v','error','-select_streams','a:0','-show_streams','-of','json',file]).toString()).streams[0];
  const ch = probe.channels, sr = +probe.sample_rate;
  const raw = execFileSync('ffmpeg', ['-v','error','-i',file,'-map','0:a:0','-f','f32le','-c:a','pcm_f32le','-'], { maxBuffer: 1<<30 });
  const f = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength/4), n = f.length/ch;
  const chans = []; for (let c=0;c<ch;c++){ const a=new Float32Array(n); for(let i=0;i<n;i++) a[i]=f[i*ch+c]; chans.push(a);} 
  return { chans, sr, probe };
}
function ffref(file) {
  const out = execFileSync('ffmpeg', ['-hide_banner','-nostats','-i',file,'-map','0:a:0','-af','ebur128=peak=true+sample,astats=measure_overall=Peak_level+RMS_level+DC_offset:measure_perchannel=Peak_level+RMS_level','-f','null','-'], { stdio: ['ignore','pipe','pipe'] }).toString();
  return out;
}
for (const file of process.argv.slice(2)) {
  const { chans, sr } = decode(file);
  let t = Date.now();
  const lv = M.levels(chans, {});
  const tp = M.truePeak(chans, sr); const ttp = Date.now() - t; t = Date.now();
  const ld = M.loudness(chans, sr); const tl = Date.now()-t;
  let r; try { r = require('child_process').spawnSync('ffmpeg', ['-hide_banner','-nostats','-i',file,'-map','0:a:0','-af','ebur128=peak=true+sample','-f','null','-']).stderr.toString(); } catch(e){}
  const sum = r.slice(r.lastIndexOf('Summary:'));
  const g = (re) => (sum.match(re)||[])[1];
  console.log(`\n== ${file} sr=${sr} ch=${chans.length} n=${chans[0].length}  (tp ${ttp}ms, loud ${tl}ms)`);
  console.log(` mine: I=${ld.integrated.toFixed(2)} LRA=${ld.lra.toFixed(2)} Mmax=${ld.momentaryMax.toFixed(2)} Smax=${ld.shortTermMax.toFixed(2)} SPK=${Math.max(...lv.map(x=>x.peakDb)).toFixed(3)} TPK=${Math.max(...tp.map(x=>x.truePeakDb)).toFixed(3)} RMS=${lv.map(x=>x.rmsDb.toFixed(2))}`);
  console.log(` ffmpeg: I=${g(/I:\s+(-?[\d.]+)/)} LRA=${g(/LRA:\s+(-?[\d.]+)/)} SPK=${g(/Sample peak:\s+Peak:\s+(-?[\d.]+)/)} TPK=${g(/True peak:\s+Peak:\s+(-?[\d.]+)/)}`);
}
