/* Dolby Atmos & DTS:X: verified test material from the original sources (links), download & check,
   and a check for downloaded files. Taken over 1:1 from the "Atmos & DTS:X" tab of testfile-generator.html,
   in the layout of the generators: material on the left, check on the right. */
(function (AA) {
'use strict';
const GN = AA.gen;
const { $, T, nf, st, Engine, OK_BROWSERS, esc, fft, parseInfo, lastRep, lastStatus, setStatus, renderReport, row, SOLL } = GN;

/* ------------------------------------------------------------------ Testmaterial laden & prüfen (Dolby) */
// Referenzwerte der im November 2026 von ott.dolby.com geladenen und nachgemessenen Fassungen.
// off = gemessener Ton-Einsatz (50 % der Hüllkurve, Kanal L) relativ zum Blitz-Frame, in Samples bei 48 kHz.
const DOLBY_BASE = 'https://ott.dolby.com/OnDelKits/DDP/Dolby_Digital_Plus_Online_Delivery_Kit_v1.5/Test_Signals/muxed_streams/MP4/Example/';
const DOLBY_REF = {
  'AVSync_1280x720p_25fps_h264_6ch_640kbps_ddp_joc.mp4':   { kind: 'sync', size: 15123330, sha: '872267d4d3b9ba623420464ae9759567b2530c936879a4dfb86e1ccc64e607e8', v: 'h264', W: 1280, H: 720, fps: 25, frames: 4535, dur: 181.4, flashes: 61, off: 258 },
  'AVSync_1280x720p_2997fps_h264_6ch_640kbps_ddp_joc.mp4': { kind: 'sync', size: 15268867, sha: '12d9a722f7ff4262885d1fb2cc1d4c5433b96e8904e0d89a165dc8614265e711', v: 'h264', W: 1280, H: 720, fps: 30000 / 1001, frames: 5440, dur: 181.5, flashes: 61, off: 255 },
  'AVSync_1920x1080p_25fps_h265_6ch_640kbps_ddp_joc.mp4':  { kind: 'sync', size: 15686734, sha: '06d02aa11379ec021cbc49c658ab1a877b549af24e4e87917b1c81c41969cf8f', v: 'hevc', W: 1920, H: 1080, fps: 25, frames: 4535, dur: 181.4, flashes: 61, off: 258 },
  'AVSync_1920x1080p_2997fps_h265_6ch_640kbps_ddp_joc.mp4':{ kind: 'sync', size: 15880610, sha: 'c3c0394d0cd51aaa74e3252afd738c9f743c11b17f839d3216f444a8a051103a', v: 'hevc', W: 1920, H: 1080, fps: 30000 / 1001, frames: 5440, dur: 181.5, flashes: 61, off: 255 },
  'Audio_ID_720p_50fps_h264_6ch_640kbps_ddp_joc.mp4':      { kind: 'id', size: 3794869, sha: 'e4151098ef32c106afa8a2cbabc5f8a72296de5bab5da7b76ed5cd152c23f421', v: 'h264', W: 1280, H: 720, fps: 50, frames: 1600, dur: 32 },
  'Audio_ID_720p_50fps_h265_6ch_640kbps_ddp_joc.mp4':      { kind: 'id', size: 8684536, sha: '238061987e8e2d44286568730be8df93be332ae0e1215f59d1a7221503a293fa', v: 'hevc', W: 1280, H: 720, fps: 50, frames: 1600, dur: 32 },
  'Audio_ID_720p_5994fps_h264_6ch_640kbps_ddp_joc.mp4':    { kind: 'id', size: 3826381, sha: '0b1a72d7737c55b878323f909323a3e13ebd975505055a25536dc96379865081', v: 'h264', W: 1280, H: 720, fps: 59.94, frames: 1919, dur: 32 },
  'Audio_ID_720p_5994fps_h265_6ch_640kbps_ddp_joc.mp4':    { kind: 'id', size: 8699212, sha: 'f4b01e9177b335720d389b931680f1b02da102ca83de2a65e5fefad858d63370', v: 'hevc', W: 1280, H: 720, fps: 59.94, frames: 1919, dur: 32 }
};

// SHA-256: WebCrypto, sonst eigene Implementierung (falls crypto.subtle auf file:// fehlt)
function sha256js(u8) {
  const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const n = u8.length, tot = Math.ceil((n + 9) / 64) * 64, tail = new Uint8Array(tot - Math.floor(n / 64) * 64);
  tail.set(u8.subarray(Math.floor(n / 64) * 64)); tail[n % 64] = 0x80;
  const bits = n * 8, dv = new DataView(tail.buffer); dv.setUint32(tail.length - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(tail.length - 4, bits >>> 0);
  const w = new Uint32Array(64), full = Math.floor(n / 64);
  const block = (src, off) => {
    for (let i = 0; i < 16; i++) w[i] = (src[off + 4 * i] << 24 | src[off + 4 * i + 1] << 16 | src[off + 4 * i + 2] << 8 | src[off + 4 * i + 3]) >>> 0;
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ a >>> 3) + w[i - 7] + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ b >>> 10) + w[i - 16]) >>> 0; }
    let [A, B, C, D, E, F, G, H] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (H + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) + (E & F ^ ~E & G) + K[i] + w[i]) >>> 0;
      const t2 = (((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ A & C ^ B & C)) >>> 0;
      H = G; G = F; F = E; E = (D + t1) >>> 0; D = C; C = B; B = A; A = (t1 + t2) >>> 0;
    }
    h[0] += A; h[1] += B; h[2] += C; h[3] += D; h[4] += E; h[5] += F; h[6] += G; h[7] += H;
  };
  for (let i = 0; i < full; i++) block(u8, i * 64);
  for (let off = 0; off < tail.length; off += 64) block(tail, off);
  return [...h].map(x => x.toString(16).padStart(8, '0')).join('');
}
async function sha256hex(u8) {
  try { if (window.crypto && crypto.subtle) { const d = await crypto.subtle.digest('SHA-256', u8); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); } } catch (_) {}
  return sha256js(u8);
}

// MP4: E-AC-3-Beschreibung (dec3) suchen und Atmos-Kennung (JOC) auslesen
function mp4Dec3(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const typ = o => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  const walk = (s, e, depth) => {
    for (let o = s; o + 8 <= e;) {
      let size = dv.getUint32(o), hdr = 8; const t = typ(o + 4);
      if (size === 1) { if (o + 16 > e) return null; size = Number(dv.getBigUint64(o + 8)); hdr = 16; } else if (size === 0) size = e - o;
      if (size < hdr || o + size > e) return null;
      if (t === 'dec3') return u8.subarray(o + hdr, o + size);
      let r = null;
      if (['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(t)) r = walk(o + hdr, o + size, depth + 1);
      else if (t === 'stsd') r = walk(o + hdr + 8, o + size, depth + 1);
      else if (t === 'ec-3') r = walk(o + hdr + 28, o + size, depth + 1);
      if (r) return r;
      if (depth === 0 && t === 'mdat' && o + size >= e) break;
      o += size;
    }
    return null;
  };
  const b = walk(0, u8.length, 0);
  if (!b) return null;
  let bit = 0; const rd = k => { let v = 0; for (let i = 0; i < k; i++, bit++) v = v * 2 + (b[bit >> 3] >> (7 - (bit & 7)) & 1); return v; };
  const rate = rd(13), nInd = rd(3) + 1, subs = [];
  for (let i = 0; i < nInd; i++) {
    const fscod = rd(2), bsid = rd(5); rd(1); rd(1); rd(3); const acmod = rd(3), lfe = rd(1); rd(3); const nDep = rd(4);
    if (nDep > 0) rd(9); else rd(1);
    subs.push({ fscod, bsid, acmod, lfe, nDep });
  }
  let joc = false, cplx = 0;
  if (b.length * 8 - bit >= 16) { rd(7); joc = rd(1) === 1; cplx = rd(8); }
  return { rate, subs, joc, cplx };
}

// Hüllkurve per Hilbert-Transformation (FFT), Länge = Zweierpotenz
function hilbertEnv(seg) {
  let n = 1; while (n < seg.length) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n); re.set(seg);
  fft(re, im);
  for (let k = 1; k < n / 2; k++) { re[k] *= 2; im[k] *= 2; }
  for (let k = n / 2 + 1; k < n; k++) { re[k] = 0; im[k] = 0; }
  for (let k = 0; k < n; k++) im[k] = -im[k];
  fft(re, im);
  const env = new Float64Array(seg.length);
  for (let i = 0; i < seg.length; i++) env[i] = Math.hypot(re[i], im[i]) / n;
  return env;
}

const mMB = b => nf(b / 1048576, 1) + ' MB';
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const ERR_RX = /error|corrupt|invalid|concealing|missing|truncat|crc|overread|non-existing|Packet mismatch|out of range/i;
// The suite's ffmpeg build passes every log level to the page (the original only info and above), so the
// debug/verbose lines that only echo options or say "harmless" / "0 decoding errors" are left out here.
const DEBUG_RX = /^(Reading option|Applying option|Routing option|Splitting the commandline|Finished splitting|Parsing a group|Successfully)|matched as (AVOption|option)|cur_dts is invalid.*harmless|frames successfully decoded, 0 decoding errors/;
const logErrs = log => log.split('\n').filter(l => ERR_RX.test(l) && !/Parsed_|showinfo|astats/.test(l) && !DEBUG_RX.test(l));

async function mCheck(name, data, src) {
  const rows = [], ref = DOLBY_REF[name] || null, SR = 48000;
  const say = fn => setStatus('m', fn), prog = $('m_prog');
  const P = f => { prog.style.width = (100 * Math.min(1, f)).toFixed(1) + '%'; };
  // 1. Größe und Fingerabdruck
  if (src.total) row(rows, data.length === src.total ? 'ok' : 'bad', () => T('Download vollständig', 'Download complete'), () => `${mMB(data.length)} ${T('von', 'of')} ${mMB(src.total)}`);
  say(() => T('Prüfe: Fingerabdruck (SHA-256) …', 'Checking: fingerprint (SHA-256) …'));
  const sha = await sha256hex(data); P(0.05);
  if (ref) {
    row(rows, data.length === ref.size ? 'ok' : 'bad', () => T('Dateigröße', 'File size'), () => `${data.length.toLocaleString()} Bytes (${SOLL()} ${ref.size.toLocaleString()})`);
    row(rows, sha === ref.sha ? 'ok' : 'bad', () => T('Fingerabdruck (SHA-256)', 'Fingerprint (SHA-256)'), () => sha === ref.sha ? T('identisch mit der hier geprüften Fassung', 'identical to the version checked here') : T(`weicht ab (${sha.slice(0, 16)}…) – Datei beschädigt oder von Dolby geändert`, `differs (${sha.slice(0, 16)}…) – file damaged or changed by Dolby`));
  } else row(rows, 'warn', () => T('Fingerabdruck (SHA-256)', 'Fingerprint (SHA-256)'), () => T(`${sha.slice(0, 16)}… – keine Referenz für diese Datei, nur technische Prüfung`, `${sha.slice(0, 16)}… – no reference for this file, technical check only`));

  // 2. Spuren
  say(() => T('Prüfe: Spuren …', 'Checking: streams …'));
  // read the E-AC-3 description before handing the bytes to the encoder: the hand-over moves (detaches) the buffer
  let d3pre = null; try { d3pre = mp4Dec3(data); } catch (_) { d3pre = null; }
  await Engine.write('m.in', data.slice());   // a copy: the original stays usable for the size and the save link
  const infoLog = (await Engine.exec(['-hide_banner', '-i', 'm.in'])).log;
  const inf = parseInfo(infoLog), a0 = inf.a[0], v = inf.v;
  const dm = infoLog.match(/Duration: (\d+):(\d+):([\d.]+)/), dur = dm ? +dm[1] * 3600 + +dm[2] * 60 + parseFloat(dm[3]) : NaN;
  if (!a0 && !v) { row(rows, 'bad', () => T('Lesbar', 'Readable'), () => T('keine Ton- oder Bildspur gefunden – keine gültige Mediendatei', 'no audio or video track found – not a valid media file')); return rows; }
  if (!a0) row(rows, 'bad', () => T('Tonspur', 'Audio track'), () => T('fehlt', 'missing'));
  else {
    const want = ref ? a0.codec === 'eac3' && a0.sr === SR && a0.layout === '5.1(side)' : true;
    const cname = { eac3: 'Dolby Digital Plus (E-AC-3)', ac3: 'Dolby Digital (AC-3)', truehd: 'Dolby TrueHD', dts: 'DTS' }[a0.codec] || a0.codec;
    row(rows, want ? 'ok' : 'bad', () => T('Ton', 'Audio'), () => `${cname}, ${a0.sr} Hz, ${a0.layout}` + (ref ? ` (${SOLL()} E-AC-3, 48000 Hz, 5.1(side))` : ''));
    if (inf.a.length > 1) row(rows, 'warn', () => T('Tonspuren', 'Audio tracks'), () => T(`${inf.a.length} – geprüft wird nur die erste`, `${inf.a.length} – only the first is checked`));
  }
  if (!v) row(rows, ref ? 'bad' : 'warn', () => 'Video', () => T('keine Bildspur', 'no video track'));
  else {
    const vok = !ref || (v.codec === ref.v && v.w === ref.W && v.h === ref.H && Math.abs(v.fps - ref.fps) < 0.01);
    row(rows, vok ? 'ok' : 'bad', () => 'Video', () => `${v.codec === 'hevc' ? 'H.265' : v.codec === 'h264' ? 'H.264' : v.codec} ${v.profile}, ${v.w}×${v.h}, ${nf(v.fps, 3)} fps` + (ref ? ` (${SOLL()} ${ref.v === 'hevc' ? 'H.265' : 'H.264'}, ${ref.W}×${ref.H}, ${nf(ref.fps, 3)} fps)` : ''));
  }
  if (isFinite(dur)) row(rows, !ref || Math.abs(dur - ref.dur) < 0.2 ? 'ok' : 'bad', () => T('Länge', 'Duration'), () => `${nf(dur, 2)} s` + (ref ? ` (${SOLL()} ${nf(ref.dur, 1)} s)` : ''));

  // 3. Atmos-Kennung
  if (a0 && a0.codec === 'eac3') {
    const d3 = /^(mov|mp4|m4a|3gp|3g2|mj2)/.test((infoLog.match(/Input #0, ([\w,]+)/) || [])[1] || '') ? d3pre : undefined;
    if (d3 === undefined) row(rows, 'warn', () => T('Atmos-Kennung', 'Atmos flag'), () => T('nur bei MP4/MOV auslesbar', 'only readable in MP4/MOV'));
    else if (!d3) row(rows, ref ? 'bad' : 'warn', () => T('Atmos-Kennung', 'Atmos flag'), () => T('E-AC-3-Beschreibung (dec3) nicht gefunden', 'E-AC-3 description (dec3) not found'));
    else row(rows, d3.joc ? 'ok' : ref ? 'bad' : 'warn', () => T('Atmos-Kennung', 'Atmos flag'), () => d3.joc ? T(`Dolby Atmos (JOC) gekennzeichnet, Komplexität ${d3.cplx}, ${d3.rate} kbit/s`, `Dolby Atmos (JOC) flagged, complexity ${d3.cplx}, ${d3.rate} kbit/s`) : T('kein Atmos gekennzeichnet (reines Dolby Digital Plus)', 'no Atmos flagged (plain Dolby Digital Plus)'));
  } else if (a0 && a0.codec === 'truehd') row(rows, 'warn', () => T('Atmos-Kennung', 'Atmos flag'), () => T('bei TrueHD hier nicht auslesbar', 'not readable here for TrueHD'));
  else if (a0 && a0.codec === 'dts') row(rows, 'warn', () => T('DTS:X-Kennung', 'DTS:X flag'), () => T('hier nicht auslesbar; geprüft wird der DTS-Kern', 'not readable here; the DTS core is checked'));
  P(0.1);

  // 4. Bild vollständig decodieren
  let frames = [];
  if (v) {
    say(() => T('Prüfe: decodiere alle Bilder (bei H.265 bis etwa 1 min) …', 'Checking: decoding all frames (up to about 1 min for H.265) …'));
    Engine.setProgress(p => P(0.1 + 0.6 * Math.max(0, Math.min(1, p))));
    const r = await Engine.exec(['-hide_banner', '-copyts', '-i', 'm.in', '-map', '0:v:0', '-vf', 'scale=16:16,showinfo', '-f', 'null', '-']);
    Engine.setProgress(null);
    for (const l of r.log.split('\n')) { const m = l.match(/n:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:([-\d.e]+).*?mean:\[(\d+)/); if (m) frames.push({ t: parseFloat(m[3]), y: +m[4] }); }
    const errs = logErrs(r.log);
    row(rows, r.ret === 0 && !errs.length && (!ref || frames.length === ref.frames) ? 'ok' : 'bad', () => T('Bild decodierbar', 'Video decodable'),
      () => `${frames.length} ${T('Bilder', 'frames')}` + (ref ? ` (${SOLL()} ${ref.frames})` : '') + (errs.length ? T(`, ${errs.length} Fehlermeldungen: `, `, ${errs.length} error messages: `) + errs[0].replace(/^\[[^\]]*\]\s*/, '').slice(0, 90) : T(', keine Fehler', ', no errors')));
  }
  P(0.7);

  // 5. Ton vollständig decodieren mit CRC-Prüfung, Pegel je Kanal
  if (a0) {
    say(() => T('Prüfe: decodiere Ton mit CRC-Prüfung …', 'Checking: decoding audio with CRC check …'));
    const r = await Engine.exec(['-hide_banner', '-err_detect', 'crccheck', '-i', 'm.in', '-map', '0:a:0', '-af', 'astats=measure_overall=none:measure_perchannel=Peak_level', '-f', 'null', '-']);
    const peaks = [...r.log.matchAll(/Peak level dB:\s*(-?inf|-?[\d.]+)/g)].map(m => m[1].endsWith('inf') ? -Infinity : parseFloat(m[1]));
    const errs = logErrs(r.log);
    row(rows, r.ret === 0 && !errs.length ? 'ok' : 'bad', () => T('Ton decodierbar (CRC)', 'Audio decodable (CRC)'), () => errs.length ? T(`${errs.length} Fehlermeldungen: `, `${errs.length} error messages: `) + errs[0].replace(/^\[[^\]]*\]\s*/, '').slice(0, 90) : T('alle Frames fehlerfrei', 'all frames error-free'));
    const chs = a0.layout === '5.1(side)' || a0.layout === '5.1' ? ['L', 'R', 'C', 'LFE', 'Ls', 'Rs'] : null;
    if (peaks.length) {
      const txt = peaks.map((p, i) => `${chs ? chs[i] : i + 1} ${isFinite(p) ? nf(p, 1) : '−∞'}`).join(' · ');
      let st = 'ok';
      if (ref && chs) { const main = [0, 1, 2, 4, 5].every(i => peaks[i] > -40), lfe = !(peaks[3] > -90); st = main && lfe ? 'ok' : 'bad'; }
      row(rows, st, () => T('Spitzenpegel je Kanal (dBFS)', 'Peak level per channel (dBFS)'), () => txt + (ref && chs ? T(' (Soll: L R C Ls Rs aktiv, LFE still)', ' (target: L R C Ls Rs active, LFE silent)') : ''));
    }
  }
  P(0.8);

  // 6. Blitz-Ton-Abstand (nur wenn Blitze vorhanden)
  const flashes = [];
  for (let i = 0; i < frames.length; i++) if (frames[i].y > 128 && (i === 0 || frames[i - 1].y <= 128)) flashes.push(frames[i].t);
  if (ref && ref.kind === 'sync') row(rows, flashes.length === ref.flashes ? 'ok' : 'bad', () => T('Blitze im Bild', 'Flashes in picture'), () => `${flashes.length} (${SOLL()} ${ref.flashes})`);
  const useF = flashes.filter(t => t >= 1);
  if (a0 && useF.length >= 3 && (!ref || ref.kind === 'sync')) {
    say(() => T('Prüfe: messe Ton zu Blitz …', 'Checking: measuring tone vs. flash …'));
    const pan = a0.layout === 'mono' ? 'pan=mono|c0=c0' : 'pan=mono|c0=FL';
    const r = await Engine.exec(['-hide_banner', '-copyts', '-i', 'm.in', '-map', '0:a:0', '-af', `${pan},aresample=${SR}:first_pts=0`, '-f', 'f32le', 'm.raw']);
    if (r.ret !== 0) row(rows, 'bad', () => T('Ton zu Blitz', 'Tone vs. flash'), () => T('Ton konnte nicht decodiert werden', 'audio could not be decoded'));
    else {
      const raw = await Engine.read('m.raw'); await Engine.rm('m.raw');
      const x = new Float32Array(raw.buffer, raw.byteOffset, raw.length >> 2);
      const offs = []; let miss = 0;
      for (const t of useF) {
        const s = Math.round(t * SR), a = Math.max(0, s - Math.round(0.2 * SR)), b = Math.min(x.length, s + Math.round(0.4 * SR));
        if (b - a < SR * 0.3) { miss++; continue; }
        const env = hilbertEnv(x.subarray(a, b));
        let mx = 0; for (let i = 0; i < env.length; i++) if (env[i] > mx) mx = env[i];
        if (mx < 1e-3) { miss++; continue; }
        let i1 = 0; while (i1 < env.length && env[i1] <= 0.5 * mx) i1++;
        let j = i1; while (j < env.length && j - i1 < 4800 && env[j] > 0.5 * mx) j++;
        const lvl = median([...env.subarray(i1, Math.max(j, i1 + 1))]);  // eingeschwungener Pegel des Tons
        let i50 = 0; while (i50 < env.length && env[i50] <= 0.5 * lvl) i50++;
        offs.push(a + i50 - t * SR);
      }
      if (offs.length < 3) row(rows, ref ? 'bad' : 'warn', () => T('Ton zu Blitz', 'Tone vs. flash'), () => T(`nur ${offs.length} Töne zu ${useF.length} Blitzen gefunden`, `only ${offs.length} tones found for ${useF.length} flashes`));
      else {
        const med = median(offs), within = offs.filter(o => Math.abs(o - med) <= 2).length, share = within / offs.length;
        const ms = med / SR * 1000, sign = med >= 0 ? '+' : '−';
        const refBad = ref && Math.abs(med - ref.off) > 3;
        row(rows, refBad ? 'bad' : 'warn', () => T('Ton zu Blitz (Kanal L, 50 % der Hüllkurve, Median)', 'Tone vs. flash (channel L, 50 % of envelope, median)'), () => `${sign}${nf(Math.abs(med), 0)} Samples = ${sign}${nf(Math.abs(ms), 2)} ms ` +
          (med >= 0 ? T('(Ton später)', '(tone later)') : T('(Ton früher)', '(tone earlier)')) +
          (refBad ? T(` – weicht von der Referenzmessung (+${ref.off}) ab`, ` – differs from the reference measurement (+${ref.off})`)
            : ref ? T(' – so in Dolbys Datei enthalten (Encoder-Verzögerung, nicht ausgeglichen). Bei Messungen abziehen.', ' – this is how Dolby’s file is (encoder delay, not compensated). Subtract it in measurements.') : ''));
        row(rows, share >= 0.95 && !miss ? 'ok' : ref ? 'bad' : 'warn', () => T('Gleichmäßigkeit', 'Consistency'), () => T(`${within} von ${offs.length} Tönen innerhalb ±2 Samples (±0,04 ms) vom Median`, `${within} of ${offs.length} tones within ±2 samples (±0.04 ms) of the median`) + (miss ? T(`, ${miss} Blitze ohne Ton`, `, ${miss} flashes without tone`) : '') + T(' (Blitz bei 0 s nicht gewertet)', ' (flash at 0 s not counted)'));
      }
    }
  } else if (!ref && v && a0) row(rows, 'warn', () => T('Ton zu Blitz', 'Tone vs. flash'), () => T('keine Blitze im Bild gefunden – keine Sync-Messung', 'no flashes found in the picture – no sync measurement'));
  await Engine.rm('m.in');
  P(1);
  return rows;
}

function mLock(on) {
  document.querySelectorAll('[data-view=immersive] .dlbtn').forEach(b => { b.disabled = on || !st.engineReady; });
  $('m_file').disabled = on || !st.engineReady;
}
async function mRun(name, data, src) {
  st.busy = true; mLock(true);
  const box = $('m_box'); box.hidden = false; box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  lastRep.m = null; renderReport('m'); $('m_prog').style.width = '0';
  const t0 = performance.now();
  try {
    setStatus('m', () => T('Starte Prüfung …', 'Starting check …'));
    await Engine.init(); st.fontWritten = false;
    const rows = await mCheck(name, data, src);
    const bad = rows.filter(r => r.st === 'bad').length, warn = rows.filter(r => r.st === 'warn').length, secs = (performance.now() - t0) / 1000;
    setStatus('m', () => T(`Prüfung fertig in ${nf(secs, 1)} s.`, `Check finished in ${nf(secs, 1)} s.`));
    lastRep.m = { job: { name }, rows, size: data.length, bad, warn, url: src.local ? null : URL.createObjectURL(new Blob([data], { type: 'video/mp4' })), noSave: !!src.local, blob: new Blob([data], { type: 'video/mp4' }) };
  } catch (e) {
    console.error(e); setStatus('m', null);
    const msg = String(e.message || e);
    lastRep.m = { errHead: () => T('Prüfung abgebrochen', 'Check aborted'), err: () => T('Die Prüfung ist abgebrochen: ', 'The check was aborted: ') + msg + (/memory|RangeError|allocation/i.test(msg) ? '\n' + OK_BROWSERS() : '') };
    try { await Engine.rm('m.in', 'm.raw'); } catch (_) {}
    Engine.setProgress(null);
  } finally {
    renderReport('m');
    st.busy = false; mLock(false);
  }
}

async function mFetch(url, onProg) {
  const r = await fetch(url, { mode: 'cors', cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0;
  const reader = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProg && onProg(got, total); }
  const data = new Uint8Array(got); let o = 0; for (const p of parts) { data.set(p, o); o += p.length; }
  return { data, total };
}
function mSave(data, name) {
  const href = URL.createObjectURL(new Blob([data], { type: 'video/mp4' }));
  const a = document.createElement('a'); a.href = href; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 120000);
}
// Alle Dolby-Dateien laden, per Größe + SHA-256 gegen die vollständig geprüfte Fassung vergleichen und speichern
async function mSaveAll(btn) {
  const stEl = btn.nextElementSibling, label = btn.textContent, say = t => { stEl.textContent = t; };
  if (navigator.onLine === false) { say(T('Keine Internetverbindung.', 'No internet connection.')); return; }
  const names = Object.keys(DOLBY_REF), N = names.length;
  st.busy = true; mLock(true);
  const box = $('m_box'); box.hidden = false;
  lastRep.m = null; renderReport('m'); $('m_prog').style.width = '0';
  const rows = [], t0 = performance.now(); let okN = 0, sumBytes = 0, aborted = null;
  try {
    for (let i = 0; i < N; i++) {
      const name = names[i], ref = DOLBY_REF[name];
      setStatus('m', () => T(`Datei ${i + 1} von ${N}: ${name} …`, `File ${i + 1} of ${N}: ${name} …`));
      let data;
      try {
        ({ data } = await mFetch(DOLBY_BASE + name, (got, tot) => { btn.textContent = `${i + 1}/${N} · ${tot ? Math.floor(100 * got / tot) + ' %' : mMB(got)}`; $('m_prog').style.width = (100 * (i + (tot ? got / tot : 0)) / N).toFixed(1) + '%'; }));
      } catch (e) {
        const m = String(e.message || e);
        row(rows, 'bad', () => name, () => /^HTTP/.test(m) ? T(`nicht geladen: Dolby-Server meldet ${m}`, `not loaded: Dolby's server reports ${m}`) : T('nicht geladen: keine Verbindung zum Dolby-Server (oder vom Browser blockiert)', 'not loaded: no connection to Dolby’s server (or blocked by the browser)'));
        if (!/^HTTP/.test(m) && i === 0) { aborted = m; break; }
        continue;
      }
      setStatus('m', () => T(`Datei ${i + 1} von ${N}: prüfe Fingerabdruck …`, `File ${i + 1} of ${N}: checking fingerprint …`));
      const sha = await sha256hex(data);
      if (data.length === ref.size && sha === ref.sha) {
        mSave(data, name); okN++; sumBytes += data.length;
        row(rows, 'ok', () => name, () => T(`gespeichert, ${mMB(data.length)}, identisch mit der hier vollständig geprüften Fassung`, `saved, ${mMB(data.length)}, identical to the version fully checked here`));
        await new Promise(r => setTimeout(r, 400));   // Browser Zeit für den Download geben
      } else row(rows, 'bad', () => name, () => T(`NICHT gespeichert: weicht von der geprüften Fassung ab (${data.length === ref.size ? 'Inhalt' : 'Größe ' + mMB(data.length)}). Einzeln mit „Laden & prüfen“ ansehen.`, `NOT saved: differs from the checked version (${data.length === ref.size ? 'content' : 'size ' + mMB(data.length)}). Inspect it individually with “Download & check”.`));
    }
    const secs = (performance.now() - t0) / 1000;
    if (aborted) {
      setStatus('m', null);
      lastRep.m = { errHead: () => T('Keine Verbindung zum Dolby-Server – nichts gesichert', 'No connection to Dolby’s server – nothing saved'), err: () => T('Die Dolby-Dateien konnten nicht direkt geladen werden (', 'The Dolby files could not be loaded directly (') + aborted + T('). Bitte einzeln über die Links laden und danach unter „Datei prüfen“ kontrollieren.', '). Please load them individually via the links and then check them under “Check a downloaded file”.') };
    } else {
      $('m_prog').style.width = '100%';
      setStatus('m', () => T(`Fertig in ${nf(secs, 0)} s: ${okN} von ${N} Dateien gespeichert (${mMB(sumBytes)}). Sie liegen im Download-Ordner des Browsers.`, `Done in ${nf(secs, 0)} s: ${okN} of ${N} files saved (${mMB(sumBytes)}). They are in the browser’s download folder.`));
      const bad = rows.filter(r => r.st === 'bad').length;
      lastRep.m = { job: { name: T(`${okN} von ${N} Dateien gespeichert`, `${okN} of ${N} files saved`) }, rows, size: sumBytes, bad, warn: 0, noSave: true,
        head: () => bad ? T(`${bad} von ${N} Dateien NICHT gesichert – siehe rot markierte Zeilen`, `${bad} of ${N} files NOT saved – see the rows marked red`) : T(`Alle ${N} Dolby-Dateien gesichert und geprüft`, `All ${N} Dolby files saved and checked`) };
    }
  } finally {
    btn.textContent = label; say('');
    renderReport('m'); box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    st.busy = false; mLock(false);
  }
}

let sysMsg = () => T('Lade Prüfwerkzeug …', 'Loading checker …');
function engineState() {
  $('m_sys').innerHTML = sysMsg ? sysMsg() : esc(T('Prüfung mit: ', 'Checked with: ')) + '<b>ffmpeg ' + esc(st.version || '') + '</b>' + esc(T(' (lokal, WebAssembly)', ' (local, WebAssembly)'));
}
// both language versions of the material are in the page; show the current one
function langBlocks() { const en = AA.i18n.lang === 'en'; document.querySelectorAll('[data-view=immersive] [data-lang]').forEach(el => { el.hidden = (el.dataset.lang === 'en') !== en; }); }

function init() {
  langBlocks();
  document.addEventListener('click', ev => { const b = ev.target.closest('.saveallbtn'); if (b && !b.disabled && !st.busy) mSaveAll(b); });
  document.addEventListener('click', async ev => {
    const b = ev.target.closest('.dlbtn'); if (!b || b.disabled || st.busy || b.classList.contains('saveallbtn')) return;
    const stEl = b.nextElementSibling, url = b.dataset.url, name = b.dataset.name, label = b.textContent;
    const say = t => { if (stEl) stEl.textContent = t; };
    if (navigator.onLine === false) { say(T('Keine Internetverbindung. Zum Laden wird Internet benötigt.', 'No internet connection. Loading needs internet.')); return; }
    mLock(true); say(T('Verbinde mit Dolby …', 'Connecting to Dolby …'));
    let data = null, total = 0;
    try {
      ({ data, total } = await mFetch(url, (got, tot) => { b.textContent = tot ? Math.floor(100 * got / tot) + ' %' : mMB(got); }));
      const got = data.length;
      say(T(`Geladen (${mMB(got)}), wird geprüft – Protokoll rechts.`, `Loaded (${mMB(got)}), checking – report on the right.`));
    } catch (e) {
      b.textContent = label; mLock(false);
      if (/^HTTP 4/.test(String(e.message))) { say(T(`Dolby-Server meldet ${e.message}: Die Datei ist dort nicht mehr verfügbar.`, `Dolby’s server reports ${e.message}: the file is no longer available there.`)); return; }
      const a = document.createElement('a'); a.href = url; a.download = name; a.target = '_blank'; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
      say(T('Direktes Laden war nicht möglich, die Datei wird stattdessen vom Dolby-Server geöffnet. Spielt der Browser sie ab: im Video Rechtsklick → „Video speichern unter …“. Danach rechts unter „Heruntergeladene Datei prüfen“ auswählen.',
        'Loading directly was not possible, so the file is opened from Dolby’s server instead. If the browser plays it: right-click the video → “Save video as …”. Then select it on the right under “Check a downloaded file”.'));
      return;
    }
    b.textContent = label;
    await mRun(name, data, { total });
  });
  $('m_file').addEventListener('change', async ev => {
    const f = ev.target.files && ev.target.files[0]; if (!f || st.busy) return;
    if (f.size > 600 * 1048576) { $('m_box').hidden = false; lastRep.m = { errHead: () => T('Datei nicht geprüft', 'File not checked'), err: () => T(`Datei zu groß (${mMB(f.size)}). Geprüft werden Dateien bis 600 MB.`, `File too large (${mMB(f.size)}). Files up to 600 MB can be checked.`) }; renderReport('m'); ev.target.value = ''; return; }
    $('m_box').hidden = false; lastRep.m = null; renderReport('m'); $('m_prog').style.width = '0'; setStatus('m', () => T('Lese Datei …', 'Reading file …'));
    const data = new Uint8Array(await f.arrayBuffer());
    ev.target.value = '';
    await mRun(f.name, data, { local: true });
  });
  renderReport('m'); mLock(false); engineState();
  (async () => {
    try {
      if (!st.engineReady) {
        if (typeof WebAssembly === 'undefined' || typeof DecompressionStream === 'undefined' || typeof Worker === 'undefined') throw new Error('old');
        while (st.checking) await new Promise(r => setTimeout(r, 200));
        if (!st.engineReady) { st.checking = true; try { await Engine.init(); st.version = Engine.version; st.engineReady = true; } finally { st.checking = false; if (!st.busy) Engine.close(); } }
      }
      sysMsg = null;
    } catch (e) {
      const m = String(e.message || e);
      sysMsg = () => `<span class="bad">● ${esc((m === 'old' ? T('Dieser Browser ist zu alt (WebAssembly, Worker oder DecompressionStream fehlt). ', 'This browser is too old (WebAssembly, Worker or DecompressionStream missing). ')
        : T('Das Prüfwerkzeug konnte in diesem Browser nicht gestartet werden (', 'The checker could not be started in this browser (') + m + '). ') + OK_BROWSERS())}</span>`;
    }
    engineState(); mLock(false);
  })();
}
function onLang() {
  langBlocks(); engineState();
  renderReport('m'); if (lastStatus.m) $('m_status').textContent = lastStatus.m();
}

AA.immersive = { mCheck, mp4Dec3, sha256hex, sha256js, DOLBY_REF };
AA.suite.register({ id: 'immersive', init, show() { mLock(st.busy); }, onLang });
})(globalThis.AA = globalThis.AA || {});
