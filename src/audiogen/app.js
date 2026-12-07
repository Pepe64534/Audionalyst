/* Audio generator: test tones, sweeps, noise, channel ident, beep sequences and silence as audio file
   (or MKV/M2TS with a picture). Taken over 1:1 from the "Audio" tab of testfile-generator.html,
   in the layout of the A/V-sync generator, with the suite's ffmpeg, theme and language.
   Every file is decoded again after generating and measured (report on the right). */
(function (AA) {
'use strict';
const GN = AA.gen, { breath, breathStart } = AA.gen;
const { $, T, nf, st, Engine, OK_BROWSERS, esc, MAX_RAW, LAYOUTS, CODECS, chName, fillSelect, chkBoxes, activeCh, num, renderMsgs,
  rng, gauss, biquad, runBiquad, BW4, addBurst, advance, flCfg, flUI, flChans, flName, flTag, flValidate, flAdd, flVerify, M2TS24,
  lastRep, lastStatus, setStatus, runJob, renderReport, row, SOLL, onsetNear, toneAmp, peakIn, decodeAudio, silentCheck, dBv, fdB, fft, estFreq } = GN;

/* ------------------------------------------------------------------ AUDIO */
function aCfg() {
  return {
    sig: $('a_sig').value, freq: num('a_freq'), f1: num('a_f1'), f2: num('a_f2'), ntype: $('a_ntype').value,
    lvl: num('a_lvl'), rms: num('a_rms'), hp: num('a_hp'), lp: num('a_lp'), corr: $('a_corr').value === '1',
    intv: num('a_int'), blen: num('a_blen'), gap: num('a_gap'), dur: num('a_dur'), pre: num('a_pre'),
    btype: $('a_btype').value, bon: num('a_bon'), bcyc: num('a_bcyc'), boff: num('a_boff'), bbase: num('a_bbase'),
    codec: $('a_codec').value, br: $('a_br').value, SR: Number($('a_sr').value), lay: $('a_lay').value,
    act: activeCh($('a_chs')), out: $('a_out').value, fl: flCfg('a'),
    pic: $('a_pic').value, W: Number($('a_res').value.split('x')[0]), H: Number($('a_res').value.split('x')[1])
  };
}
function aValidate(c) {
  const errs = [], warns = [], cd = CODECS[c.codec], L = LAYOUTS[c.lay];
  const chk = (ok, m) => { if (!ok) errs.push(m); };
  const nyq = c.SR / 2;
  chk(c.dur >= 1 && c.dur <= 3600, T('Länge: 1 bis 3600 s.', 'Length: 1 to 3600 s.'));
  chk(c.pre >= 0.1 && c.pre <= 10, T('Stille am Anfang: 0,1 bis 10 s.', 'Leading silence: 0.1 to 10 s.'));
  chk(c.pre < c.dur, T('Die Stille am Anfang muss kürzer als die Gesamtlänge sein.', 'The leading silence must be shorter than the total length.'));
  if (c.sig !== 'silence') chk(c.act.length > 0, T('Mindestens einen Kanal auswählen.', 'Select at least one channel.'));
  const bSine = c.sig === 'burst' && c.btype !== 'noise';
  if (['sine', 'beeps', 'ident'].includes(c.sig) || bSine) chk(c.freq >= 10 && c.freq < nyq * 0.95, T(`Frequenz: 10 Hz bis ${nf(nyq * 0.95, 0)} Hz (bei ${nf(c.SR / 1000, c.SR % 1000 ? 1 : 0)} kHz Abtastrate).`, `Frequency: 10 Hz to ${nf(nyq * 0.95, 0)} Hz (at ${nf(c.SR / 1000, c.SR % 1000 ? 1 : 0)} kHz sample rate).`));
  if (['sine', 'sweep', 'beeps', 'ident'].includes(c.sig) || bSine) chk(c.lvl >= -80 && c.lvl <= -0.5, T('Pegel: −80 bis −0,5 dBFS.', 'Level: −80 to −0.5 dBFS.'));
  if (c.sig === 'sweep') { chk(c.f1 >= 10 && c.f2 >= 10 && c.f1 < nyq * 0.95 && c.f2 < nyq * 0.95, T(`Sweep-Frequenzen: 10 Hz bis ${nf(nyq * 0.95, 0)} Hz.`, `Sweep frequencies: 10 Hz to ${nf(nyq * 0.95, 0)} Hz.`)); chk(c.f2 / c.f1 >= 1.1 || c.f1 / c.f2 >= 1.1, T('Start- und Endfrequenz müssen sich mindestens um 10 % unterscheiden.', 'Start and end frequency must differ by at least 10 %.')); chk(c.dur - c.pre >= 1, T('Sweep braucht mindestens 1 s.', 'A sweep needs at least 1 s.')); }
  if (c.sig === 'noise') {
    chk(c.rms >= -60 && c.rms <= -10, T('Rauschpegel: −60 bis −10 dBFS RMS (Spitzen liegen ca. 12–14 dB höher).', 'Noise level: −60 to −10 dBFS RMS (peaks are approx. 12–14 dB higher).'));
    chk(c.hp === 0 || (c.hp >= 10 && c.hp < nyq * 0.9), T('Hochpass: 0 (aus) oder 10 Hz bis unter Nyquist.', 'High-pass: 0 (off) or 10 Hz up to below Nyquist.'));
    chk(c.lp === 0 || (c.lp >= 20 && c.lp < nyq * 0.95), T(`Tiefpass: 0 (aus) oder 20 Hz bis ${nf(nyq * 0.95, 0)} Hz.`, `Low-pass: 0 (off) or 20 Hz to ${nf(nyq * 0.95, 0)} Hz.`));
    if (c.hp && c.lp) chk(c.lp >= c.hp * 2, T('Tiefpass muss mindestens eine Oktave über dem Hochpass liegen.', 'The low-pass must be at least one octave above the high-pass.'));
    chk(c.dur - c.pre >= 2, T('Rauschen braucht mindestens 2 s für eine verlässliche Prüfung.', 'Noise needs at least 2 s for a reliable check.'));
  }
  if (c.sig === 'beeps') { chk(c.intv >= 0.1 && c.intv <= 60, T('Intervall: 0,1 bis 60 s.', 'Interval: 0.1 to 60 s.')); chk(c.blen >= 5 && c.blen / 1000 < c.intv / 2, T('Tonlänge: ab 5 ms und kürzer als das halbe Intervall.', 'Tone length: at least 5 ms and shorter than half the interval.')); }
  if (c.sig === 'ident') { chk(c.blen >= 20 && c.blen <= 5000, T('Tonlänge: 20 bis 5000 ms.', 'Tone length: 20 to 5000 ms.')); chk(c.gap >= 50, T('Pause: mindestens 50 ms.', 'Gap: at least 50 ms.')); chk(c.pre + (c.blen + c.gap) / 1000 * Math.max(1, c.act.length) <= c.dur, T('Länge reicht nicht für einen Durchlauf über alle gewählten Kanäle.', 'Length is not enough for one pass over all selected channels.')); }
  if (c.sig === 'burst') {
    if (c.btype === 'noise') chk(c.rms >= -60 && c.rms <= -10, T('Rauschpegel: −60 bis −10 dBFS RMS (Spitzen liegen ca. 12–14 dB höher).', 'Noise level: −60 to −10 dBFS RMS (peaks are approx. 12–14 dB higher).'));
    if (c.btype === 'shaped') chk(c.bcyc >= 1 && c.bcyc <= 1000 && Math.round(c.bcyc * 2) === c.bcyc * 2, T('Perioden pro Burst: 1 bis 1000, in halben Schritten.', 'Cycles per burst: 1 to 1000, in half steps.'));
    else chk(c.bon >= (c.btype === 'noise' ? 10 : 2) && c.bon <= 10000, T(`Burst-Dauer: ${c.btype === 'noise' ? 10 : 2} bis 10000 ms.`, `Burst duration: ${c.btype === 'noise' ? 10 : 2} to 10000 ms.`));
    chk(c.boff >= 1 && c.boff <= 60000, T('Pause: 1 bis 60000 ms.', 'Pause: 1 to 60000 ms.'));
    if (c.btype !== 'shaped') chk(c.bbase === 0 || (c.bbase >= 1 && c.bbase <= 60), T('Grundpegel: 0 (Stille) oder 1 bis 60 dB unter dem Burst.', 'Base level: 0 (silence) or 1 to 60 dB below the burst.'));
    const onS = c.btype === 'shaped' ? c.bcyc / c.freq : c.bon / 1000;
    if (Number.isFinite(onS) && Number.isFinite(c.boff)) chk(c.pre + onS <= c.dur, T('Die Länge reicht nicht für einen Burst.', 'The length is not enough for one burst.'));
    if (c.btype === 'noise' && c.boff < 20 && !c.bbase) warns.push(T('Sehr kurze Pause: Zählen und Pegel der Bursts lassen sich nur grob prüfen.', 'Very short pause: counting and levels of the bursts can only be checked roughly.'));
  }
  const lfe = c.act.some(i => L.ch[i] === 'LFE');
  if (lfe && cd.lfeMax && c.sig !== 'silence') {
    if (['noise', 'sweep'].includes(c.sig) || (c.sig === 'burst' && c.btype === 'noise')) errs.push(T(`Der LFE-Kanal überträgt bei ${cd.label.split(' –')[0]} nur bis ${cd.lfeMax} Hz. Rauschen/Sweep auf LFE wäre hier nicht prüfbar. LFE abwählen oder verlustfreies Format nehmen.`, `With ${cd.label.split(' –')[0]} the LFE channel only carries up to ${cd.lfeMax} Hz. Noise/sweep on LFE could not be verified. Deselect LFE or use a lossless format.`));
    else if (c.freq > cd.lfeMax) errs.push(T(`Der LFE-Kanal überträgt bei ${cd.label.split(' –')[0]} nur bis ${cd.lfeMax} Hz. Bei ${c.freq} Hz käme dort kein Ton an.`, `With ${cd.label.split(' –')[0]} the LFE channel only carries up to ${cd.lfeMax} Hz. At ${c.freq} Hz no tone would arrive there.`));
  }
  if (c.out === 'm2ts') {
    if (c.codec === 'pcm' || c.codec === 'truehd') chk([48000, 96000, 192000].includes(c.SR), T(`${cd.label.split(' –')[0]} in M2TS (Blu-ray) erlaubt nur 48, 96 oder 192 kHz.`, `${cd.label.split(' –')[0]} in M2TS (Blu-ray) only allows 48, 96 or 192 kHz.`));
    else chk(c.SR === 48000, T('In M2TS (Blu-ray) bitte 48 kHz verwenden.', 'Please use 48 kHz in M2TS (Blu-ray).'));
    if (c.codec === 'pcm' && c.SR === 192000 && c.lay === '7.1') errs.push(T('PCM mit 192 kHz in M2TS: Blu-ray erlaubt höchstens 6 Kanäle (5.1). Für 7.1 bitte 96 kHz, MKV oder WAV verwenden.', 'PCM at 192 kHz in M2TS: Blu-ray allows at most 6 channels (5.1). For 7.1 please use 96 kHz, MKV or WAV.'));
  }
  if (c.out === 'm2ts' && c.codec === 'pcm' && c.lay === '7.1' && c.br === '24') errs.push(T('PCM 24 Bit mit 7.1 in M2TS: FFmpeg erzeugt hier nachweislich fehlerhafte Daten. Bitte 16 Bit, MKV oder WAV verwenden.', 'PCM 24 bit with 7.1 in M2TS: FFmpeg demonstrably produces corrupt data here. Please use 16 bit, MKV or WAV.'));
  if (c.out === 'm2ts' && c.codec === 'pcm' && c.br === '24' && c.lay !== '7.1') warns.push(M2TS24());
  if (c.out === 'm2ts' && c.codec === 'pcm' && c.lay === 'mono') warns.push(T('Mono-PCM in M2TS ist ungewöhnlich; manche Player erwarten mindestens Stereo.', 'Mono PCM in M2TS is unusual; some players expect at least stereo.'));
  const raw = Math.round(c.dur * c.SR) * L.ch.length * 4;
  if (raw > MAX_RAW) errs.push(T(`Zu lang für den Browser-Speicher. Bei ${L.label} und ${nf(c.SR / 1000, c.SR % 1000 ? 1 : 0)} kHz maximal ${Math.floor(MAX_RAW / (c.SR * L.ch.length * 4))} s.`, `Too long for browser memory. With ${L.label} at ${nf(c.SR / 1000, c.SR % 1000 ? 1 : 0)} kHz at most ${Math.floor(MAX_RAW / (c.SR * L.ch.length * 4))} s.`));
  if (c.out !== 'file' && (c.SR > 96000 || c.SR === 88200)) warns.push(T(`${nf(c.SR / 1000, c.SR % 1000 ? 1 : 0)} kHz: Die Datei wird hier vollständig geprüft. Nicht jeder Player, Fernseher und jede Soundbar nimmt diese Abtastrate an; manche rechnen sie auf 48 kHz um. Vorher am Gerät testen.`, `${nf(c.SR / 1000, c.SR % 1000 ? 1 : 0)} kHz: the file is fully checked here. Not every player, TV and soundbar accepts this sample rate; some convert it to 48 kHz. Test on your device first.`));
  if (cd.warn) warns.push(cd.warn);
  if (!cd.lossless && c.codec !== 'mp3') warns.push(T('Verlustbehafteter Codec: Pegel werden mit ±0,5 dB Toleranz geprüft.', 'Lossy codec: levels are checked with ±0.5 dB tolerance.'));
  if (c.sig === 'beeps') flValidate(c, errs, warns, c.lvl, c.freq);
  if (c.out !== 'file' && c.pic === 'img' && !aImg) errs.push(aImgErr ? aImgErr() : T('Bitte ein Bild auswählen (oder unter „Bild“ etwas anderes einstellen).', 'Please choose an image (or select something else under “Picture”).'));
  if (c.sig === 'noise' && !cd.lossless) warns.push(T('Rauschen mit verlustbehaftetem Codec: Die Pegel- und Spektrumsprüfung ist weniger streng (±0,5 dB bzw. ±1 dB/Oktave).', 'Noise with a lossy codec: the level and spectrum checks are less strict (±0.5 dB and ±1 dB/octave).'));
  return { errs, warns };
}
function aOnChange(which) {
  const sig = $('a_sig').value;
  const bt = $('a_btype').value;
  document.querySelectorAll('#fa [data-for]').forEach(el => { el.hidden = !el.dataset.for.split(' ').includes(sig) || (sig === 'burst' && el.dataset.bt && !el.dataset.bt.split(' ').includes(bt)); });
  if (which === 'init') fillSelect($('a_codec'), Object.entries(CODECS).map(([k, v]) => ({ v: k, l: v.label })), false);
  const cd = CODECS[$('a_codec').value];
  if (['init', 'codec'].includes(which)) {
    fillSelect($('a_sr'), cd.rates.map(r => ({ v: String(r), l: nf(r / 1000, r % 1000 ? 1 : 0) + ' kHz' })), true);
    if (!cd.rates.includes(Number($('a_sr').value))) $('a_sr').value = cd.rates.includes(48000) ? '48000' : String(cd.rates[0]);
    fillSelect($('a_lay'), cd.lays.map(l => ({ v: l, l: LAYOUTS[l].label })), true);
    fillSelect($('a_br'), cd.opts, false); $('a_br').value = cd.def($('a_lay').value);
    const outs = [{ v: 'file', l: T(`Nur Audio (.${cd.ext})`, `Audio only (.${cd.ext})`) }];
    if (!cd.audioOnly) outs.push({ v: 'mkv', l: T('MKV mit Bild', 'MKV with picture') }, { v: 'm2ts', l: T('M2TS (Blu-ray) mit Bild', 'M2TS (Blu-ray) with picture') });
    fillSelect($('a_out'), outs, true);
  }
  // lossy codecs: bitrate follows the channel count; bit depth (PCM, FLAC) stays as chosen
  if (which === 'lay' && !cd.perCh && !cd.lossless) $('a_br').value = cd.def($('a_lay').value);
  chkBoxes($('a_chs'), LAYOUTS[$('a_lay').value].ch, 'ach', n => n !== 'LFE');
  aRefresh();
}
function picUI() {
  const vid = $('a_out').value !== 'file', img = $('a_pic').value === 'img';
  document.querySelectorAll('#fa [data-out]').forEach(el => { el.hidden = !vid || (el.dataset.pic === 'img' && !img); });
  $('a_imgname').textContent = aImg ? `${aImg.name} · ${aImg.w}×${aImg.h}` : aImgErr ? aImgErr() : '';
}
function aRefresh() {
  flUI('a'); picUI();
  const c = aCfg(), { errs, warns } = aValidate(c);
  renderMsgs($('a_msgs'), errs, warns);
  $('a_go').disabled = !st.engineReady || st.busy || errs.length > 0;
  aDraw(c);
}
function aDraw(c) {
  const svg = $('a_svg'), W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  const L = LAYOUTS[c.lay], C = L.ch.length, lane = (H - 30) / C, x0 = 46, x1 = W - 10, r = rng(7);
  let s = '';
  for (let ch = 0; ch < C; ch++) {
    const y = 20 + lane * ch + lane / 2, on = c.act.includes(ch), a = Math.min(lane * 0.38, 26);
    s += `<text x="8" y="${y + 4}" class="tx">${esc(L.ch[ch])}</text>`;
    let p = `M${x0},${y}`;
    const xs = x0 + (x1 - x0) * 0.08;
    p += ` L${xs},${y}`;
    if (on && c.sig !== 'silence') {
      const span = x1 - xs;
      for (let i = 0; i <= 400; i++) {
        const t = i / 400, x = xs + span * t; let v = 0;
        if (c.sig === 'sine') v = Math.sin(t * 2 * Math.PI * 24);
        else if (c.sig === 'noise') v = Math.max(-1, Math.min(1, gauss(r) * 0.35));
        else if (c.sig === 'sweep') v = Math.sin(2 * Math.PI * 4 * (Math.exp(t * 3) - 1));
        else if (c.sig === 'beeps') v = (t * 6 % 1) < 0.15 ? Math.sin(t * 2 * Math.PI * 300) : 0;
        else if (c.sig === 'burst') { const ph = t * 5 % 1, on = 0.35, base = c.btype !== 'shaped' && c.bbase > 0 ? Math.pow(10, -c.bbase / 20) : 0;
          if (c.btype === 'shaped') v = ph < on ? (0.5 - 0.5 * Math.cos(2 * Math.PI * ph / on)) * Math.sin(2 * Math.PI * ph / on * 6.5) : 0;
          else { const e = ph < on ? 1 : base; v = c.btype === 'noise' ? e * Math.max(-1, Math.min(1, gauss(r) * 0.35)) : e * Math.sin(t * 2 * Math.PI * 300); } }
        else if (c.sig === 'ident') { const slot = Math.floor(t * Math.max(1, c.act.length) * 1.0); v = c.act[slot % c.act.length] === ch && (t * c.act.length % 1) < 0.5 ? Math.sin(t * 2 * Math.PI * 300) : 0; }
        p += ` L${x.toFixed(1)},${(y - v * a).toFixed(1)}`;
      }
    } else p += ` L${x1},${y}`;
    s += `<path d="${p}" class="wv${on ? '' : ' off'}"/>`;
  }
  svg.innerHTML = s;
  const names = { sine: T('Sinus', 'Sine'), noise: T('Rauschen', 'Noise'), sweep: 'Sweep', ident: T('Kanal-Ident', 'Channel ident'), beeps: T('Ton-Folge', 'Beep sequence'), burst: { sine: T('Sinus-Burst', 'Sine burst'), shaped: T('Geformter Burst', 'Shaped burst'), noise: T('Rausch-Burst', 'Noise burst') }[c.btype], silence: T('Stille', 'Silence') };
  $('a_sum').textContent = `${names[c.sig]} · ${CODECS[c.codec].label.split(' –')[0]} · ${nf(c.SR / 1000, c.SR % 1000 ? 1 : 0)} kHz · ${L.label} · ${c.dur} s` + (c.fl.on ? T(` · Hintergrund: ${flName(c.fl)} ${nf(c.fl.lvl, 1)} dBFS RMS`, ` · background: ${flName(c.fl)} ${nf(c.fl.lvl, 1)} dBFS RMS`) : '');
}


/* ------------------------------------------------------------------ Bild im Audio-Reiter (MKV/M2TS) */
let aImg = null, aImgErr = null;   // { name, el, w, h }
function aCardLines(c) {
  const cd = CODECS[c.codec], L = LAYOUTS[c.lay], C = L.ch.length;
  const aud = { pcm: `PCM ${c.br}-bit`, flac: `FLAC ${c.br}-bit`, aac: `AAC ${c.br * C} kbps`, ac3: `AC-3 ${c.br} kbps`, eac3: `E-AC-3 ${c.br} kbps`, dts: `DTS ${c.br} kbps`, truehd: 'TrueHD', mp3: `MP3 ${c.br} kbps` }[c.codec] || cd.enc;
  const sig = { sine: `Sine ${c.freq} Hz · ${c.lvl} dBFS`, noise: `${c.ntype === 'pink' ? 'Pink' : 'White'} noise · ${c.rms} dBFS RMS`,
    sweep: `Log sweep ${c.f1}-${c.f2} Hz · ${c.lvl} dBFS`, ident: `Channel ident ${c.freq} Hz · ${c.lvl} dBFS`,
    beeps: `Beeps ${c.freq} Hz · ${c.blen} ms / ${c.intv} s`, silence: 'Digital silence',
    burst: c.btype === 'shaped' ? `Hann burst ${c.freq} Hz · ${c.bcyc} cycles · ${c.lvl} dBFS` : c.btype === 'noise' ? `${c.ntype === 'pink' ? 'Pink' : 'White'} noise burst · ${c.rms} dBFS RMS` : `Sine burst ${c.freq} Hz · ${c.lvl} dBFS` }[c.sig];
  const lines = ['AUDIO TEST', sig];
  if (c.sig === 'noise') lines.push(`${c.hp ? 'HP ' + c.hp + ' Hz' : 'no HP'} · ${c.lp ? 'LP ' + c.lp + ' Hz' : 'no LP'} · ${c.corr ? 'identical' : 'uncorrelated'}`);
  if (c.sig === 'beeps') lines.push(`Level ${c.lvl} dBFS`);
  if (c.sig === 'burst') lines.push(`${c.btype === 'shaped' ? '' : c.bon + ' ms on · '}${c.boff} ms off${c.btype !== 'shaped' && c.bbase ? ` · base -${c.bbase} dB` : ''}`);
  if (c.sig === 'beeps' && c.fl.on) lines.push(`Floor: ${c.fl.type === 'sine' ? 'sine ' + c.fl.f + ' Hz' : c.fl.type + ' noise'} · ${c.fl.lvl} dBFS RMS`);
  lines.push(`${aud} · ${c.SR / 1000} kHz`);
  lines.push(c.sig === 'silence' ? L.label : `${L.label} · on ${c.act.map(i => L.ch[i]).join(' ')}`);
  lines.push(`${c.out.toUpperCase()} · ${c.dur} s · lead-in ${c.pre} s`);
  return lines;
}
// Bild einpassen (schwarze Ränder), als PNG in Zielauflösung
async function aImgPng(W, H) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const s = Math.min(W / aImg.w, H / aImg.h), w = Math.round(aImg.w * s), h = Math.round(aImg.h * s);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(aImg.el, Math.round((W - w) / 2), Math.round((H - h) / 2), w, h);
  const blob = await new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error(T('Bild konnte nicht umgewandelt werden.', 'Image could not be converted.')))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

function aBuild(c) {
  const cd = CODECS[c.codec], L = LAYOUTS[c.lay], C = L.ch.length, SR = c.SR;
  const N = Math.round(c.dur * SR), pre = Math.round(c.pre * SR), buf = new Float32Array(N * C);
  const exp = { sig: c.sig, act: c.act.slice(), N, pre, SR, C };
  const fade = Math.round(SR * 0.01);
  const fadeEnv = (k, len) => (k < fade ? 0.5 - 0.5 * Math.cos(Math.PI * k / fade) : k >= len - fade ? 0.5 - 0.5 * Math.cos(Math.PI * (len - k) / fade) : 1);
  const len = N - pre;
  if (c.sig === 'sine') {
    const A = Math.pow(10, c.lvl / 20); exp.A = A; exp.f = c.freq; exp.fade = fade;
    for (let k = 0; k < len; k++) { const v = A * fadeEnv(k, len) * Math.sin(2 * Math.PI * c.freq * k / SR); for (const ch of c.act) buf[(pre + k) * C + ch] = v; }
  } else if (c.sig === 'sweep') {
    const A = Math.pow(10, c.lvl / 20), T = len / SR, K = Math.log(c.f2 / c.f1);
    exp.A = A; exp.f1 = c.f1; exp.f2 = c.f2; exp.T = T; exp.fade = fade;
    for (let k = 0; k < len; k++) { const t = k / SR, ph = 2 * Math.PI * c.f1 * T / K * (Math.exp(t * K / T) - 1); const v = A * fadeEnv(k, len) * Math.sin(ph); for (const ch of c.act) buf[(pre + k) * C + ch] = v; }
  } else if (c.sig === 'noise') {
    const target = Math.pow(10, c.rms / 20); exp.rms = target; exp.ntype = c.ntype; exp.hp = c.hp; exp.lp = c.lp; exp.corr = c.corr; exp.fade = fade;
    const gen = seed => {
      const x = new Float64Array(len), r = rng(seed);
      if (c.ntype === 'white') for (let k = 0; k < len; k++) x[k] = gauss(r);
      else { // Paul Kellet, "refined" Pink-Filter
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let k = 0; k < len; k++) { const w = gauss(r);
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856; b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
          x[k] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; }
      }
      if (c.hp) for (const Q of BW4) runBiquad(x, biquad('hp', c.hp, Q, SR));
      if (c.lp) for (const Q of BW4) runBiquad(x, biquad('lp', c.lp, Q, SR));
      // Pegel: RMS im eingeschwungenen Teil (ohne Rampen, ohne die ersten 0,5 s Filtereinschwingen)
      const s0 = Math.min(len - 1, fade + Math.round(SR * 0.5)), s1 = len - fade; let acc = 0;
      for (let k = s0; k < s1; k++) acc += x[k] * x[k];
      const g = target / Math.sqrt(acc / Math.max(1, s1 - s0));
      for (let k = 0; k < len; k++) x[k] *= g * fadeEnv(k, len);
      return x;
    };
    let shared = c.corr ? gen(12345) : null, clip = 0;
    c.act.forEach((ch, j) => { const x = shared || gen(12345 + 7919 * (j + 1)); for (let k = 0; k < len; k++) { let v = x[k]; if (v > 1 || v < -1) { clip++; v = Math.max(-1, Math.min(1, v)); } buf[(pre + k) * C + ch] = v; } });
    exp.genClip = clip;
  } else if (c.sig === 'beeps') {
    const A = Math.pow(10, c.lvl / 20), bLen = Math.round(c.blen * SR / 1000), step = Math.round(c.intv * SR);
    exp.A = A; exp.f = c.freq; exp.bLen = bLen; exp.on = [];
    for (let s = pre; s + bLen <= N; s += step) { exp.on.push(s); for (const ch of c.act) addBurst(buf, C, ch, s, bLen, c.freq, SR, A); }
    if (c.fl.on) exp.flClip = flAdd(buf, C, flChans(c, L), pre, N, c.fl, SR);
  } else if (c.sig === 'ident') {
    const A = Math.pow(10, c.lvl / 20), bLen = Math.round(c.blen * SR / 1000), step = bLen + Math.round(c.gap * SR / 1000);
    exp.A = A; exp.f = c.freq; exp.bLen = bLen; exp.slots = [];
    for (let s = pre, j = 0; s + bLen <= N; s += step, j++) { const ch = c.act[j % c.act.length]; exp.slots.push({ s, ch }); addBurst(buf, C, ch, s, bLen, c.freq, SR, A); }
  }
  else if (c.sig === 'burst') {
    // one reference channel (all active channels carry the same signal); kept for the check
    const ref = new Float32Array(N), base = c.btype !== 'shaped' && c.bbase > 0 ? Math.pow(10, -c.bbase / 20) : 0;
    const onLen = c.btype === 'shaped' ? Math.round(c.bcyc * SR / c.freq) : Math.round(c.bon * SR / 1000), offLen = Math.round(c.boff * SR / 1000), step = onLen + offLen;
    const ramp = c.btype === 'noise' ? Math.round(SR * 0.002) : Math.max(1, Math.round(SR * 0.0005));
    const starts = []; for (let s0 = pre; s0 + onLen <= N; s0 += step) starts.push(s0);
    // envelope 0..1 (burst = 1, pause = base); raised-cosine ramps that end inside the burst
    const env = new Float32Array(N - pre).fill(base);
    for (const s0 of starts) for (let k = 0; k < onLen; k++) {
      const i = s0 - pre + k;
      if (c.btype === 'shaped') env[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * k / onLen);
      else { const r = k < ramp ? 0.5 - 0.5 * Math.cos(Math.PI * k / ramp) : k >= onLen - ramp ? 0.5 - 0.5 * Math.cos(Math.PI * (onLen - k) / ramp) : 1; env[i] = base + (1 - base) * r; }
    }
    if (base > 0) { const fi = Math.round(SR * 0.01); for (let k = 0; k < fi && k < env.length; k++) if (env[k] === base) env[k] = base * (0.5 - 0.5 * Math.cos(Math.PI * k / fi)); }   // fade-in of the base level after the lead-in
    if (c.btype === 'noise') {
      const r = rng(424242), x = new Float64Array(N - pre);
      if (c.ntype === 'white') for (let k = 0; k < x.length; k++) x[k] = gauss(r);
      else { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let k = 0; k < x.length; k++) { const w = gauss(r);
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856; b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
          x[k] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; } }
      // RMS of the noise itself over the burst parts = target level
      let acc = 0, cnt = 0; for (const s0 of starts) for (let k = ramp; k < onLen - ramp; k++) { const v = x[s0 - pre + k]; acc += v * v; cnt++; }
      const g = Math.pow(10, c.rms / 20) / Math.sqrt(acc / Math.max(1, cnt));
      for (let k = 0; k < x.length; k++) ref[pre + k] = x[k] * g * env[k];
      exp.rms = Math.pow(10, c.rms / 20);
    } else {
      const A = Math.pow(10, c.lvl / 20), w = 2 * Math.PI * c.freq / SR;
      if (c.btype === 'shaped') {
        // scaled so the real sample peak of the burst equals the set level (with few cycles the window peak and the sine peak do not coincide)
        let pk = 0; for (let k = 0; k < onLen; k++) pk = Math.max(pk, Math.abs((0.5 - 0.5 * Math.cos(2 * Math.PI * k / onLen)) * Math.sin(w * k)));
        const gS = A / pk; for (const s0 of starts) for (let k = 0; k < onLen; k++) ref[s0 + k] = gS * env[s0 - pre + k] * Math.sin(w * k);
      }
      else for (let k = 0; k < N - pre; k++) ref[pre + k] = A * env[k] * Math.sin(w * k);
      exp.A = A; exp.f = c.freq;
    }
    let clip = 0; for (let i = 0; i < N; i++) { let v = ref[i]; if (v > 1 || v < -1) { clip++; v = Math.max(-1, Math.min(1, v)); ref[i] = v; } }
    for (const ch of c.act) for (let i = 0; i < N; i++) buf[i * C + ch] = ref[i];
    Object.assign(exp, { btype: c.btype, ref, starts, onLen, offLen, ramp, base, genClip: clip });
  }
  if (c.raw) return { buf };   // used by the check: the target signal without the codec-delay shift
  advance(buf, C, cd.D);
  const L2 = c.lay, brTxt = ['pcm', 'flac'].includes(c.codec) ? `${c.br}bit` : c.codec === 'truehd' ? '' : `${cd.perCh ? c.br * C : c.br}k`;
  const sigTxt = { sine: `sine_${c.freq}Hz_${c.lvl}dBFS`, noise: `${c.ntype}noise_${c.rms}dBFSrms${c.hp ? `_hp${c.hp}` : ''}${c.lp ? `_lp${c.lp}` : ''}${c.corr ? '_korr' : ''}`, sweep: `sweep_${c.f1}-${c.f2}Hz_${c.lvl}dBFS`, ident: `ident_${c.freq}Hz_${c.lvl}dBFS`, beeps: `beeps_${c.freq}Hz_${c.intv}s_${c.blen}ms_${c.lvl}dBFS${flTag(c.fl)}`, silence: 'silence',
    burst: c.btype === 'shaped' ? `hannburst_${c.freq}Hz_${c.bcyc}cyc_off${c.boff}ms_${c.lvl}dBFS` : c.btype === 'noise' ? `${c.ntype}noiseburst_${c.bon}ms_off${c.boff}ms_${c.rms}dBFSrms${c.bbase ? '_base-' + c.bbase + 'dB' : ''}` : `sineburst_${c.freq}Hz_${c.bon}ms_off${c.boff}ms_${c.lvl}dBFS${c.bbase ? '_base-' + c.bbase + 'dB' : ''}` }[c.sig];
  const ext = c.out === 'file' ? cd.ext : c.out;
  const picTxt = c.out === 'file' ? '' : `_${c.H}p${c.pic === 'card' ? '_card' : c.pic === 'img' ? '_pic' : ''}`;
  const name = `tf_${sigTxt}_${c.codec}${brTxt ? '-' + brTxt : ''}_${SR / 1000}k_${L2}_${c.dur}s${picTxt}.${ext}`;
  const out = 'out.' + ext;
  const rawIn = ['-f', 'f32le', '-ar', String(SR), '-ch_layout', L.ff, '-i', 'in.raw'];
  const brArgs = c.codec === 'truehd' || ['pcm', 'flac'].includes(c.codec) ? [] : ['-b:a', (cd.perCh ? c.br * C : c.br) + 'k'];
  const strict = cd.strict ? ['-strict', '-2'] : [];
  const steps = [];
  let aIn = null, aCodec = null;
  if (c.codec === 'pcm') {
    if (c.out === 'file') steps.push({ label: T('WAV schreiben', 'Writing WAV'), w: 1, args: ['-hide_banner', '-y', ...rawIn, '-c:a', c.br === '16' ? 'pcm_s16le' : 'pcm_s24le', out] });
    else { aIn = rawIn; aCodec = c.out === 'm2ts' ? ['-c:a', 'pcm_bluray', '-sample_fmt', c.br === '16' ? 's16' : 's32'] : ['-c:a', c.br === '16' ? 'pcm_s16le' : 'pcm_s24le']; }
  } else if (c.codec === 'flac') {
    steps.push({ label: T('FLAC kodieren', 'Encoding FLAC'), w: 1, args: ['-hide_banner', '-y', ...rawIn, '-c:a', 'flac', '-sample_fmt', c.br === '16' ? 's16' : 's32', ...(c.br === '24' ? ['-bits_per_raw_sample', '24'] : []), out] });
  } else if (c.codec === 'mp3') {
    steps.push({ label: T('MP3 kodieren', 'Encoding MP3'), w: 1, args: ['-hide_banner', '-y', ...rawIn, '-c:a', 'libmp3lame', ...brArgs, out] });
  } else {
    const es = c.out === 'file' && c.codec !== 'aac' ? out : 'a.es';
    steps.push({ label: T('Ton kodieren', 'Encoding audio'), w: 1, args: ['-hide_banner', '-y', ...rawIn, '-c:a', cd.enc, ...strict, ...brArgs, '-f', cd.es, es] });
    if (c.out === 'file' && c.codec === 'aac') steps.push({ label: T('M4A schreiben', 'Writing M4A'), w: 0.2, args: ['-hide_banner', '-y', '-f', 'aac', '-i', 'a.es', '-c', 'copy', out] });
    aIn = ['-f', cd.esIn || cd.es, '-i', 'a.es']; aCodec = ['-c:a', 'copy', ...strict];
  }
  const files = [], inputs = [];
  if (c.out !== 'file') {
    const frames = Math.ceil(c.dur * 25) + 1, W = c.W, H = c.H;
    let vIn = ['-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}:r=25`], vf = `trim=end_frame=${frames}`, q = ['-crf', '23'], lab = T('Schwarzes Bild kodieren und zusammenführen', 'Encoding black picture and muxing');
    if (c.pic === 'card') {
      const lines = aCardLines(c), maxLen = Math.max(...lines.map(l => l.length));
      const sfs = Math.floor(Math.min(H * 0.9 / (lines.length * 1.45), W * 0.9 / (0.602 * maxLen)));
      const lh = Math.round(sfs * 1.45), y0 = Math.round((H - lh * lines.length) / 2), x = Math.round((W - 0.602 * sfs * maxLen) / 2);
      lines.forEach((l, i) => { files.push({ name: `/s${i}.txt`, data: new TextEncoder().encode(l) });
        vf += `,drawtext=fontfile=/f.ttf:textfile=/s${i}.txt:expansion=none:fontcolor=${i === 0 ? '0x00C47D' : 'white'}:fontsize=${sfs}:x=${x}:y=${y0 + i * lh}`; });
      inputs.push('font'); q = ['-crf', '16', '-tune', 'stillimage']; lab = T('Infotafel kodieren und zusammenführen', 'Encoding info card and muxing');
    } else if (c.pic === 'img') {
      files.push({ name: '/pic.png', data: c.imgPng });
      vIn = ['-loop', '1', '-framerate', '25', '-i', '/pic.png'];
      vf += ',scale=out_color_matrix=bt709:out_range=tv';
      q = ['-crf', '16', '-tune', 'stillimage']; lab = T('Bild kodieren und zusammenführen', 'Encoding image and muxing');
    }
    // Standbild: eine GOP (25 Bilder = 1 s, beginnt mit IDR) einmal kodieren und beim Zusammenführen verlustfrei wiederholen.
    // Spart bei langen Dateien fast die ganze Kodierzeit; Zeitstempel bleiben lückenlos (geprüft).
    vf = vf.replace(`trim=end_frame=${frames}`, 'trim=end_frame=25') + ',format=yuv420p';
    steps.push({ label: lab, w: 1, args: ['-hide_banner', '-y', ...vIn, '-map', '0:v:0', '-vf', vf,
      '-c:v', 'libx264', '-preset', 'ultrafast', ...q, '-g', '25', '-keyint_min', '25', '-sc_threshold', '0', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-f', 'matroska', 'seg.mkv'] });
    steps.push({ label: T('Bild und Ton zusammenführen', 'Muxing picture and audio'), w: 1, args: ['-hide_banner', '-y', '-stream_loop', String(Math.ceil(frames / 25) - 1), '-i', 'seg.mkv', ...aIn,
      '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-t', (frames / 25).toFixed(2),
      ...aCodec, '-disposition:v:0', 'default', '-disposition:a:0', 'default', ...(c.out === 'm2ts' ? ['-f', 'mpegts', '-mpegts_m2ts_mode', '1'] : []), out] });
  }
  return { kind: 'audio', c, cd, L, C, SR, N, exp, buf, name, out, steps, inputs, files, flStart: pre, flEnd: N, flClip: exp.flClip || 0 };
}



// Bild im Audio-Reiter: Länge, gleichbleibendes Bild, Inhalt (schwarz / Infotafel / eigenes Bild per PSNR)
async function verifyPic(job, rows, say) {
  const c = job.c;
  say(() => T('Prüfe: decodiere Bild …', 'Checking: decoding picture …'));
  const r = await Engine.exec(['-hide_banner', '-i', job.out, '-map', '0:v:0', '-vf', 'scale=16:16,showinfo', '-f', 'null', '-']);
  const ys = []; for (const l of r.log.split('\n')) { const m = l.match(/n:\s*\d+\s+pts:.*?mean:\[(\d+)/); if (m) ys.push(+m[1]); }
  const need = Math.ceil(c.dur * 25);
  row(rows, ys.length >= need ? 'ok' : 'bad', () => T('Bild reicht bis zum Ende', 'Picture lasts until the end'), () => T(`${ys.length} Bilder = ${nf(ys.length / 25, 2)} s (${SOLL()} ${T('mind.', 'min.')} ${nf(c.dur, 2)} s)`, `${ys.length} frames = ${nf(ys.length / 25, 2)} s (${SOLL()} min. ${nf(c.dur, 2)} s)`));
  if (!ys.length) return;
  const lo = Math.min(...ys), hi = Math.max(...ys);
  if (c.pic === 'black') row(rows, lo >= 15 && hi <= 17 ? 'ok' : 'bad', () => T('Bild: schwarz', 'Picture: black'), () => `${T('Helligkeit', 'luma')} ${lo}–${hi} (${SOLL()} 16)`);
  else if (c.pic === 'card') row(rows, hi - lo <= 1 && lo > 16 && hi < 126 ? 'ok' : 'bad', () => T('Bild: Infotafel durchgehend', 'Picture: info card throughout'), () => (hi - lo <= 1 && lo > 16 ? T(`in allen ${ys.length} Bildern gleich (mittlere Helligkeit ${lo})`, `identical in all ${ys.length} frames (mean luma ${lo})`) : T(`Helligkeit schwankt ${lo}–${hi}`, `luma varies ${lo}–${hi}`)));
  else {
    row(rows, hi - lo <= 1 ? 'ok' : 'bad', () => T('Bild: gleichbleibend', 'Picture: constant'), () => (hi - lo <= 1 ? T(`in allen ${ys.length} Bildern gleich`, `identical in all ${ys.length} frames`) : T(`Helligkeit schwankt ${lo}–${hi}`, `luma varies ${lo}–${hi}`)));
    say(() => T('Prüfe: vergleiche mit dem Originalbild …', 'Checking: comparing with the original image …'));
    await Engine.write('/pic.png', c.imgPng);
    const p = await Engine.exec(['-hide_banner', '-i', job.out, '-i', '/pic.png', '-filter_complex', '[0:v]trim=start_frame=12:end_frame=13,setpts=PTS-STARTPTS[a];[1:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[b];[a][b]psnr', '-f', 'null', '-']);
    await Engine.rm('/pic.png');
    const m = p.log.match(/PSNR y:([\d.]+|inf) u:([\d.]+|inf) v:([\d.]+|inf) average:([\d.]+|inf)/);
    const ps = m ? (m[4] === 'inf' ? Infinity : parseFloat(m[4])) : NaN;
    row(rows, ps >= 35 ? 'ok' : 'bad', () => T('Bild: entspricht dem gewählten Bild', 'Picture: matches the chosen image'), () => (isNaN(ps) ? T('Vergleich nicht möglich', 'comparison not possible') : `PSNR ${ps === Infinity ? '∞' : nf(ps, 1)} dB (${SOLL()} ≥ 35 dB)`) + ` · ${aImg ? aImg.w + '×' + aImg.h + ' → ' : ''}${c.W}×${c.H}`);
  }
}

async function verifyAudio(job, rows, prog, say, tolL) {
  const c = job.c, e = job.exp, SR = job.SR, C = job.C;
  say(() => T('Prüfe: decodiere Ton …', 'Checking: decoding audio …'));
  const x = await decodeAudio(job, false);
  prog(0.5);
  const n = Math.floor(x.length / C);
  row(rows, n >= e.N ? 'ok' : 'bad', () => T('Länge', 'Length'), () => `${nf(n / SR, 3)} s (${SOLL()} ${T('mind.', 'min.')} ${nf(e.N / SR, 3)} s)`);
  const G = ch => i => (i >= 0 && i < n ? x[i * C + ch] : 0);
  // Vorlauf-Stille (prüft auch den Ausgleich der Encoder-Verzögerung)
  if (e.sig !== 'silence' && e.act.length) {
    const margin = Math.round(SR * 0.002) + (job.cd.lossless ? 0 : 2048);
    const ch = e.act[0], pk = peakIn(G(ch), 0, Math.max(0, e.pre - margin));
    row(rows, dBv(pk) < -80 || pk === 0 ? 'ok' : 'bad', () => T('Stille vor Signalbeginn', 'Silence before signal start') + (job.cd.lossless ? '' : T(` (bis ${nf(margin / SR * 1000, 0)} ms vor Einsatz)`, ` (until ${nf(margin / SR * 1000, 0)} ms before onset)`)),
      () => (pk === 0 ? T('digitale Stille', 'digital silence') : fdB(dBv(pk))));
  }
  say(() => T('Prüfe: messe Signal …', 'Checking: measuring signal …'));
  const nm = ch => chName(job.L.ch[ch]);
  if (e.sig === 'sine') {
    for (const ch of e.act) {
      const g = G(ch), a = e.pre + e.fade + Math.round(SR * 0.05), len = Math.min(SR, e.N - e.fade - a - Math.round(SR * 0.05));
      const f = estFreq(g, a, len, SR), pk = peakIn(g, a, a + len);
      let acc = 0; for (let i = a; i < a + len; i++) acc += g(i) * g(i);
      const rms = Math.sqrt(acc / len);
      const fTol = Math.max(0.05, e.f * 0.0005);
      row(rows, Math.abs(f - e.f) <= fTol ? 'ok' : 'bad', () => `${nm(ch)}: ${T('Frequenz', 'Frequency')}`, () => `${nf(f, 2)} Hz (${SOLL()} ${e.f} Hz ±${nf(fTol, 2)})`);
      row(rows, Math.abs(dBv(pk) - dBv(e.A)) <= tolL ? 'ok' : 'bad', () => `${nm(ch)}: ${T('Pegel Spitze / RMS', 'Level peak / RMS')}`, () => `${fdB(dBv(pk))} / ${fdB(dBv(rms))} (${SOLL()} ${fdB(dBv(e.A))} / ${fdB(dBv(e.A) - 3.0103)})`);
    }
  } else if (e.sig === 'sweep') {
    for (const ch of e.act) {
      const g = G(ch); const res = [];
      for (const q of [0.1, 0.5, 0.9]) {
        const t = q * e.T, fExp = e.f1 * Math.pow(e.f2 / e.f1, q), a = e.pre + Math.round(t * SR);
        const len = Math.max(256, Math.round(Math.min(0.05, 20 / fExp) * SR)), fm = estFreq(g, a - (len >> 1), len, SR);
        res.push({ fExp, fm, ok: Math.abs(fm - fExp) / fExp < 0.03 });
      }
      row(rows, res.every(r => r.ok) ? 'ok' : 'bad', () => `${nm(ch)}: ${T('Sweep-Frequenz bei 10/50/90 %', 'Sweep frequency at 10/50/90 %')}`, () => res.map(r => `${nf(r.fm, 0)} (${nf(r.fExp, 0)})`).join(' · ') + ' Hz');
      const fLim = job.cd.lossless ? Math.max(e.f1, e.f2) : Math.min(Math.max(e.f1, e.f2), 10000), q0 = 0.05;
      const qMax = Math.min(0.95, e.f2 > e.f1 ? Math.log(fLim / e.f1) / Math.log(e.f2 / e.f1) : 0.95);
      const qMin = e.f2 > e.f1 ? q0 : Math.max(q0, Math.log(fLim / e.f1) / Math.log(e.f2 / e.f1));
      const pk = peakIn(g, e.pre + Math.round(qMin * e.T * SR), e.pre + Math.round(qMax * e.T * SR));
      row(rows, Math.abs(dBv(pk) - dBv(e.A)) <= tolL + (job.cd.lossless ? 0 : 0.5) ? 'ok' : 'bad', () => `${nm(ch)}: ${T('Pegel (Spitze)', 'Level (peak)')}`, () => `${fdB(dBv(pk))} (${SOLL()} ${fdB(dBv(e.A))})` + (job.cd.lossless ? '' : T(' bis 10 kHz', ' up to 10 kHz')));
    }
  } else if (e.sig === 'noise') {
    const s0 = e.pre + e.fade + Math.round(SR * 0.5), s1 = e.N - e.fade;
    const rmsTol = job.cd.lossless ? 0.05 : 0.5;
    let clip = 0;
    for (const ch of e.act) {
      const g = G(ch); let acc = 0;
      for (let i = s0; i < s1; i++) { const v = g(i); acc += v * v; if (Math.abs(v) >= 0.99999) clip++; }
      const rms = Math.sqrt(acc / (s1 - s0));
      row(rows, Math.abs(dBv(rms) - dBv(e.rms)) <= rmsTol ? 'ok' : 'bad', () => `${nm(ch)}: ${T('Pegel RMS', 'Level RMS')}`, () => `${fdB(dBv(rms))} (${SOLL()} ${fdB(dBv(e.rms))} ±${nf(rmsTol, 2)})`);
    }
    const totClip = clip + (e.genClip || 0);
    row(rows, totClip === 0 ? 'ok' : 'bad', () => T('Übersteuerung (Clipping)', 'Clipping'), () => (totClip === 0 ? T('keine', 'none') : `${totClip} Samples`));
    // Spektrum (Welch), Oktavbänder
    const ch = e.act[0], g = G(ch), M = 8192, win = new Float64Array(M);
    for (let i = 0; i < M; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (M - 1));
    const psd = new Float64Array(M / 2); let segs = 0;
    for (let a = s0; a + M <= s1 && segs < 300; a += M / 2, segs++) {
      const re = new Float64Array(M), im = new Float64Array(M);
      for (let i = 0; i < M; i++) re[i] = g(a + i) * win[i];
      fft(re, im); for (let k = 0; k < M / 2; k++) psd[k] += re[k] * re[k] + im[k] * im[k];
    }
    const fLo = Math.max(62.5, e.hp ? e.hp * 2 : 0), fHi = Math.min(8000, e.lp ? e.lp / 2 : Infinity, SR / 4);
    const bands = [];
    for (let fc = 31.25; fc <= 16000; fc *= 2) if (fc >= fLo * 0.999 && fc <= fHi * 1.001) {
      let p = 0; const k0 = Math.ceil(fc / Math.SQRT2 * M / SR), k1 = Math.floor(fc * Math.SQRT2 * M / SR);
      for (let k = k0; k <= k1; k++) p += psd[k];
      bands.push({ fc, db: 10 * Math.log10(p + 1e-300) });
    }
    if (bands.length >= 3 && segs >= 4) {
      const xs = bands.map((b, i) => i), ys = bands.map(b => b.db), mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
      let sxy = 0, sxx = 0; xs.forEach((xv, i) => { sxy += (xv - mx) * (ys[i] - my); sxx += (xv - mx) ** 2; });
      const slope = sxy / sxx, expS = e.ntype === 'pink' ? 0 : 3.0103, sTol = job.cd.lossless ? 0.5 : 1.0;
      let dev = 0; xs.forEach((xv, i) => { dev = Math.max(dev, Math.abs(ys[i] - (my + slope * (xv - mx)))); });
      const fA = bands[0].fc, fB = bands[bands.length - 1].fc;
      row(rows, Math.abs(slope - expS) <= sTol ? 'ok' : 'bad', () => `${nm(ch)}: ${T('Spektrum, Steigung je Oktave', 'Spectrum, slope per octave')} (${fA < 100 ? Math.round(fA) : nf(fA, 0)} Hz–${nf(fB, 0)} Hz)`,
        () => `${slope >= 0 ? '+' : ''}${nf(slope, 2)} dB (${SOLL()} ${e.ntype === 'pink' ? '0' : '+' + nf(3.01, 2)} ±${nf(sTol, 1)})`);
      row(rows, dev <= (job.cd.lossless ? 1.0 : 2.0) ? 'ok' : 'bad', () => `${nm(ch)}: ${T('Spektrum, Abweichung einzelner Oktavbänder', 'Spectrum, deviation of individual octave bands')}`, () => `max. ${nf(dev, 2)} dB`);
    } else if (!e.hp && !e.lp) row(rows, 'warn', () => T('Spektrum', 'Spectrum'), () => T('zu kurz für eine Oktav-Prüfung', 'too short for an octave check'));
    if ((e.hp || e.lp) && s1 - s0 >= 65536 * 2) {
      // feinere Auflösung für die Flanken (65536er FFT, Welch)
      const M2 = 65536, w2 = new Float64Array(M2), psd2 = new Float64Array(M2 / 2); let segs2 = 0;
      for (let i = 0; i < M2; i++) w2[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (M2 - 1));
      for (let a = s0; a + M2 <= s1 && segs2 < 60; a += M2 / 2, segs2++) {
        const re = new Float64Array(M2), im = new Float64Array(M2);
        for (let i = 0; i < M2; i++) re[i] = g(a + i) * w2[i];
        fft(re, im); for (let k = 0; k < M2 / 2; k++) psd2[k] += re[k] * re[k] + im[k] * im[k];
      }
      const Lf = f => { const k0 = Math.max(1, Math.floor(f * Math.pow(2, -1 / 12) * M2 / SR)), k1 = Math.ceil(f * Math.pow(2, 1 / 12) * M2 / SR); let p = 0; for (let k = k0; k <= k1; k++) p += psd2[k]; return 10 * Math.log10(p / (k1 - k0 + 1) + 1e-300) + (e.ntype === 'pink' ? 10 * Math.log10(f) : 0); };
      // expected attenuation = response of exactly the digital filters used for generating (bilinear Butterworth biquads);
      // near Nyquist this is steeper than the analog formula, which the original check used by mistake
      const bqdB = (q, f) => { const w = 2 * Math.PI * f / SR, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
        const nr = q.b0 + q.b1 * c1 + q.b2 * c2, ni = -(q.b1 * s1 + q.b2 * s2), dr = 1 + q.a1 * c1 + q.a2 * c2, di = -(q.a1 * s1 + q.a2 * s2);
        return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di)); };
      const att = f => BW4.reduce((a, Q) => a + (e.hp ? bqdB(biquad('hp', e.hp, Q, SR), f) : 0) + (e.lp ? bqdB(biquad('lp', e.lp, Q, SR), f) : 0), 0);
      const fRef = e.hp && e.lp ? Math.sqrt(e.hp * e.lp) : e.hp ? Math.min(e.hp * 4, SR / 4) : Math.max(e.lp / 4, 60);
      const pts = [];
      if (e.hp && e.hp / 2 >= 40) pts.push([() => T('Hochpass', 'High-pass'), e.hp / 2]);
      if (e.lp && e.lp * 2 <= SR * 0.45 && (job.cd.lossless || e.lp * 2 <= 14000)) pts.push([() => T('Tiefpass', 'Low-pass'), e.lp * 2]);
      const tol = job.cd.lossless ? 1.5 : 3;
      for (const [nmF, f] of pts) {
        const meas = Lf(f) - Lf(fRef), expd = att(f) - att(fRef);
        row(rows, Math.abs(meas - expd) <= tol ? 'ok' : 'bad', () => `${nm(ch)}: ${nmF()}${T('-Flanke, Dämpfung bei', ' slope, attenuation at')} ${nf(f, 0)} Hz`, () => `${nf(meas, 1)} dB (${SOLL()} ${nf(expd, 1)} dB ±${nf(tol, 1)})`);
      }
      if (!pts.length) row(rows, 'warn', () => T('Filterflanke', 'Filter slope'), () => T('außerhalb des prüfbaren Bereichs', 'outside the checkable range'));
    }
    if (e.act.length >= 2) {
      const ga = G(e.act[0]), gb = G(e.act[1]); let sab = 0, saa = 0, sbb = 0; const end = Math.min(s1, s0 + SR * 20);
      for (let i = s0; i < end; i++) { const a = ga(i), b = gb(i); sab += a * b; saa += a * a; sbb += b * b; }
      const rr = sab / Math.sqrt(saa * sbb);
      const ok = e.corr ? rr > (job.cd.lossless ? 0.9999 : 0.98) : Math.abs(rr) < 0.05;
      row(rows, ok ? 'ok' : 'bad', () => `${T('Korrelation', 'Correlation')} ${nm(e.act[0])}↔${nm(e.act[1])}`, () => `${nf(rr, 4)} (${SOLL()} ${e.corr ? '≈ 1' : '≈ 0'})`);
    }
  } else if (e.sig === 'beeps' || e.sig === 'ident') {
    const flRes = e.sig === 'beeps' && c.fl.on ? flVerify(job, x, n, C, 0, rows, e.on, e.bLen) : 0;
    const list = e.sig === 'beeps' ? e.on.flatMap(s => e.act.map(ch => ({ s, ch }))) : e.slots;
    const W = Math.round(Math.min(0.05, e.bLen / SR) * SR);
    const deltas = [], peaks = []; let miss = 0, leak = 0;
    for (const it of list) {
      const g = G(it.ch);
      const on = job.L.ch[it.ch] === 'LFE' ? it.s : onsetNear(g, it.s, W, e.A, e.f, SR, e.bLen, flRes);
      if (on === null) { miss++; continue; }
      if (job.L.ch[it.ch] !== 'LFE') deltas.push(on - it.s);
      peaks.push(dBv(e.sig === 'beeps' && c.fl.on ? toneAmp(g, on, e.bLen, e.f, SR) : peakIn(g, it.s, it.s + e.bLen + 256)));
      if (e.sig === 'ident') for (const o of e.act) if (o !== it.ch) { const pk = peakIn(G(o), it.s, it.s + e.bLen); if (pk > e.A * 0.001) leak++; }
    }
    const tot = list.length, got = tot - miss;
    row(rows, miss === 0 ? 'ok' : 'bad', () => (e.sig === 'beeps' ? T('Alle Töne vorhanden', 'All tones present') : T('Alle Kanal-Töne vorhanden', 'All channel tones present')), () => T(`${got} von ${tot}`, `${got} of ${tot}`));
    if (deltas.length) { const a = Math.min(...deltas), b = Math.max(...deltas), nd = deltas.length;
      row(rows, Math.max(Math.abs(a), Math.abs(b)) <= 2 ? 'ok' : 'bad', () => T('Ton-Einsatz zur Soll-Zeit', 'Tone onset at target time'), () => (a === b ? T(`${a} Samples bei allen ${nd} Tönen`, `${a} samples in all ${nd} tones`) : T(`${a} bis ${b} Samples (Toleranz ±2)`, `${a} to ${b} samples (tolerance ±2)`))); }
    if (peaks.length) { const a = Math.min(...peaks), b = Math.max(...peaks);
      row(rows, Math.abs(a - dBv(e.A)) <= tolL && Math.abs(b - dBv(e.A)) <= tolL ? 'ok' : 'bad', () => T('Pegel (Spitze)', 'Level (peak)'), () => `${fdB(a)} ${T('bis', 'to')} ${fdB(b)} (${SOLL()} ${fdB(dBv(e.A))} ±${nf(tolL, 1)})`); }
    if (e.sig === 'ident') row(rows, leak === 0 ? 'ok' : 'bad', () => T('Kanaltrennung (nur der aktive Kanal klingt)', 'Channel separation (only the active channel sounds)'), () => (leak === 0 ? T('ja, Übersprechen < −60 dB', 'yes, crosstalk < −60 dB') : T(`${leak}× Übersprechen > −60 dB`, `${leak}× crosstalk > −60 dB`)));
    const it0 = list.find(it => job.L.ch[it.ch] !== 'LFE');
    if (it0) { const f = estFreq(G(it0.ch), it0.s + Math.round(e.bLen * 0.1), Math.round(e.bLen * 0.8), SR);
      row(rows, Math.abs(f - e.f) / e.f < 0.01 ? 'ok' : 'bad', () => T('Tonfrequenz', 'Tone frequency'), () => `${nf(f, 1)} Hz (${SOLL()} ${e.f} Hz ±1 %)`); }
    if (e.sig === 'ident') row(rows, 'ok', () => T('Reihenfolge', 'Order'), () => e.act.map(nm).join(' → ') + T(' (wiederholt)', ' (repeated)'));
  } else if (e.sig === 'burst') {
    verifyBurst(job, x, n, C, rows, G, nm);
  } else if (e.sig === 'silence') {
    let m = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; }
    row(rows, m === 0 ? 'ok' : (dBv(m) < -100 ? 'warn' : 'bad'), () => T('Stille auf allen Kanälen', 'Silence on all channels'), () => (m === 0 ? T('digitale Stille (exakt 0)', 'digital silence (exactly 0)') : `max. ${fdB(dBv(m))}`));
  }
  breathStart(); await new Promise(r => setTimeout(r, 0)); await verifyRef(job, G, rows, nm); await breath(); // let the page draw in between
  if (e.sig !== 'silence') silentCheck(rows, x, C, n, job.L, e.act, job.cd.lossless, c.codec);
  prog(1);
}

/* Sample-exact comparison with the target signal (rebuilt from the same settings).
   Lossless: every sample must match within 1 LSB rounding; this also catches a time offset, inverted polarity,
   a changed level or a swapped channel with a different signal.
   Lossy: the start time is measured: noise by cross-correlation, sine/sweep by the envelope of the 10 ms fade-in
   (a steady sine repeats every period, so its waveform alone cannot tell the offset). */
async function verifyRef(job, G, rows, nm) {
  const e = job.exp, c = job.c, SR = job.SR, C = job.C, lossless = job.cd.lossless;
  if (!['sine', 'sweep', 'noise', 'beeps', 'ident'].includes(e.sig) || !e.act.length) return;
  // the noise floor of beeps was already compared and subtracted from the decoded signal by flVerify: compare the tones alone
  const b = aBuild({ ...c, raw: true, fl: e.sig === 'beeps' && c.fl && c.fl.on ? { ...c.fl, on: false } : c.fl }).buf;
  const bits = ['pcm', 'flac'].includes(c.codec) && String(c.br) === '16' ? 16 : 24, lsb = Math.pow(2, -(bits - 1));
  for (const ch of e.act) {
    await breath(); // channel by channel, so the page keeps drawing
    const g = G(ch), R = i => (i >= 0 && i < e.N ? b[i * C + ch] : 0);
    if (lossless) {
      let md = 0, at = 0; for (let i = 0; i < e.N; i++) { const d = Math.abs(g(i) - R(i)); if (d > md) { md = d; at = i; } }
      row(rows, md <= lsb * 1.01 ? 'ok' : 'bad', () => `${T('Deckungsgleich mit dem Soll-Signal', 'Identical to the target signal')} (${nm(ch)})`,
        () => (md === 0 ? T('exakt, jedes Sample', 'exact, every sample') : md <= lsb * 1.01 ? T(`jedes Sample, max. ${nf(md / lsb, 2)} LSB Rundung (${bits} Bit)`, `every sample, max. ${nf(md / lsb, 2)} LSB rounding (${bits} bit)`)
          : T(`weicht ab: max. ${nf(md / lsb, 0)} LSB bei ${nf(at / SR, 4)} s (${bits} Bit, Soll ≤ 1 LSB)`, `differs: max. ${nf(md / lsb, 0)} LSB at ${nf(at / SR, 4)} s (${bits} bit, target ≤ 1 LSB)`)));
      continue;
    }
    const lfe = job.L.ch[ch] === 'LFE';
    if ((lfe && !(e.sig === 'sine' && e.f <= 120)) || e.sig === 'beeps' || e.sig === 'ident') continue;   // beeps/ident: onset per tone is checked above
    const MAXL = 1024; let lag = 0, tol;
    if (e.sig === 'noise') {
      const a = e.pre + e.fade + Math.round(SR * 0.1), L = Math.min(Math.round(SR * 0.1), e.N - a - MAXL);
      let best = -Infinity; for (let l = -MAXL; l <= MAXL; l++) { let acc = 0; for (let k = 0; k < L; k++) acc += g(a + k + l) * R(a + k); if (acc > best) { best = acc; lag = l; } }
      tol = 2;
    } else {
      const f0 = e.sig === 'sine' ? e.f : e.f1, P = Math.max(1, Math.round(SR / f0)), L = e.fade + 2 * P;
      const env = (fn, a, n) => { const cs = new Float64Array(n + 1); for (let i = 0; i < n; i++) { const v = fn(a + i); cs[i + 1] = cs[i] + v * v; }
        const o = new Float64Array(n); for (let i = 0; i < n; i++) { const lo = Math.max(0, i - (P >> 1)), hi = Math.min(n, lo + P); o[i] = Math.sqrt((cs[hi] - cs[lo]) / (hi - lo)); } return o; };
      const m = env(R, e.pre - MAXL, L + 2 * MAXL), d = env(g, e.pre - 2 * MAXL, L + 4 * MAXL);
      let best = Infinity; for (let l = -MAXL; l <= MAXL; l++) { let sse = 0; for (let k = MAXL; k < MAXL + L; k++) { const q = d[k + MAXL + l] - m[k]; sse += q * q; } if (sse < best) { best = sse; lag = l; } }
      tol = lfe ? Math.round(SR / 1000) : 8;   // LFE: low-passed by the codec, 1 ms
    }
    row(rows, Math.abs(lag) <= tol ? 'ok' : 'bad', () => `${T('Signalbeginn zur Soll-Zeit', 'Signal start at target time')} (${nm(ch)})`,
      () => T(`${lag} Samples (Toleranz ±${tol}, ${e.sig === 'noise' ? 'Kreuzkorrelation' : 'Hüllkurve der Einblendung'})`, `${lag} samples (tolerance ±${tol}, ${e.sig === 'noise' ? 'cross-correlation' : 'envelope of the fade-in'})`));
  }
}


/* Bursts: lossless formats must reproduce the reference sample by sample (covers timing, shape and level);
   lossy formats are checked burst by burst (time offset, level in the burst and in the pause, number, frequency). */
function verifyBurst(job, x, n, C, rows, G, nm) {
  const e = job.exp, SR = job.SR, ref = e.ref, lossless = job.cd.lossless, tolL = lossless ? 0.1 : 0.5;
  const bits = job.c.codec === 'pcm' || job.c.codec === 'flac' || job.c.codec === 'truehd' ? (job.c.br === '16' ? 16 : 24) : 24;
  const rms = (g, a, b) => { let s = 0; for (let i = a; i < b; i++) { const v = g(i); s += v * v; } return Math.sqrt(s / Math.max(1, b - a)); };
  // lossy codecs cut off high frequencies (AAC, AC-3 … from about 15–18 kHz): noise is then compared up to 15 kHz,
  // with exactly the same filter on the target and on the decoded signal
  const band = !lossless && e.btype === 'noise' && SR / 2 > 16000;
  const lpf = arr => { const y = Float64Array.from(arr); for (const Q of BW4) runBiquad(y, biquad('lp', 15000, Q, SR)); return y; };
  const refB = band ? lpf(ref) : ref;
  const R = i => (i >= 0 && i < refB.length ? refB[i] : 0);
  for (const ch of e.act) {
    let g = G(ch);
    if (band) { const d = new Float64Array(e.N + 64); for (let i = 0; i < d.length; i++) d[i] = g(i); const f = lpf(d); g = i => (i >= 0 && i < f.length ? f[i] : 0); }
    if (lossless) {
      let md = 0; for (let i = 0; i < e.N; i++) { const d = Math.abs(g(i) - ref[i]); if (d > md) md = d; }
      const lsb = Math.pow(2, -(bits - 1));
      row(rows, md <= lsb * 1.01 ? 'ok' : 'bad', () => `${T('Deckungsgleich mit dem Soll-Signal', 'Identical to the target signal')} (${nm(ch)})`,
        () => (md === 0 ? T('exakt', 'exact') : T(`max. Abweichung ${nf(md / lsb, 2)} LSB (${bits} Bit, Soll ≤ 1 LSB Rundung)`, `max. deviation ${nf(md / lsb, 2)} LSB (${bits} bit, target ≤ 1 LSB rounding)`)));
    }
    // time offset: cross-correlation around the first burst
    const s0 = e.starts[0], L0 = Math.min(e.onLen + 2 * e.ramp, SR);
    let best = -Infinity, lag = 0; for (let l = -64; l <= 64; l++) { let a = 0; for (let k = -e.ramp; k < L0; k++) a += g(s0 + k + l) * R(s0 + k); if (a > best) { best = a; lag = l; } }
    row(rows, Math.abs(lag) <= (lossless ? 0 : 2) ? 'ok' : 'bad', () => `${T('Burst-Einsatz zur Soll-Zeit', 'Burst onset at target time')} (${nm(ch)})`, () => T(`${lag} Samples (Toleranz ±${lossless ? 0 : 2})`, `${lag} samples (tolerance ±${lossless ? 0 : 2})`));
    // level per burst (steady part) against the reference, and in the pauses
    const lv = [], pv = []; const inner = e.btype === 'shaped' ? [0, e.onLen] : [e.ramp + 2, e.onLen - e.ramp - 2];
    for (const st0 of e.starts) {
      if (e.btype === 'noise') { const m = rms(i => g(i + lag), st0 + inner[0], st0 + inner[1]), r = rms(R, st0 + inner[0], st0 + inner[1]); lv.push(dBv(m) - dBv(r) + dBv(e.rms)); }
      else { const pk = peakIn(i => g(i + lag), st0 + inner[0], st0 + inner[1]); lv.push(dBv(pk)); }
      const pa = st0 + e.onLen + e.ramp + Math.round(SR * 0.002) + (lossless ? 0 : 1024), pb = st0 + e.onLen + e.offLen - Math.round(SR * 0.002) - (lossless ? 0 : 1024);
      if (pb - pa > SR * 0.005 && pb < e.N) pv.push(rms(i => g(i + lag), pa, pb) / Math.max(1e-12, rms(R, pa, pb) || 1e-12) * (e.base ? 1 : 0) || rms(i => g(i + lag), pa, pb));
    }
    const target = e.btype === 'noise' ? dBv(e.rms) : e.btype === 'shaped' ? dBv(peakIn(R, e.starts[0], e.starts[0] + e.onLen)) : dBv(e.A);
    const a = Math.min(...lv), b = Math.max(...lv);
    row(rows, Math.abs(a - target) <= tolL && Math.abs(b - target) <= tolL ? 'ok' : 'bad', () => `${e.btype === 'noise' ? T('Burst-Pegel (RMS)', 'Burst level (RMS)') + (band ? T(', verglichen bis 15 kHz', ', compared up to 15 kHz') : '') : T('Burst-Pegel (Spitze)', 'Burst level (peak)')} (${nm(ch)})`,
      () => `${fdB(a)} ${T('bis', 'to')} ${fdB(b)} (${SOLL()} ${fdB(target)} ±${nf(tolL, 1)})`);
    if (pv.length) {
      if (e.base) { const ra = Math.min(...pv), rb = Math.max(...pv), d = Math.max(Math.abs(dBv(ra)), Math.abs(dBv(rb)));
        row(rows, d <= tolL ? 'ok' : 'bad', () => `${T('Grundpegel in den Pausen', 'Base level in the pauses')} (${nm(ch)})`, () => T(`${nf(-20 * Math.log10(e.base), 1)} dB unter dem Burst, Abweichung max. ${nf(d, 2)} dB (Toleranz ±${nf(tolL, 1)})`, `${nf(-20 * Math.log10(e.base), 1)} dB below the burst, deviation max. ${nf(d, 2)} dB (tolerance ±${nf(tolL, 1)})`)); }
      else { const m = Math.max(...pv), lim = lossless ? 0 : Math.pow(10, -70 / 20);
        row(rows, m <= lim ? 'ok' : 'bad', () => `${T('Stille in den Pausen', 'Silence in the pauses')} (${nm(ch)})`, () => (m === 0 ? T('digitale Stille', 'digital silence') : `${fdB(dBv(m))} RMS (${SOLL()} ${lossless ? T('exakt 0', 'exactly 0') : '< −70 dBFS'})`)); }
    }
  }
  // number of bursts (first channel, envelope in 1 ms steps)
  { const g = G(e.act[0]), hop = Math.max(1, Math.round(SR * Math.max(0.001, e.f ? 1.2 / e.f : 0))), thrRef = (() => { const pk = e.btype === 'noise' ? e.rms : e.A || e.rms; return pk * (e.base ? Math.sqrt(e.base) : 0.1); })();
    let cnt = 0, on = false;
    for (let i = 0; i + hop <= n; i += hop) { let m = 0; for (let k = i; k < i + hop; k++) m = Math.max(m, Math.abs(g(k))); const now = e.btype === 'noise' ? m > thrRef * 2 : m > thrRef; if (now && !on) cnt++; on = now; }
    row(rows, cnt === e.starts.length ? 'ok' : 'bad', () => T('Anzahl Bursts', 'Number of bursts'), () => `${cnt} (${SOLL()} ${e.starts.length})`); }
  if (e.btype === 'shaped') {
    // zero crossings: the Hann window does not move them, so their spacing gives the frequency even for very short bursts
    const g = G(e.act[0]), s0 = e.starts[0], zc = [];
    for (let i = s0 + 2; i < s0 + e.onLen - 2; i++) { const a = g(i), b = g(i + 1); if ((a < 0 && b >= 0) || (a > 0 && b <= 0)) zc.push(i + a / (a - b)); }
    if (zc.length >= 3) { const f = (zc.length - 1) * SR / (2 * (zc[zc.length - 1] - zc[0]));
      row(rows, Math.abs(f - e.f) / e.f < 0.01 ? 'ok' : 'bad', () => T('Burst-Frequenz (aus den Nulldurchgängen)', 'Burst frequency (from the zero crossings)'), () => `${nf(f, 1)} Hz (${SOLL()} ${e.f} Hz ±1 %)`); }
  } else if (e.btype !== 'noise') { const s0 = e.starts[0], m = e.ramp + 2, len = Math.max(64, e.onLen - 2 * e.ramp - 4);
    const f = estFreq(G(e.act[0]), s0 + m, len, SR);
    row(rows, Math.abs(f - e.f) / e.f < 0.01 ? 'ok' : 'bad', () => T('Burst-Frequenz', 'Burst frequency'), () => `${nf(f, 1)} Hz (${SOLL()} ${e.f} Hz ±1 %)`); }
  if (e.genClip) row(rows, 'bad', () => T('Übersteuerung (Clipping)', 'Clipping'), () => `${e.genClip} Samples`);
}

/* ------------------------------------------------------------------ wiring */
async function go() {
  if (st.busy) return;
  st.busy = true; aRefresh();
  try {
    lastRep.a = null; renderReport('a'); $('a_prog').style.width = '0';
    setStatus('a', () => T('Starte Encoder …', 'Starting encoder …'));
    await Engine.init(); st.fontWritten = false;
    const c = aCfg(); if (c.out !== 'file' && c.pic === 'img') c.imgPng = await aImgPng(c.W, c.H);
    const job = aBuild(c);
    await runJob(job, 'a');
  } catch (e) {
    const msg = String(e.message || e); lastRep.a = { err: () => msg }; renderReport('a');
  } finally { Engine.close(); st.busy = false; aRefresh(); }
}

let sysMsg = () => T('Lade Encoder …', 'Loading encoder …');
function engineState() {
  const s = $('a_sys');
  s.innerHTML = sysMsg ? sysMsg() : esc(T('Encoder: ', 'Encoder: ')) + '<b>ffmpeg ' + esc(st.version || '') + '</b>' + esc(T(' (lokal, WebAssembly)', ' (local, WebAssembly)'));
}
// option texts that depend on the language (outputs) are rebuilt; the choice is kept
function relabel() {
  const keep = { sr: $('a_sr').value, lay: $('a_lay').value, br: $('a_br').value, out: $('a_out').value };
  aOnChange('codec');
  $('a_sr').value = keep.sr; $('a_lay').value = keep.lay; aOnChange('lay'); $('a_br').value = keep.br; $('a_out').value = keep.out;
  aRefresh();
}
function draw() { aDraw(aCfg()); }

function init() {
  $('fa').addEventListener('submit', ev => ev.preventDefault());
  $('a_sig').addEventListener('change', () => aOnChange('sig'));
  $('a_btype').addEventListener('change', () => aOnChange('sig'));
  $('a_codec').addEventListener('change', () => aOnChange('codec'));
  $('a_lay').addEventListener('change', () => aOnChange('lay'));
  $('fa').addEventListener('input', ev => { if (!['a_sig', 'a_btype', 'a_codec', 'a_lay'].includes(ev.target.id)) aRefresh(); });
  $('a_go').addEventListener('click', go);
  $('a_img').addEventListener('change', async ev => {
    const f = ev.target.files && ev.target.files[0]; aImg = null; aImgErr = null;
    if (f) {
      const url = URL.createObjectURL(f), el = new Image();
      try { el.src = url; await el.decode(); if (!el.naturalWidth) throw new Error('0'); aImg = { name: f.name, el, w: el.naturalWidth, h: el.naturalHeight }; }
      catch (_) { aImgErr = () => T(`„${f.name}“ lässt sich in diesem Browser nicht als Bild öffnen (z. B. HEIC geht nur in Safari). Bitte JPG oder PNG verwenden.`, `“${f.name}” cannot be opened as an image in this browser (e.g. HEIC only works in Safari). Please use JPG or PNG.`); }
    }
    aRefresh();
  });
  { const ro = new ResizeObserver(() => { if ($('a_svg').clientWidth) draw(); }); ro.observe($('a_center')); ro.observe($('a_svg').parentNode); }
  aOnChange('init');
  engineState(); renderReport('a');
  // check once that the encoder starts in this browser (shared with the A/V-sync generator)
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
        : T('Der Encoder konnte in diesem Browser nicht gestartet werden (', 'The encoder could not be started in this browser (') + m + '). ') + OK_BROWSERS())}</span>`;
    }
    engineState(); aRefresh();
  })();
}
function onLang() {
  relabel(); engineState();
  renderReport('a'); if (lastStatus.a) $('a_status').textContent = lastStatus.a();
}

// the report code in gen/core.js calls these for audio jobs
GN.verifyAudio = verifyAudio; GN.verifyPic = verifyPic;
AA.audiogen = { aCfg, aValidate, aBuild, go };
AA.suite.register({ id: 'audio-generator', init, show() { aRefresh(); }, onLang, onTheme() { aRefresh(); } });
})(globalThis.AA = globalThis.AA || {});
