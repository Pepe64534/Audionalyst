/* Shared parts of the generators (taken over 1:1 from testfile-generator.html):
   tables (codecs, containers, layouts), signals, background noise floor, ffmpeg job runner,
   verification of the finished file and the report. Used by the A/V-sync generator, later also by
   the audio generator. Texts: T(de, en) inline, follows the suite language. */
(function (AA) {
'use strict';
const $ = id => document.getElementById(id);
const T = (de, en) => (AA.i18n.lang === 'en' ? en : de);
const nf = (n, d = 1) => Number(n).toLocaleString(AA.i18n.locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
const st = { engineReady: false, busy: false, fontWritten: false };

/* ------------------------------------------------------------------ ffmpeg
   Same core as the analyser (AA.FFmpeg). Like the original, every job starts a fresh instance:
   ffmpeg.wasm does not fully free its memory between runs. */
const Engine = (() => {
  let ff = null;
  return {
    async init() { if (ff) ff.terminate(); ff = new AA.FFmpeg(); await ff.load(); return ff; },
    close() { if (ff) { ff.terminate(); ff = null; } },
    get version() { return ff ? ff.version : ''; },
    setProgress(fn) { if (ff) ff.onProgress = fn ? (d) => fn(d && d.progress) : null; },
    write: (name, data) => { const u8 = data instanceof Uint8Array ? data : new Uint8Array(data); return ff.call('write', { path: name, data: u8 }, [u8.buffer]); },
    read: async (name) => new Uint8Array(await ff.call('read', { path: name })),
    rm: async (...names) => { for (const n of names) { try { await ff.call('unlink', { path: n }); } catch (_) { } } return true; },
    exec: async (args) => { const r = await ff.call('exec', { args }); return { ret: r.ret, log: (r.logs || []).join('\n') }; },
  };
})();
const OK_BROWSERS = () => T('Getestet und funktionsfähig: aktuelles Chrome, Firefox und Safari (WebKit-Engine); Edge nutzt dieselbe Engine wie Chrome.', 'Tested and working: current Chrome, Firefox and Safari (WebKit engine); Edge uses the same engine as Chrome.');

/** Lets the page draw in between long checks: yields to the browser when the current task has run for 30 ms. */
let breathT = 0;
const breath = async () => { const t = performance.now(); if (t - breathT < 30) return; await new Promise(r => setTimeout(r, 0)); breathT = performance.now(); };
const breathStart = () => { breathT = performance.now(); };
const dBv = x => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const fdB = x => (Number.isFinite(x) ? nf(x, 2) + ' dB' : '−∞ dB');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_RAW = 700 * 1024 * 1024;   // Bytes Float32-Rohdaten; getestet bis 920 MB, mit Reserve

/* ------------------------------------------------------------------ Tabellen */
const LAYOUTS = {
  mono:   { label: 'Mono',   ff: 'mono',      ch: ['M'] },
  stereo: { label: 'Stereo', ff: 'stereo',    ch: ['L', 'R'] },
  '5.1':  { label: '5.1',    ff: '5.1(side)', ch: ['L', 'R', 'C', 'LFE', 'Ls', 'Rs'] },
  '7.1':  { label: '7.1',    ff: '7.1',       ch: ['L', 'R', 'C', 'LFE', 'Lb', 'Rb', 'Ls', 'Rs'] }
};
const CH_LONG = { M: ['Mono', 'Mono'], L: ['Vorne links', 'Front left'], R: ['Vorne rechts', 'Front right'], C: ['Center', 'Center'], LFE: ['Subwoofer', 'Subwoofer'],
  Ls: ['Surround links', 'Surround left'], Rs: ['Surround rechts', 'Surround right'], Lb: ['Hinten links', 'Rear left'], Rb: ['Hinten rechts', 'Rear right'] };
const chName = n => (CH_LONG[n] ? `${T(...CH_LONG[n])} (${n})` : n);
const kb = a => a.map(v => ({ v: String(v), l: v + ' kbit/s' }));
const BITS = () => [{ v: '16', l: T('16 Bit', '16 bit') }, { v: '24', l: T('24 Bit', '24 bit') }];
const CODECS = {
  pcm:    { get label() { return T('PCM (unkomprimiert)', 'PCM (uncompressed)'); }, lossless: true, D: 0, rates: [44100, 48000, 88200, 96000, 192000], lays: ['mono', 'stereo', '5.1', '7.1'],
            get opts() { return BITS(); }, def: () => '24', ff: 'pcm', ext: 'wav' },
  flac:   { get label() { return T('FLAC (verlustfrei)', 'FLAC (lossless)'); }, lossless: true, D: 0, rates: [44100, 48000, 88200, 96000, 192000], lays: ['mono', 'stereo', '5.1', '7.1'],
            get opts() { return BITS(); }, def: () => '24', ext: 'flac', audioOnly: true },
  ac3:    { label: 'Dolby Digital (AC-3)', enc: 'ac3', es: 'ac3', ext: 'ac3', D: 256, rates: [44100, 48000], lays: ['mono', 'stereo', '5.1'],
            opts: kb([96, 192, 256, 384, 448, 640]), def: l => (l === '5.1' ? '640' : l === 'stereo' ? '448' : '192'), codecName: 'ac3', lfeMax: 120 },
  eac3:   { label: 'Dolby Digital Plus (E-AC-3)', enc: 'eac3', es: 'eac3', ext: 'eac3', D: 256, rates: [44100, 48000], lays: ['mono', 'stereo', '5.1'],
            opts: kb([192, 256, 384, 448, 640, 768, 1024]), def: l => (l === '5.1' ? '768' : l === 'stereo' ? '384' : '192'), codecName: 'eac3', lfeMax: 120 },
  dts:    { get label() { return T('DTS (Core) – experimentell', 'DTS (Core) – experimental'); }, enc: 'dca', strict: true, es: 'dts', ext: 'dts', D: 512, rates: [44100, 48000], lays: ['mono', 'stereo', '5.1'],
            opts: [{ v: '768', l: '768 kbit/s' }, { v: '1536', l: '1536 kbit/s' }], def: () => '1536', codecName: 'dts', lfeMax: 120,
            get warn() { return T('DTS: Der FFmpeg-Encoder gilt als experimentell. Die Datei wird hier exakt geprüft, ob jeder AV-Receiver sie annimmt, ist aber nicht garantiert. Bei 5.1 entsteht leises tieffrequentes Übersprechen (ca. −42 dBFS) im LFE-Kanal.',
              'DTS: The FFmpeg encoder is considered experimental. The file is checked exactly here, but whether every AV receiver accepts it is not guaranteed. With 5.1 there is faint low-frequency crosstalk (approx. −42 dBFS) into the LFE channel.'); } },
  truehd: { get label() { return T('Dolby TrueHD – experimentell', 'Dolby TrueHD – experimental'); }, enc: 'truehd', strict: true, es: 'truehd', ext: 'thd', D: 0, lossless: true, rates: [44100, 48000, 88200, 96000, 192000], lays: ['stereo', '5.1'],
            get opts() { return [{ v: 'x', l: T('verlustfrei', 'lossless') }]; }, def: () => 'x', codecName: 'truehd',
            get warn() { return T('TrueHD: Der FFmpeg-Encoder gilt als experimentell und erzeugt keinen AC-3-Kern wie echte Blu-rays. Viele Player/Receiver spielen das nicht ab. Ergebnis vorher am Gerät testen.',
              'TrueHD: The FFmpeg encoder is considered experimental and does not produce an AC-3 core like real Blu-rays. Many players/receivers will not play it. Test on your device first.'); } },
  aac:    { label: 'AAC-LC', enc: 'aac', es: 'adts', esIn: 'aac', ext: 'm4a', D: 1024, rates: [44100, 48000, 96000], lays: ['mono', 'stereo', '5.1', '7.1'],
            get opts() { return [64, 96, 128, 192].map(v => ({ v: String(v), l: v + T(' kbit/s je Kanal', ' kbit/s per channel') })); }, def: () => '128', perCh: true, codecName: 'aac', lfeMax: 120 },
  mp3:    { get label() { return T('MP3 – nicht für Zeitmessungen', 'MP3 – not for timing tests'); }, enc: 'libmp3lame', ext: 'mp3', D: 0, rates: [44100, 48000], lays: ['mono', 'stereo'],
            opts: kb([128, 192, 256, 320]), def: () => '320', audioOnly: true, codecName: 'mp3',
            get warn() { return T('MP3: Player behandeln die MP3-Encoder-Verzögerung (ca. 1105 Samples) unterschiedlich. Für Zeit- und Sync-Messungen nicht verwenden.',
              'MP3: Players handle the MP3 encoder delay (approx. 1105 samples) differently. Do not use for timing or sync measurements.'); } }
};
const CONTAINERS = {
  mkv:  { label: 'MKV', codecs: ['pcm', 'aac', 'ac3', 'eac3', 'dts', 'truehd'] },
  m2ts: { label: 'M2TS (Blu-ray)', codecs: ['pcm', 'aac', 'ac3', 'eac3', 'dts', 'truehd'] },
  mp4:  { label: 'MP4', codecs: ['aac', 'ac3', 'eac3'] },
  mov:  { label: 'MOV (QuickTime)', codecs: ['pcm', 'aac', 'ac3', 'eac3'] },
  avi:  { label: 'AVI', codecs: ['pcm', 'ac3'] }
};
const SONY_HINT = { get mp4() { return T('Hinweis: Sony-Blu-ray-Player spielen in MP4 laut Sony nur AAC-Ton.', 'Note: According to Sony, Sony Blu-ray players only play AAC audio in MP4.'); } };

/* ------------------------------------------------------------------ Videocodecs (A/V-Sync und Videogenerator)
   Nur Encoder, die im Browser (ffmpeg.wasm, ein Thread) zuverlässig laufen. H.265, VP9 und AV1 werden
   ausgegraut angezeigt: libx265 und libvpx-vp9 hängen in diesem Kern, AV1 ist nicht enthalten. */
const VCODECS = {
  h264:   { label: 'H.264 (AVC)', name: 'h264', bits: [8, 10], chroma: ['420', '422', '444'], conts: ['mkv', 'mp4', 'mov', 'm2ts', 'avi'], lossless: false, hdr10: true },
  prores: { get label() { return T('Apple ProRes (10 Bit)', 'Apple ProRes (10 bit)'); }, name: 'prores', bits: [10], chroma: ['422', '444'], conts: ['mov', 'mkv'], lossless: false },
  ffv1:   { get label() { return T('FFV1 (verlustfrei)', 'FFV1 (lossless)'); }, name: 'ffv1', bits: [8, 10], chroma: ['420', '422', '444'], conts: ['mkv'], lossless: true },
  mpeg2:  { label: 'MPEG-2', name: 'mpeg2video', bits: [8], chroma: ['420', '422'], conts: ['mkv', 'm2ts'], lossless: false },
  hevc:   { off: true, get label() { return T('H.265 (HEVC) – im Browser nicht möglich', 'H.265 (HEVC) – not possible in the browser'); } },
  vp9:    { off: true, get label() { return T('VP9 – im Browser nicht möglich', 'VP9 – not possible in the browser'); } },
  av1:    { off: true, get label() { return T('AV1 – im Browser nicht möglich', 'AV1 – not possible in the browser'); } }
};
const VC_OFF_HINT = () => T('H.265, VP9 und AV1 lassen sich in dieser Browser-Version von FFmpeg nicht erzeugen (der Encoder bleibt hängen bzw. fehlt). Dafür bitte ein Desktop-Programm wie FFmpeg oder HandBrake verwenden.',
  'H.265, VP9 and AV1 cannot be produced with this browser build of FFmpeg (the encoder hangs or is missing). Please use a desktop program such as FFmpeg or HandBrake for these.');
const pixFmt = (bits, chroma) => `yuv${chroma}p${bits === 10 ? '10le' : ''}`;
// Encoder-Argumente. o = { vc, bits, chroma, gop, ilace, q: 'av' | 'pattern', hdr: { md, cll } }
function vEncArgs(o) {
  const pix = pixFmt(o.bits, o.chroma), il = o.ilace ? ['-flags', '+ilme+ildct', '-field_order', 'tt'] : [];
  if (o.vc === 'h264') {
    if (o.q === 'av' && o.bits === 8 && o.chroma === '420' && !o.ilace) return ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-g', String(o.gop), '-pix_fmt', pix];   // wie bisher: Constrained Baseline
    const xp = o.hdr ? [`mastering-display=${o.hdr.md}`, `cll=${o.hdr.cll}`] : [];
    return ['-c:v', 'libx264', '-preset', o.q === 'av' ? 'ultrafast' : 'veryfast', '-crf', o.q === 'av' ? '16' : '8', '-g', String(o.gop), ...il, ...(xp.length ? ['-x264-params', xp.join(':')] : []), '-pix_fmt', pix];
  }
  if (o.vc === 'prores') return ['-c:v', 'prores_ks', '-profile:v', o.chroma === '444' ? '4' : '3', '-vendor', 'apl0', ...(o.ilace ? ['-flags', '+ildct', '-field_order', 'tt'] : []), '-pix_fmt', pix];
  if (o.vc === 'ffv1') return ['-c:v', 'ffv1', '-level', '3', '-g', '1', '-slicecrc', '1', ...(o.ilace ? ['-field_order', 'tt'] : []), '-pix_fmt', pix];
  if (o.vc === 'mpeg2') return ['-c:v', 'mpeg2video', '-q:v', '2', '-qmin', '1', '-intra_vlc', '1', '-dc', '10', '-g', String(Math.min(15, o.gop)), '-bf', '2', ...il, ...(o.ilace ? ['-top', '1'] : []), '-pix_fmt', pix];
  throw new Error('codec ' + o.vc);
}

/* ------------------------------------------------------------------ Helfer UI */
function fillSelect(sel, items, keep) {
  const old = keep ? sel.value : null;
  sel.innerHTML = items.map(it => `<option value="${esc(it.v)}">${esc(it.l)}</option>`).join('');
  if (old !== null && items.some(it => it.v === old)) sel.value = old;
}
function chkBoxes(box, names, prefix, defOn) {
  const prev = {};
  box.querySelectorAll('input').forEach(i => { prev[i.dataset.n] = i.checked; });
  const same = names.every(n => n in prev) && Object.keys(prev).length === names.length;
  box.innerHTML = names.map((n, i) => `<label><input type="checkbox" data-i="${i}" data-n="${esc(n)}" id="${prefix}${i}"> ${esc(chName(n))}</label>`).join('');
  box.querySelectorAll('input').forEach((inp, i) => { inp.checked = same ? prev[names[i]] : defOn(names[i], i); });
}
const activeCh = box => [...box.querySelectorAll('input')].filter(i => i.checked).map(i => Number(i.dataset.i));
function num(id, min, max) { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : NaN; }
function renderMsgs(box, errs, warns) {
  box.innerHTML = errs.map(e => `<div class="msg err">${esc(e)}</div>`).join('') + warns.map(w => `<div class="msg warn">${esc(w)}</div>`).join('');
}


/* ------------------------------------------------------------------ DSP */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// Frequenz eines Segments: Hann, Zero-Padding, parabolische Interpolation
function estFreq(get, start, len, SR) {
  let n = 1; while (n < len * 4 && n < (1 << 17)) n <<= 1;
  const L = Math.min(len, n), re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < L; i++) re[i] = get(start + i) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (L - 1)));
  fft(re, im);
  let k = 1, m = 0;
  for (let i = 1; i < n / 2; i++) { const v = re[i] * re[i] + im[i] * im[i]; if (v > m) { m = v; k = i; } }
  const lm = i => Math.log(re[i] * re[i] + im[i] * im[i] + 1e-300);
  const a = lm(k - 1), b = lm(k), c = lm(k + 1), p = 0.5 * (a - c) / (a - 2 * b + c);
  return (k + (Number.isFinite(p) ? p : 0)) * SR / n;
}
// deterministischer Zufall (mulberry32) + Gauß (Box-Muller)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
// Biquad (RBJ), Butterworth 4. Ordnung = 2 Stufen mit Q 0.5412 / 1.3066
function biquad(type, f, Q, SR) {
  const w = 2 * Math.PI * f / SR, cs = Math.cos(w), al = Math.sin(w) / (2 * Q);
  let b0, b1, b2; const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
  if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; } else { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}
function runBiquad(x, q) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const y = q.b0 * x[i] + q.b1 * x1 + q.b2 * x2 - q.a1 * y1 - q.a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y; } }
const BW4 = [0.54119610, 1.30656296];

/* ------------------------------------------------------------------ Signale */
// Ton-Burst mit 0,5 ms Rampe (Kosinus), Phase 0 am Einsatz
function burstSample(k, len, f, SR, A) {
  const ramp = Math.max(1, Math.round(SR * 0.0005));
  const env = k < ramp ? 0.5 - 0.5 * Math.cos(Math.PI * k / ramp) : k >= len - ramp ? 0.5 - 0.5 * Math.cos(Math.PI * (len - k) / ramp) : 1;
  return A * env * Math.sin(2 * Math.PI * f * k / SR);
}
function addBurst(buf, C, ch, start, len, f, SR, A) {
  const N = buf.length / C;
  for (let k = 0; k < len; k++) { const n = start + k; if (n < 0 || n >= N) continue; buf[n * C + ch] += burstSample(k, len, f, SR, A); }
}
// Vorschub um D Samples (Ausgleich Encoder-Verzögerung): out[n] = in[n + D]
function advance(buf, C, D) {
  if (!D) return buf;
  buf.copyWithin(0, D * C); buf.fill(0, buf.length - D * C);
  return buf;
}

/* ------------------------------------------------------------------ Rauschteppich (Hintergrund) */
// fl = { on, type: 'pink'|'white'|'sine', lvl: dBFS RMS, f: Hz }
function flCfg(p) {
  const on = $(p + '_fl').checked && (p === 'v' || $('a_sig').value === 'beeps');
  return { on, type: $(p + '_flt').value, lvl: num(p + '_fll'), f: num(p + '_flf') };
}
function flUI(p) {
  const on = $(p + '_fl').checked, sine = $(p + '_flt').value === 'sine', sigOk = p === 'v' || $('a_sig').value === 'beeps';
  document.querySelectorAll(`[data-fl="${p}"]`).forEach(el => { el.hidden = !on || !sigOk || (el.hasAttribute('data-flsine') && !sine); });
}
const FL_FADE = 0.05;   // s Ein-/Ausblendung
const flChans = (c, L) => c.act.filter(ch => L.ch[ch] !== 'LFE');
const flName = fl => fl.type === 'sine' ? T(`Sinus ${fl.f} Hz`, `sine ${fl.f} Hz`) : fl.type === 'pink' ? T('rosa Rauschen', 'pink noise') : T('weißes Rauschen', 'white noise');
const flTag = fl => fl.on ? `_bg-${fl.type === 'sine' ? 'sine' + fl.f + 'Hz' : fl.type}${fl.lvl}dB` : '';
function flValidate(c, errs, warns, toneLvl, toneF) {
  const fl = c.fl; if (!fl.on) return;
  const L = LAYOUTS[c.lay];
  if (!c.act.some(ch => L.ch[ch] !== 'LFE')) { errs.push(T('Rauschteppich: Er läuft auf den Ton-Kanälen außer LFE – bitte mindestens einen anderen Kanal wählen.', 'Noise floor: it runs on the tone channels except LFE – please select at least one other channel.')); return; }
  if (!(fl.lvl >= -90 && fl.lvl <= -20)) { errs.push(T('Hintergrund-Pegel: −90 bis −20 dBFS RMS.', 'Background level: −90 to −20 dBFS RMS.')); return; }
  const snr = Math.round((toneLvl - 3.0103 - fl.lvl) * 10) / 10;   // Ton-RMS (Sinus) minus Hintergrund-RMS, auf 0,1 dB
  if (snr < 10) errs.push(T(`Rauschteppich zu laut: nur ${nf(snr, 1)} dB unter dem Ton (RMS). Mindestens 10 dB, empfohlen ≥ 20 dB.`, `Noise floor too loud: only ${nf(snr, 1)} dB below the tone (RMS). At least 10 dB, 20 dB or more recommended.`));
  else if (snr < 20) warns.push(T(`Rauschteppich nur ${nf(snr, 1)} dB unter dem Ton (RMS): Messgeräte wie der Sync-One2 können Töne verpassen oder ungenauer messen. Empfohlen ≥ 20 dB.`, `Noise floor only ${nf(snr, 1)} dB below the tone (RMS): meters such as the Sync-One2 may miss tones or measure less precisely. 20 dB or more recommended.`));
  const crest = fl.type === 'sine' ? Math.SQRT2 : 5;   // Rauschen: Spitzen bis ca. 5 × RMS
  if (Math.pow(10, toneLvl / 20) + crest * Math.pow(10, fl.lvl / 20) > 0.999) errs.push(T('Ton und Rauschteppich zusammen würden übersteuern. Pegel senken.', 'Tone and noise floor together would clip. Lower the levels.'));
  if (fl.type === 'sine') {
    const fMax = Math.min(20000, Math.floor(c.SR * 0.45));
    if (!(Number.isInteger(fl.f) && fl.f >= 20 && fl.f <= fMax)) errs.push(T(`Hintergrund-Sinus: 20 bis ${fMax} Hz, ganze Zahl.`, `Background sine: 20 to ${fMax} Hz, whole number.`));
    else if (Math.abs(Math.log2(fl.f / toneF)) < 1 / 3) errs.push(T(`Hintergrund-Sinus (${fl.f} Hz) liegt zu nah an der Tonfrequenz (${toneF} Hz) – der Ton-Einsatz wäre nicht sauber messbar. Mindestens Faktor 1,26 (eine große Terz) Abstand.`, `Background sine (${fl.f} Hz) is too close to the tone frequency (${toneF} Hz) – the tone onset could not be measured cleanly. Keep at least a factor of 1.26 (a major third) apart.`));
  }
  if (c.act.some(ch => L.ch[ch] === 'LFE')) warns.push(T('Rauschteppich: Auf dem Subwoofer-Kanal (LFE) läuft kein Hintergrund, nur der Ton.', 'Noise floor: no background on the subwoofer channel (LFE), only the tone.'));
}
// Ein Kanal Hintergrund, deterministisch (Kanal-Nr. j → eigener Seed, unkorreliert), Länge len ab Startpunkt
function flChannel(fl, len, SR, j) {
  const y = new Float32Array(len), fade = Math.min(Math.round(FL_FADE * SR), len >> 1), target = Math.pow(10, fl.lvl / 20);
  if (fl.type === 'sine') { const A = target * Math.SQRT2, w = 2 * Math.PI * fl.f / SR; for (let k = 0; k < len; k++) y[k] = A * Math.sin(w * k); }
  else {
    const r = rng(90001 + 7919 * (j + 1));
    if (fl.type === 'white') for (let k = 0; k < len; k++) y[k] = gauss(r);
    else { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;   // Paul Kellet, „refined“
      for (let k = 0; k < len; k++) { const w = gauss(r);
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856; b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
        y[k] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; } }
    let acc = 0; for (let k = fade; k < len - fade; k++) acc += y[k] * y[k];
    const g = target / Math.sqrt(acc / Math.max(1, len - 2 * fade));
    for (let k = 0; k < len; k++) y[k] *= g;
  }
  for (let k = 0; k < fade; k++) { const e = 0.5 - 0.5 * Math.cos(Math.PI * k / fade); y[k] *= e; y[len - 1 - k] *= e; }
  return y;
}
// in den Puffer einmischen; liefert die Anzahl übersteuerter Samples (werden begrenzt)
function flAdd(buf, C, chans, start, end, fl, SR) {
  let clip = 0; const len = end - start;
  chans.forEach((ch, j) => { const y = flChannel(fl, len, SR, j);
    for (let k = 0; k < len; k++) { const i = (start + k) * C + ch; let v = buf[i] + y[k]; if (v > 1 || v < -1) { clip++; v = Math.max(-1, Math.min(1, v)); } buf[i] = v; } });
  return clip;
}
// Prüfung: Pegel zwischen den Tönen, Deckungsgleichheit mit dem Soll-Signal, Art (Spektrum bzw. Frequenz).
// Danach wird das Soll-Signal abgezogen, damit die Ton-Messungen wie ohne Hintergrund laufen.
// base = Index in x, der Puffer-Index 0 entspricht. Rückgabe: Rest-RMS (für die Ton-Erkennung).
function flVerify(job, x, n, C, base, rows, onsets, bLen) {
  const fl = job.c.fl, SR = job.SR, lossless = job.cd.lossless, L = job.L;
  const chans = flChans(job.c, L), st = job.flStart, len = job.flEnd - st, fade = Math.round(FL_FADE * SR);
  const guard = Math.round(SR * 0.002) + (lossless ? 0 : 2048);
  // Pausen als Intervalle [a, b) relativ zum Start des Hintergrunds (ohne Ein-/Ausblendung und Schutzabstand um jeden Ton)
  const sorted = onsets.map(o => o - st).sort((a, b) => a - b), lo0 = fade + guard, hi0 = len - fade - guard, iv = [];
  let cur = lo0;
  for (const o of sorted) { const b = Math.min(hi0, o - guard); if (b > cur) iv.push([cur, b]); cur = Math.max(cur, o + bLen + guard); }
  if (hi0 > cur) iv.push([cur, hi0]);
  const G = iv.reduce((a, [p, q]) => a + q - p, 0);
  if (G < SR * 0.2) { row(rows, 'warn', () => T('Rauschteppich', 'Noise floor'), () => T('zu wenig Pausen zwischen den Tönen für eine Messung', 'too few gaps between tones for a measurement')); return 0; }
  const step = Math.ceil(G / (SR * 20)), subA = []; let ctr = 0;
  for (const [p, q] of iv) for (let k = p; k < q; k++) { if (ctr++ % step === 0) subA.push(k); }
  const sub = Int32Array.from(subA);
  const lvls = [], resid = [], lags = []; let tilt = null, fMeas = null;
  chans.forEach((ch, j) => {
    const y = flChannel(fl, len, SR, j);
    const X = i => { const a = base + st + i; return a >= 0 && a < n ? x[a * C + ch] : 0; };
    const head = sub.subarray(0, Math.min(sub.length, SR));
    let best = -Infinity, lag = 0;
    for (let l = -8; l <= 8; l++) { let a = 0; for (const k of head) a += X(k + l) * y[k]; if (a > best) { best = a; lag = l; } }
    lags.push(lag);
    let pw = 0, rw = 0; for (const k of sub) { const v = X(k + lag), d = v - y[k]; pw += v * v; rw += d * d; }
    lvls.push(dBv(Math.sqrt(pw / sub.length))); resid.push(Math.sqrt(rw / sub.length));
    if (j === 0) {
      if (fl.type === 'sine') {
        const need = Math.round(SR * 0.2);
        const it = iv.find(([p, q]) => q - p >= need); if (it) fMeas = estFreq(q => X(q + lag), it[0], need, SR);
      } else { // Welch über lückenlose Pausenstücke: Leistung 4–8 kHz gegenüber 250–500 Hz (je eine Oktave)
        const M = 8192, win = new Float64Array(M); for (let i = 0; i < M; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / M);
        const psd = new Float64Array(M / 2); let segs = 0;
        for (const [p, q] of iv) for (let i = p; i + M <= q && segs < 64; i += M / 2) {
          const re = new Float64Array(M), im = new Float64Array(M); for (let k = 0; k < M; k++) re[k] = X(i + k + lag) * win[k];
          fft(re, im); for (let k = 0; k < M / 2; k++) psd[k] += re[k] * re[k] + im[k] * im[k]; segs++;
        }
        if (segs >= 2 && SR / 2 > 8000) { const band = (f0, f1) => { let p = 0; for (let k = Math.ceil(f0 * M / SR); k < Math.floor(f1 * M / SR); k++) p += psd[k]; return p; };
          tilt = 10 * Math.log10(band(4000, 8000) / band(250, 500)); }
      }
    }
    // Soll-Signal abziehen (ganzer Bereich, auch unter den Tönen)
    for (let k = 0; k < len; k++) { const a = base + st + k + lag; if (a >= 0 && a < n) x[a * C + ch] -= y[k]; }
  });
  const lTol = lossless ? 0.2 : 1.0, lmin = Math.min(...lvls), lmax = Math.max(...lvls);
  row(rows, Math.abs(lmin - fl.lvl) <= lTol && Math.abs(lmax - fl.lvl) <= lTol ? 'ok' : 'bad', () => T('Rauschteppich: Pegel zwischen den Tönen', 'Noise floor: level between tones'),
    () => `${flName(fl)}, ${Math.abs(lmax - lmin) < 0.005 ? fdB(lmin) : fdB(lmin) + ' ' + T('bis', 'to') + ' ' + fdB(lmax)} RMS (${SOLL()} ${nf(fl.lvl, 1)} dBFS ±${nf(lTol, 1)}) · ${chans.map(ch => chName(L.ch[ch])).join(', ')}`);
  const resMax = Math.max(...resid), relRes = dBv(resMax) - fl.lvl, lagOk = lags.every(l => l === lags[0] && Math.abs(l) <= 2);
  const resOk = lossless ? dBv(resMax) <= -90 : relRes <= -3;
  row(rows, resOk && lagOk ? 'ok' : 'bad', () => T('Rauschteppich: deckungsgleich mit dem Soll-Signal', 'Noise floor: matches the target signal'),
    () => (lossless ? T(`Rest nach Abzug ${resMax === 0 ? '−∞' : fdB(dBv(resMax))} (${SOLL()} ≤ −90 dBFS)`, `residual after subtraction ${resMax === 0 ? '−∞' : fdB(dBv(resMax))} (${SOLL()} ≤ −90 dBFS)`)
      : T(`Rest nach Abzug ${nf(-relRes, 1)} dB unter dem Hintergrund (${SOLL()} ≥ 3 dB; verlustbehaftete Codecs bilden Rauschen nur näherungsweise nach, maßgeblich sind Pegel und Spektrum)`, `residual after subtraction ${nf(-relRes, 1)} dB below the background (${SOLL()} ≥ 3 dB; lossy codecs reproduce noise only approximately, level and spectrum are what counts)`))
      + (lags[0] ? T(`, Versatz ${lags[0]} Samples`, `, offset ${lags[0]} samples`) : ''));
  if (fl.type === 'sine') {
    const ok = fMeas !== null && Math.abs(fMeas - fl.f) <= Math.max(0.5, fl.f * 0.005);
    row(rows, ok ? 'ok' : 'bad', () => T('Rauschteppich: Frequenz', 'Noise floor: frequency'), () => (fMeas === null ? T('nicht messbar (Pausen zu kurz)', 'not measurable (gaps too short)') : `${nf(fMeas, 2)} Hz (${SOLL()} ${fl.f} Hz)`));
  } else if (tilt !== null) {
    const exp = fl.type === 'pink' ? 0 : 10 * Math.log10(4000 / 250), tTol = 1.5, ok = Math.abs(tilt - exp) <= tTol;
    row(rows, ok ? 'ok' : 'bad', () => T('Rauschteppich: Spektrum (4–8 kHz gegenüber 250–500 Hz)', 'Noise floor: spectrum (4–8 kHz vs. 250–500 Hz)'), () => `${tilt >= 0 ? '+' : ''}${nf(tilt, 1)} dB (${SOLL()} ${exp ? '+' + nf(exp, 1) : '0'} ±${nf(tTol, 1)}, ${flName(fl)})`);
  }
  if (job.flClip) row(rows, 'bad', () => T('Übersteuerung (Clipping)', 'Clipping'), () => `${job.flClip} Samples`);
  return Math.sqrt(resid.reduce((a, b) => a + b * b, 0) / resid.length);
}


function parseInfo(log) {
  const r = { v: null, a: [] };
  for (const line of log.split('\n')) {
    let m = line.match(/Stream #\d+:\d+.*?: Video: (\w+)(?: \(([^)]*)\))?[^,]*, ([^,(]+)(?:\(([^)]*)\))?.*?, (\d+)x(\d+)/);
    if (m && !r.v) { const fps = line.match(/, ([\d.]+) fps/); r.v = { def: /\(default\)/.test(line), codec: m[1], profile: m[2] || '', pix: m[3].trim(), range: (m[4] || '').split(',')[0].trim(), w: +m[5], h: +m[6], fps: fps ? parseFloat(fps[1]) : NaN }; continue; }
    m = line.match(/Stream #\d+:\d+.*?: Audio: (\w+)[^,]*, (\d+) Hz, ([^,]+),\s*([^,]+)/);
    if (m) r.a.push({ def: /\(default\)/.test(line), codec: m[1], sr: +m[2], layout: m[3].trim(), fmt: m[4].trim() });
  }
  return r;
}
const M2TS24 = () => T('PCM 24 Bit in M2TS: FFmpeg packt hier 360 Samples (7,5 ms) pro Paket statt 240 (5 ms) wie bei 16 Bit. Ob das exakt dem Blu-ray-Standard entspricht, ist nicht gesichert; manche Player oder Soundbars könnten die Datei ablehnen. Die Datei selbst wird hier vollständig geprüft. Für maximale Kompatibilität 16 Bit oder MKV verwenden.', 'PCM 24 bit in M2TS: FFmpeg packs 360 samples (7.5 ms) per packet here instead of 240 (5 ms) as with 16 bit. Whether this exactly matches the Blu-ray standard is not confirmed; some players or soundbars might reject the file. The file itself is fully checked here. For maximum compatibility use 16 bit or MKV.');
// MOV: 16 Bit als 'sowt' (LE), 24 Bit als 'in24' Big-Endian (QuickTime-Standard); sonst Little-Endian
const PCM_ENC = (cont, br) => br === '16' ? 'pcm_s16le' : cont === 'mov' ? 'pcm_s24be' : 'pcm_s24le';
const EXPECT_CODEC = (job) => {
  const k = job.c.codec;
  if (k === 'pcm') { const ct = job.kind === 'video' ? job.c.cont : job.c.out; return ct === 'm2ts' ? 'pcm_bluray' : PCM_ENC(ct, job.c.br); }
  if (k === 'flac') return 'flac';
  return job.cd.codecName;
};


const lastRep = { v: null, a: null, m: null, g: null }, lastStatus = { v: null, a: null, m: null, g: null };
function setStatus(pfx, fn) { lastStatus[pfx] = fn; $(pfx + '_status').textContent = fn ? fn() : ''; }
async function runJob(job, pfx) {
  const prog = $(pfx + '_prog'), rep = $(pfx + '_report');
  rep.innerHTML = ''; prog.style.width = '0'; if (lastRep[pfx] && lastRep[pfx].url) URL.revokeObjectURL(lastRep[pfx].url); lastRep[pfx] = null;
  const t0 = performance.now();
  const totalW = job.steps.reduce((a, s) => a + s.w, 0) + 2;
  let doneW = 0, stage = () => T('Vorbereitung', 'Preparation');
  const setP = (frac, label) => { prog.style.width = (100 * Math.min(1, (doneW + frac) / totalW)).toFixed(1) + '%'; if (label) setStatus(pfx, label); };
  try {
    if (job.inputs.includes('font') && !st.fontWritten) { const fb = await AA.assetBytes('dejavu-sans-mono.ttf'); await Engine.write('/f.ttf', fb); st.fontWritten = true; }
    for (const f of job.files || []) await Engine.write(f.name, f.data);
    setStatus(pfx, () => T('Signal berechnet, übergebe an Encoder …', 'Signal computed, handing over to encoder …'));
    await Engine.write('in.raw', new Uint8Array(job.buf.buffer));
    job.buf = null;
    for (const st of job.steps) {
      stage = () => st.label;
      Engine.setProgress(p => setP(st.w * Math.max(0, Math.min(1, p)), null));
      setP(0, () => st.label + ' …');
      const r = await Engine.exec(st.args);
      if (r.ret !== 0) throw new Error(`${st.label}: ${T('fehlgeschlagen', 'failed')} (FFmpeg ${r.ret}).\n` + r.log.split('\n').filter(l => /rror|nvalid|not supported|Unsupported|unsupported|failed/i.test(l)).slice(-6).join('\n'));
      doneW += st.w;
    }
    Engine.setProgress(null);
    await Engine.rm('in.raw', 'a.es', 'seg.mkv');
    const data = await Engine.read(job.out);
    setP(0, () => T('Prüfe: lese Datei ein …', 'Checking: reading file …')); stage = () => T('Prüfung', 'Check');
    const rows = await verify(job, f => setP(f * 2, null), fn => setStatus(pfx, fn));
    await Engine.rm(job.out, 'dec.raw');
    prog.style.width = '100%';
    const bad = rows.filter(r => r.st === 'bad').length, warn = rows.filter(r => r.st === 'warn').length;
    const secs = (performance.now() - t0) / 1000;
    setStatus(pfx, () => T(`Fertig in ${nf(secs, 1)} s.`, `Done in ${nf(secs, 1)} s.`));
    const blob = new Blob([data]), url = URL.createObjectURL(blob);
    lastRep[pfx] = { job, rows, size: data.length, bad, warn, url, blob };
    renderReport(pfx);
  } catch (e) {
    console.error(e);
    setStatus(pfx, null);
    const st = stage, raw = String(e.message || e);
    const oom = /memory|Out of memory|RangeError|allocation|OOM/i.test(raw);
    const msg = oom ? raw + '\n\n' + T('Vermutlich reicht der Speicher des Browsers nicht. Kürzere Länge oder weniger Kanäle wählen. ', 'Probably the browser ran out of memory. Choose a shorter length or fewer channels. ') + OK_BROWSERS() : raw;
    lastRep[pfx] = { err: () => T('Schritt: ', 'Step: ') + st() + '\n' + msg };
    renderReport(pfx);
    try { await Engine.rm('in.raw', 'a.es', job.out, 'dec.raw'); } catch (_) {}
    Engine.setProgress(null);
  }
}
const vv = x => (typeof x === 'function' ? x() : x);
function renderReport(pfx) {
  const rep = $(pfx + '_report'), R = lastRep[pfx];
  // empty placeholder box: only visible in the wide layout, where the report fills its own column
  if (!R) { rep.innerHTML = `<div class="report rep-empty"><div class="rbody"><p>${esc(pfx === 'v' || pfx === 'g' ? T('Hier erscheint der Prüfbericht, sobald ein Video erzeugt wurde.', 'The test report appears here once a video has been generated.') : pfx === 'a' ? T('Hier erscheint der Prüfbericht, sobald eine Datei erzeugt wurde.', 'The test report appears here once a file has been generated.') : T('Hier erscheint der Prüfbericht, sobald eine Datei geladen oder ausgewählt wurde.', 'The test report appears here once a file has been loaded or chosen.'))}</p></div></div>`; return; }
  if (R.err) {
    rep.innerHTML = `<div class="report"><header class="bad">${esc(R.errHead ? R.errHead() : T('Fehler – es wurde keine gültige Datei erzeugt', 'Error – no valid file was produced'))}</header><div class="rbody"><table><tr><td class="st-bad">✗</td><td><pre style="white-space:pre-wrap;margin:0;font:inherit">${esc(R.err())}</pre></td></tr></table></div></div>`;
    return;
  }
  const { job, rows, size, bad, warn, url } = R, ok = bad === 0;
  const head = R.head ? R.head() : ok ? (warn ? T(`Prüfung bestanden, ${warn} Hinweis${warn > 1 ? 'e' : ''}`, `Check passed, ${warn} note${warn > 1 ? 's' : ''}`) : T('Prüfung bestanden – alle Messwerte im Soll', 'Check passed – all measurements within tolerance'))
    : T(`Prüfung NICHT bestanden – ${bad} Fehler. Datei nicht für Messungen verwenden.`, `Check FAILED – ${bad} error${bad > 1 ? 's' : ''}. Do not use this file for measurements.`);
  rep.innerHTML = `<div class="report"><header class="${ok ? 'ok' : 'bad'}">${esc(head)}</header><div class="rbody"><table>${rows.map(r => `<tr><td class="st-${r.st}">${r.st === 'ok' ? '✓' : r.st === 'bad' ? '✗' : '!'}</td><td>${esc(vv(r.label))}</td><td class="r">${esc(vv(r.val))}</td></tr>`).join('')}</table></div>
    <div class="foot">${R.noSave ? '' : `<button class="b ${ok ? 'primary' : 'solid'}" type="button" data-act="save">${esc(ok ? T('Datei speichern', 'Save file') : T('Trotz Fehlern speichern', 'Save despite errors'))}</button>`}${R.blob && AA.app ? `<button class="b solid" type="button" data-act="analyse">${esc(T('Im Analysator öffnen', 'Open in analyser'))}</button>` : ''}<span class="fn">${esc(job.name)} · ${nf(size / 1048576, 1)} MB</span></div></div>`;
  const bs = rep.querySelector('[data-act=save]'), ba = rep.querySelector('[data-act=analyse]');
  if (bs) bs.addEventListener('click', () => { const a = document.createElement('a'); a.href = url; a.download = job.name; document.body.append(a); a.click(); a.remove(); });
  // extra: hand the finished file to the analyser (stays local, nothing is uploaded)
  if (ba) ba.addEventListener('click', () => AA.app.addFiles([new File([R.blob], job.name)]));
}


/* ------------------------------------------------------------------ Prüfung */
// Zeilen werden mit Funktionen gespeichert, damit das Protokoll beim Sprachwechsel neu formuliert werden kann.
function row(rows, st, label, val) { rows.push({ st, label, val }); }
const SOLL = () => T('Soll', 'target');
function onsetNear(get, s, W, A, f, SR, bLen, noise = 0) {
  // erstes Überschreiten von 5 % der Amplitude (bzw. 6 × Rest-Rauschen) im Fenster, dann Feinsuche per Kreuzkorrelation mit der Soll-Form
  const thr = Math.max(0.05 * A, 6 * noise); let i0 = -1;
  for (let i = s - W; i <= s + W; i++) if (Math.abs(get(i)) > thr) { i0 = i; break; }
  if (i0 < 0) return null;
  const back = Math.max(80, Math.round(SR * 0.0005) + Math.ceil(SR * Math.asin(Math.min(1, thr / A)) / (2 * Math.PI * f)) + 16);
  // Feinsuche: kleinste quadratische Abweichung zur Soll-Form (Amplitude A) inkl. einer Strecke Z davor, die still sein muss.
  // Die Vorstrecke verhindert, dass bei abgeschnittener Vorlage eine Periode zu spät gewählt wird.
  const Tn = Math.min(bLen, 2048), Z = Math.ceil(SR / f) + Math.round(SR * 0.0005), fwd = 8 + Math.ceil(SR / f);
  const tp = new Float64Array(Tn); for (let k = 0; k < Tn; k++) tp[k] = A * burstSample(k, bLen, f, SR, 1);
  let best = Infinity, bl = i0;
  for (let lag = i0 - back; lag <= i0 + fwd; lag++) {
    let e = 0; for (let k = -Z; k < 0; k++) { const v = get(lag + k); e += v * v; }
    for (let k = 0; k < Tn; k++) { const d = get(lag + k) - tp[k]; e += d * d; }
    if (e < best) { best = e; bl = lag; }
  }
  return bl;
}
// Ton-Amplitude per Sinus-Anpassung im eingeschwungenen Teil (robust gegen Hintergrund-Reste)
function toneAmp(get, on, bLen, f, SR) {
  const ramp = Math.max(1, Math.round(SR * 0.0005)), a = on + ramp + 2, Lm = bLen - 2 * ramp - 4, w = 2 * Math.PI * f / SR;
  if (Lm < 16) return peakIn(get, on, on + bLen);
  const P = Math.max(1, Math.floor(Lm * f / SR)), Ln = P >= 1 && Lm * f / SR >= 1 ? Math.round(P * SR / f) : Lm;   // ganze Perioden
  let sa = 0, ca = 0; for (let k = 0; k < Ln; k++) { const v = get(a + k); sa += v * Math.sin(w * k); ca += v * Math.cos(w * k); }
  return 2 * Math.hypot(sa, ca) / Ln;
}
function peakIn(get, a, b) { let m = 0; for (let i = a; i < b; i++) { const v = Math.abs(get(i)); if (v > m) m = v; } return m; }

// absolute = true: sample 0 of the result is time 0 of the file (as for the video frames with -copyts).
// The time of the first decoded audio frame is read and the samples are shifted by exactly that amount.
// (aresample first_pts does not do this reliably: offsets below its 0.1 s threshold were only re-stamped, not padded,
// so an audio track starting e.g. 1 ms late in MP4 went unnoticed.)
async function decodeAudio(job, absolute) {
  let t0 = 0;
  if (absolute) {
    const p = await Engine.exec(['-hide_banner', '-copyts', '-i', job.out, '-map', '0:a:0', '-af', 'ashowinfo', '-frames:a', '1', '-f', 'null', '-']);
    const m = p.log.match(/n:\s*0\s+pts:\s*-?\d+\s+pts_time:\s*(-?[\d.e+-]+)/);
    if (!m) throw new Error(T('Prüfung: Startzeit des Tons ließ sich nicht lesen.', 'Check: start time of the audio could not be read.'));
    t0 = parseFloat(m[1]);
  }
  const r = await Engine.exec(['-hide_banner', '-y', '-i', job.out, '-map', '0:a:0', '-f', 'f32le', 'dec.raw']);
  if (r.ret !== 0) throw new Error(T('Prüfung: Ton ließ sich nicht decodieren.', 'Check: audio could not be decoded.') + '\n' + r.log.split('\n').slice(-5).join('\n'));
  const d = await Engine.read('dec.raw'); await Engine.rm('dec.raw');
  const x = new Float32Array(d.buffer, d.byteOffset, Math.floor(d.byteLength / 4)), C = job.C, k = Math.round(t0 * job.SR);
  if (!absolute || k === 0) return x;
  if (k > 0) { const y = new Float32Array(x.length + k * C); y.set(x, k * C); return y; }   // audio starts later: silence in front
  return x.subarray(Math.min(x.length, -k * C));   // audio starts before 0: drop the part before 0
}

async function verify(job, prog, say) {
  const rows = [], c = job.c, cd = job.cd, SR = job.SR;
  const tolL = cd.lossless ? 0.1 : 0.5;
  say(() => T('Prüfe: Streams …', 'Checking: streams …'));
  const inf = parseInfo((await Engine.exec(['-hide_banner', '-i', job.out])).log);
  const a0 = inf.a[0];
  if (!a0) { row(rows, 'bad', () => T('Tonspur vorhanden', 'Audio track present'), () => T('keine gefunden', 'none found')); return rows; }
  const expCodec = EXPECT_CODEC(job);
  row(rows, a0.codec === expCodec ? 'ok' : 'bad', () => T('Ton-Codec', 'Audio codec'), () => `${a0.codec} (${SOLL()} ${expCodec})`);
  row(rows, a0.sr === SR ? 'ok' : 'bad', () => T('Abtastrate', 'Sample rate'), () => `${a0.sr} Hz (${SOLL()} ${SR} Hz)`);
  const layOk = a0.layout === job.L.ff || (job.L.ff === 'mono' && a0.layout === '1 channels');
  const cont = job.kind === 'video' ? job.c.cont : job.c.out;
  const aac51 = job.c.codec === 'aac' && job.L.ff === '5.1(side)' && a0.layout === '5.1';
  const layEq = !layOk && job.L.ff === '5.1(side)' && a0.layout === '5.1' && (cont === 'mkv' && ['pcm', 'flac'].includes(job.c.codec) || aac51);
  row(rows, layOk || layEq ? 'ok' : 'bad', () => T('Kanal-Layout', 'Channel layout'), () => (layEq ? (aac51 ? T('6 Kanäle in Standard-Reihenfolge L R C LFE Ls Rs (AAC unterscheidet bei 5.1 nicht zwischen Seiten- und Hinter-Lautsprechern)', '6 channels in standard order L R C LFE Ls Rs (AAC does not distinguish side and rear speakers for 5.1)') : T('6 Kanäle in Standard-Reihenfolge L R C LFE Ls Rs (MKV speichert bei PCM keine Seiten/Hinten-Angabe)', '6 channels in standard order L R C LFE Ls Rs (MKV does not store side/rear info for PCM)')) : `${a0.layout} (${SOLL()} ${job.L.ff})`));
  if (['mkv', 'mp4', 'mov'].includes(cont)) {
    const vd = !inf.v || inf.v.def, ad = a0.def;
    row(rows, vd && ad ? 'ok' : 'bad', () => T('Standard-Spur-Markierung', 'Default track flag'), () => vd && ad ? T('Bild und Ton als Standard markiert', 'video and audio marked as default') : T('fehlt – manche Player wählen die Spur nicht automatisch', 'missing – some players will not select the track automatically'));
  }
  if (inf.a.length !== 1) row(rows, 'bad', () => T('Anzahl Tonspuren', 'Number of audio tracks'), () => `${inf.a.length} (${SOLL()} 1)`);
  if (job.kind === 'video' || c.out !== 'file') {
    const v = inf.v;
    if (!v) row(rows, 'bad', () => T('Videospur', 'Video track'), () => T('fehlt', 'missing'));
    else {
      const W = c.W, H = c.H, fps = job.kind === 'video' ? c.fps : 25;
      const vk = job.vk || { vc: 'h264', bits: 8, chroma: '420', short: 'H.264' }, expV = VCODECS[vk.vc].name, expPix = pixFmt(vk.bits, vk.chroma);
      row(rows, v.codec === expV && v.w === W && v.h === H ? 'ok' : 'bad', () => 'Video', () => `${v.codec === expV ? vk.short : v.codec} ${v.profile}, ${v.w}×${v.h} (${SOLL()} ${vk.short}, ${W}×${H})`);
      if (job.kind === 'video') row(rows, v.pix === expPix ? 'ok' : 'bad', () => T('Pixelformat', 'Pixel format'), () => `${v.pix} (${SOLL()} ${expPix})`);
      row(rows, Math.abs(v.fps - fps) < 0.01 ? 'ok' : 'bad', () => T('Bildrate', 'Frame rate'), () => `${nf(v.fps, 3)} fps (${SOLL()} ${nf(fps, 3)})`);
      row(rows, v.range === 'tv' ? 'ok' : 'bad', () => T('Farbbereich', 'Colour range'), () => `${v.range || T('unbekannt', 'unknown')} (${SOLL()} tv/limited, BT.709)`);
    }
  }
  prog(0.1);
  if (job.kind === 'video') await verifyVideo(job, rows, prog, say, tolL);
  else { await verifyAudio(job, rows, prog, say, tolL); if (c.out !== 'file') await verifyPic(job, rows, say); }
  return rows;
}


async function verifyVideo(job, rows, prog, say, tolL) {
  const c = job.c, SR = job.SR, C = job.C;
  say(() => T('Prüfe: decodiere Bild …', 'Checking: decoding picture …'));
  const r = await Engine.exec(['-hide_banner', '-copyts', '-i', job.out, '-map', '0:v:0', '-vf', 'scale=16:16,format=yuv420p,showinfo', '-f', 'null', '-']);
  const frames = [];
  for (const l of r.log.split('\n')) { const m = l.match(/n:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:([-\d.e]+).*?mean:\[(\d+)/); if (m) frames.push({ t: parseFloat(m[3]), y: +m[4] }); }
  prog(0.5);
  row(rows, frames.length === job.N ? 'ok' : 'bad', () => T('Anzahl Frames', 'Number of frames'), () => `${frames.length} (${SOLL()} ${job.N})`);
  if (!frames.length) return;
  const ys = frames.map(f => f.y), S = job.S || 0;
  if (S) {
    const sl = ys.slice(0, S), okS = sl.length === S && sl.every(y => y > 16 && y < 126);
    row(rows, okS ? 'ok' : 'bad', () => T(`Infotafel (erste ${S} Frames = 2 s)`, `Info card (first ${S} frames = 2 s)`), () => (okS ? T('vorhanden, kein Blitz darin', 'present, no flash in it') : T('fehlt oder fehlerhaft', 'missing or faulty')));
  }
  const black = ys.filter((y, i) => i >= S && y < 126), white = ys.filter(y => y >= 126);
  const okLvl = black.every(y => Math.abs(y - 16) <= 1) && white.every(y => (c.cnt ? y >= 225 : Math.abs(y - 235) <= 1));
  row(rows, okLvl ? 'ok' : 'bad', () => T('Helligkeit Schwarz / Weiß', 'Luma black / white'), () => `${Math.min(...black)}–${Math.max(...black)} / ${white.length ? Math.min(...white) + '–' + Math.max(...white) : '–'} (${SOLL()} 16 / 235)`);
  const flashStarts = [];
  for (let i = 0; i < ys.length; i++) if (ys[i] >= 126 && (i === 0 || ys[i - 1] < 126)) flashStarts.push(i);
  const expSet = new Set(); for (const e of job.ev) for (let k = 0; k < c.flen; k++) expSet.add(e + k);
  let wrong = 0; ys.forEach((y, i) => { if ((y >= 126) !== expSet.has(i)) wrong++; });
  const nF = flashStarts.length;
  row(rows, wrong === 0 && nF === job.ev.length ? 'ok' : 'bad', () => T('Blitz-Frames', 'Flash frames'), () => (wrong === 0
    ? T(`${nF} Blitze je ${c.flen} Frame${c.flen > 1 ? 's' : ''} an den Soll-Positionen`, `${nF} flashes of ${c.flen} frame${c.flen > 1 ? 's' : ''} each at the target positions`)
    : T(`${wrong} Frames falsch (Soll ${job.ev.length} Blitze)`, `${wrong} frames wrong (target ${job.ev.length} flashes)`)));
  let dtMax = 0; for (let i = 1; i < frames.length; i++) dtMax = Math.max(dtMax, Math.abs(frames[i].t - frames[i - 1].t - c.fd / c.fn));
  const tsTol = c.cont === 'mkv' ? 0.0011 : 0.0001;
  row(rows, dtMax <= tsTol ? 'ok' : 'bad', () => T('Konstante Bildrate (Zeitstempel)', 'Constant frame rate (timestamps)'), () => `${T('max. Abweichung', 'max. deviation')} ${nf(dtMax * 1000, 3)} ms`);
  say(() => T('Prüfe: decodiere Ton …', 'Checking: decoding audio …'));
  const x = await decodeAudio(job, true);
  prog(0.8);
  const n = Math.floor(x.length / C);
  { const tEnd = frames[0].t + job.N * c.fd / c.fn, aEnd = n / SR, aLen = aEnd - frames[0].t, vLen = job.N * c.fd / c.fn;
    row(rows, aEnd >= tEnd - 0.001 ? 'ok' : 'bad', () => T('Ton reicht bis zum Videoende', 'Audio lasts until end of video'), () => T(`${nf(aLen, 3)} s Ton (Video ${nf(vLen, 3)} s)`, `${nf(aLen, 3)} s audio (video ${nf(vLen, 3)} s)`)); }
  if (S && frames.length > S) {
    const a = Math.round(frames[0].t * SR), b = Math.round(frames[S].t * SR); let pk = 0;
    for (let i = Math.max(0, a); i < Math.min(n, b); i++) for (let ch = 0; ch < C; ch++) pk = Math.max(pk, Math.abs(x[i * C + ch]));
    const okQ = job.cd.lossless ? pk === 0 : dBv(pk) < -80;
    row(rows, okQ ? 'ok' : 'bad', () => T('Stille während der Infotafel', 'Silence during the info card'), () => (pk === 0 ? T('digitale Stille', 'digital silence') : `max. ${fdB(dBv(pk))}`));
  }
  const flRes = c.fl.on ? flVerify(job, x, n, C, Math.round(frames[0].t * SR), rows, job.sk, job.bLen) : 0;
  const W = Math.round(Math.min(c.intv * 0.45, 0.3) * SR);
  const deltas = [], peaks = [], freqs = []; let missing = 0;
  const timingCh = c.act.filter(ch => job.L.ch[ch] !== 'LFE');
  say(() => T('Prüfe: messe Versatz …', 'Checking: measuring offset …'));
  breathStart();
  for (let k = 0; k < flashStarts.length; k++) {
    const fi = flashStarts[k];
    if (k >= job.ev.length) break;
    await breath(); // one flash at a time, so the page keeps drawing
    const tFlash = frames[fi].t;   // absolute Zeit des Blitz-Frames im Container
    const sFlash = Math.round(tFlash * SR) + job.offS;
    for (const ch of timingCh) {
      const get = i => (i >= 0 && i < n ? x[i * C + ch] : 0);
      const on = onsetNear(get, sFlash, W, job.A, c.freq, SR, job.bLen, flRes);
      if (on === null) { missing++; continue; }
      deltas.push(on - sFlash);
      peaks.push(c.fl.on ? toneAmp(get, on, job.bLen, c.freq, SR) : peakIn(get, on, on + job.bLen));
      if (k < 3) freqs.push(estFreq(get, on + Math.round(job.bLen * 0.1), Math.round(job.bLen * 0.8), SR));
    }
  }
  if (missing) row(rows, 'bad', () => T('Ton zu jedem Blitz gefunden', 'Tone found for every flash'), () => T(`${missing} fehlen`, `${missing} missing`));
  if (deltas.length) {
    const dmin = Math.min(...deltas), dmax = Math.max(...deltas), nd = deltas.length;
    const tol = 2 + (c.cont === 'mkv' && (1000 * c.fd % c.fn !== 0) ? Math.ceil(0.0005 * SR) : 0);
    const st = Math.max(Math.abs(dmin), Math.abs(dmax)) <= tol ? 'ok' : 'bad';
    const msTxt = v => (v >= 0 ? '+' : '−') + nf(Math.abs(v) / SR * 1000, 3) + ' ms';
    row(rows, st, () => T(`Ton-Einsatz relativ zum Blitz${c.off ? ` (nach Abzug des Soll-Versatzes ${c.off} ms)` : ''}`, `Tone onset relative to flash${c.off ? ` (after subtracting the intended offset of ${c.off} ms)` : ''}`),
      () => (dmin === dmax ? T(`${dmin} Samples (${msTxt(dmin)}) bei allen ${nd} Messungen`, `${dmin} samples (${msTxt(dmin)}) in all ${nd} measurements`)
        : T(`${dmin} bis ${dmax} Samples (${msTxt(dmin)} bis ${msTxt(dmax)}), Toleranz ±${tol}`, `${dmin} to ${dmax} samples (${msTxt(dmin)} to ${msTxt(dmax)}), tolerance ±${tol}`)));
    const lv = peaks.map(p => dBv(p)), lmin = Math.min(...lv), lmax = Math.max(...lv);
    row(rows, Math.abs(lmin - c.lvl) <= tolL && Math.abs(lmax - c.lvl) <= tolL ? 'ok' : 'bad', () => T('Pegel (Spitze)', 'Level (peak)') + (c.fl.on ? T(' – per Sinus-Anpassung, ohne Hintergrund', ' – by sine fit, without background') : ''), () => `${fdB(lmin)} ${T('bis', 'to')} ${fdB(lmax)} (${SOLL()} ${nf(c.lvl, 1)} dBFS ±${nf(tolL, 1)})`);
    const fmin = Math.min(...freqs), fmax = Math.max(...freqs);
    row(rows, Math.abs(fmin - c.freq) / c.freq < 0.01 && Math.abs(fmax - c.freq) / c.freq < 0.01 ? 'ok' : 'bad', () => T('Tonfrequenz', 'Tone frequency'), () => `${nf(fmin, 1)}–${nf(fmax, 1)} Hz (${SOLL()} ${c.freq} Hz ±1 %)`);
  }
  if (c.act.some(ch => job.L.ch[ch] === 'LFE')) {
    const ch = c.act.find(i => job.L.ch[i] === 'LFE'), get = i => (i >= 0 && i < n ? x[i * C + ch] : 0);
    const pk = peakIn(get, 0, n);
    row(rows, Math.abs(dBv(pk) - c.lvl) <= Math.max(tolL, 0.5) ? 'ok' : 'bad', () => T('Pegel Subwoofer (Spitze)', 'Level subwoofer (peak)'), () => `${fdB(dBv(pk))} (${SOLL()} ${nf(c.lvl, 1)} dBFS)`);
  }
  // Bursts zählen (erster aktiver Kanal), keine zusätzlichen Töne
  { const ch = timingCh[0] ?? c.act[0], get = i => x[i * C + ch]; let cnt = 0, last = -1e12; const thr = Math.max(0.05 * job.A, 6 * flRes);
    for (let i = 0; i < n; i++) if (Math.abs(get(i)) > thr) { if (i - last > job.bLen + 200) cnt++; last = i; }
    row(rows, cnt === job.ev.length ? 'ok' : 'bad', () => T('Anzahl Töne in der Datei', 'Number of tones in the file'), () => `${cnt} (${SOLL()} ${job.ev.length})`); }
  silentCheck(rows, x, C, n, job.L, c.act, job.cd.lossless, c.codec);
  prog(1);
}
function silentCheck(rows, x, C, n, L, act, lossless, codec) {
  const quiet = [...L.ch.keys()].filter(ch => !act.includes(ch));
  if (!quiet.length) return;
  let worst = 0, wch = '';
  for (const ch of quiet) { let m = 0; for (let i = 0; i < n; i++) { const v = Math.abs(x[i * C + ch]); if (v > m) m = v; } if (m >= worst) { worst = m; wch = L.ch[ch]; } }
  const lim = lossless ? 0 : Math.pow(10, -80 / 20);
  const lab = () => `${T('Ungenutzte Kanäle still', 'Unused channels silent')} (${quiet.map(i => chName(L.ch[i])).join(', ')})`;
  if (codec === 'dts' && worst > lim && wch === 'LFE' && dBv(worst) < -36) {
    let other = 0; for (const ch of quiet) if (L.ch[ch] !== 'LFE') for (let i = 0; i < n; i++) other = Math.max(other, Math.abs(x[i * C + ch]));
    if (other <= lim) { row(rows, 'warn', lab, () => T(`Subwoofer (LFE): ${fdB(dBv(worst))} tieffrequentes Übersprechen durch den DTS-Encoder (bekannte Eigenheit, Sync nicht betroffen)`, `Subwoofer (LFE): ${fdB(dBv(worst))} low-frequency crosstalk from the DTS encoder (known quirk, sync not affected)`)); return; }
  }
  row(rows, worst <= lim ? 'ok' : 'bad', lab, () => (worst === 0 ? T('digitale Stille', 'digital silence')
    : `max. ${fdB(dBv(worst))}${wch ? T(' auf ', ' on ') + chName(wch) : ''} (${SOLL()} ${lossless ? T('exakt 0', 'exactly 0') : '< −80 dBFS'})`));
}

// audio generator (later): verifyAudio / verifyPic come from its own file
const verifyAudio = (...a) => AA.gen.verifyAudio(...a);
const verifyPic = (...a) => AA.gen.verifyPic(...a);

AA.gen = { breath, breathStart, VCODECS, VC_OFF_HINT, pixFmt, vEncArgs, $, T, nf, st, Engine, OK_BROWSERS, dBv, fdB, esc, MAX_RAW, LAYOUTS, CH_LONG, chName, kb, BITS, CODECS, CONTAINERS, SONY_HINT,
  fillSelect, chkBoxes, activeCh, num, renderMsgs, fft, estFreq, rng, gauss, biquad, runBiquad, BW4, burstSample, addBurst, advance,
  flCfg, flUI, FL_FADE, flChans, flName, flTag, flValidate, flChannel, flAdd, flVerify, parseInfo, M2TS24, PCM_ENC, EXPECT_CODEC,
  lastRep, lastStatus, setStatus, runJob, vv, renderReport, row, SOLL, onsetNear, toneAmp, peakIn, decodeAudio, verify, verifyVideo, silentCheck };
})(globalThis.AA = globalThis.AA || {});
