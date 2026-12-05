/* Video generator: test patterns and motion tests as video files, with an exact check of the result.
   Still patterns are computed here as exact Y'CbCr code values (4:4:4) and handed to ffmpeg as raw video;
   ffmpeg only subsamples the chroma and encodes. Motion tests move a window over a larger raw picture (crop),
   so every frame stays pixel-exact. The check decodes the file again and compares the code values of the
   patches with the target values (exact for lossless codecs, with a small tolerance for lossy ones). */
(function (AA) {
'use strict';
const G = AA.gen;
const { $, T, nf, st, Engine, OK_BROWSERS, esc, VCODECS, VC_OFF_HINT, pixFmt, vEncArgs, lastRep, lastStatus, setStatus, renderReport, row, SOLL } = G;

/* ------------------------------------------------------------------ tables */
const PATS = [
  { g: () => T('Standbilder', 'Still patterns'), items: [
    ['bars75', () => T('Farbbalken 75 % (EBU 100/0/75/0)', 'Colour bars 75 % (EBU 100/0/75/0)')],
    ['bars100', () => T('Farbbalken 100 %', 'Colour bars 100 %')],
    ['smpte', () => T('SMPTE-Farbbalken (nach RP 219, vereinfacht)', 'SMPTE colour bars (after RP 219, simplified)')],
    ['grey', () => T('Graustufen (11 Stufen, 0–100 %)', 'Grey steps (11 steps, 0–100 %)')],
    ['ramp', () => T('Verläufe (Grau, Rot, Grün, Blau)', 'Ramps (grey, red, green, blue)')],
    ['sharp', () => T('Auflösung und Schärfe (Linienmuster)', 'Resolution and sharpness (line patterns)')],
    ['grid', () => T('Konvergenzgitter', 'Convergence grid')],
    ['safe', () => T('Sicherheitsbereiche (Action 93 %, Title 90 %)', 'Safe areas (action 93 %, title 90 %)')],
    ['pluge', () => T('PLUGE (Schwarzwert einstellen)', 'PLUGE (set black level)')],
    ['clip', () => T('Weiß-Clipping (95–109 %)', 'White clipping (95–109 %)')]] },
  { g: () => T('Bewegung', 'Motion'), items: [
    ['bar', () => T('Bewegter Balken', 'Moving bar')],
    ['scroll', () => T('Lauftext (Ruckeln / Judder)', 'Scrolling text (judder)')],
    ['pendel', () => T('Pendel (Bewegungsunschärfe)', 'Pendulum (motion blur)')]] },
  { g: () => T('Local Dimming und Blooming (Mini-LED, OLED)', 'Local dimming and blooming (mini-LED, OLED)'), items: [
    ['win', () => T('Weißfenster auf Schwarz (Fenstergröße wählbar)', 'White window on black (selectable size)')],
    ['stars', () => T('Sternenhimmel (kleine helle Punkte)', 'Star field (small bright points)')],
    ['halo', () => T('Halo und Schattendetails (Kreis, Untertitel)', 'Halo and shadow detail (circle, subtitle)')],
    ['ansi', () => T('ANSI-Schachbrett (Kontrast im Bild)', 'ANSI checkerboard (in-picture contrast)')],
    ['bloommove', () => T('Bewegtes Weißquadrat auf Schwarz (Zonen folgen)', 'Moving white square on black (zones follow)')]] }
];
const MOTION = { bar: 1, scroll: 1, pendel: 1, bloommove: 1 };
const WINS = [1, 2, 5, 10, 25, 50, 100];
const RES = [['720x576', 'SD 720 × 576 (PAL)'], ['720x480', 'SD 720 × 480 (NTSC)'], ['1280x720', 'HD 1280 × 720'], ['1920x1080', 'Full HD 1920 × 1080'], ['3840x2160', () => T('UHD 3840 × 2160 (langsam)', 'UHD 3840 × 2160 (slow)')]];
const FPS = [['24000/1001', '23,976'], ['24/1', '24'], ['25/1', '25'], ['30000/1001', '29,97'], ['30/1', '30'], ['48/1', '48'], ['50/1', '50'], ['60000/1001', '59,94'], ['60/1', '60'], ['100/1', '100'], ['120000/1001', '119,88'], ['120/1', '120']];
const DYN = [['sdr', 'SDR'], ['pq', 'HDR10 (PQ)'], ['hlg', 'HLG']];
const CS = [['bt709', 'BT.709'], ['bt2020', 'BT.2020'], ['bt601', () => T('BT.601 (SD)', 'BT.601 (SD)')]];
const RNG = [['tv', () => T('Begrenzt (Limited, TV)', 'Limited (TV)')], ['pc', () => T('Voll (Full, PC)', 'Full (PC)')]];
const CHROMA = [['420', '4:2:0'], ['422', '4:2:2'], ['444', '4:4:4']];
const CONTS = [['mkv', 'MKV'], ['mp4', 'MP4'], ['mov', 'MOV (QuickTime)'], ['m2ts', 'M2TS']];
// mastering display (x264 syntax: G B R WP in 0.00002, L(max, min) in 0.0001 cd/m²)
const MD = {
  p3_1000:  { l: () => T('P3-D65, 1000 cd/m²', 'P3-D65, 1000 cd/m²'), x: 'G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,1)', p: [[0.265, 0.69], [0.15, 0.06], [0.68, 0.32]], max: 1000, min: 0.0001 },
  p3_4000:  { l: () => T('P3-D65, 4000 cd/m²', 'P3-D65, 4000 cd/m²'), x: 'G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(40000000,50)', p: [[0.265, 0.69], [0.15, 0.06], [0.68, 0.32]], max: 4000, min: 0.005 },
  bt2020_1000: { l: () => T('BT.2020, 1000 cd/m²', 'BT.2020, 1000 cd/m²'), x: 'G(8500,39850)B(6550,2300)R(35400,14600)WP(15635,16450)L(10000000,1)', p: [[0.17, 0.797], [0.131, 0.046], [0.708, 0.292]], max: 1000, min: 0.0001 }
};
const lab = x => (typeof x === 'function' ? x() : x);

/* ------------------------------------------------------------------ settings */
function gCfg() {
  const [W, H] = $('g_res').value.split('x').map(Number), [fn, fd] = $('g_fps').value.split('/').map(Number);
  return { pat: $('g_pat').value, W, H, fn, fd, fps: fn / fd, ilace: $('g_scan').value === 'i', dur: parseFloat($('g_dur').value),
    dyn: $('g_dyn').value, cs: $('g_cs').value, rng: $('g_rng').value, vc: $('g_vc').value, bits: Number($('g_bits').value), chroma: $('g_chroma').value,
    cont: $('g_cont').value, speed: Math.round(parseFloat($('g_speed').value)), win: Number($('g_win').value) || 10, per: parseFloat($('g_per').value), cnt: $('g_cnt').checked,
    md: $('g_md').value, cll: Math.round(parseFloat($('g_cll').value)), fall: Math.round(parseFloat($('g_fall').value)) };
}
function fill(id, items, keep = true) {
  const sel = $(id), old = sel.value;
  sel.innerHTML = items.map(([v, l, dis]) => `<option value="${esc(v)}"${dis ? ' disabled' : ''}>${esc(lab(l))}</option>`).join('');
  if (keep && items.some(([v, , dis]) => v === old && !dis)) sel.value = old;
}
function fillAll() {
  const sel = $('g_pat'), old = sel.value || 'bars75';
  sel.innerHTML = PATS.map(gr => `<optgroup label="${esc(gr.g())}">${gr.items.map(([v, l]) => `<option value="${v}">${esc(l())}</option>`).join('')}</optgroup>`).join('');
  sel.value = old;
  const first = !$('g_res').value;
  fill('g_res', RES); fill('g_fps', FPS); if (!$('g_win').value) { fill('g_win', WINS.map(v => [String(v), `${v} %`])); $('g_win').value = '10'; }
  if (first) { $('g_res').value = '1920x1080'; $('g_fps').value = '25/1'; } fill('g_dyn', DYN); fill('g_cs', CS); fill('g_rng', RNG); fill('g_cont', CONTS);
  fill('g_md', Object.entries(MD).map(([k, m]) => [k, m.l]));
  fill('g_scan', [['p', () => T('Vollbilder (progressiv)', 'Progressive')], ['i', () => T('Halbbilder (interlaced, oberes zuerst)', 'Interlaced (top field first)')]]);
  constrain();
}
// options that are not possible with the chosen codec / dynamic range are greyed out
function constrain() {
  const vc = $('g_vc').value || 'h264', dyn = $('g_dyn').value || 'sdr';
  fill('g_vc', ['h264', 'prores', 'ffv1', 'mpeg2'].map(k => [k, VCODECS[k].label]).concat(['hevc', 'vp9', 'av1'].map(k => [k, VCODECS[k].label, true])));
  if (!$('g_vc').value || $('g_vc').selectedOptions[0].disabled) $('g_vc').value = vc;
  const cd = VCODECS[$('g_vc').value];
  $('g_vc').title = VC_OFF_HINT();
  const hdr = dyn !== 'sdr';
  setOpts('g_bits', [['8', T('8 Bit', '8 bit')], ['10', T('10 Bit', '10 bit')]], v => cd.bits.includes(+v) && !(hdr && v === '8'), hdr ? '10' : null);
  setOpts('g_chroma', CHROMA, v => cd.chroma.includes(v));
  setOpts('g_cont', CONTS, v => cd.conts.includes(v));
  setOpts('g_cs', CS, v => !hdr || v === 'bt2020', hdr ? 'bt2020' : null);
  setOpts('g_rng', RNG, v => v === 'tv' || ['h264', 'ffv1'].includes($('g_vc').value));
}
function setOpts(id, items, ok, prefer) {
  const sel = $(id), old = sel.value;
  sel.innerHTML = items.map(([v, l]) => `<option value="${esc(v)}"${ok(v) ? '' : ' disabled'}>${esc(lab(l))}</option>`).join('');
  const allowed = items.map(i => i[0]).filter(ok);
  sel.value = allowed.includes(old) ? old : prefer && allowed.includes(prefer) ? prefer : allowed[0];
}

function gValidate(c) {
  const errs = [], warns = [], cd = VCODECS[c.vc];
  if (!(c.dur >= 1 && c.dur <= 600)) errs.push(T('Länge: 1 bis 600 s.', 'Length: 1 to 600 s.'));
  if (c.ilace) {
    const okRate = [25, 30000 / 1001, 30].some(f => Math.abs(f - c.fps) < 1e-6), okRes = c.H === 1080 || (c.H === 576 && c.fn === 25) || (c.H === 480 && c.fd === 1001);
    if (!okRate || !okRes) errs.push(T('Halbbilder gibt es nur als 1080i (25 / 29,97 / 30 Bilder = 50 / 59,94 / 60 Halbbilder), 576i mit 25 und 480i mit 29,97 Bildern pro Sekunde.', 'Interlaced is only available as 1080i (25 / 29.97 / 30 frames = 50 / 59.94 / 60 fields), 576i at 25 and 480i at 29.97 frames per second.'));
  }
  if (c.dyn === 'pq' && c.vc !== 'h264') errs.push(T('HDR10 braucht Metadaten (Mastering-Display, MaxCLL). Die lassen sich hier nur mit H.264 schreiben.', 'HDR10 needs metadata (mastering display, MaxCLL). Here it can only be written with H.264.'));
  if (c.dyn === 'pq') {
    if (!(c.cll >= 1 && c.cll <= 10000 && c.fall >= 1 && c.fall <= c.cll)) errs.push(T('MaxCLL 1 bis 10000 cd/m², MaxFALL 1 bis MaxCLL.', 'MaxCLL 1 to 10000 cd/m², MaxFALL 1 to MaxCLL.'));
    warns.push(T('HDR10 mit H.264 ist technisch korrekt (Metadaten als SEI, BT.2020/PQ-Kennung), aber viele Fernseher erwarten HDR10 nur mit H.265 oder VP9/AV1. Vorher am Gerät testen.', 'HDR10 with H.264 is technically correct (metadata as SEI, BT.2020/PQ tags), but many TVs only expect HDR10 with H.265 or VP9/AV1. Test on your device first.'));
  }
  if (MOTION[c.pat] && c.pat !== 'pendel' && !(c.speed >= 1 && c.speed <= 64)) errs.push(T('Geschwindigkeit: 1 bis 64 Pixel pro Bild.', 'Speed: 1 to 64 pixels per picture.'));
  if (c.pat === 'pendel' && !(c.per >= 0.5 && c.per <= 10)) errs.push(T('Schwingdauer: 0,5 bis 10 s.', 'Period: 0.5 to 10 s.'));
  if (c.H <= 576 && c.cs !== 'bt601' && c.dyn === 'sdr') warns.push(T('SD-Auflösung: üblich ist BT.601. Mit BT.709 rechnen manche Geräte die Farben falsch um.', 'SD resolution: BT.601 is usual. With BT.709 some devices convert the colours incorrectly.'));
  if (c.H > 576 && c.cs === 'bt601') warns.push(T('BT.601 ist für SD gedacht. HD-Geräte nehmen bei dieser Auflösung oft BT.709 an.', 'BT.601 is meant for SD. HD devices often assume BT.709 at this resolution.'));
  if (c.rng === 'pc' && ['pluge', 'clip', 'smpte'].includes(c.pat)) warns.push(T('Voller Wertebereich: Werte unter 0 % und über 100 % gibt es dort nicht. Die Felder unter Schwarz bzw. über Weiß werden auf 0 % bzw. 100 % begrenzt (siehe Sollwerte).', 'Full range: values below 0 % and above 100 % do not exist there. Patches below black or above white are limited to 0 % or 100 % (see target values).'));
  if (c.rng === 'pc') warns.push(T('Voller Wertebereich: Viele Fernseher und Player erwarten den begrenzten Bereich. Die Kennung steht in der Datei, wird aber nicht überall beachtet.', 'Full range: many TVs and players expect limited range. The flag is in the file but not respected everywhere.'));
  if (c.cont === 'm2ts' && c.vc === 'h264' && (c.bits === 10 || c.chroma !== '420')) warns.push(T('M2TS mit H.264 außer 8 Bit 4:2:0 ist kein Blu-ray-Format. Viele Player spielen das nicht.', 'M2TS with H.264 other than 8 bit 4:2:0 is not a Blu-ray format. Many players will not play it.'));
  if (c.vc === 'h264' && (c.chroma !== '420')) warns.push(T('H.264 mit 4:2:2 oder 4:4:4 (High 4:2:2 / High 4:4:4) spielen viele Fernseher und Player nicht ab.', 'H.264 with 4:2:2 or 4:4:4 (High 4:2:2 / High 4:4:4) is not played by many TVs and players.'));
  if (c.vc === 'h264' && c.bits === 10 && c.dyn === 'sdr') warns.push(T('H.264 mit 10 Bit (High 10) unterstützen viele Fernseher und Player nicht.', 'H.264 with 10 bit (High 10) is not supported by many TVs and players.'));
  const sec = c.dur * c.fps * c.W * c.H / (1920 * 1080 * (c.vc === 'prores' ? 12 : 40)) * (MOTION[c.pat] ? 2 : 1);
  if (sec > 90) warns.push(T(`Das Erzeugen dauert voraussichtlich einige Minuten (grob ${Math.max(2, Math.round(sec / 60))}–${Math.max(3, Math.round(sec / 30))} min). Seite währenddessen offen lassen.`, `Generating will probably take a few minutes (roughly ${Math.max(2, Math.round(sec / 60))}–${Math.max(3, Math.round(sec / 30))} min). Keep the page open meanwhile.`));
  return { errs, warns };
}

/* ------------------------------------------------------------------ colour maths */
const MAT = { bt709: [0.2126, 0.0722], bt2020: [0.2627, 0.0593], bt601: [0.299, 0.114] };
// code values for a R'G'B' signal (1 = 100 %); values outside the legal range are limited like a real signal chain
function coder(c) {
  const [Kr, Kb] = MAT[c.cs], Kg = 1 - Kr - Kb, s = c.bits === 10 ? 4 : 1, mx = c.bits === 10 ? 1023 : 255, half = c.bits === 10 ? 512 : 128;
  const lim = c.rng === 'tv', lo = lim ? s : 0, hi = lim ? mx - s : mx;   // limited: 0 and max are reserved (sync)
  const cl = v => Math.max(lo, Math.min(hi, Math.round(v)));
  const enc = (R, G, B) => {
    if (!lim) { R = Math.max(0, Math.min(1, R)); G = Math.max(0, Math.min(1, G)); B = Math.max(0, Math.min(1, B)); }
    const Y = Kr * R + Kg * G + Kb * B, Cb = (B - Y) / (2 * (1 - Kb)), Cr = (R - Y) / (2 * (1 - Kr));
    return lim ? [cl((219 * Y + 16) * s), cl((224 * Cb + 128) * s), cl((224 * Cr + 128) * s)] : [cl(Y * mx), cl(Cb * mx + half), cl(Cr * mx + half)];
  };
  // back to R'G'B' 0..1 (for the preview)
  const dec = (y, u, v) => {
    const Y = lim ? (y / s - 16) / 219 : y / mx, Cb = lim ? (u / s - 128) / 224 : (u - half) / mx, Cr = lim ? (v / s - 128) / 224 : (v - half) / mx;
    const R = Y + 2 * (1 - Kr) * Cr, B = Y + 2 * (1 - Kb) * Cb, Gc = (Y - Kr * R - Kb * B) / Kg;
    return [R, Gc, B];
  };
  return { enc, dec, lo, hi, mx, s };
}

/* ------------------------------------------------------------------ picture buffer (4:4:4 code values) */
function plane(c, w, h) {
  const n = w * h, A = c.bits === 10 ? Uint16Array : Uint8Array;
  return { w, h, Y: new A(n), U: new A(n), V: new A(n) };
}
function painter(c, P) {
  const K = coder(c);
  const put = (x, y, [a, b, d]) => { const i = y * P.w + x; P.Y[i] = a; P.U[i] = b; P.V[i] = d; };
  const rect = (x0, y0, x1, y1, rgb) => {
    const code = K.enc(...rgb); x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(P.w, Math.round(x1)); y1 = Math.min(P.h, Math.round(y1));
    for (let y = y0; y < y1; y++) { const r = y * P.w; P.Y.fill(code[0], r + x0, r + x1); P.U.fill(code[1], r + x0, r + x1); P.V.fill(code[2], r + x0, r + x1); }
    return code;
  };
  const fn = (x0, y0, x1, y1, f) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = f(x, y); if (v) put(x, y, K.enc(v[0], v[1], v[2])); } };
  const codeFn = (x0, y0, x1, y1, f) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = f(x, y); if (v) put(x, y, v); } };
  // text: drawn with the canvas (anti-aliased) and blended over the code values; never used for checked patches
  const text = (str, x, y, size, rgb, align = 'left') => {
    if (typeof document === 'undefined') return;
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), font = `${size}px VGMono, monospace`;
    g.font = font; const w = Math.ceil(g.measureText(str).width) + 4, h = Math.ceil(size * 1.3);
    cv.width = w; cv.height = h; g.font = font; g.fillStyle = '#fff'; g.textBaseline = 'top'; g.fillText(str, 2, Math.round(size * 0.12));
    const a = g.getImageData(0, 0, w, h).data, fg = K.enc(...rgb), xs = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x), ys = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const al = a[(j * w + i) * 4 + 3] / 255, X = xs + i, Yy = ys + j; if (!al || X < 0 || Yy < 0 || X >= P.w || Yy >= P.h) continue;
      const k = Yy * P.w + X; P.Y[k] = Math.round(P.Y[k] * (1 - al) + fg[0] * al); P.U[k] = Math.round(P.U[k] * (1 - al) + fg[1] * al); P.V[k] = Math.round(P.V[k] * (1 - al) + fg[2] * al);
    }
    return w;
  };
  return { K, rect, fn, codeFn, text, put };
}
const ev = v => v & ~1;   // even positions keep patch edges on chroma sample boundaries
const pct = v => `${Math.round(v * 1000) / 10} %`;

/* ------------------------------------------------------------------ patterns
   Each returns { P (raw picture, may be larger than the frame for motion), probes, motion } where
   probes = [{ x, y, rgb, name, strict }] in frame coordinates of frame 0, and motion describes the crop window. */
function barLevel(c) { return c.dyn === 'pq' ? 0.58 : 0.75; }   // BT.2111: 58 % (PQ) / 75 % (HLG) bars
// bright objects in the blooming tests: full white (SDR, HLG peak) or 1000 cd/m² with PQ (matches the usual MaxCLL)
const PQ1000 = (() => { const m1 = 0.1593017578125, m2 = 78.84375, c1 = 0.8359375, c2 = 18.8515625, c3 = 18.6875, y = Math.pow(1000 / 10000, m1); return Math.pow((c1 + c2 * y) / (1 + c3 * y), m2); })();
function hiLv(c) { return c.dyn === 'pq' ? PQ1000 : 1; }
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// horizontal motion over a strip [background W | object BW | background W]; the object enters at the left edge in frame 0
function slide(W, BW, yc, v, objRgb, bgRgb) {
  const m = { kind: 'bar', BW, W, v, ex: n => ({ x: W + BW - ((n * v + BW) % (W + BW)), y: 0 }), expr: { x: `${W + BW}-mod(n*${v}+${BW},${W + BW})`, y: '0' },
    obj: n => ({ x: ((n * v + BW) % (W + BW)) - BW + BW / 2, y: yc }), objRgb, bgRgb, r: BW / 2, bgAt: o => ({ x: (o.x + W / 2 + W) % W, y: yc }) };
  return m;
}
function makePattern(c) {
  const W = c.W, H = c.H, L = barLevel(c), hdr = c.dyn !== 'sdr', probes = [];
  const pr = (x, y, rgb, name, strict = true) => probes.push({ x: ev(Math.round(x)), y: ev(Math.round(y)), rgb, name, strict });
  const fs = Math.max(12, Math.round(H / 30));
  let P = plane(c, W, H), D = painter(c, P), motion = null;
  const grey = v => [v, v, v];
  const C7 = (a) => [['Gelb', 'Yellow', [a, a, 0]], ['Cyan', 'Cyan', [0, a, a]], ['Grün', 'Green', [0, a, 0]], ['Magenta', 'Magenta', [a, 0, a]], ['Rot', 'Red', [a, 0, 0]], ['Blau', 'Blue', [0, 0, a]]];
  const nm = (de, en) => () => T(de, en);
  switch (c.pat) {
    case 'bars75': case 'bars100': {
      const a = c.pat === 'bars100' ? 1 : (hdr ? L : 0.75), wv = c.pat === 'bars100' ? 1 : (hdr ? L : 1);
      const bars = [['Weiß', 'White', grey(wv)], ...C7(a), ['Schwarz', 'Black', grey(0)]];
      bars.forEach(([de, en, rgb], i) => { const x0 = ev(Math.round(i * W / 8)), x1 = ev(Math.round((i + 1) * W / 8)) || W; D.rect(x0, 0, i === 7 ? W : x1, H, rgb); pr((x0 + x1) / 2, H / 2, rgb, nm(de, en)); });
      break;
    }
    case 'smpte': {
      const a = hdr ? L : 0.75, d = ev(Math.round(W / 8)), cw = (W - 2 * d) / 7, h1 = ev(Math.round(H * 7 / 12)), h2 = ev(Math.round(H * 8 / 12)), h3 = ev(Math.round(H * 9 / 12));
      const xs = i => ev(Math.round(d + i * cw));
      D.rect(0, 0, d, h1, grey(0.4)); D.rect(W - d, 0, W, h1, grey(0.4)); pr(d / 2, h1 / 2, grey(0.4), nm('Grau 40 %', 'Grey 40 %'));
      [['Grau', 'Grey', grey(a)], ...C7(a)].forEach(([de, en, rgb], i) => { D.rect(xs(i), 0, xs(i + 1), h1, rgb); pr((xs(i) + xs(i + 1)) / 2, h1 / 2, rgb, nm(de + ' ' + pct(a), en + ' ' + pct(a))); });
      // row 2: 100 % cyan | 75 % white | 100 % blue; row 3: 100 % yellow | ramp | 100 % red
      D.rect(0, h1, d, h2, [0, 1, 1]); D.rect(d, h1, W - d, h2, grey(a)); D.rect(W - d, h1, W, h2, [0, 0, 1]);
      pr(d / 2, (h1 + h2) / 2, [0, 1, 1], nm('Cyan 100 %', 'Cyan 100 %')); pr(W - d / 2, (h1 + h2) / 2, [0, 0, 1], nm('Blau 100 %', 'Blue 100 %'));
      D.rect(0, h2, d, h3, [1, 1, 0]); D.rect(W - d, h2, W, h3, [1, 0, 0]);
      { const x0 = d, x1 = W - d; D.fn(x0, h2, x1, h3, (x) => grey((x - x0) / (x1 - x0 - 1))); }
      pr(d / 2, (h2 + h3) / 2, [1, 1, 0], nm('Gelb 100 %', 'Yellow 100 %')); pr(W - d / 2, (h2 + h3) / 2, [1, 0, 0], nm('Rot 100 %', 'Red 100 %'));
      // row 4: 15 % grey | black | white 100 % | black | PLUGE −2 / 0 / +2 / 0 / +4 % | black | 15 % grey
      D.rect(0, h3, d, H, grey(0.15)); D.rect(W - d, h3, W, H, grey(0.15)); D.rect(d, h3, W - d, H, grey(0));
      const wx0 = xs(1.5), wx1 = xs(3.5); D.rect(wx0, h3, wx1, H, grey(hdr ? L : 1)); pr((wx0 + wx1) / 2, (h3 + H) / 2, grey(hdr ? L : 1), nm('Weiß', 'White'));
      const p0 = xs(5); [-0.02, 0, 0.02, 0, 0.04].forEach((v, i) => { const x0 = ev(Math.round(p0 + i * cw / 3)), x1 = ev(Math.round(p0 + (i + 1) * cw / 3)); D.rect(x0, h3, x1, H, grey(v)); if (v) pr((x0 + x1) / 2, (h3 + H) / 2, grey(v), nm(`PLUGE ${v > 0 ? '+' : '−'}${Math.abs(v * 100)} %`, `PLUGE ${v > 0 ? '+' : '−'}${Math.abs(v * 100)} %`)); });
      pr(d + cw * 0.6, (h3 + H) / 2, grey(0), nm('Schwarz 0 %', 'Black 0 %'));
      break;
    }
    case 'grey': {
      for (let i = 0; i < 11; i++) { const x0 = ev(Math.round(i * W / 11)), x1 = i === 10 ? W : ev(Math.round((i + 1) * W / 11)), v = i / 10; D.rect(x0, 0, x1, H, grey(v)); pr((x0 + x1) / 2, H * 0.45, grey(v), nm(`Stufe ${i * 10} %`, `Step ${i * 10} %`));
        D.text(`${i * 10}%`, (x0 + x1) / 2, H * 0.8, fs, v > 0.5 ? grey(0) : grey(Math.max(0.5, L)), 'center'); }
      break;
    }
    case 'ramp': {
      D.rect(0, 0, W, H, grey(0));
      const b = ev(Math.max(32, Math.round(W / 40))), x0 = b, x1 = W - b, hh = ev(Math.round(H / 2)), rh = ev(Math.round((H - hh) / 3));
      // grey: one code value per step, from black to white code
      const k0 = D.K.enc(0, 0, 0), k1 = D.K.enc(1, 1, 1);
      D.rect(0, 0, b, hh, grey(0)); D.rect(W - b, 0, W, hh, grey(1));
      D.codeFn(x0, 0, x1, hh, (x) => [k0[0] + Math.round((k1[0] - k0[0]) * (x - x0) / (x1 - x0 - 1)), k0[1], k0[2]]);
      pr(b / 2, hh / 2, grey(0), nm('Verlauf: Schwarz-Feld', 'Ramp: black patch')); pr(W - b / 2, hh / 2, grey(1), nm('Verlauf: Weiß-Feld', 'Ramp: white patch'));
      [['Rot', 'Red', [1, 0, 0]], ['Grün', 'Green', [0, 1, 0]], ['Blau', 'Blue', [0, 0, 1]]].forEach(([de, en, m], j) => {
        const y0 = hh + j * rh, y1 = j === 2 ? H : y0 + rh;
        D.fn(0, y0, W, y1, (x) => { const v = x < b ? 0 : x >= W - b ? 1 : (x - x0) / (x1 - x0 - 1); return [m[0] * v, m[1] * v, m[2] * v]; });
        pr(W - b / 2, (y0 + y1) / 2, m, nm(`${de} 100 %`, `${en} 100 %`));
      });
      break;
    }
    case 'sharp': {
      const bg = 0.5, hi = hdr ? L : 1; D.rect(0, 0, W, H, grey(bg)); pr(W / 2, ev(Math.round(H * 0.06)), grey(bg), nm('Hintergrund 50 %', 'Background 50 %'));
      const per = [2, 4, 6, 8, 12, 16], zw = ev(Math.floor(W * 0.9 / per.length)), zx = ev(Math.round((W - zw * per.length) / 2));
      const top0 = ev(Math.round(H * 0.12)), top1 = ev(Math.round(H * 0.48)), bot0 = ev(Math.round(H * 0.56)), bot1 = ev(Math.round(H * 0.92));
      per.forEach((p, i) => {
        const x0 = zx + i * zw, x1 = x0 + zw - ev(Math.round(zw * 0.08));
        D.fn(x0, top0, x1, top1, (x) => ((x - x0) % p) < p / 2 ? grey(hi) : grey(0));
        D.fn(x0, bot0, x1, bot1, (x, y) => ((y - bot0) % p) < p / 2 ? grey(hi) : grey(0));
        D.text(`${p / 2}px`, (x0 + x1) / 2, top1 + fs * 0.3, fs, grey(0), 'center');
        if (p === 2) { pr(x0 + 4, (top0 + top1) / 2, grey(hi), nm('Linien 1 px senkrecht (hell)', 'Lines 1 px vertical (bright)'), false); pr(x0 + 5, (top0 + top1) / 2, grey(0), nm('Linien 1 px senkrecht (dunkel)', 'Lines 1 px vertical (dark)'), false);
          probes[probes.length - 1].x = x0 + 5; probes[probes.length - 1].odd = true; }
      });
      break;
    }
    case 'grid': {
      const lv = hdr ? L : 1; D.rect(0, 0, W, H, grey(0));
      const step = ev(Math.round(H / 9)), cx = ev(W / 2), cy = ev(H / 2), rad = H * 0.42;
      D.fn(0, 0, W, H, (x, y) => {
        const gx = ((x - cx) % step + step) % step, gy = ((y - cy) % step + step) % step;
        if (gx < 2 || gy < 2) return grey(lv);
        const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (Math.abs(r - rad) < 1.2) return grey(lv);
        if ((Math.abs(x - cx) < 2 || Math.abs(y - cy) < 2) && Math.max(Math.abs(x - cx), Math.abs(y - cy)) < step / 2) return grey(lv);
        return null;
      });
      pr(cx + step / 2, cy + step / 2, grey(0), nm('Hintergrund Schwarz', 'Background black')); pr(cx, cy + step * 2.5, grey(lv), nm('Gitterlinie (2 px)', 'Grid line (2 px)'), false);
      break;
    }
    case 'safe': {
      const lv = hdr ? L : 1; D.rect(0, 0, W, H, grey(0.05)); pr(W / 2, H * 0.3, grey(0.05), nm('Hintergrund 5 %', 'Background 5 %'));
      const box = (f, v) => { const w = ev(Math.round(W * f)), h = ev(Math.round(H * f)), x0 = ev((W - w) / 2), y0 = ev((H - h) / 2);
        D.rect(x0, y0, x0 + w, y0 + 2, grey(v)); D.rect(x0, y0 + h - 2, x0 + w, y0 + h, grey(v)); D.rect(x0, y0, x0 + 2, y0 + h, grey(v)); D.rect(x0 + w - 2, y0, x0 + w, y0 + h, grey(v)); return [x0, y0]; };
      const [ax, ay] = box(0.93, lv), [tx, ty] = box(0.9, lv * 0.6);
      { const w43 = ev(Math.round(H * 4 / 3)), x0 = ev((W - w43) / 2); if (w43 < W - 8) { D.rect(x0, 0, x0 + 2, H, grey(0.3)); D.rect(x0 + w43 - 2, 0, x0 + w43, H, grey(0.3)); D.text('4:3', x0 + 8, H * 0.14, fs, grey(0.4)); } }
      D.rect(ev(W / 2) - 1, ev(H / 2) - fs, ev(W / 2) + 1, ev(H / 2) + fs, grey(lv)); D.rect(ev(W / 2) - fs, ev(H / 2) - 1, ev(W / 2) + fs, ev(H / 2) + 1, grey(lv));
      D.text('ACTION SAFE 93%', ax + 8, ay + 6, fs, grey(lv)); D.text('TITLE SAFE 90%', tx + 8, ty + 8 + fs * 1.4, fs, grey(lv * 0.6));
      pr(ax + 1, H / 2 + fs * 3, grey(lv), nm('Rahmen Action Safe (2 px)', 'Action safe frame (2 px)'), false);
      break;
    }
    case 'pluge': {
      D.rect(0, 0, W, H, grey(0)); pr(W * 0.08, H * 0.5, grey(0), nm('Schwarz 0 %', 'Black 0 %'));
      const lv = [-0.04, -0.02, -0.01, 0.01, 0.02, 0.04], bw = ev(Math.round(W / 11)), x0 = ev(Math.round((W - bw * lv.length * 1.5 + bw * 0.5) / 2)), y0 = ev(Math.round(H * 0.25)), y1 = ev(Math.round(H * 0.75));
      lv.forEach((v, i) => { const x = ev(Math.round(x0 + i * bw * 1.5)); D.rect(x, y0, x + bw, y1, grey(v)); pr(x + bw / 2, (y0 + y1) / 2, grey(v), nm(`${v > 0 ? '+' : '−'}${Math.abs(v * 100)} %`, `${v > 0 ? '+' : '−'}${Math.abs(v * 100)} %`));
        D.text(`${v > 0 ? '+' : '-'}${Math.abs(v * 100)}%`, x + bw / 2, y1 + fs * 0.6, fs, grey(0.3), 'center'); });
      { const wv = hdr ? L : 1, s = ev(Math.round(H / 10)); D.rect(W - s * 2, s, W - s, s * 2, grey(wv)); pr(W - s * 1.5, s * 1.5, grey(wv), nm('Weiß-Referenz', 'White reference')); }
      break;
    }
    case 'clip': {
      D.rect(0, 0, W, H, grey(1)); pr(W * 0.04, H * 0.5, grey(1), nm('Hintergrund 100 %', 'Background 100 %'));
      const lv = [0.95, 0.97, 0.99, 1.01, 1.03, 1.05, 1.09], bw = ev(Math.round(W / 10)), x0 = ev(Math.round((W - bw * lv.length * 1.25 + bw * 0.25) / 2)), y0 = ev(Math.round(H * 0.25)), y1 = ev(Math.round(H * 0.75));
      lv.forEach((v, i) => { const x = ev(Math.round(x0 + i * bw * 1.25)); D.rect(x, y0, x + bw, y1, grey(v)); pr(x + bw / 2, (y0 + y1) / 2, grey(v), nm(`${Math.round(v * 100)} %`, `${Math.round(v * 100)} %`));
        D.text(`${Math.round(v * 100)}%`, x + bw / 2, y1 + fs * 0.6, fs, grey(0.5), 'center'); });
      break;
    }
    case 'bar': {
      // strip [background W | bar BW | background W]; the window shows the bar at x = mod(n·v + BW, W+BW) − BW,
      // so the bar starts at the left edge and is already fully visible in frame 0
      const BW = ev(Math.max(16, Math.round(W / 48))), lv = hdr ? L : 1, bgv = 0.1;
      P = plane(c, 2 * W + BW, H); D = painter(c, P); D.rect(0, 0, P.w, H, grey(bgv)); D.rect(W, 0, W + BW, H, grey(lv));
      motion = slide(W, BW, H / 2, c.speed, grey(lv), grey(bgv));
      break;
    }
    case 'bloommove': {
      // a bright square on black, moving like the bar: shows how the dimming zones follow (trails, zone jumps)
      const S = ev(Math.max(16, Math.round(H / 8))), lv = hiLv(c), y0 = ev(Math.round((H - S) / 2));
      P = plane(c, 2 * W + S, H); D = painter(c, P); D.rect(0, 0, P.w, H, grey(0)); D.rect(W, y0, W + S, y0 + S, grey(lv));
      motion = slide(W, S, y0 + S / 2, c.speed, grey(lv), grey(0));
      pr(W * 0.75, H * 0.12, grey(0), nm('Schwarz 0 %', 'Black 0 %'));
      break;
    }
    case 'win': {
      // window with the aspect ratio of the picture, covering win % of the area, on black (APL, ABL, blooming)
      const f = Math.min(1, Math.max(0.01, c.win / 100)), lv = hiLv(c), w = ev(Math.round(W * Math.sqrt(f))), h = ev(Math.round(H * Math.sqrt(f))), x0 = ev(Math.round((W - w) / 2)), y0 = ev(Math.round((H - h) / 2));
      D.rect(0, 0, W, H, grey(0)); D.rect(x0, y0, x0 + w, y0 + h, grey(lv));
      pr(W / 2, H / 2, grey(lv), nm(`Fenster ${c.win} %`, `Window ${c.win} %`));
      if (f < 1) pr(W * 0.03, H * 0.06, grey(0), nm('Schwarz 0 %', 'Black 0 %'));
      break;
    }
    case 'stars': {
      // star field: bright points of 2 to 16 px on black, spread evenly but at random (fixed seed: every file is the same)
      const lv = hiLv(c), rnd = mulberry(20261205), sizes = [2, 2, 2, 2, 4, 4, 4, 6, 8, 12], n = Math.round(W * H / 9000);
      const keep = [[W / 2, H / 2, 48], [W * 0.25, H * 0.5, 40]];   // the measuring spots stay free of other stars
      D.rect(0, 0, W, H, grey(0));
      for (let i = 0; i < n; i++) {
        const s = sizes[Math.floor(rnd() * sizes.length)], x = ev(Math.floor(rnd() * (W - s))), y = ev(Math.floor(rnd() * (H - s)));
        if (keep.some(([kx, ky, r]) => Math.abs(x - kx) < r && Math.abs(y - ky) < r)) continue;
        D.rect(x, y, x + s, y + s, grey(lv));
      }
      const s = 16, x = ev(W / 2) - s / 2, y = ev(H / 2) - s / 2; D.rect(x, y, x + s, y + s, grey(lv));
      pr(W / 2, H / 2, grey(lv), nm('Stern 16 px', 'Star 16 px')); pr(W * 0.25, H * 0.5, grey(0), nm('Schwarz zwischen den Sternen', 'Black between the stars'));
      break;
    }
    case 'halo': {
      // bright circle and subtitle on black; the same near-black patches right next to the circle and far away at the edge
      const lv = hiLv(c), rad = ev(Math.round(H / 12)), cx = ev(W / 2), cy = ev(Math.round(H * 0.42)), ps = ev(Math.round(H / 14)), gap = ev(Math.round(H / 24));
      D.rect(0, 0, W, H, grey(0));
      D.fn(cx - rad - 2, cy - rad - 2, cx + rad + 2, cy + rad + 2, (x, y) => (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= rad ? grey(lv) : null));
      pr(cx, cy, grey(lv), nm('Heller Kreis', 'Bright circle'));
      const lvls = [0.02, 0.05, 0.1], near = cx + rad + gap, far = ev(Math.round(W * 0.04)), ys = i => ev(Math.round(cy - ps * 1.5 - ps * 0.25 + i * ps * 1.25));
      lvls.forEach((v, i) => {
        D.rect(near, ys(i), near + ps, ys(i) + ps, grey(v)); D.rect(far, ys(i), far + ps, ys(i) + ps, grey(v));
        pr(near + ps / 2, ys(i) + ps / 2, grey(v), nm(`${v * 100} % neben dem Kreis`, `${v * 100} % next to the circle`));
        pr(far + ps / 2, ys(i) + ps / 2, grey(v), nm(`${v * 100} % am Rand`, `${v * 100} % at the edge`));
      });
      D.text(T('Untertitel: weißer Text auf Schwarz', 'Subtitle: white text on black'), W / 2, H * 0.8, ev(Math.round(H / 18)), grey(lv), 'center');
      pr(W * 0.5, H * 0.08, grey(0), nm('Schwarz 0 %', 'Black 0 %'));
      break;
    }
    case 'ansi': {
      // ANSI checkerboard: 4 × 4 fields, white top left; contrast = mean of the white fields / mean of the black fields
      const lv = hiLv(c);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const x0 = ev(Math.round(i * W / 4)), x1 = i === 3 ? W : ev(Math.round((i + 1) * W / 4)), y0 = ev(Math.round(j * H / 4)), y1 = j === 3 ? H : ev(Math.round((j + 1) * H / 4)), v = (i + j) % 2 ? 0 : lv;
        D.rect(x0, y0, x1, y1, grey(v));
        if (j === 1 && i < 2) pr((x0 + x1) / 2, (y0 + y1) / 2, grey(v), v ? nm('Weißes Feld', 'White field') : nm('Schwarzes Feld', 'Black field'));
      }
      break;
    }
    case 'scroll': {
      // periodic strip: text + a solid marker block, scrolled to the left by v pixels per picture
      const lv = hdr ? L : 1, txt = 'AUDIONALYST  0123456789  ', tfs = ev(Math.round(H / 6)), mk = ev(Math.max(16, Math.round(H / 20)));
      const meas = (() => { const g = document.createElement('canvas').getContext('2d'); g.font = `${tfs}px VGMono, monospace`; return g.measureText(txt).width; })();
      // marker squares every S pixels (S divides the period), so one is always in the picture for the check
      const nk = Math.max(1, Math.round((meas + mk * 2 + 8) / (W / 4))), per = Math.ceil((meas + mk * 2 + 8) / (2 * nk)) * 2 * nk, S = per / nk, my = ev(Math.round(H * 0.22));
      P = plane(c, W + per, H); D = painter(c, P); D.rect(0, 0, P.w, H, grey(0));
      for (let x = 0; x < P.w; x += S) D.rect(x, my, x + mk, my + mk, grey(lv));
      for (let x = 0; x < P.w; x += per) D.text(txt, x + mk * 2, Math.round(H / 2 - tfs * 0.65), tfs, grey(lv));
      for (let x = 0; x < P.w; x += 2 * mk) D.rect(x, ev(Math.round(H * 0.8)), x + mk, ev(Math.round(H * 0.8)) + mk / 2, grey(lv * 0.5));
      motion = { kind: 'scroll', per, v: c.speed, ex: n => ({ x: (n * c.speed) % per, y: 0 }), expr: { x: `mod(n*${c.speed},${per})`, y: '0' },
        obj: n => { let x = -((n * c.speed) % per) + mk / 2; while (x < mk / 2) x += S; return { x, y: my + mk / 2 }; }, objRgb: grey(lv), bgRgb: grey(0), r: mk / 2, bgAt: o => ({ x: o.x + S / 2 < W ? o.x + S / 2 : o.x - S / 2, y: o.y }) };
      break;
    }
    case 'pendel': {
      const lv = hdr ? L : 1, rad = ev(Math.round(H / 12)), A = ev(Math.round(W * 0.3)), F = Math.PI / 4, Ln = A / Math.sin(F), B = ev(Math.ceil(Ln * (1 - Math.cos(F)))) + 2;
      const yc = ev(Math.round(H * 0.62)), Np = c.per * c.fps * (c.ilace ? 2 : 1);
      P = plane(c, W + 2 * A, H + B); D = painter(c, P); D.rect(0, 0, P.w, P.h, grey(0.1));
      const cx = A + W / 2, cy = yc; D.fn(Math.floor(cx - rad - 2), Math.floor(cy - rad - 2), Math.ceil(cx + rad + 2), Math.ceil(cy + rad + 2), (x, y) => (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= rad ? grey(lv) : null));
      const ph = n => F * Math.sin(2 * Math.PI * n / Np);
      motion = { kind: 'pendel', ex: n => ({ x: Math.round(A - Ln * Math.sin(ph(n))), y: Math.round(Ln * (1 - Math.cos(ph(n)))) }),
        expr: { x: `${A}-${Ln.toPrecision(15)}*sin(${F.toPrecision(15)}*sin(2*PI*n/${Np.toPrecision(15)}))`, y: `${Ln.toPrecision(15)}*(1-cos(${F.toPrecision(15)}*sin(2*PI*n/${Np.toPrecision(15)})))` },
        obj: n => { const o = motion.ex(n); return { x: cx - o.x, y: cy - o.y }; }, objRgb: grey(lv), bgRgb: grey(0.1), r: rad, bgAt: o => ({ x: o.x > W / 2 ? o.x - W / 3 : o.x + W / 3, y: o.y }) };
      break;
    }
  }
  if (motion) { const o = motion.obj(0); pr(o.x, o.y, motion.objRgb, () => T('Bewegtes Objekt (Bild 0)', 'Moving object (frame 0)')); probes[probes.length - 1].mov = true; }
  return { P, probes, motion, K: D.K };
}

/* ------------------------------------------------------------------ frame counter region (excluded from the check) */
const cntBox = c => { const fs = Math.max(14, Math.round(c.H / 22)); return { fs, x0: 0, y0: c.H - fs * 3 - 8, x1: Math.round(fs * 11), y1: c.H }; };

/* ------------------------------------------------------------------ preview */
let pv = null, pvTimer = 0;
function gPreview(c) {
  clearTimeout(pvTimer);
  pvTimer = setTimeout(() => {
    try { pv = { c, ...makePattern(c) }; drawPreview(); } catch (e) { console.error(e); }
  }, 120);
}
let anim = 0;
function drawPreview() {
  cancelAnimationFrame(anim); anim = 0;
  if (!pv) return;
  const { c, P, motion, K } = pv, cv = $('g_canvas'), box = cv.parentNode, w = Math.max(200, box.clientWidth || 480), h = Math.round(w * c.H / c.W), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px';
  // the whole raw picture at preview scale (for motion tests it is larger than the frame; the animation moves a window over it)
  const sx = c.W / cv.width, sy = c.H / cv.height, hdr = c.dyn !== 'sdr', ow = Math.ceil(P.w / sx), oh = Math.ceil(P.h / sy);
  const off = motion ? document.createElement('canvas') : cv; off.width = motion ? ow : cv.width; off.height = motion ? oh : cv.height;
  const g0 = off.getContext('2d'), img = g0.createImageData(off.width, off.height), d = img.data, gain = hdr ? 1 / Math.max(0.58, barLevel(c)) * 0.75 : 1;
  for (let j = 0; j < off.height; j++) for (let i = 0; i < off.width; i++) {
    const X = Math.min(P.w - 1, Math.floor(i * sx)), Y = Math.min(P.h - 1, Math.floor(j * sy)), k = Y * P.w + X;
    const rgb = K.dec(P.Y[k], P.U[k], P.V[k]), q = (j * off.width + i) * 4;
    for (let m = 0; m < 3; m++) d[q + m] = Math.max(0, Math.min(255, Math.round(rgb[m] * gain * 255)));
    d[q + 3] = 255;
  }
  g0.putImageData(img, 0, 0);
  const g = cv.getContext('2d'), fpp = c.ilace ? 2 : 1, N = Math.max(1, Math.round(c.dur * c.fps)), fr = Math.max(1, Math.round(c.fps));
  const overlay = (f) => {
    if (!c.cnt) return;
    const b = cntBox(c), k = cv.width / c.W, p2 = v => String(v).padStart(2, '0'), s = Math.floor(f / fr);
    g.fillStyle = 'rgba(0,0,0,.85)'; g.fillRect(b.x0 * k, b.y0 * k, (b.x1 - b.x0) * k, (b.y1 - b.y0) * k); g.fillStyle = '#ddd'; g.font = `${b.fs * k}px VGMono, monospace`; g.textBaseline = 'top';
    g.fillText(`${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}:${p2(f % fr)}`, (b.x0 + b.fs * 0.5) * k, (b.y0 + 6) * k); g.fillText('Frame ' + f, (b.x0 + b.fs * 0.5) * k, (b.y0 + 6 + b.fs * 1.4) * k);
  };
  if (!motion) { overlay(0); }
  else {
    // play the motion in real time at the chosen frame rate (frame 0 only, if the system asks for reduced motion)
    g.imageSmoothingEnabled = false;
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now();
    const step = () => {
      const f = still ? 0 : Math.floor((performance.now() - t0) / 1000 * c.fps) % N, o = motion.ex(f * fpp);
      g.drawImage(off, o.x / sx, o.y / sy, cv.width, cv.height, 0, 0, cv.width, cv.height); overlay(f);
      if (!still && cv.offsetParent && pv && pv.c === c) anim = requestAnimationFrame(step);
    };
    step();
  }
  // table of target values
  const pfx = c.bits === 10 ? 10 : 8;
  const rows = pv.probes.filter(p => !inCnt(c, p)).map(p => { const k = K.enc(...p.rgb), sw = K.dec(...k).map(v => Math.max(0, Math.min(255, Math.round(v * 255))));
    return `<tr><td><span class="sw" style="background:rgb(${sw.join(',')})"></span>${esc(p.name())}</td><td>${p.rgb.every(v => v === p.rgb[0]) ? pct(p.rgb[0]) : p.rgb.map(v => Math.round(v * 100)).join(' / ')}</td><td class="n">${k[0]}</td><td class="n">${k[1]}</td><td class="n">${k[2]}</td><td>${p.strict ? '' : esc(T('Feinstruktur', 'fine detail'))}</td></tr>`; }).join('');
  $('g_tab').innerHTML = `<table><tr><th>${esc(T('Messfeld', 'Patch'))}</th><th>R'G'B'</th><th class="n">Y'</th><th class="n">Cb</th><th class="n">Cr</th><th></th></tr>${rows}</table>
    <div class="hint">${esc(T(`Sollwerte als ${pfx}-Bit-Codewerte (${c.rng === 'tv' ? 'begrenzter Bereich' : 'voller Bereich'}, Matrix ${c.cs.toUpperCase().replace('BT', 'BT.')}). Genau diese Werte prüft der Bericht im fertigen Video.${hdr ? ' Vorschau: HDR-Signal vereinfacht dargestellt.' : ''}`,
      `Target values as ${pfx}-bit code values (${c.rng === 'tv' ? 'limited range' : 'full range'}, matrix ${c.cs.toUpperCase().replace('BT', 'BT.')}). The report checks exactly these values in the finished video.${hdr ? ' Preview: HDR signal shown simplified.' : ''}`))}</div>`;
}
const inCnt = (c, p) => { if (!c.cnt) return false; const b = cntBox(c); return p.x >= b.x0 - 4 && p.x < b.x1 + 4 && p.y >= b.y0 - 4; };
function gSummary(c) {
  const N = Math.round(c.dur * c.fps), fpsTxt = nf(c.fps, Number.isInteger(c.fps) ? 0 : 3);
  const tr = { sdr: c.cs === 'bt2020' ? 'BT.2020' : c.cs === 'bt601' ? 'BT.601' : 'BT.709', pq: 'PQ (SMPTE ST 2084)', hlg: 'HLG (ARIB STD-B67)' }[c.dyn];
  $('g_sum').textContent = `${c.W}×${c.H}${c.ilace ? 'i' : 'p'} · ${fpsTxt} ${T('Bilder/s', 'fps')}${c.ilace ? T(` (${nf(c.fps * 2, Number.isInteger(c.fps) ? 0 : 2)} Halbbilder/s)`, ` (${nf(c.fps * 2, Number.isInteger(c.fps) ? 0 : 2)} fields/s)`) : ''} · ${N} ${T('Bilder', 'frames')} · ${VCODECS[c.vc].label.split(' (')[0]} ${c.bits} Bit ${c.chroma.split('').join(':')} · ${c.rng === 'tv' ? 'Limited' : 'Full'} · ${tr}`;
}

/* ------------------------------------------------------------------ build the ffmpeg job */
const TAGS = (c) => {
  const trc = c.dyn === 'pq' ? 'smpte2084' : c.dyn === 'hlg' ? 'arib-std-b67' : c.cs === 'bt2020' ? (c.bits === 10 ? 'bt2020-10' : 'bt709') : c.cs === 'bt601' ? 'smpte170m' : 'bt709';
  if (c.cs === 'bt2020') return { prim: 'bt2020', mat: 'bt2020nc', trc };
  if (c.cs === 'bt601') return c.H === 576 ? { prim: 'bt470bg', mat: 'bt470bg', trc } : { prim: 'smpte170m', mat: 'smpte170m', trc };
  return { prim: 'bt709', mat: 'bt709', trc };
};
function gBuild(c, pat) {
  const N = Math.round(c.dur * c.fps), tg = TAGS(c), rate = c.ilace ? `${2 * c.fn}/${c.fd}` : `${c.fn}/${c.fd}`, pix = pixFmt(c.bits, c.chroma);
  const inPix = c.bits === 10 ? 'yuv444p10le' : 'yuv444p', P = pat.P;
  const vf = [];
  if (pat.motion) vf.push(`crop=w=${c.W}:h=${c.H}:x='${pat.motion.expr.x}':y='${pat.motion.expr.y}'`);
  if (c.ilace) vf.push('tinterlace=mode=interleave_top');
  vf.push(`setparams=field_mode=${c.ilace ? 'tff' : 'prog'}:range=${c.rng}:color_primaries=${tg.prim}:color_trc=${tg.trc}:colorspace=${tg.mat}`);
  if (c.cnt) {
    const b = cntBox(c), drop = c.fd === 1001 && Math.round(c.fps) <= 60 && Math.round(c.fps) % 30 === 0;
    vf.push(`drawtext=fontfile=/f.ttf:timecode='00\\:00\\:00${drop ? '\\;' : '\\:'}00':rate=${c.fn}/${c.fd}:fontsize=${b.fs}:fontcolor=0xDDDDDD:box=1:boxcolor=black:boxborderw=6:x=${Math.round(b.fs * 0.5)}:y=${b.y0 + 6}`);
    vf.push(`drawtext=fontfile=/f.ttf:text='Frame %{frame_num}':fontsize=${b.fs}:fontcolor=0xDDDDDD:box=1:boxcolor=black:boxborderw=6:x=${Math.round(b.fs * 0.5)}:y=${b.y0 + 6 + Math.round(b.fs * 1.4)}`);
  }
  vf.push(`scale=in_range=${c.rng}:out_range=${c.rng}:interl=${c.ilace ? 1 : 0}`, `format=${pix}`);
  const hdr = c.dyn === 'pq' ? { md: MD[c.md].x, cll: `${c.cll},${c.fall}` } : null;
  const fpsTxt = (Math.round(c.fps * 1000) / 1000).toString().replace('.', '_');
  const name = `testvideo_${c.pat}_${c.H}${c.ilace ? 'i' : 'p'}${fpsTxt}_${c.vc}-${c.bits}bit-${c.chroma}_${c.cs}${c.dyn !== 'sdr' ? '-' + c.dyn : ''}_${c.rng === 'tv' ? 'limited' : 'full'}.${c.cont}`;
  const out = 'out.' + c.cont;
  const args = ['-hide_banner', '-y', '-stream_loop', '-1', '-f', 'rawvideo', '-pix_fmt', inPix, '-s', `${P.w}x${P.h}`, '-framerate', rate, '-i', 'pat.raw',
    '-vf', vf.join(','), '-frames:v', String(N), '-r', `${c.fn}/${c.fd}`,
    ...vEncArgs({ vc: c.vc, bits: c.bits, chroma: c.chroma, gop: Math.round(c.fps), ilace: c.ilace, q: 'pattern', hdr }),
    '-color_range', c.rng, '-colorspace', tg.mat, '-color_primaries', tg.prim, '-color_trc', tg.trc, '-an',
    ...(c.cont === 'm2ts' ? ['-f', 'mpegts', '-mpegts_m2ts_mode', '1'] : ['mp4', 'mov'].includes(c.cont) ? ['-movflags', '+faststart'] : []), out];
  return { c, N, tg, pix, name, out, args, pat };
}

/* ------------------------------------------------------------------ check */
function parseV(log) {
  for (const line of log.split('\n')) {
    const m = line.match(/Stream #\d+:\d+.*?: Video: (\w+)(?: \(([^)]*)\))?.*?, (yuv\w+|gray\w*|rgb\w+|gbr\w+)(?:\((.*?)\))?, (\d+)x(\d+)/);
    if (!m) continue;
    const r = { codec: m[1], profile: m[2] || '', pix: m[3], w: +m[5], h: +m[6], range: '', col: null, field: '' }, fps = line.match(/, ([\d.]+) fps/);
    r.fps = fps ? parseFloat(fps[1]) : NaN;
    for (const t of (m[4] || '').split(/,\s*/)) {
      if (t === 'tv' || t === 'pc') r.range = t;
      else if (/progressive|first/.test(t)) r.field = t;
      else if (t.includes('/')) { const [a, b, d] = t.split('/'); r.col = { mat: a, prim: b, trc: d }; }
      else if (t) r.col = { mat: t, prim: t, trc: t };
    }
    return r;
  }
  return null;
}
// H.264 SEI: mastering display colour volume (137) and content light level (144), read from the bitstream
function parseSei(u8) {
  const res = {};
  for (let i = 0; i + 4 < u8.length; i++) {
    if (!(u8[i] === 0 && u8[i + 1] === 0 && u8[i + 2] === 1)) continue;
    const nal = u8[i + 3] & 31; if (nal !== 6) continue;
    const raw = []; let z = 0;   // remove emulation prevention bytes
    for (let j = i + 4; j < u8.length; j++) { if (z >= 2 && u8[j] === 3) { z = 0; continue; } if (z >= 2 && u8[j] <= 1) break; raw.push(u8[j]); z = u8[j] === 0 ? z + 1 : 0; }
    let p = 0;
    while (p < raw.length - 2) {
      let type = 0, size = 0; while (raw[p] === 255) { type += 255; p++; } type += raw[p++]; while (raw[p] === 255) { size += 255; p++; } size += raw[p++];
      const b = raw.slice(p, p + size), u16 = k => (b[k] << 8) | b[k + 1], u32 = k => ((b[k] << 24) >>> 0) + (b[k + 1] << 16) + (b[k + 2] << 8) + b[k + 3];
      if (type === 137 && size >= 24) res.md = { g: [u16(0), u16(2)], b: [u16(4), u16(6)], r: [u16(8), u16(10)], wp: [u16(12), u16(14)], max: u32(16), min: u32(20) };
      if (type === 144 && size >= 4) res.cll = [u16(0), u16(2)];
      p += size; if (raw[p] === 0x80) break;
    }
  }
  return res;
}
async function readFrame(job, k) {
  const c = job.c, r = await Engine.exec(['-hide_banner', '-y', '-i', job.out, '-map', '0:v:0', '-vf', `select='eq(n,${k})'`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', job.readPix || job.pix, 'dec.raw']);
  if (r.ret !== 0) return null;
  const d = await Engine.read('dec.raw'); await Engine.rm('dec.raw');
  const b = c.bits === 10 ? 2 : 1, cw = c.chroma === '444' ? 1 : 2, ch = c.chroma === '420' ? 2 : 1, ys = c.W * c.H, cs = (c.W / cw) * (c.H / ch);
  const arr = b === 2 ? new Uint16Array(d.buffer, d.byteOffset, d.byteLength >> 1) : d;
  if (arr.length < ys + 2 * cs) return null;   // frame missing or smaller than expected: reported by the caller
  return { get: (x, y) => { const ci = Math.floor(y / ch) * (c.W / cw) + Math.floor(x / cw); return [arr[y * c.W + x], arr[ys + ci], arr[ys + cs + ci]]; }, getY: (x, y) => arr[y * c.W + x] };
}
/* Motion over (nearly) every picture: a dropped, repeated or swapped frame or field moves the object away from where it belongs.
   Bar / scroll: one picture row through the object is compared with the expected row from the pattern; the best horizontal shift must be 0.
   Pendulum: the centre of the bright ball (from a picture reduced to 1/4) must be where the swing puts it. Interlaced: every field on its own. */
async function motionCheck(job, rows, say, lossless) {
  const c = job.c, m = job.pat.motion, P = job.pat.P, W = c.W, H = c.H, fpp = c.ilace ? 2 : 1;
  const K = Math.max(1, Math.ceil(job.N / 600)), sel = `select='not(mod(n,${K}))'`;
  say(() => T('Prüfe: Bewegung in jedem Bild …', 'Checking: motion in every picture …'));
  const lab = () => T('Bewegung in jedem ', 'Motion in every ') + (c.ilace ? T('Halbbild', 'field') : T('Bild', 'frame')) + (K > 1 ? T(` (jedes ${K}. Bild)`, ` (every ${K}th frame)`) : '');
  const bad = [], b = c.bits === 10 ? 2 : 1; let cnt = 0;
  if (m.kind === 'bar' || m.kind === 'scroll') {
    const y = ev(Math.round(m.obj(0).y)), cw = c.chroma === '444' ? 1 : 2, chH = c.chroma === '420' ? 1 : 2;
    const fsz = (W * 2 + 2 * (W / cw) * chH) * b;
    const r = await Engine.exec(['-hide_banner', '-y', '-i', job.out, '-map', '0:v:0', '-vf', `${sel},crop=${W}:2:0:${y}`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', job.readPix || job.pix, 'mot.raw']);
    if (r.ret !== 0) { row(rows, 'bad', lab, () => T('Bildzeilen ließen sich nicht lesen', 'picture rows could not be read')); return; }
    const d = await Engine.read('mot.raw'); await Engine.rm('mot.raw');
    const A = b === 2 ? new Uint16Array(d.buffer, d.byteOffset, d.byteLength >> 1) : d, nOut = Math.floor(d.byteLength / fsz), R = 2 * m.v + 4;
    for (let i = 0; i < nOut; i++) {
      const k = i * K, base = i * (fsz / b);
      for (let f = 0; f < fpp; f++) {
        const n = k * fpp + f, yy = y + (c.ilace ? f : 0), row0 = base + (c.ilace ? f : 0) * W, o = m.ex(n), pr = (yy + o.y) * P.w + o.x;
        let best = Infinity, bs = 0, e0 = 0;
        for (let sh = -R; sh <= R; sh++) { let e = 0, q = 0; for (let x = 0; x < W; x++) { const j = o.x + x + sh; if (j < 0 || j >= P.w) continue; e += Math.abs(A[row0 + x] - P.Y[pr + x + sh]); q++; } e /= Math.max(1, q); if (sh === 0) e0 = e; if (e < best - 1e-9) { best = e; bs = sh; } }
        cnt++;
        if (bs !== 0 || (lossless && e0 > 0)) bad.push(`${c.ilace ? T('Halbbild', 'field') : T('Bild', 'frame')} ${n}: ${bs !== 0 ? T(`um ${-bs} px versetzt`, `off by ${-bs} px`) : T('Werte weichen ab', 'values differ')}`);
      }
    }
    if (nOut * K < job.N - K + 1) bad.push(T(`nur ${nOut} Bilder lesbar`, `only ${nOut} frames readable`));
  } else {
    // pendulum: region of the swing, reduced to 1/4 (area average keeps the centre of the ball)
    const o0 = m.obj(0), rad = m.r, ys = [...Array(fpp * job.N).keys()].map(n => m.obj(n).y);
    const y0 = Math.max(0, ev(Math.floor(Math.min(...ys) - rad - 8) & ~3)), y1 = Math.min(H, Math.ceil(Math.max(...ys) + rad + 8)), hh = (Math.ceil((y1 - y0) / 4) * 4);
    const rh = Math.min(hh, H - y0) & ~3, sw = W / 4, sh2 = rh / 4;
    const vf = c.ilace ? `${sel},crop=${W}:${rh}:0:${y0},separatefields,scale=${sw}:${sh2}:flags=area,format=gray` : `${sel},crop=${W}:${rh}:0:${y0},scale=${sw}:${sh2}:flags=area,format=gray`;
    const r = await Engine.exec(['-hide_banner', '-y', '-i', job.out, '-map', '0:v:0', '-vf', vf, '-fps_mode', 'passthrough', '-f', 'rawvideo', 'mot.raw']);
    if (r.ret !== 0) { row(rows, 'bad', lab, () => T('Bilder ließen sich nicht lesen', 'pictures could not be read')); return; }
    const d = await Engine.read('mot.raw'); await Engine.rm('mot.raw');
    const fsz = sw * sh2, nOut = Math.floor(d.length / fsz);
    for (let i = 0; i < nOut; i++) {
      const k = Math.floor(i / fpp) * K, f = i % fpp, n = k * fpp + f, a = i * fsz;
      const hist = new Uint32Array(256); for (let j = 0; j < fsz; j++) hist[d[a + j]]++;
      let acc = 0, bg = 0; for (let v2 = 0; v2 < 256; v2++) { acc += hist[v2]; if (acc >= fsz / 2) { bg = v2; break; } }
      let sx = 0, sy = 0, sw8 = 0; for (let yy = 0; yy < sh2; yy++) for (let x = 0; x < sw; x++) { const w8 = d[a + yy * sw + x] - bg - 2; if (w8 > 0) { sx += w8 * x; sy += w8 * yy; sw8 += w8; } }
      cnt++;
      const e = m.obj(n); if (!sw8) { bad.push(`${n}: ${T('Kugel fehlt', 'ball missing')}`); continue; }
      const mx = (sx / sw8 + 0.5) * 4 - 0.5, my = y0 + (sy / sw8 + 0.5) * 4 - 0.5, dx = mx - e.x, dy = my - e.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 4) bad.push(`${c.ilace ? T('Halbbild', 'field') : T('Bild', 'frame')} ${n}: ${T('Kugel bei', 'ball at')} x ${Math.round(mx)}, y ${Math.round(my)} ${T('statt', 'instead of')} x ${Math.round(e.x)}, y ${Math.round(e.y)}`);
    }
    if (nOut < fpp * Math.ceil(job.N / K)) bad.push(T(`nur ${nOut} Bilder lesbar`, `only ${nOut} pictures readable`));
  }
  row(rows, bad.length ? 'bad' : 'ok', lab, () => (bad.length ? T(`${bad.length} von ${cnt} falsch – `, `${bad.length} of ${cnt} wrong – `) + bad.slice(0, 3).join('; ') + (bad.length > 3 ? ' …' : '')
    : T(`${cnt} ${c.ilace ? 'Halbbilder' : 'Bilder'} geprüft, Objekt überall an der Soll-Position`, `${cnt} ${c.ilace ? 'fields' : 'frames'} checked, object at the target position in all of them`)));
}
async function gVerify(job, say, prog) {
  const c = job.c, rows = [], cd = VCODECS[c.vc], K = job.pat.K;
  say(() => T('Prüfe: Streams …', 'Checking: streams …'));
  const v = parseV((await Engine.exec(['-hide_banner', '-i', job.out])).log);
  if (!v) { row(rows, 'bad', () => T('Videospur', 'Video track'), () => T('fehlt', 'missing')); return rows; }
  const prof = v.profile ? ` (${v.profile})` : '';
  row(rows, v.codec === cd.name ? 'ok' : 'bad', () => 'Codec', () => `${v.codec}${prof} (${SOLL()} ${cd.name})`);
  row(rows, v.w === c.W && v.h === c.H ? 'ok' : 'bad', () => T('Auflösung', 'Resolution'), () => `${v.w}×${v.h} (${SOLL()} ${c.W}×${c.H})`);
  row(rows, Math.abs(v.fps - c.fps) < 0.01 ? 'ok' : 'bad', () => T('Bildrate', 'Frame rate'), () => `${nf(v.fps, 3)} (${SOLL()} ${nf(c.fps, 3)})`);
  // equivalent decoder formats: full-range H.264/MPEG-2 is reported as yuvj…; ProRes 4444 always decodes to 12 bit
  // (the 10-bit values are kept exactly, readFrame converts back). The code values are read in the matching format.
  const pixEq = v.pix === job.pix || (c.rng === 'pc' && v.pix === job.pix.replace(/^yuv/, 'yuvj')) || (c.vc === 'prores' && c.chroma === '444' && v.pix === 'yuv444p12le');
  job.readPix = /^yuvj/.test(v.pix) ? v.pix : job.pix;
  row(rows, pixEq ? 'ok' : 'bad', () => T('Pixelformat (Bittiefe, Farbunterabtastung)', 'Pixel format (bit depth, chroma subsampling)'), () => `${v.pix} (${SOLL()} ${job.pix})`);
  row(rows, v.range === c.rng ? 'ok' : 'bad', () => T('Wertebereich', 'Range'), () => `${v.range || T('nicht gekennzeichnet', 'not flagged')} (${SOLL()} ${c.rng === 'tv' ? 'tv / limited' : 'pc / full'})`);
  const tg = job.tg, col = v.col || {}, colOk = col.mat === tg.mat && col.prim === tg.prim && col.trc === tg.trc;
  row(rows, colOk ? 'ok' : 'bad', () => T('Farbkennung (Matrix / Primärfarben / Übertragung)', 'Colour tags (matrix / primaries / transfer)'), () => `${col.mat || '–'} / ${col.prim || '–'} / ${col.trc || '–'} (${SOLL()} ${tg.mat} / ${tg.prim} / ${tg.trc})`);
  const fOk = c.ilace ? /^top first$/.test(v.field) : (v.field === 'progressive' || v.field === '');
  row(rows, fOk ? 'ok' : 'bad', () => T('Abtastung', 'Scan type'), () => `${v.field || T('nicht gekennzeichnet', 'not flagged')} (${SOLL()} ${c.ilace ? T('Halbbilder, oberes zuerst (top first)', 'interlaced, top field first') : 'progressive'})`);
  prog(0.15);
  // frames, time stamps, interlace flag of every frame
  say(() => T('Prüfe: decodiere alle Bilder …', 'Checking: decoding all frames …'));
  const r = await Engine.exec(['-hide_banner', '-copyts', '-i', job.out, '-map', '0:v:0', '-vf', 'scale=16:16,showinfo', '-f', 'null', '-']);
  const fr = []; for (const l of r.log.split('\n')) { const m = l.match(/n:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:([-\d.e]+).*?\bi:(\w)/); if (m) fr.push({ t: parseFloat(m[3]), i: m[4] }); }
  row(rows, fr.length === job.N ? 'ok' : 'bad', () => T('Anzahl Bilder (alle decodierbar)', 'Number of frames (all decodable)'), () => `${fr.length} (${SOLL()} ${job.N})`);
  if (fr.length > 1) {
    let dt = 0; for (let i = 1; i < fr.length; i++) dt = Math.max(dt, Math.abs(fr[i].t - fr[i - 1].t - c.fd / c.fn));
    const tol = c.cont === 'mkv' ? 0.0011 : 0.0001;
    row(rows, dt <= tol ? 'ok' : 'bad', () => T('Konstante Bildrate (Zeitstempel)', 'Constant frame rate (timestamps)'), () => `${T('max. Abweichung', 'max. deviation')} ${nf(dt * 1000, 3)} ms`);
  }
  if (c.ilace && fr.length) { const bad = fr.filter(f => f.i !== 'T').length;
    row(rows, bad === 0 ? 'ok' : 'bad', () => T('Halbbild-Kennung in jedem Bild', 'Field flag in every frame'), () => (bad ? T(`${bad} Bilder ohne „oberes Halbbild zuerst“`, `${bad} frames without "top field first"`) : T('alle Bilder: interlaced, oberes zuerst', 'all frames: interlaced, top field first'))); }
  prog(0.45);
  // HDR10 metadata in the bitstream
  if (c.dyn === 'pq') {
    say(() => T('Prüfe: HDR-Metadaten …', 'Checking: HDR metadata …'));
    const x = await Engine.exec(['-hide_banner', '-y', '-i', job.out, '-map', '0:v:0', '-c', 'copy', '-frames:v', '1', '-f', 'h264', 'sei.h264']);
    let s = {}; if (x.ret === 0) { s = parseSei(await Engine.read('sei.h264')); await Engine.rm('sei.h264'); }
    const md = MD[c.md], q = v2 => Math.round(v2 / 0.00002), exp = { g: md.p[0].map(q), b: md.p[1].map(q), r: md.p[2].map(q), wp: [15635, 16450], max: Math.round(md.max * 10000), min: Math.round(md.min * 10000) };
    const mdOk = s.md && ['g', 'b', 'r', 'wp'].every(k => s.md[k][0] === exp[k][0] && s.md[k][1] === exp[k][1]) && s.md.max === exp.max && s.md.min === exp.min;
    row(rows, mdOk ? 'ok' : 'bad', () => T('HDR10: Mastering-Display (SEI)', 'HDR10: mastering display (SEI)'), () => (s.md ? `R ${(s.md.r[0] * 0.00002).toFixed(3)},${(s.md.r[1] * 0.00002).toFixed(3)} · G ${(s.md.g[0] * 0.00002).toFixed(3)},${(s.md.g[1] * 0.00002).toFixed(3)} · B ${(s.md.b[0] * 0.00002).toFixed(3)},${(s.md.b[1] * 0.00002).toFixed(3)} · WP ${(s.md.wp[0] * 0.00002).toFixed(4)},${(s.md.wp[1] * 0.00002).toFixed(4)} · ${s.md.max / 10000}/${s.md.min / 10000} cd/m² (${SOLL()} ${md.l()})` : T('fehlt', 'missing')));
    const cllOk = s.cll && s.cll[0] === c.cll && s.cll[1] === c.fall;
    row(rows, cllOk ? 'ok' : 'bad', () => T('HDR10: MaxCLL / MaxFALL (SEI)', 'HDR10: MaxCLL / MaxFALL (SEI)'), () => (s.cll ? `${s.cll[0]} / ${s.cll[1]} cd/m² (${SOLL()} ${c.cll} / ${c.fall})` : T('fehlt', 'missing')));
  }
  // code values of the patches: first and last frame (still) or first and a later frame (motion)
  const lossless = cd.lossless, tol = lossless ? 0 : c.vc === 'mpeg2' ? 2 : c.bits === 10 ? 3 : 1;
  const probes = job.pat.probes.filter(p => !inCnt(c, p) && (p.strict || lossless) && !p.mov);
  const kLast = Math.max(0, job.N - 1), fmtOk = v.w === c.W && v.h === c.H && pixEq;
  if (!fmtOk) row(rows, 'bad', () => T('Codewerte und Bewegung', 'Code values and motion'), () => T('nicht prüfbar, weil Auflösung oder Pixelformat nicht stimmen (siehe oben)', 'cannot be checked because resolution or pixel format are wrong (see above)'));
  for (const [k, lab0] of fmtOk ? [[0, () => T('erstes Bild', 'first frame')], [kLast, () => T('letztes Bild', 'last frame')]] : []) {
    if (k === kLast && kLast === 0) break;
    say(() => T(`Prüfe: Codewerte (${lab0()}) …`, `Checking: code values (${lab0()}) …`));
    const F = await readFrame(job, k);
    if (!F) { row(rows, 'bad', () => T(`Codewerte der Messfelder (${lab0()})`, `Code values of the patches (${lab0()})`), () => T(`Bild ${k} fehlt oder lässt sich nicht decodieren`, `frame ${k} is missing or cannot be decoded`)); continue; }
    let worst = 0, wname = '', cnt = 0;
    for (const p of probes) {
      const exp = K.enc(...p.rgb), got = F.get(p.x, p.y), dev = Math.max(...got.map((g, i) => Math.abs(g - exp[i])));
      cnt++; if (dev > worst) { worst = dev; wname = `${p.name()}: Y'CbCr ${got.join('/')} ${T('statt', 'instead of')} ${exp.join('/')}`; }
    }
    if (job.pat.motion) {
      const m = job.pat.motion, fld = c.ilace ? [2 * k, 2 * k + 1] : [k];
      fld.forEach((n, fi) => { const o = m.obj(n);
        [[o, m.objRgb, () => T('Bewegtes Objekt', 'Moving object')], [m.bgAt(o), m.bgRgb, () => T('Hintergrund neben dem Objekt', 'Background next to the object')]].forEach(([q, rgb, nmq]) => {
          const x = ev(Math.round(q.x)), y = Math.round(q.y) - (Math.round(q.y) % 2) + (c.ilace ? fi : 0);
          if (x < 0 || x >= c.W || y < 0 || y >= c.H || inCnt(c, { x, y })) return;
          const exp = K.enc(...rgb), got = F.getY(x, y), dev = Math.abs(got - exp[0]); cnt++;
          if (dev > worst) { worst = dev; wname = `${nmq()} (${c.ilace ? T('Halbbild ', 'field ') + n : T('Bild ', 'frame ') + n}) @${x},${y}: Y' ${got} ${T('statt', 'instead of')} ${exp[0]}`; } }); });
    }
    row(rows, worst <= tol ? 'ok' : 'bad', () => T(`Codewerte der Messfelder (${lab0()})`, `Code values of the patches (${lab0()})`),
      () => (worst === 0 ? T(`${cnt} Messpunkt${cnt === 1 ? '' : 'e'} exakt (Y', Cb, Cr)`, `${cnt} measuring point${cnt === 1 ? '' : 's'} exact (Y', Cb, Cr)`)
        : T(`${cnt} Messpunkt${cnt === 1 ? '' : 'e'}, max. Abweichung ${worst} Codewert${worst > 1 ? 'e' : ''} (${T('Toleranz', 'tolerance')} ±${tol}) – ${wname}`, `${cnt} measuring point${cnt === 1 ? '' : 's'}, max. deviation ${worst} code value${worst > 1 ? 's' : ''} (tolerance ±${tol}) – ${wname}`)));
    prog(k === 0 ? 0.7 : 0.95);
  }
  if (fmtOk && job.pat.motion) await motionCheck(job, rows, say, lossless);
  if (!lossless && job.pat.probes.some(p => !p.strict)) row(rows, 'warn', () => T('Feinstrukturen (1-px-Linien)', 'Fine detail (1 px lines)'), () => T('werden nur bei verlustfreiem Codec (FFV1) bitgenau geprüft; verlustbehaftete Codecs glätten sie absichtlich', 'are only checked bit-exactly with a lossless codec (FFV1); lossy codecs smooth them on purpose'));
  return rows;
}

/* ------------------------------------------------------------------ run */
async function go() {
  if (st.busy) return;
  const c = gCfg(); if (gValidate(c).errs.length) return;
  st.busy = true; gRefresh();
  const prog = $('g_prog'), t0 = performance.now();
  if (lastRep.g && lastRep.g.url) URL.revokeObjectURL(lastRep.g.url);
  lastRep.g = null; renderReport('g'); prog.style.width = '0';
  let stage = () => T('Vorbereitung', 'Preparation'), job = null;
  try {
    setStatus('g', () => T('Berechne Testbild …', 'Computing test pattern …'));
    await new Promise(r => setTimeout(r, 20));
    const pat = makePattern(c); job = gBuild(c, pat);
    setStatus('g', () => T('Starte Encoder …', 'Starting encoder …'));
    await Engine.init(); st.fontWritten = false;
    if (c.cnt) await Engine.write('/f.ttf', await AA.assetBytes('dejavu-sans-mono.ttf'));
    const raw = new Uint8Array(pat.P.Y.byteLength * 3); raw.set(new Uint8Array(pat.P.Y.buffer), 0); raw.set(new Uint8Array(pat.P.U.buffer), pat.P.Y.byteLength); raw.set(new Uint8Array(pat.P.V.buffer), 2 * pat.P.Y.byteLength);
    await Engine.write('pat.raw', raw);
    stage = () => T('Video kodieren', 'Encoding video');
    setStatus('g', () => T('Video kodieren …', 'Encoding video …'));
    Engine.setProgress(p => { prog.style.width = (70 * Math.max(0, Math.min(1, p))).toFixed(1) + '%'; });
    const r = await Engine.exec(job.args);
    Engine.setProgress(null);
    if (r.ret !== 0) throw new Error(`${T('Kodieren fehlgeschlagen', 'Encoding failed')} (FFmpeg ${r.ret}).\n` + r.log.split('\n').filter(l => /rror|nvalid|not supported|Unsupported|unsupported|failed/i.test(l) && !/matched as|Reading option/.test(l)).slice(-6).join('\n'));
    await Engine.rm('pat.raw');
    const data = await Engine.read(job.out);
    stage = () => T('Prüfung', 'Check');
    const rows = await gVerify(job, fn => setStatus('g', fn), f => { prog.style.width = (70 + 30 * f).toFixed(1) + '%'; });
    await Engine.rm(job.out);
    prog.style.width = '100%';
    const bad = rows.filter(x => x.st === 'bad').length, warn = rows.filter(x => x.st === 'warn').length, secs = (performance.now() - t0) / 1000;
    setStatus('g', () => T(`Fertig in ${nf(secs, 1)} s.`, `Done in ${nf(secs, 1)} s.`));
    const blob = new Blob([data]);
    lastRep.g = { job: { name: job.name }, rows, size: data.length, bad, warn, url: URL.createObjectURL(blob), blob };
  } catch (e) {
    console.error(e);
    setStatus('g', null);
    const raw = String(e.message || e), oom = /memory|Out of memory|RangeError|allocation|OOM/i.test(raw);
    const msg = oom ? raw + '\n\n' + T('Vermutlich reicht der Speicher des Browsers nicht. Kleinere Auflösung oder kürzere Länge wählen. ', 'Probably the browser ran out of memory. Choose a smaller resolution or a shorter length. ') + OK_BROWSERS() : raw;
    const s0 = stage; lastRep.g = { err: () => T('Schritt: ', 'Step: ') + s0() + '\n' + msg };
    try { await Engine.rm('pat.raw', 'dec.raw', job ? job.out : 'x'); } catch (_) {}
  } finally { Engine.setProgress(null); Engine.close(); st.busy = false; renderReport('g'); gRefresh(); }
}

/* ------------------------------------------------------------------ wiring */
function gRefresh() {
  const c = gCfg(), { errs, warns } = gValidate(c);
  document.querySelectorAll('[data-gm]').forEach(el => { const k = el.dataset.gm; el.hidden = k === 'speed' ? !(MOTION[c.pat] && c.pat !== 'pendel') : k === 'win' ? c.pat !== 'win' : k === 'period' ? c.pat !== 'pendel' : k === 'hdr10' ? c.dyn !== 'pq' : false; });
  renderMsgs(errs, warns);
  $('g_go').disabled = !st.engineReady || st.busy || errs.length > 0;
  gSummary(c);
  gPreview(c);
}
function renderMsgs(errs, warns) { G.renderMsgs($('g_msgs'), errs, warns); }
let sysMsg = () => T('Lade Encoder …', 'Loading encoder …');
function engineState() {
  $('g_sys').innerHTML = sysMsg ? sysMsg() : esc(T('Encoder: ', 'Encoder: ')) + '<b>ffmpeg ' + esc(st.version || '') + '</b>' + esc(T(' (lokal, WebAssembly)', ' (local, WebAssembly)'));
}
async function loadFont() {
  try { const f = new FontFace('VGMono', await AA.assetBytes('dejavu-sans-mono.ttf')); await f.load(); document.fonts.add(f); } catch (e) { /* falls back to monospace */ }
}
function init() {
  $('fg').addEventListener('submit', e => e.preventDefault());
  fillAll();
  $('fg').addEventListener('change', e => { if (['g_vc', 'g_dyn'].includes(e.target.id)) constrain(); gRefresh(); });
  $('fg').addEventListener('input', e => { if (e.target.tagName === 'INPUT') gRefresh(); });
  $('g_go').addEventListener('click', go);
  new ResizeObserver(() => drawPreview()).observe($('g_center'));
  engineState(); renderReport('g');
  loadFont().then(gRefresh);
  gRefresh();
  (async () => {
    try {
      if (typeof WebAssembly === 'undefined' || typeof DecompressionStream === 'undefined' || typeof Worker === 'undefined') throw new Error('old');
      while (st.checking) await new Promise(r => setTimeout(r, 200));
      if (!st.engineReady) { st.checking = true; try { await Engine.init(); st.version = Engine.version; st.engineReady = true; } finally { st.checking = false; if (!st.busy) Engine.close(); } }
      sysMsg = null;
    } catch (e) {
      const m = String(e.message || e);
      sysMsg = () => `<span class="bad">● ${esc((m === 'old' ? T('Dieser Browser ist zu alt (WebAssembly, Worker oder DecompressionStream fehlt). ', 'This browser is too old (WebAssembly, Worker or DecompressionStream missing). ')
        : T('Der Encoder konnte in diesem Browser nicht gestartet werden (', 'The encoder could not be started in this browser (') + m + '). ') + OK_BROWSERS())}</span>`;
    }
    engineState(); gRefresh();
  })();
}
function onLang() {
  fillAll(); gRefresh(); engineState(); renderReport('g');
  if (lastStatus.g) $('g_status').textContent = lastStatus.g();
}

AA.videogen = { gCfg, gValidate, makePattern, gBuild, gVerify, coder, parseV, parseSei, go };
AA.suite.register({ id: 'video-generator', init, show() { drawPreview(); }, onLang, onTheme() { drawPreview(); } });
})(globalThis.AA = globalThis.AA || {});
