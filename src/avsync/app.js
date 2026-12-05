/* A/V-sync test generator: video with white flash frames and a tone burst exactly at each flash.
   Taken over 1:1 from the "Video (A/V sync)" tab of testfile-generator.html, in the analyser look,
   with the suite's ffmpeg, theme and language. Extras: picture preview, open the result in the analyser. */
(function (AA) {
'use strict';
const G = AA.gen;
const { $, T, nf, st, Engine, OK_BROWSERS, esc, MAX_RAW, LAYOUTS, CODECS, CONTAINERS, SONY_HINT, chName, fillSelect, chkBoxes, activeCh, num, renderMsgs,
  addBurst, advance, flCfg, flUI, flChans, flName, flTag, flValidate, flAdd, M2TS24, PCM_ENC, lastRep, lastStatus, setStatus, runJob, renderReport, VCODECS, VC_OFF_HINT, pixFmt, vEncArgs } = G;

/* Video codec of the A/V test. Default stays H.264 8 bit (Constrained Baseline, as before); the others are options. */
const AV_VC = {
  h264:    { vc: 'h264', bits: 8, chroma: '420', get label() { return T('H.264 8 Bit – Constrained Baseline (Standard)', 'H.264 8 bit – Constrained Baseline (default)'); }, short: 'H.264' },
  h264_10: { vc: 'h264', bits: 10, chroma: '420', get label() { return T('H.264 10 Bit – High 10', 'H.264 10 bit – High 10'); }, short: 'H.264 10-bit', tag: 'h264-10bit' },
  prores:  { vc: 'prores', bits: 10, chroma: '422', get label() { return T('Apple ProRes 422 HQ (10 Bit)', 'Apple ProRes 422 HQ (10 bit)'); }, short: 'ProRes 422 HQ', tag: 'prores' },
  mpeg2:   { vc: 'mpeg2', bits: 8, chroma: '420', label: 'MPEG-2 (8 Bit, 4:2:0)', short: 'MPEG-2', tag: 'mpeg2' },
  ffv1:    { vc: 'ffv1', bits: 8, chroma: '420', get label() { return T('FFV1 (verlustfrei, 8 Bit)', 'FFV1 (lossless, 8 bit)'); }, short: 'FFV1', tag: 'ffv1' }
};
const AV_VC_BY_CONT = { mkv: ['h264', 'h264_10', 'prores', 'mpeg2', 'ffv1'], mp4: ['h264', 'h264_10'], mov: ['h264', 'h264_10', 'prores'], m2ts: ['h264', 'mpeg2'], avi: ['h264'] };   // MPEG-2 in AVI: B-frames shift the picture by one frame (AVI has no time stamps)
function fillVc() {
  const sel = $('v_vc'), old = sel.value || 'h264', list = AV_VC_BY_CONT[$('v_cont').value];
  sel.innerHTML = list.map(k => `<option value="${k}">${esc(AV_VC[k].label)}</option>`).join('')
    + ['hevc', 'vp9', 'av1'].map(k => `<option value="${k}" disabled>${esc(VCODECS[k].label)}</option>`).join('');
  sel.value = list.includes(old) ? old : 'h264';
  sel.title = VC_OFF_HINT();
}

/* ------------------------------------------------------------------ VIDEO */
function vCfg() {
  const [W, H] = $('v_res').value.split('x').map(Number);
  const [fn, fd] = $('v_fps').value.split('/').map(Number);
  return {
    cont: $('v_cont').value, vcodec: $('v_vc').value || 'h264', codec: $('v_codec').value, br: $('v_br').value, lay: $('v_lay').value,
    act: activeCh($('v_chs')), W, H, fn, fd, fps: fn / fd,
    dur: num('v_dur'), intv: num('v_int'), flen: Math.round(num('v_flen')), freq: num('v_freq'), lvl: num('v_lvl'), off: num('v_off'),
    cnt: $('v_cnt').checked, slate: $('v_slate').checked, SR: Number($('v_sr').value) || 48000, fl: flCfg('v')
  };
}
// Infotafel: 2 s vorne angehängt (S Frames); Blitze laufen ab dem Ende der Tafel im eingestellten Raster
function vEvents(c) {
  const S = c.slate ? Math.round(2 * c.fps) : 0, Ntest = Math.round(c.dur * c.fps), N = S + Ntest, P = c.intv * c.fps, ev = [];
  for (let k = 1; ; k++) { const e = S + Math.round(k * P); if (e + c.flen > N) break; ev.push(e); }
  return { N, Ntest, S, P, ev };
}
// Texte der Infotafel (immer Englisch)
function slateLines(c) {
  const cd = CODECS[c.codec], L = LAYOUTS[c.lay], C = L.ch.length;
  const fpsL = String(Math.round(c.fps * 1000) / 1000);
  const aud = { pcm: `PCM ${c.br}-bit`, aac: `AAC ${c.br * C} kbps`, ac3: `AC-3 ${c.br} kbps`, eac3: `E-AC-3 ${c.br} kbps`, dts: `DTS ${c.br} kbps`, truehd: 'TrueHD' }[c.codec];
  const ms = (Math.round(c.flen * 1000 * c.fd / c.fn * 10) / 10).toFixed(1);
  return [
    'A/V SYNC TEST',
    `${c.W}x${c.H} · ${fpsL} fps · ${AV_VC[c.vcodec].short}`,
    `${aud} · ${L.label} · ${c.SR / 1000} kHz`,
    `${c.cont.toUpperCase()} · tone on ${c.act.map(i => L.ch[i]).join(' ')}`,
    `Flash: ${c.flen} fr (${ms} ms) / ${c.intv} s`,
    `Tone: ${c.freq} Hz · ${c.lvl} dBFS`,
    `Offset: ${c.off > 0 ? '+' : ''}${c.off} ms`,
    ...(c.fl.on ? [`Floor: ${c.fl.type === 'sine' ? 'sine ' + c.fl.f + ' Hz' : c.fl.type + ' noise'} · ${c.fl.lvl} dBFS RMS`] : [])
  ];}
function vValidate(c) {
  const errs = [], warns = [], cd = CODECS[c.codec], L = LAYOUTS[c.lay];
  const chk = (ok, m) => { if (!ok) errs.push(m); };
  chk(c.dur >= 3 && c.dur <= 1800, T('Länge: 3 bis 1800 s.', 'Length: 3 to 1800 s.'));
  chk(c.intv >= 0.5 && c.intv <= 10, T('Blitz-Intervall: 0,5 bis 10 s.', 'Flash interval: 0.5 to 10 s.'));
  chk(c.flen >= 1 && c.flen <= 30, T('Blitzdauer: 1 bis 30 Frames.', 'Flash duration: 1 to 30 frames.'));
  chk(c.freq >= 100 && c.freq <= 10000, T('Tonfrequenz: 100 bis 10000 Hz.', 'Tone frequency: 100 to 10000 Hz.'));
  chk(c.lvl >= -60 && c.lvl <= -1, T('Pegel: −60 bis −1 dBFS.', 'Level: −60 to −1 dBFS.'));
  chk(Math.abs(c.off) <= 500, T('Ton-Versatz: −500 bis 500 ms.', 'Audio offset: −500 to 500 ms.'));
  if (errs.length) return { errs, warns };
  const P = c.intv * c.fps;
  chk(c.flen < P / 2 - 1, T(`Blitzdauer muss kürzer als das halbe Intervall sein (max. ${Math.max(1, Math.ceil(P / 2 - 1) - 1)} Frames).`, `Flash duration must be shorter than half the interval (max. ${Math.max(1, Math.ceil(P / 2 - 1) - 1)} frames).`));
  chk(Math.abs(c.off) / 1000 + c.flen / c.fps < c.intv / 2, T('Ton-Versatz plus Blitzdauer muss kleiner als das halbe Intervall sein, sonst ist die Zuordnung Ton↔Blitz nicht eindeutig.', 'Audio offset plus flash duration must be less than half the interval, otherwise tone and flash cannot be matched unambiguously.'));
  chk(c.act.length > 0, T('Mindestens einen Kanal für den Ton auswählen.', 'Select at least one channel for the tone.'));
  if (c.act.some(i => L.ch[i] === 'LFE') && cd.lfeMax && c.freq > cd.lfeMax) errs.push(T(`Der LFE-Kanal überträgt bei ${cd.label.split(' –')[0]} nur bis ${cd.lfeMax} Hz. Bei ${c.freq} Hz käme dort kein Ton an.`, `With ${cd.label.split(' –')[0]} the LFE channel only carries up to ${cd.lfeMax} Hz. At ${c.freq} Hz no tone would arrive there.`));
  const raw = Math.round((c.dur + (c.slate ? 2 : 0)) * c.SR) * L.ch.length * 4;
  if (raw > MAX_RAW) errs.push(T(`Zu lang für den Browser-Speicher. Bei ${L.label} maximal ${Math.floor(MAX_RAW / (c.SR * L.ch.length * 4)) - (c.slate ? 2 : 0)} s.`, `Too long for browser memory. With ${L.label} at most ${Math.floor(MAX_RAW / (c.SR * L.ch.length * 4)) - (c.slate ? 2 : 0)} s.`));
  flValidate(c, errs, warns, c.lvl, c.freq);
  if (!vRates(c.codec, c.cont).includes(c.SR)) errs.push(T(`${kHzL(c.SR)} ist mit ${cd.label.split(' –')[0]} in ${CONTAINERS[c.cont].label} nicht möglich.`, `${kHzL(c.SR)} is not possible with ${cd.label.split(' –')[0]} in ${CONTAINERS[c.cont].label}.`));
  if (cd.warn) warns.push(cd.warn);
  if (c.cont === 'm2ts' && c.codec === 'pcm' && c.SR === 192000 && c.lay === '7.1') errs.push(T('PCM mit 192 kHz in M2TS: Blu-ray erlaubt höchstens 6 Kanäle (5.1). Für 7.1 bitte 96 kHz oder MKV/MOV verwenden.', 'PCM at 192 kHz in M2TS: Blu-ray allows at most 6 channels (5.1). For 7.1 please use 96 kHz or MKV/MOV.'));
  if (c.SR > 96000 || c.SR === 88200) warns.push(T(`${kHzL(c.SR)}: Die Datei wird hier vollständig geprüft. Nicht jeder Player, Fernseher und jede Soundbar nimmt diese Abtastrate an; manche rechnen sie auf 48 kHz um (das kann die Verzögerung verändern). Vorher am Gerät testen.`, `${kHzL(c.SR)}: the file is fully checked here. Not every player, TV and soundbar accepts this sample rate; some convert it to 48 kHz (which can change the delay). Test on your device first.`));
  if (c.cont === 'm2ts' && c.codec === 'pcm' && c.lay === '7.1' && c.br === '24') errs.push(T('PCM 24 Bit mit 7.1 in M2TS: FFmpeg erzeugt hier nachweislich fehlerhafte Daten. Bitte 16 Bit oder MKV verwenden.', 'PCM 24 bit with 7.1 in M2TS: FFmpeg demonstrably produces corrupt data here. Please use 16 bit or MKV.'));
  if (c.cont === 'm2ts' && c.codec === 'pcm' && c.br === '24' && c.lay !== '7.1') warns.push(M2TS24());
  if (SONY_HINT[c.cont] && c.codec !== 'aac') warns.push(SONY_HINT[c.cont]);
  if (c.cont === 'mov') warns.push(T('MOV: Die Datei selbst wird hier vollständig geprüft. Fernseher, Blu-ray-Player und Streaming-Boxen spielen MOV aber nicht immer ab (besonders mit PCM-Ton). Vorher am Gerät testen.', 'MOV: the file itself is fully checked here. However, TVs, Blu-ray players and streaming boxes do not always play MOV (especially with PCM audio). Test on your device first.'));
  if (c.cont === 'avi') warns.push(T('AVI: Die Datei selbst wird hier vollständig geprüft. Manche neuere Fernseher und Player spielen AVI mit H.264 aber nicht oder nur eingeschränkt ab. Vorher am Gerät testen.', 'AVI: the file itself is fully checked here. However, some newer TVs and players do not play AVI with H.264, or only with limitations. Test on your device first.'));
  const sec = c.dur * c.fps * c.W * c.H / (1920 * 1080 * 40);
  if (sec > 120) warns.push(T(`Das Erzeugen dauert voraussichtlich mehrere Minuten (grob ${Math.round(sec / 60)}–${Math.round(sec / 30)} min). Seite währenddessen offen lassen.`, `Generating will probably take several minutes (roughly ${Math.round(sec / 60)}–${Math.round(sec / 30)} min). Keep the page open meanwhile.`));
  if (c.cont === 'mkv' && 1000 * c.fd % c.fn !== 0) warns.push(T('MKV speichert Zeitstempel in ganzen Millisekunden. Bei dieser Bildrate liegen die Bild-Zeitstempel bis 0,5 ms neben der exakten Zeit. Für exakte Messungen 25 oder 50 fps oder M2TS verwenden.', 'MKV stores timestamps in whole milliseconds. At this frame rate the frame timestamps can be up to 0.5 ms off the exact time. For exact measurements use 25 or 50 fps or M2TS.'));
  return { errs, warns };
}
// Abtastraten im A/V-Sync-Reiter je Codec und Container (M2TS = Blu-ray-Vorgaben)
function vRates(codec, cont) {
  const m2 = cont === 'm2ts';
  return { pcm: m2 ? [48000, 96000, 192000] : [44100, 48000, 88200, 96000, 192000],
    truehd: m2 ? [48000, 96000, 192000] : [44100, 48000, 88200, 96000, 192000],
    aac: [44100, 48000, 88200, 96000],
    ac3: m2 ? [48000] : [44100, 48000], eac3: m2 ? [48000] : [44100, 48000], dts: m2 ? [48000] : [44100, 48000] }[codec] || [48000];
}
const kHzL = r => nf(r / 1000, r % 1000 ? 1 : 0) + ' kHz';
function vOnChange(which) {
  const cont = $('v_cont').value;
  if (which === 'cont' || which === 'init') fillVc();
  if (which === 'cont' || which === 'init') fillSelect($('v_codec'), CONTAINERS[cont].codecs.map(k => ({ v: k, l: CODECS[k].label })), true);
  const cd = CODECS[$('v_codec').value];
  const lays = ['stereo', '5.1', '7.1'].filter(l => cd.lays.includes(l));
  if (['init', 'cont', 'codec'].includes(which)) {
    fillSelect($('v_lay'), lays.map(l => ({ v: l, l: LAYOUTS[l].label })), true);
    const oldBr = $('v_br').value;
    fillSelect($('v_br'), cd.opts, false);
    $('v_br').value = cd.opts.some(o => o.v === oldBr) && which !== 'codec' ? oldBr : cd.def($('v_lay').value);
  }
  if (which === 'lay' && !cd.perCh && !cd.lossless) $('v_br').value = cd.def($('v_lay').value);
  if (['init', 'cont', 'codec'].includes(which)) {
    const rates = vRates($('v_codec').value, cont), old = Number($('v_sr').value) || 48000;
    fillSelect($('v_sr'), rates.map(r => ({ v: String(r), l: kHzL(r) })), true);
    $('v_sr').value = String(rates.includes(old) ? old : rates.includes(48000) ? 48000 : rates[0]);
  }
  chkBoxes($('v_chs'), LAYOUTS[$('v_lay').value].ch, 'vch', n => n !== 'LFE');
  vRefresh();
}
function vRefresh() {
  flUI('v');
  const c = vCfg(), { errs, warns } = vValidate(c);
  renderMsgs($('v_msgs'), errs, warns);
  $('v_go').disabled = !st.engineReady || st.busy || errs.length > 0;
  syncUI(c); vDraw(c); vPreview(c);
}
/* Chips instead of short drop-down lists: the <select> stays the source of truth (hidden), the chips mirror it. */
function syncChips() {
  document.querySelectorAll('#fv select.chipsel').forEach((sel) => {
    let box = sel.nextElementSibling;
    if (!box || !box.classList.contains('chips')) {
      box = document.createElement('div'); box.className = 'chips'; box.setAttribute('role', 'radiogroup'); sel.after(box);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('.chip'); if (!b || sel.value === b.dataset.v) return;
        sel.value = b.dataset.v;
        sel.dispatchEvent(new Event('change', { bubbles: true })); sel.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    const sig = [...sel.options].map(o => o.value + '=' + o.textContent).join('|');
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.innerHTML = [...sel.options].map(o => `<button type="button" class="chip" role="radio" data-v="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
    }
    box.querySelectorAll('.chip').forEach(b => { const on = b.dataset.v === sel.value; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  });
}
// short summaries in the card headers, unit text of the flash duration
function syncUI(c) {
  syncChips();
  if (!$('v_hsA')) return;   // only in the card layout
  const cd = CODECS[c.codec], L = LAYOUTS[c.lay], opt = $('v_br').selectedOptions[0];
  $('v_hsA').textContent = [c.cont.toUpperCase(), cd.label.split(' –')[0].split(' (')[0], kHzL(c.SR), opt ? opt.textContent : '', L.label].filter(Boolean).join(' · ');
  const fpsTxt = $('v_fps').selectedOptions[0] ? $('v_fps').selectedOptions[0].textContent : '';
  $('v_hsB').textContent = `${c.H}p · ${fpsTxt} fps · ${Number.isFinite(c.dur) ? nf(c.dur, 0) : '–'} s`;
  const onOff = v => v ? T('an', 'on') : T('aus', 'off');
  $('v_hsC').textContent = `${T('Infotafel', 'Info card')} ${onOff(c.slate)} · ${T('Framezähler', 'Frame counter')} ${onOff(c.cnt)} · ${T('Rauschteppich', 'Noise floor')} ${c.fl.on ? flName(c.fl) : onOff(false)}`;
  const fl = Number.isFinite(c.flen) ? c.flen : 1;
  $('v_flenU').textContent = T(`Frame${fl > 1 ? 's' : ''} (${nf(fl * 1000 / c.fps, 1)} ms)`, `frame${fl > 1 ? 's' : ''} (${nf(fl * 1000 / c.fps, 1)} ms)`);
}
function vDraw(c) {
  const svg = $('v_svg'), W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  const ok = Number.isFinite(c.flen) && c.flen >= 1 && Number.isFinite(c.fps);
  const flen = ok ? Math.min(c.flen, 12) : 2, frameMs = 1000 / c.fps, off = Number.isFinite(c.off) ? c.off : 0;
  const nF = Math.max(8, Math.min(24, Math.floor(W / 26))), pre = Math.floor((nF - flen) / 2), x0 = 8, x1 = W - 8, fw = (x1 - x0) / nF;
  const msToX = ms => x0 + (ms / frameMs + pre) * fw;
  const compact = H < 140;   // small rough preview: no labels under the curve
  let s = `<text class="tx" x="${x0}" y="${H < 140 ? 15 : 20}">${T('Bild', 'Picture')}</text>`;
  // geometry of the original; a tighter variant for small previews
  const fy = compact ? 20 : 30, fh = H * (compact ? 0.28 : 0.3);
  for (let i = 0; i < nF; i++) { const on = i >= pre && i < pre + flen; s += `<rect x="${x0 + i * fw + 1.5}" y="${fy}" width="${fw - 3}" height="${fh}" class="fr${on ? ' on' : ''}"/>`; }
  const yA = fy + fh + (compact ? 20 : 34), amp = compact ? Math.min(40, (H - yA - 4) / 2) : Math.min(40, H * 0.14), yM = yA + amp + (compact ? 2 : 6);
  s += `<text class="tx" x="${x0}" y="${yA - (compact ? 6 : 10)}">${T('Ton', 'Audio')}</text>`;
  const xa = msToX(off), xb = msToX(off + flen * frameMs), cyc = Math.min(((c.freq || 1000) * flen * frameMs) / 1000, Math.abs(xb - xa) / 3), steps = Math.max(2, Math.round(cyc * 8));
  let p = `M${x0},${yM} L${Math.max(x0, Math.min(x1, xa))},${yM}`;
  for (let i = 0; i <= steps; i++) { const x = xa + (xb - xa) * i / steps; if (x < x0 || x > x1) continue; p += ` L${x.toFixed(1)},${(yM - Math.sin(i / steps * cyc * 2 * Math.PI) * amp).toFixed(1)}`; }
  p += ` L${Math.min(x1, Math.max(x0, xb))},${yM} L${x1},${yM}`;
  if (c.fl && c.fl.on) { const hb = Math.max(2, amp * Math.pow(10, (c.fl.lvl - 3.0103 * 0 - c.lvl) / 20) * (c.fl.type === 'sine' ? Math.SQRT2 : 3));
    s += `<rect x="${x0}" y="${(yM - hb).toFixed(1)}" width="${x1 - x0}" height="${(2 * hb).toFixed(1)}" class="bgf"/>`;
    s += `<text x="${x1}" y="${(compact ? yA - 6 : yM + amp + 18).toFixed(1)}" text-anchor="end" class="tx2">${esc(T('Hintergrund: ', 'Background: ') + flName(c.fl) + ' ' + nf(c.fl.lvl, 0) + ' dBFS RMS')}</text>`; }
  s += `<path class="wv" d="${p}"/>`;
  const xf = msToX(0); s += `<line x1="${xf}" y1="${compact ? 16 : 26}" x2="${xf}" y2="${compact ? H - 2 : H - 24}" class="mk"/>`;
  const lab = off === 0 ? T('Blitz und Ton beginnen gleichzeitig', 'Flash and tone start together') : `${T('Ton', 'Audio')} ${off > 0 ? '+' : ''}${nf(off, 0)} ms`;
  const anc = xf > W * 0.6 ? 'end' : 'start';
  if (!compact) s += `<text x="${xf + (anc === 'end' ? -8 : 8)}" y="${H - 6}" text-anchor="${anc}" class="tx">${esc(lab)}</text>`;
  svg.innerHTML = s;
  if (ok) {
    const { N, ev } = vEvents(c), L = LAYOUTS[c.lay];
    $('v_sum').textContent = (c.slate ? T('2 s Infotafel + ', '2 s info card + ') : '') + T(`${ev.length} Blitze · je ${c.flen} Frame${c.flen > 1 ? 's' : ''} = ${nf(c.flen * frameMs)} ms · ${N} Frames · Ton ${c.freq} Hz, ${nf(c.lvl, 1)} dBFS auf ${c.act.map(i => chName(L.ch[i])).join(', ') || '–'}`,
      `${ev.length} flashes · ${c.flen} frame${c.flen > 1 ? 's' : ''} each = ${nf(c.flen * frameMs)} ms · ${N} frames · tone ${c.freq} Hz, ${nf(c.lvl, 1)} dBFS on ${c.act.map(i => chName(L.ch[i])).join(', ') || '–'}`) + (c.fl.on ? T(` · Hintergrund: ${flName(c.fl)} ${nf(c.fl.lvl, 1)} dBFS RMS (nicht auf LFE)`, ` · background: ${flName(c.fl)} ${nf(c.fl.lvl, 1)} dBFS RMS (not on LFE)`) : '');
  }
}

function vBuild(c) {
  const cd = CODECS[c.codec], L = LAYOUTS[c.lay], C = L.ch.length, SR = c.SR;
  const { N, S, P, ev } = vEvents(c);
  const nS = Math.round(N * c.fd * SR / c.fn);
  const offS = Math.round(c.off * SR / 1000), A = Math.pow(10, c.lvl / 20);
  const bLen = Math.round(c.flen * c.fd * SR / c.fn);
  const sk = ev.map(e => Math.round(e * c.fd * SR / c.fn) + offS);
  const buf = new Float32Array(nS * C);
  for (const s of sk) for (const ch of c.act) addBurst(buf, C, ch, s, bLen, c.freq, SR, A);
  const flStart = Math.round(S * c.fd * SR / c.fn) + (S ? Math.round(0.1 * SR) : 0), flEnd = nS;   // 0,1 s Abstand zur Infotafel (verlustbehaftete Codecs: kein Vorecho in die Tafel)
  const flClip = c.fl.on ? flAdd(buf, C, flChans(c, L), flStart, flEnd, c.fl, SR) : 0;
  advance(buf, C, cd.D);
  const fpsTxt = (Math.round(c.fps * 1000) / 1000).toString().replace('.', '_');
  const brTxt = c.codec === 'pcm' ? `${c.br}bit` : c.codec === 'truehd' ? '' : `${cd.perCh ? c.br * C : c.br}k`;
  const vk = AV_VC[c.vcodec];
  const name = `avsync_${c.H}p${fpsTxt}${vk.tag ? '_' + vk.tag : ''}_flash${c.flen}fr_${c.freq}Hz_${c.codec}${brTxt ? '-' + brTxt : ''}_${c.SR / 1000}k_${c.lay}${c.off ? `_off${c.off}ms` : ''}${flTag(c.fl)}.${c.cont}`;
  const out = 'out.' + c.cont;
  const rawIn = ['-f', 'f32le', '-ar', String(SR), '-ch_layout', L.ff, '-i', 'in.raw'];
  const steps = [];
  let aIn, aCodec;
  if (c.codec === 'pcm') {
    aIn = rawIn;
    aCodec = c.cont === 'm2ts' ? ['-c:a', 'pcm_bluray', '-sample_fmt', c.br === '16' ? 's16' : 's32'] : ['-c:a', PCM_ENC(c.cont, c.br)];
  } else {
    steps.push({ label: T('Ton kodieren', 'Encoding audio'), w: 1, args: ['-hide_banner', '-y', ...rawIn, '-c:a', cd.enc, ...(cd.strict ? ['-strict', '-2'] : []), ...(c.codec === 'truehd' ? [] : ['-b:a', (cd.perCh ? c.br * C : c.br) + 'k']), '-f', cd.es, 'a.es'] });
    aIn = ['-f', cd.esIn || cd.es, '-i', 'a.es'];
    aCodec = ['-c:a', 'copy', ...(cd.strict ? ['-strict', '-2'] : [])];
  }
  const Pstr = P.toPrecision(17);
  const m = `(n-${S})`;
  const en = `between(${m}-round(round(${m}/${Pstr})*${Pstr}),0,${c.flen - 1})*gte(round(${m}/${Pstr}),1)`;
  const fs = Math.round(c.H / 24);
  let vf = `trim=end_frame=${N},drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='${en}'`;
  const files = [];
  if (S) {
    const lines = slateLines(c), maxLen = Math.max(...lines.map(l => l.length));
    const sfs = Math.floor(Math.min(c.H * 0.9 / (lines.length * 1.45), c.W * 0.9 / (0.602 * maxLen)));
    const lh = Math.round(sfs * 1.45), y0 = Math.round((c.H - lh * lines.length) / 2), x = Math.round((c.W - 0.602 * sfs * maxLen) / 2);
    lines.forEach((l, i) => {
      files.push({ name: `/s${i}.txt`, data: new TextEncoder().encode(l) });
      vf += `,drawtext=fontfile=/f.ttf:textfile=/s${i}.txt:expansion=none:fontcolor=${i === 0 ? '0x00C47D' : 'white'}:fontsize=${sfs}:x=${x}:y=${y0 + i * lh}:enable='lt(n,${S})'`;
    });
  }
  if (c.cnt) vf += `,drawtext=fontfile=/f.ttf:text='Frame %{frame_num}  %{pts\\:hms}':fontcolor=0x808080:fontsize=${fs}:x=${fs}:y=h-${2 * fs}`;
  vf += ',format=' + pixFmt(vk.bits, vk.chroma);
  const gop = Math.round(c.fps);
  steps.push({ label: T('Video kodieren und zusammenführen', 'Encoding video and muxing'), w: 6, args: ['-hide_banner', '-y', '-f', 'lavfi', '-i', `color=c=black:s=${c.W}x${c.H}:r=${c.fn}/${c.fd}`, ...aIn,
    '-map', '0:v:0', '-map', '1:a:0', '-vf', vf,
    ...vEncArgs({ vc: vk.vc, bits: vk.bits, chroma: vk.chroma, gop, q: 'av' }),
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', ...aCodec, '-disposition:v:0', 'default', '-disposition:a:0', 'default', 
    ...(c.cont === 'm2ts' ? ['-f', 'mpegts', '-mpegts_m2ts_mode', '1'] : ['mp4', 'mov'].includes(c.cont) ? ['-movflags', '+faststart'] : []), out] });
  return { kind: 'video', vk, c, cd, L, C, SR, N, S, ev, sk, bLen, A, offS, nS, buf, name, out, steps, files, inputs: c.cnt || S ? ['font'] : [], flStart, flEnd, flClip };
}


/* ------------------------------------------------------------------ Extra: preview of the pictures
   Same layout maths and font as the ffmpeg filter above (drawtext), scaled down. */
let previewFont = null;
async function loadPreviewFont() {
  if (previewFont) return previewFont;
  previewFont = (async () => {
    try { const f = new FontFace('AVSlate', await AA.assetBytes('dejavu-sans-mono.ttf')); await f.load(); document.fonts.add(f); return true; }
    catch (e) { return false; }
  })();
  return previewFont;
}
const pad2 = n => String(n).padStart(2, '0');
function hms(t) { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t - h * 3600 - m * 60; return `${pad2(h)}:${pad2(m)}:${s.toFixed(3).padStart(6, '0')}`; }
function vPreview(c) {
  const box = $('v_prev'); if (!box || !box.offsetParent) return;
  const ok = [c.W, c.H, c.fps, c.flen, c.intv, c.dur].every(Number.isFinite) && c.flen >= 1 && c.intv > 0 && c.dur > 0;
  if (!ok) return;
  const { S, ev } = vEvents(c), fe = ev.length ? ev[0] : S, nb = Math.max(S, fe - Math.max(1, Math.round(c.fps / 2)));
  const items = [];
  if (S) items.push({ kind: 'slate', n: 0, lab: T('Infotafel (2 s)', 'Info card (2 s)') });
  items.push({ kind: 'black', n: nb, lab: T('zwischen den Blitzen', 'between flashes') });
  items.push({ kind: 'flash', n: fe, lab: T(`Blitz (Frame ${fe})`, `flash (frame ${fe})`) });
  box.innerHTML = items.map((it, i) => `<figure><canvas data-i="${i}"></canvas><figcaption>${esc(it.lab)}</figcaption></figure>`).join('');
  const fam = document.fonts && document.fonts.check('10px AVSlate') ? 'AVSlate' : 'monospace';
  box.querySelectorAll('canvas').forEach((cv) => {
    const it = items[+cv.dataset.i], w = cv.clientWidth || 200, h = Math.round(w * c.H / c.W), dpr = window.devicePixelRatio || 1;
    cv.style.height = h + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'), k = cv.width / c.W;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = it.kind === 'flash' ? '#ebebeb' : '#101010'; g.fillRect(0, 0, c.W, c.H);   // video levels 235 / 16
    g.textBaseline = 'top';
    if (it.kind === 'slate') {
      const lines = slateLines(c), maxLen = Math.max(...lines.map(l => l.length));
      const sfs = Math.floor(Math.min(c.H * 0.9 / (lines.length * 1.45), c.W * 0.9 / (0.602 * maxLen)));
      const lh = Math.round(sfs * 1.45), y0 = Math.round((c.H - lh * lines.length) / 2), x = Math.round((c.W - 0.602 * sfs * maxLen) / 2);
      g.font = `${sfs}px ${fam}`;
      lines.forEach((l, i) => { g.fillStyle = i === 0 ? '#00c47d' : '#ebebeb'; g.fillText(l, x, y0 + i * lh); });
    }
    if (c.cnt) {
      const fs = Math.round(c.H / 24);
      g.font = `${fs}px ${fam}`; g.fillStyle = '#808080';
      g.fillText(`Frame ${it.n}  ${hms(it.n * c.fd / c.fn)}`, fs, c.H - 2 * fs);
    }
  });
}

/* ------------------------------------------------------------------ wiring */
async function go(pfx) {
  if (st.busy) return;
  st.busy = true; vRefresh();
  try {
    lastRep[pfx] = null; renderReport(pfx); $(pfx + '_prog').style.width = '0';
    setStatus(pfx, () => T('Starte Encoder …', 'Starting encoder …'));
    await Engine.init(); st.fontWritten = false;
    const job = vBuild(vCfg());
    await runJob(job, pfx);
  } catch (e) {
    const msg = String(e.message || e); lastRep[pfx] = { err: () => msg }; renderReport(pfx);
  } finally { Engine.close(); st.busy = false; vRefresh(); }
}

let sysMsg = () => T('Lade Encoder …', 'Loading encoder …');
function engineState() {
  const s = $('v_sys');
  s.innerHTML = sysMsg ? sysMsg() : esc(T('Encoder: ', 'Encoder: ')) + '<b>ffmpeg ' + esc(st.version || '') + '</b>' + esc(T(' (lokal, WebAssembly)', ' (local, WebAssembly)'));
}
function relabel() {
  fillVc();
  fillSelect($('v_codec'), CONTAINERS[$('v_cont').value].codecs.map(k => ({ v: k, l: CODECS[k].label })), true);
  { const cd = CODECS[$('v_codec').value]; const keep = $('v_br').value; fillSelect($('v_br'), cd.opts, true); $('v_br').value = keep; }
  { const keep = $('v_sr').value; fillSelect($('v_sr'), vRates($('v_codec').value, $('v_cont').value).map(r => ({ v: String(r), l: kHzL(r) })), true); $('v_sr').value = keep; }
  chkBoxes($('v_chs'), LAYOUTS[$('v_lay').value].ch, 'vch', n => n !== 'LFE');
}

function init() {
  $('fv').addEventListener('submit', ev => ev.preventDefault());
  $('v_cont').addEventListener('change', () => vOnChange('cont'));
  $('v_codec').addEventListener('change', () => vOnChange('codec'));
  $('v_lay').addEventListener('change', () => vOnChange('lay'));
  $('fv').addEventListener('input', ev => { if (!['v_cont', 'v_codec', 'v_lay'].includes(ev.target.id)) vRefresh(); });
  $('v_go').addEventListener('click', () => go('v'));
  // redraw when the picture box or the timeline itself changes size
  { const ro = new ResizeObserver(() => { if ($('v_svg').clientWidth) { const c = vCfg(); vDraw(c); vPreview(c); } }); ro.observe($('v_center')); ro.observe($('v_svg').parentNode); }
  vOnChange('init');
  engineState(); renderReport('v');
  loadPreviewFont().then(() => vPreview(vCfg()));
  // check once that the encoder starts in this browser (like the original), then free it again
  (async () => {
    try {
      if (typeof WebAssembly === 'undefined' || typeof DecompressionStream === 'undefined' || typeof Worker === 'undefined') throw new Error('old');
      while (st.checking) await new Promise(r => setTimeout(r, 200));   // another generator is checking right now
      if (!st.engineReady) { st.checking = true; try { await Engine.init(); st.version = Engine.version; st.engineReady = true; } finally { st.checking = false; } }
      sysMsg = null;
    } catch (e) {
      const m = String(e.message || e);
      sysMsg = () => `<span class="bad">● ${esc((m === 'old' ? T('Dieser Browser ist zu alt (WebAssembly, Worker oder DecompressionStream fehlt). ', 'This browser is too old (WebAssembly, Worker or DecompressionStream missing). ')
        : T('Der Encoder konnte in diesem Browser nicht gestartet werden (', 'The encoder could not be started in this browser (') + m + '). ') + OK_BROWSERS())}</span>`;
    } finally { if (!st.busy) Engine.close(); }
    engineState(); vRefresh();
  })();
}
function onLang() {
  relabel(); vRefresh(); engineState();
  renderReport('v'); if (lastStatus.v) $('v_status').textContent = lastStatus.v();
}

AA.avsync = { vCfg, vEvents, vValidate, vBuild, go };
AA.suite.register({ id: 'av-sync', init, show() { const c = vCfg(); vDraw(c); vPreview(c); }, onLang, onTheme() { vRefresh(); } });
})(globalThis.AA = globalThis.AA || {});
