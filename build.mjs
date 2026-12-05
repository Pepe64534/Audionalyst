// Build: bundles src/ into dist/ (index.html + workers + ffmpeg core). No dependencies besides Node.
import fs from 'node:fs'; import path from 'node:path';
const src = (p) => fs.readFileSync(path.join('src', p), 'utf8');
const MAIN = ['core/bytes.js', 'core/fft.js', 'core/pcm.js', 'parsers/id3.js', 'parsers/riff.js', 'parsers/mpeg.js', 'parsers/xiph.js', 'parsers/mp4.js', 'parsers/index.js', 'analysis/measure.js', 'engine/ffmpeg.js', 'ui/util.js', 'ui/view.js', 'ui/player.js', 'ui/panels.js', 'ui/app.js'];
const WORKER = ['core/bytes.js', 'core/fft.js', 'analysis/measure.js', 'workers/analysis.js'];
const out = process.argv[2] || 'dist';
fs.mkdirSync(out, { recursive: true });
const js = MAIN.map(f => `/* ---- ${f} ---- */\n` + src(f)).join('\n');
if (/<\/script/i.test(js)) throw new Error('JS contains </script');
let html = src('ui/index.html');
html = html.replace('/*@@CSS@@*/', () => src('ui/styles.css')).replace('/*@@JS@@*/', () => js);
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'analysis-worker.js'), WORKER.map(f => src(f)).join('\n'));
fs.copyFileSync('src/workers/ffworker.js', path.join(out, 'ffworker.js'));
const core = process.env.FFCORE || 'node_modules/@ffmpeg/core/dist/umd';
if (!fs.existsSync(path.join(core, 'ffmpeg-core.wasm'))) { console.error('ffmpeg-core fehlt: bitte zuerst "npm install" ausführen'); process.exit(1); }
for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  const dst = path.join(out, f);
  if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(path.join(core, f)).size) fs.copyFileSync(path.join(core, f), dst);
}
console.log('built', out, (html.length / 1024).toFixed(0) + ' KB index.html');
