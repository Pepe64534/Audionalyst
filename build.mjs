// Build: bundles src/ into dist/. No dependencies besides Node.
//   dist/index.html (+ workers + ffmpeg core)  normal version, needs a web server (or the artifact viewer)
//   dist/audionalyst.html                       everything in one file: double-click, no internet, no server
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const src = (p) => fs.readFileSync(path.join('src', p), 'utf8');

// Order matters: shared first (language, themes, prefs, helpers), then parsers/engine, then the shell, then the tools.
const MAIN = [
  'shared/lang-en.js', 'shared/i18n.js', 'shared/themes.js', 'shared/prefs.js', 'shared/assets.js', 'shared/ui.js', 'shared/logo.js',
  'core/bytes.js', 'core/fft.js', 'core/pcm.js', 'analysis/spec.js',
  'parsers/id3.js', 'parsers/riff.js', 'parsers/mpeg.js', 'parsers/xiph.js', 'parsers/mp4.js', 'parsers/index.js',
  'analysis/measure.js', 'analysis/jobs.js', 'analysis/runner.js', 'engine/ffmpeg.js',
  'suite/previews.js', 'suite/facts.js', 'suite/buddy.js', 'suite/suite.js',
  'analyser/view.js', 'analyser/film.js', 'analyser/scopes.js', 'analyser/player.js', 'analyser/panels.js', 'analyser/app.js',
  'gen/core.js', 'avsync/app.js', 'audiogen/app.js', 'videogen/app.js', 'immersive/app.js',
];
const CSS = ['shared/base.css', 'analyser/styles.css', 'avsync/styles.css', 'immersive/styles.css', 'videogen/styles.css', 'shared/depth.css'];
const VIEWS = { analyser: 'analyser/view.html', avsync: 'avsync/view.html', audiogen: 'audiogen/view.html', immersive: 'immersive/view.html', videogen: 'videogen/view.html' };
// small files next to index.html (embedded in the offline file): DejaVu Sans Mono subset for the info card (drawtext)
const FILES = { 'dejavu-sans-mono.ttf': 'assets/dejavu-sans-mono-subset.ttf' };
const WORKER = ['core/bytes.js', 'core/fft.js', 'analysis/measure.js', 'analysis/jobs.js', 'workers/analysis.js'];
const SPEC_WORKER = ['core/fft.js', 'analysis/spec.js', 'workers/spec.js'];

const out = process.argv[2] || 'dist';
fs.mkdirSync(out, { recursive: true });

// fonts (IBM Plex, OFL) embedded so nothing is loaded from the internet
const FONTS = [['IBM Plex Sans', 'ibm-plex-sans', [400, 500, 600]], ['IBM Plex Mono', 'ibm-plex-mono', [400, 500, 600]]];
const fontCss = FONTS.flatMap(([fam, pkg, ws]) => ws.map(w => {
  const f = `node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`;
  if (!fs.existsSync(f)) { console.error('Schrift fehlt: bitte zuerst "npm install" ausführen'); process.exit(1); }
  return `@font-face{font-family:"${fam}";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format("woff2")}`;
})).join('\n');

const js = MAIN.map(f => `/* ---- ${f} ---- */\n` + src(f)).join('\n');
if (/<\/script/i.test(js)) throw new Error('JS contains </script');
const css = CSS.map(src).join('\n').replace('/*@@FONTS@@*/', () => fontCss);
let html = src('suite/index.html')
  .replace('/*@@CSS@@*/', () => css)
  .replace(/<!--@@VIEW:(\w+)@@-->/g, (m, id) => src(VIEWS[id]))
  .replace('/*@@JS@@*/', () => js)
  .replace('@@VERSION@@', () => JSON.parse(fs.readFileSync('package.json', 'utf8')).version.replace(/\.0$/, ''))
  // third-party license texts travel with the single file (GPL/BSD/OFL notices)
  .replace('</head>', () => `<script type="text/plain" id="third-party-licenses">\n${fs.readFileSync('THIRD_PARTY_LICENSES.md', 'utf8')}</script>\n</head>`);
if (/<\/script/i.test(fs.readFileSync('THIRD_PARTY_LICENSES.md', 'utf8'))) throw new Error('THIRD_PARTY_LICENSES.md contains </script');
const worker = WORKER.map(f => src(f)).join('\n');
const ffworker = src('workers/ffworker.js');
const specWorker = SPEC_WORKER.map(f => src(f)).join('\n');

fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'analysis-worker.js'), worker);
fs.writeFileSync(path.join(out, 'ffworker.js'), ffworker);
fs.writeFileSync(path.join(out, 'spec-worker.js'), specWorker);
for (const [n, f] of Object.entries(FILES)) fs.copyFileSync(f, path.join(out, n));
const core = process.env.FFCORE || 'node_modules/@ffmpeg/core/dist/umd';
if (!fs.existsSync(path.join(core, 'ffmpeg-core.wasm'))) { console.error('ffmpeg-core fehlt: bitte zuerst "npm install" ausführen'); process.exit(1); }
for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  const dst = path.join(out, f);
  if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(path.join(core, f)).size) fs.copyFileSync(path.join(core, f), dst);
}
console.log('built', out, (html.length / 1024).toFixed(0) + ' KB index.html');

// ---- offline single file ----
if (process.env.NO_OFFLINE !== '1') {
  const text = (name, s) => { if (/<\/script/i.test(s)) throw new Error(name + ' contains </script'); return `<script type="text/plain" id="asset:${name}">${s}</script>\n`; };
  const bin = (name, buf) => `<script type="text/plain" id="asset:${name}" data-enc="b64" data-gz="1">${zlib.gzipSync(buf, { level: 9 }).toString('base64')}</script>\n`;
  const assets = text('analysis-worker.js', worker) + text('ffworker.js', ffworker) + text('spec-worker.js', specWorker)
    + Object.entries(FILES).map(([n, f]) => bin(n, fs.readFileSync(f))).join('')
    + bin('ffmpeg-core.js', fs.readFileSync(path.join(core, 'ffmpeg-core.js')))
    + bin('ffmpeg-core.wasm', fs.readFileSync(path.join(core, 'ffmpeg-core.wasm')));
  const i = html.lastIndexOf('<script>');
  const offline = html.slice(0, i) + assets + html.slice(i);
  fs.writeFileSync(path.join(out, 'audionalyst.html'), offline);
  console.log('built', path.join(out, 'audionalyst.html'), (offline.length / 1048576).toFixed(1) + ' MB');
}
