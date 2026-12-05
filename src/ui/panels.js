/* Side panel: Info, Messwerte, Spektrum, ffmpeg. Values from files are always escaped. */
(function (AA) {
  'use strict';
  const U = AA.ui, M = AA.measure, esc = U.esc;

  const LOSSLESS = /^(pcm_|flac|alac|wavpack|ape|tta|mlp|truehd|shorten|tak|wmalossless|dsd_|s302m|als)/;
  const LAYOUTS = {
    mono: ['FC'], stereo: ['FL', 'FR'], '2.1': ['FL', 'FR', 'LFE'], '3.0': ['FL', 'FR', 'FC'], quad: ['FL', 'FR', 'BL', 'BR'], '4.0': ['FL', 'FR', 'FC', 'BC'],
    '5.0': ['FL', 'FR', 'FC', 'BL', 'BR'], '5.0(side)': ['FL', 'FR', 'FC', 'SL', 'SR'], '5.1': ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR'], '5.1(side)': ['FL', 'FR', 'FC', 'LFE', 'SL', 'SR'],
    '6.1': ['FL', 'FR', 'FC', 'LFE', 'BC', 'SL', 'SR'], '7.1': ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'SL', 'SR'], '7.1(wide)': ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'FLC', 'FRC'],
  };
  const SHORT = { FL: 'L', FR: 'R', FC: 'C', LFE: 'LFE', BL: 'Ls', BR: 'Rs', SL: 'Lss', SR: 'Rss', BC: 'Cs', FLC: 'Lc', FRC: 'Rc' };
  function layoutNames(layout, n) {
    const l = LAYOUTS[layout];
    if (l && l.length === n) return l;
    if (n === 1) return ['FC']; if (n === 2) return ['FL', 'FR'];
    return null;
  }
  AA.layoutNames = layoutNames;
  AA.shortNames = (names, n) => names && names.length === 1 ? ['Mono'] : names ? names.map(x => SHORT[x] || x) : Array.from({ length: n }, (_, i) => 'K' + (i + 1));

  const rate = (s) => { if (!s || s === '0/0') return null; const [a, b] = s.split('/').map(Number); return b ? a / b : a; };
  const kv = (rows) => '<table class="kv">' + rows.filter(r => r && r[1] != null && r[1] !== '' && r[1] !== '–').map(r => `<tr><td>${esc(r[0])}</td><td class="${r[2] || ''}">${r[3] ? r[1] : esc(r[1])}</td></tr>`).join('') + '</table>';

  /* ================= INFO ================= */
  function infoHtml(doc) {
    if (!doc) return '<p class="note">Noch keine Datei geöffnet.</p>';
    const p = doc.probe || {}, f = p.format || {}, own = doc.own || {};
    const streams = p.streams || [];
    const audio = streams.filter(s => s.codec_type === 'audio');
    const video = streams.filter(s => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
    const other = streams.filter(s => s.codec_type !== 'audio' && !video.includes(s));
    const a = audio[doc.audioIndex || 0] || {};
    let h = '';

    // ---- file ----
    const fmtName = own.container && !own.error ? own.container : (f.format_long_name || f.format_name);
    h += '<h3>Datei</h3>' + kv([
      ['Name', doc.name], ['Größe', U.bytes(doc.size)], ['Container', fmtName + (f.format_name ? ' (' + f.format_name + ')' : '')],
      ['Dauer', doc.length ? U.time(doc.length / doc.sr, 'hms', doc.sr) + ' (' + U.num(doc.length / doc.sr, 3) + ' s)' : (f.duration ? U.time(+f.duration, 'hms') : '–')],
      ['Gesamtbitrate', f.bit_rate ? U.kbps(+f.bit_rate) : (doc.size && f.duration ? U.kbps(doc.size * 8 / f.duration) : '–')],
      ['Streams', [audio.length + ' Audio', video.length ? video.length + ' Video' : '', other.length ? other.length + ' weitere' : ''].filter(Boolean).join(', ')],
      ['Kapitel', p.chapters && p.chapters.length ? String(p.chapters.length) : null],
    ]);

    // ---- audio ----
    if (audio.length) {
      const lossless = LOSSLESS.test(a.codec_name || '') || own.lossless;
      let bits = '–';
      if (lossless) {
        const b = +(a.bits_per_raw_sample || 0) || +(a.bits_per_sample || 0) || own.bitDepth;
        bits = b ? b + ' bit' + (a.sample_fmt ? ' (' + a.sample_fmt + ')' : '') : '–';
      } else bits = 'verlustbehaftet, keine feste Bittiefe';
      const measuredBr = own.bitrate && !own.error ? own.bitrate : null;
      const brTag = a.tags && (a.tags.BPS || a.tags['BPS-eng']);
      const layoutTxt = (a.channel_layout || own.channelLayout || '') + (doc.chNames ? ' · ' + AA.shortNames(doc.chNames).join(' ') : '');
      const sel = audio.length > 1 ? `<div class="row"><label>Tonspur <select id="selStream">${audio.map((s, i) => `<option value="${i}" ${i === (doc.audioIndex || 0) ? 'selected' : ''}>#${i + 1}: ${esc(s.codec_name)} ${esc((s.tags && s.tags.language) || '')}</option>`).join('')}</select></label></div>` : '';
      h += `<h3>Audio${audio.length > 1 ? ' (Spur ' + ((doc.audioIndex || 0) + 1) + ' von ' + audio.length + ')' : ''}</h3>` + sel + kv([
        ['Codec', (own.codec && !own.error ? own.codec : (a.codec_long_name || a.codec_name)) + (a.codec_name ? ' [' + a.codec_name + ']' : '')],
        ['Profil', a.profile || own.profile],
        ['Encoder', own.encoder || (a.tags && (a.tags.encoder || a.tags.ENCODER)) || (f.tags && (f.tags.encoder || f.tags.ENCODER))],
        ['Samplerate', a.sample_rate ? U.hz(+a.sample_rate) : own.sampleRate ? U.hz(own.sampleRate) : '–'],
        ['Kanäle', (a.channels || own.channels) + (layoutTxt ? ' (' + layoutTxt + ')' : '')],
        ['Bittiefe', bits],
        ['Bitrate (gemessen)', measuredBr ? U.kbps(measuredBr) : null],
        ['Bitrate (Stream-Angabe)', a.bit_rate ? U.kbps(+a.bit_rate) : brTag ? U.kbps(+brTag) + ' (Tag)' : own.bitrateNominal ? U.kbps(own.bitrateNominal) + ' (nominal)' : null],
        ['Bitraten-Modus', own.bitrateMode && !own.error ? own.bitrateMode : null],
        ['Samples (laut Container)', own.totalSamples ? U.int(own.totalSamples) : a.duration_ts && a.time_base === '1/' + a.sample_rate ? U.int(+a.duration_ts) : null],
        ['Encoder-Delay / Padding', own.encoderDelay != null ? own.encoderDelay + ' / ' + (own.encoderPadding != null ? own.encoderPadding : '–') + ' Samples' : (a.initial_padding ? a.initial_padding + ' Samples Delay' : null)],
        ['Sprache', a.tags && a.tags.language],
        ['Titel der Spur', a.tags && a.tags.title],
      ]);
      if (own.extra && own.extra.length && !own.error) h += '<details open><summary>Container-Details</summary>' + kv(own.extra.map(r => [r[0], String(r[1])])) + '</details>';
    }

    // ---- video ----
    video.forEach((v, i) => {
      const fps = rate(v.avg_frame_rate) || rate(v.r_frame_rate);
      const rfps = rate(v.r_frame_rate);
      const vfr = fps && rfps && Math.abs(fps - rfps) > 0.01;
      const own4 = own.video && own.video[i];
      const hdr = (v.side_data_list || []).map(s => s.side_data_type).filter(Boolean).join(', ');
      const rot = (v.side_data_list || []).find(s => s.rotation != null);
      const vbits = v.bits_per_raw_sample || (own4 && own4.bitDepth) || (v.pix_fmt && /10/.test(v.pix_fmt) ? 10 : v.pix_fmt && /12/.test(v.pix_fmt) ? 12 : v.pix_fmt ? 8 : null);
      const brTag = v.tags && (v.tags.BPS || v.tags['BPS-eng']);
      h += `<h3>Video${video.length > 1 ? ' ' + (i + 1) : ''}</h3>` + kv([
        ['Codec', (v.codec_long_name || v.codec_name) + ' [' + v.codec_name + ']'],
        ['Profil / Level', [v.profile, v.level != null && v.level > 0 ? 'Level ' + (v.codec_name === 'h264' ? (v.level / 10).toFixed(1) : v.codec_name === 'hevc' ? (v.level / 30).toFixed(1) : v.level) : ''].filter(Boolean).join(' · ') || (own4 && own4.profile)],
        ['Auflösung', v.width + ' × ' + v.height + (v.coded_width && (v.coded_width !== v.width || v.coded_height !== v.height) ? ' (kodiert ' + v.coded_width + ' × ' + v.coded_height + ')' : '')],
        ['Seitenverhältnis', [v.display_aspect_ratio && v.display_aspect_ratio !== '0:1' ? 'DAR ' + v.display_aspect_ratio : '', v.sample_aspect_ratio && v.sample_aspect_ratio !== '1:1' && v.sample_aspect_ratio !== '0:1' ? 'SAR ' + v.sample_aspect_ratio : ''].filter(Boolean).join(', ')],
        ['Bildrate', fps ? U.num(fps, 3) + ' fps' + (v.avg_frame_rate && v.avg_frame_rate !== '0/0' ? ' (' + v.avg_frame_rate + ')' : '') + (vfr || (own4 && own4.vfr) ? ', variabel (VFR)' : ', konstant') : null],
        ['Bitrate', v.bit_rate ? U.kbps(+v.bit_rate) : brTag ? U.kbps(+brTag) + ' (Tag)' : own4 && own4.bitrate ? U.kbps(own4.bitrate) + ' (gemessen)' : null],
        ['Frames', v.nb_frames ? U.int(+v.nb_frames) : own4 && own4.frames ? U.int(own4.frames) : null],
        ['Pixelformat', v.pix_fmt],
        ['Bittiefe', vbits ? vbits + ' bit' : null],
        ['Farbe', [v.color_range && v.color_range !== 'unknown' ? (v.color_range === 'tv' ? 'Limited' : v.color_range === 'pc' ? 'Full' : v.color_range) : '', v.color_space, v.color_primaries && 'Prim. ' + v.color_primaries, v.color_transfer && 'Transfer ' + v.color_transfer].filter(x => x && !/unknown/.test(x)).join(' · ') || (own4 && own4.color)],
        ['HDR / Seitendaten', hdr || (/smpte2084|arib-std-b67/.test(v.color_transfer || '') ? (v.color_transfer === 'smpte2084' ? 'PQ (HDR10)' : 'HLG') : null)],
        ['Abtastung', v.field_order && v.field_order !== 'unknown' ? (v.field_order === 'progressive' ? 'progressiv' : 'interlaced (' + v.field_order + ')') : null],
        ['Rotation', rot ? rot.rotation + '°' : (v.tags && v.tags.rotate ? v.tags.rotate + '°' : null)],
        ['Dauer', v.duration ? U.time(+v.duration, 'hms') : (v.tags && v.tags.DURATION) || null],
        ['Encoder', (v.tags && (v.tags.encoder || v.tags.ENCODER)) || (own4 && own4.encoderName)],
        ['Sprache', v.tags && v.tags.language && v.tags.language !== 'und' ? v.tags.language : null],
      ]);
    });

    if (other.length) {
      h += '<h3>Weitere Streams</h3>' + kv(other.map(s => [`#${s.index} ${s.codec_type}`, (s.codec_long_name || s.codec_name || '?') + (s.tags && s.tags.language ? ' (' + s.tags.language + ')' : '') + (s.disposition && s.disposition.attached_pic ? ' – Coverbild' : '')]));
    }

    // ---- tags ----
    const tags = {}, seen = new Set();
    for (const src of [own.tags || {}, f.tags || {}, a.tags || {}]) for (const k in src) {
      if (/^(major_brand|minor_version|compatible_brands|handler_name|vendor_id|language|DURATION|BPS|NUMBER_OF_FRAMES|NUMBER_OF_BYTES|_STATISTICS_.*)$/i.test(k)) continue;
      const v = String(src[k]); const key = k.toLowerCase() + '=' + v;
      if (seen.has(key) || Object.values(tags).includes(v) && /encoder/i.test(k)) continue;
      seen.add(key); tags[k] = v;
    }
    const tk = Object.keys(tags);
    if (tk.length) h += '<h3>Tags</h3>' + kv(tk.map(k => [k, tags[k]]));

    // ---- decode ----
    if (doc.decode) {
      const exp = own.totalSamples && !own.error ? own.totalSamples : null;
      const diff = exp != null ? doc.length - exp : null;
      h += '<h3>Dekodierung</h3>' + kv([
        ['Decoder', doc.decode.engine],
        ['Ausgabe', '32-bit Float planar, ' + U.hz(doc.sr) + ', ' + doc.channels.length + ' Kanäle'],
        ['Resampling / Remix', 'keines'],
        ['Dekodierte Samples', U.int(doc.length)],
        ['Abweichung zum Container', diff == null ? null : diff === 0 ? '<span class="ok">0 Samples, exakt</span>' : `<span class="warn">${diff > 0 ? '+' : ''}${U.int(diff)} Samples (${U.num(diff / doc.sr * 1000, 2)} ms)</span>`, '', true],
        ['Dauer gekürzt', doc.decode.truncated ? 'ja, auf ' + doc.decode.truncated + ' Minuten (Einstellungen)' : null],
      ]);
    }
    const warn = [].concat(own.warnings || [], own.error ? ['Eigener Parser: ' + own.error] : [], doc.warnings || []);
    if (warn.length) h += '<h3>Hinweise</h3><ul class="wlist">' + warn.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>';
    return h;
  }

  /* ================= MEASUREMENTS ================= */
  function measHtml(doc, scope, settings) {
    if (!doc) return '<p class="note">Noch keine Datei geöffnet.</p>';
    if (!doc.analysis) return '<p class="note">Messung läuft …</p>';
    const hasSel = !!doc.selRange;
    const r = scope === 'sel' && doc.selAnalysis ? doc.selAnalysis : doc.analysis;
    const isSel = r === doc.selAnalysis;
    const names = AA.shortNames(doc.chNames, doc.channels.length);
    const sr = doc.sr, fmt = settings.timeFmt;
    const rmsAdd = settings.rms === 'aes17' ? 3.0103 : 0;
    const L = r.loudness, lv = r.levels, tp = r.truePeak;
    const maxTp = Math.max(...tp.map(t => t.truePeakDb));
    const cls = (v, warnAt, badAt) => v >= badAt ? 'bad' : v >= warnAt ? 'warn' : '';
    let h = `<div class="row"><div class="seg" id="segScope"><button data-s="file" class="${!isSel ? 'on' : ''}">Ganze Datei</button><button data-s="sel" class="${isSel ? 'on' : ''}" ${hasSel ? '' : 'disabled title="Erst einen Bereich markieren"'}>Auswahl</button></div>
      <span class="grow"></span><button class="b solid" id="bCopyReport" title="Messbericht als Text kopieren"><svg class="i"><use href="#i-copy"/></svg>Kopieren</button></div>`;
    if (isSel) h += `<p class="note">Auswahl ${U.time(doc.selRange.a / sr, fmt, sr)} bis ${U.time(doc.selRange.b / sr, fmt, sr)} (${U.time((doc.selRange.b - doc.selRange.a) / sr, 'sec', sr)} s)</p>`;
    h += `<div class="big3">
      <div class="tile"><div class="l">Integrierte Lautheit</div><div class="v">${U.db(L.integrated, 1)}<span class="u">LUFS</span></div></div>
      <div class="tile"><div class="l">True Peak max.</div><div class="v ${cls(maxTp, -1, 0)}">${U.db(maxTp, 1)}<span class="u">dBTP</span></div></div>
      <div class="tile"><div class="l">Lautheitsbereich</div><div class="v">${U.db(L.lra, 1)}<span class="u">LU</span></div></div></div>`;

    const head = '<tr><th></th>' + names.map(n => `<th>${esc(n)}</th>`).join('') + '</tr>';
    const row = (label, fn, title) => `<tr${title ? ` title="${esc(title)}"` : ''}><td>${label}</td>${lv.map((x, i) => `<td>${fn(x, i)}</td>`).join('')}</tr>`;
    const jump = (s, txt, c) => `<button class="link ${c || ''}" data-jump="${Math.round(s)}">${txt}</button>`;
    h += '<h3>Pegel je Kanal</h3><div class="mwrap"><table class="m">' + head +
      row('Sample-Peak (dBFS)', (x) => jump(x.peakPos, U.db(x.peakDb, 2), cls(x.peakDb, -0.5, -0.0001)), 'Höchster Samplewert. Klicken springt zur Stelle.') +
      row('True Peak (dBTP, ' + tp[0].factor + '×)', (x, i) => jump(tp[i].pos, U.db(tp[i].truePeakDb, 2), cls(tp[i].truePeakDb, -1, 0)), 'ITU-R BS.1770-4 Annex 2, ' + tp[0].factor + '-fach überabgetastet') +
      row('Inter-Sample-Peak fein', (x, i) => U.db(tp[i].finePeakDb, 2), 'Feinsuche mit kontinuierlicher Sinc-Interpolation (1/32 Sample + Parabel), genauer als der 4×-Standardwert') +
      row('RMS (dBFS' + (rmsAdd ? ', AES17' : '') + ')', (x) => U.db(x.rmsDb + rmsAdd, 2)) +
      row('Crest-Faktor (dB)', (x) => U.db(x.crestDb, 2)) +
      row('DC-Offset (%)', (x) => (x.dc === 0 ? '0' : U.num(x.dc * 100, 4)), 'Mittelwert des Signals in Prozent von Vollaussteuerung') +
      row('Min. Wert', (x) => U.num(x.min, 4)) +
      row('Max. Wert', (x) => U.num(x.max, 4)) +
      row('Clipping-Ereignisse', (x) => x.clipEvents ? jump(x.clipPos[0], U.int(x.clipEvents), 'bad') : '<span class="ok">0</span>', `≥ ${settings.clipRun} aufeinanderfolgende Samples ≥ ${settings.clipDb} dBFS. Klicken springt zum ersten.`) +
      row('Geclippte Samples', (x) => x.clipSamples ? `<span class="bad">${U.int(x.clipSamples)}</span>` : '0') +
      row('Overs (> 0 dBFS)', (x) => x.overs ? `<span class="bad">${U.int(x.overs)}</span>` : '0', 'Nur bei Float-Daten möglich') +
      row('Digitale Null', (x) => U.int(x.digitalZeros), 'Samples mit exakt 0') +
      (lv[0].usedBits !== undefined ? row('Genutzte Bits', (x) => x.usedBits == null ? 'Float / nicht ganzzahlig' : (x.usedBits < doc.sourceBits ? `<span class="warn">${x.usedBits} von ${doc.sourceBits}</span>` : x.usedBits + ' von ' + doc.sourceBits), 'Wie viele der Quellbits tatsächlich genutzt werden. Weniger deutet auf aufgeblasene Bittiefe hin.') : '') +
      '</table></div>';

    h += '<h3>Lautheit (ITU-R BS.1770-4 / EBU R128)</h3>' + kv([
      ['Integriert', U.db(L.integrated, 2) + ' LUFS'],
      ['Relative Schwelle', U.db(L.relGate, 2) + ' LUFS'],
      ['Momentary max. (400 ms)', U.db(L.momentaryMax, 2) + ' LUFS'],
      ['Short-term max. (3 s)', U.db(L.shortTermMax, 2) + ' LUFS'],
      ['Loudness Range (LRA)', U.db(L.lra, 2) + ' LU (' + U.db(L.lraLow, 1) + ' bis ' + U.db(L.lraHigh, 1) + ' LUFS)'],
      ['Kanalgewichte', L.weights.map((w, i) => names[i] + ' ' + U.num(w, 2)).join(', ')],
    ]);
    h += '<div class="chart small"><canvas id="cvLoud"></canvas></div><p class="note">Verlauf: Short-term (Linie) und Momentary (Fläche), Skala −60 bis 0 LUFS.</p>';

    if (r.stereo) {
      const s = r.stereo;
      h += '<h3>Stereo (Kanal 1 und 2)</h3>' + kv([
        ['Korrelation', U.num(s.correlation, 3), s.correlation < 0 ? 'bad' : s.correlation < 0.2 ? 'warn' : ''],
        ['Balance (L − R)', U.db(s.balanceDb, 2) + ' dB'],
        ['Mitte / Seite', U.db(s.midDb, 1) + ' / ' + U.db(s.sideDb, 1) + ' dBFS'],
        ['Kanäle identisch', s.identical ? 'ja (Dual-Mono)' : 'nein', s.identical ? 'warn' : ''],
        ['Phase invertiert', s.inverted ? 'ja' : 'nein', s.inverted ? 'bad' : ''],
      ]);
    }
    if (!isSel) {
      const a = doc.analysis;
      const bw = a.bandwidth;
      let bwNote = '';
      if (bw && bw.ratio < 0.93) bwNote = bw.hz < 16500 && doc.sr >= 44100 ? ' · typisch für verlustbehaftete Quelle oder Tiefpass' : ' · Frequenzband endet unter Nyquist';
      h += '<h3>Datei</h3>' + kv([
        ['Stille am Anfang', U.num(a.silence.leading * 1000, 1) + ' ms (< ' + a.silence.thresholdDb + ' dBFS)'],
        ['Stille am Ende', U.num(a.silence.trailing * 1000, 1) + ' ms'],
        ['Obere Bandgrenze (geschätzt)', bw ? '≈ ' + U.hz(Math.round(bw.hz / 10) * 10) + ' von ' + U.hz(bw.nyquist) + bwNote : null, bw && bw.ratio < 0.93 ? 'warn' : ''],
        ['MD5 (FLAC)', doc.own && doc.own.md5 ? (a.md5 ? (a.md5 === doc.own.md5 ? '<span class="ok">stimmt überein</span>' : '<span class="bad">abweichend</span> (' + esc(a.md5) + ')') : 'nicht geprüft') : null, '', true],
      ]);
    }
    return h;
  }

  function drawLoudChart(cv, L, sr) {
    if (!cv) return;
    const { ctx, w, h } = U.fitCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const y = (v) => h - 4 - Math.max(0, Math.min(1, (v + 60) / 60)) * (h - 8);
    ctx.fillStyle = U.cssVar('--grid');
    for (const v of [-10, -20, -23, -30, -40, -50]) ctx.fillRect(0, Math.round(y(v)), w, 1);
    ctx.fillStyle = U.cssVar('--ink2'); ctx.font = '10px ' + U.cssVar('--mono');
    for (const v of [-10, -23, -40]) ctx.fillText(String(v).replace('-', '−'), 3, y(v) - 2);
    const m = L.momentary, s = L.shortTerm;
    const n = Math.max(m.length, 1);
    ctx.fillStyle = U.cssVar('--wave2'); ctx.globalAlpha = 0.45;
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let px = 0; px < w; px++) { const i = Math.floor(px / w * m.length); ctx.lineTo(px, y(m[i] != null ? m[i] : -70)); }
    ctx.lineTo(w, h); ctx.fill(); ctx.globalAlpha = 1;
    if (s.length) {
      ctx.strokeStyle = U.cssVar('--accent'); ctx.lineWidth = 1.5; ctx.beginPath();
      const off = 26; // short-term index j covers sub-blocks j..j+29, align at its end
      for (let px = 0; px < w; px++) { const i = Math.floor(px / w * n) - off; const v = s[Math.max(0, Math.min(s.length - 1, i))]; px ? ctx.lineTo(px, y(v)) : ctx.moveTo(px, y(v)); }
      ctx.stroke();
    }
    if (isFinite(L.integrated)) { ctx.strokeStyle = U.cssVar('--ink'); ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(0, y(L.integrated)); ctx.lineTo(w, y(L.integrated)); ctx.stroke(); ctx.setLineDash([]); }
  }

  function reportText(doc, scope, settings) {
    const r = scope === 'sel' && doc.selAnalysis ? doc.selAnalysis : doc.analysis;
    const names = AA.shortNames(doc.chNames, doc.channels.length);
    const f = (v, d = 2) => (isFinite(v) ? v.toFixed(d) : String(v));
    const lines = ['Datei: ' + doc.name, 'Bereich: ' + (r === doc.selAnalysis ? 'Auswahl ' + doc.selRange.a + '–' + doc.selRange.b + ' Samples' : 'ganze Datei'),
      'Samplerate: ' + doc.sr + ' Hz, Kanäle: ' + doc.channels.length + ', Samples: ' + doc.length, '',
      'Integriert: ' + f(r.loudness.integrated) + ' LUFS', 'LRA: ' + f(r.loudness.lra) + ' LU', 'Momentary max: ' + f(r.loudness.momentaryMax) + ' LUFS', 'Short-term max: ' + f(r.loudness.shortTermMax) + ' LUFS', ''];
    r.levels.forEach((x, i) => {
      lines.push(`[${names[i]}] Sample-Peak ${f(x.peakDb, 3)} dBFS @${x.peakPos} | True Peak ${f(r.truePeak[i].truePeakDb, 3)} dBTP (fein ${f(r.truePeak[i].finePeakDb, 3)}) | RMS ${f(x.rmsDb + (settings.rms === 'aes17' ? 3.0103 : 0), 3)} dBFS | DC ${x.dc.toExponential(3)} | Clipping ${x.clipEvents} Ereignisse / ${x.clipSamples} Samples | Overs ${x.overs}` + (x.usedBits != null ? ` | Bits ${x.usedBits}` : ''));
    });
    if (r.stereo) lines.push('', 'Korrelation: ' + f(r.stereo.correlation, 4) + ', Balance: ' + f(r.stereo.balanceDb) + ' dB');
    lines.push('', 'Erstellt mit Audio Analyser, Decoder: ' + (doc.decode ? doc.decode.engine : '?'));
    return lines.join('\n');
  }

  /* ================= SPECTRUM ================= */
  const specState = { size: 8192, window: 'blackmanharris', mode: 'both', ch: 'all', scale: 'log', src: 'auto', floor: -140 };
  function specHtml(doc) {
    if (!doc || !doc.channels) return '<p class="note">Noch keine Datei geöffnet.</p>';
    const s = specState, names = AA.shortNames(doc.chNames, doc.channels.length);
    const o = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`;
    return `<div class="row">
      <label>Quelle <select id="spSrc">${o('auto', 'Auswahl, sonst sichtbar', s.src)}${o('view', 'Sichtbarer Bereich', s.src)}${o('file', 'Ganze Datei', s.src)}${o('cursor', 'Am Cursor (1 Fenster)', s.src)}</select></label>
      <label>Kanal <select id="spCh">${o('all', 'Alle (Mittel)', s.ch)}${names.map((n, i) => o(i, esc(n), s.ch)).join('')}</select></label></div>
      <div class="row"><label>FFT <select id="spSize">${[1024, 2048, 4096, 8192, 16384, 32768, 65536].map(n => o(n, n, s.size)).join('')}</select></label>
      <label>Fenster <select id="spWin">${Object.entries(AA.dsp.WINDOWS).map(([k, v]) => o(k, v.name, s.window)).join('')}</select></label></div>
      <div class="row"><label>Anzeige <select id="spMode">${o('both', 'Mittel + Max', s.mode)}${o('avg', 'Mittelwert', s.mode)}${o('max', 'Max-Hold', s.mode)}</select></label>
      <label>Frequenz <select id="spScale">${o('log', 'log', s.scale)}${o('lin', 'linear', s.scale)}</select></label>
      <label>Boden <select id="spFloor">${[-80, -100, -120, -140, -160, -180].map(v => o(v, v + ' dB', s.floor)).join('')}</select></label></div>
      <div class="chart"><canvas id="cvSpec"></canvas></div>
      <div class="note" id="spInfo"></div>
      <h3>Stärkste Spitzen</h3><div id="spPeaks"></div>`;
  }

  function computeSpec(doc, view) {
    const s = specState;
    let a = 0, b = doc.length;
    if ((s.src === 'auto' && doc.selRange) ) { a = doc.selRange.a; b = doc.selRange.b; }
    else if (s.src === 'auto' || s.src === 'view') { a = Math.max(0, Math.floor(view.start)); b = Math.min(doc.length, Math.ceil(view.start + view.contentW() * view.spp)); }
    else if (s.src === 'cursor') { a = Math.max(0, Math.round(view.cursor) - s.size / 2); b = Math.min(doc.length, a + s.size); }
    const chans = s.ch === 'all' ? doc.channels : [doc.channels[+s.ch]];
    const sp = M.spectrum(chans, doc.sr, { size: s.size, window: s.window, start: a, end: b, maxFrames: 600 });
    sp.a = a; sp.b = b;
    return sp;
  }

  function findPeaks(sp, count) {
    const p = sp.avg, n = p.length, out = [];
    for (let k = 2; k < n - 2; k++) {
      if (p[k] > p[k - 1] && p[k] >= p[k + 1] && p[k] > p[k - 2] && p[k] >= p[k + 2]) {
        const a = 10 * Math.log10(p[k - 1] + 1e-40), b = 10 * Math.log10(p[k] + 1e-40), c = 10 * Math.log10(p[k + 1] + 1e-40);
        const d = 0.5 * (a - c) / (a - 2 * b + c || 1e-30);
        out.push({ hz: (k + d) * sp.binHz, db: b - 0.25 * (a - c) * d });
      }
    }
    out.sort((x, y) => y.db - x.db);
    const res = [];
    for (const pk of out) { if (res.every(r => Math.abs(r.hz - pk.hz) > sp.binHz * 6)) res.push(pk); if (res.length >= count) break; }
    return res;
  }

  function drawSpec(cv, sp, hover) {
    const { ctx, w, h } = U.fitCanvas(cv);
    const s = specState, padL = 40, padB = 18, pw = w - padL - 6, ph = h - padB - 6;
    ctx.fillStyle = U.cssVar('--lane'); ctx.fillRect(0, 0, w, h);
    const nyq = sp.sr / 2, fmin = Math.max(10, sp.binHz);
    const fx = (f) => padL + (s.scale === 'log' ? Math.log(Math.max(f, fmin) / fmin) / Math.log(nyq / fmin) : f / nyq) * pw;
    const xf = (x) => s.scale === 'log' ? fmin * Math.pow(nyq / fmin, (x - padL) / pw) : (x - padL) / pw * nyq;
    const top = 0, bot = s.floor;
    const dy = (d) => 6 + (top - Math.max(bot, Math.min(top, d))) / (top - bot) * ph;
    ctx.font = '10px ' + U.cssVar('--mono'); ctx.textBaseline = 'middle';
    ctx.fillStyle = U.cssVar('--grid');
    const dbStep = (top - bot) > 120 ? 20 : 10;
    for (let d = top; d >= bot; d -= dbStep) { ctx.fillStyle = U.cssVar('--grid'); ctx.fillRect(padL, Math.round(dy(d)), pw, 1); ctx.fillStyle = U.cssVar('--ink2'); ctx.textAlign = 'right'; ctx.fillText(String(d).replace('-', '−'), padL - 4, dy(d)); }
    const fticks = s.scale === 'log' ? [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].filter(f => f >= fmin && f < nyq) : (() => { const st = U.niceStep(nyq, 6), r = []; for (let f = 0; f < nyq; f += st) r.push(f); return r; })();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (const f of fticks) { const x = Math.round(fx(f)); ctx.fillStyle = U.cssVar('--grid'); ctx.fillRect(x, 6, 1, ph); ctx.fillStyle = U.cssVar('--ink2'); ctx.fillText(U.hzShort(f), x, h - padB + 4); }
    const line = (arr, color, fill) => {
      ctx.beginPath();
      let started = false;
      // per pixel max of bins for honesty at dense zoom
      for (let x = 0; x < pw; x++) {
        const f0 = xf(padL + x), f1 = xf(padL + x + 1);
        let k0 = Math.floor(f0 / sp.binHz), k1 = Math.max(k0, Math.floor(f1 / sp.binHz));
        k0 = Math.max(0, Math.min(arr.length - 1, k0)); k1 = Math.max(0, Math.min(arr.length - 1, k1));
        let m = 0; for (let k = k0; k <= k1; k++) if (arr[k] > m) m = arr[k];
        if (k1 === k0 && s.scale === 'log' && k0 + 1 < arr.length) { const t = f0 / sp.binHz - k0; m = arr[k0] * (1 - t) + arr[k0 + 1] * t; }
        const y = dy(10 * Math.log10(m + 1e-40));
        if (!started) { ctx.moveTo(padL + x, y); started = true; } else ctx.lineTo(padL + x, y);
      }
      if (fill) { ctx.lineTo(padL + pw, 6 + ph); ctx.lineTo(padL, 6 + ph); ctx.closePath(); ctx.fillStyle = color; ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1; }
      else { ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke(); }
    };
    if (s.mode !== 'avg') line(sp.max, U.cssVar('--accent'), false);
    if (s.mode !== 'max') { line(sp.avg, U.cssVar('--wave'), true); line(sp.avg, U.cssVar('--wave'), false); }
    if (hover && hover.x >= padL && hover.x <= padL + pw) {
      const f = xf(hover.x), k = Math.max(0, Math.min(sp.avg.length - 1, Math.round(f / sp.binHz)));
      ctx.strokeStyle = U.cssVar('--ink2'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(hover.x + 0.5, 6); ctx.lineTo(hover.x + 0.5, 6 + ph); ctx.stroke(); ctx.setLineDash([]);
      const txt = U.hz(Math.round(k * sp.binHz * 10) / 10) + '  ' + U.db(10 * Math.log10(sp.avg[k] + 1e-40), 1) + ' dB' + (s.mode !== 'avg' ? ' (max ' + U.db(10 * Math.log10(sp.max[k] + 1e-40), 1) + ')' : '');
      ctx.font = '11px ' + U.cssVar('--mono'); const tw = ctx.measureText(txt).width + 10;
      const bx = Math.min(w - tw - 4, hover.x + 8);
      ctx.fillStyle = U.cssVar('--panel'); ctx.strokeStyle = U.cssVar('--line'); ctx.fillRect(bx, 8, tw, 18); ctx.strokeRect(bx + 0.5, 8.5, tw - 1, 17);
      ctx.fillStyle = U.cssVar('--ink'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, bx + 5, 17);
    }
    return { padL, pw, xf };
  }

  /* ================= FFMPEG ================= */
  function ffHtml(doc, app) {
    const ff = app.ff;
    let h = '<h3>Engine</h3>' + kv([
      ['Status', app.ffState === 'ready' ? '<span class="ok">geladen</span>' : app.ffState === 'error' ? '<span class="bad">nicht verfügbar</span>' : 'lädt …', '', true],
      ['ffmpeg-Version', ff && ff.version ? ff.version : null],
      ['libavcodec', ff && ff.libavcodec ? ff.libavcodec.replace(/\s+/g, ' ') : null],
      ['Build', 'ffmpeg.wasm 0.12 (WebAssembly, single-thread)'],
    ]);
    if (app.ffError) h += `<p class="err">${esc(app.ffError)}</p>`;
    if (!doc) return h + '<p class="note">Noch keine Datei geöffnet.</p>';
    h += '<h3>Gegenprüfung</h3><p class="note">Misst die Datei ein zweites Mal unabhängig mit ffmpeg (Filter ebur128 mit True Peak und astats) und stellt die Werte den eigenen gegenüber.</p>';
    h += `<div class="row"><button class="b solid" id="bFfCheck" ${app.ffState !== 'ready' || !doc.analysis || doc.ffBusy ? 'disabled' : ''}>${doc.ffBusy ? 'Läuft …' : 'Gegenprüfung starten'}</button></div>`;
    if (doc.ffCheck) {
      const c = doc.ffCheck, a = doc.analysis;
      if (c.error) h += `<p class="err">${esc(c.error)}</p>`;
      else {
        const maxSp = Math.max(...a.levels.map(x => x.peakDb)), maxTp = Math.max(...a.truePeak.map(x => x.truePeakDb));
        const d = (x, y, tol) => { if (x == null || y == null || !isFinite(x) || !isFinite(y)) return ''; const v = x - y; return `<span class="${Math.abs(v) <= tol ? 'ok' : 'warn'}">${v >= 0 ? '+' : '−'}${U.num(Math.abs(v), 2)}</span>`; };
        const rows = [
          ['Integriert (LUFS)', a.loudness.integrated, c.I, 0.1],
          ['LRA (LU)', a.loudness.lra, c.LRA, 0.3],
          ['Sample-Peak (dBFS)', maxSp, c.samplePeak, 0.1],
          ['True Peak (dBTP)', maxTp, c.truePeak, 0.2],
        ];
        (c.rms || []).forEach((v, i) => { if (a.levels[i]) rows.push(['RMS K' + (i + 1) + ' (dBFS)', a.levels[i].rmsDb, v, 0.05]); });
        (c.dc || []).forEach((v, i) => { if (a.levels[i]) rows.push(['DC K' + (i + 1) + ' (×10⁻⁶)', a.levels[i].dc * 1e6, v * 1e6, 5]); });
        h += '<table class="m"><tr><th>Wert</th><th>eigen</th><th>ffmpeg</th><th>Δ</th></tr>' + rows.map(r => `<tr><td>${r[0]}</td><td>${U.num(r[1], 2)}</td><td>${U.num(r[2], 2)}</td><td>${d(r[1], r[2], r[3])}</td></tr>`).join('') + '</table>';
        h += '<p class="note">ffmpeg rundet seine ebur128-Ausgabe auf 0,1. Kleine True-Peak-Abweichungen entstehen durch verschiedene Interpolationsfilter.</p>';
        if (c.bitDepth && c.bitDepth.length) h += kv([['Bittiefe laut astats', c.bitDepth.join(', ')]]);
      }
    }
    if (doc.probe) h += `<details><summary>ffprobe-Ausgabe (JSON)</summary><div class="row"><button class="b solid" id="bCopyProbe"><svg class="i"><use href="#i-copy"/></svg>Kopieren</button></div><pre class="json">${esc(JSON.stringify(doc.probe, null, 2))}</pre></details>`;
    if (doc.decode && doc.decode.logs) h += `<details><summary>Dekodier-Protokoll</summary><pre class="json">${esc(doc.decode.logs.join('\n'))}</pre></details>`;
    return h;
  }

  function parseFfCheck(logs) {
    const t = logs.join('\n');
    const sumIdx = t.lastIndexOf('Summary:');
    const sum = sumIdx >= 0 ? t.slice(sumIdx) : '';
    const g = (re) => { const m = sum.match(re); return m ? parseFloat(m[1]) : null; };
    const res = { I: g(/I:\s+(-?[\d.]+|-inf)/), LRA: g(/LRA:\s+(-?[\d.]+)/), truePeak: g(/True peak:\s*\n\s*Peak:\s+(-?[\d.]+|-inf)/), samplePeak: g(/Sample peak:\s*\n\s*Peak:\s+(-?[\d.]+|-inf)/) };
    // astats per channel blocks
    const rms = [], dc = [], bits = [];
    const lines = logs.filter(l => /Parsed_astats/.test(l));
    let ch = -1, overall = false;
    for (const l of lines) {
      let m;
      if ((m = l.match(/Channel: (\d+)/))) { ch = +m[1] - 1; overall = false; continue; }
      if (/Overall/.test(l)) { overall = true; continue; }
      if (overall || ch < 0) continue;
      if ((m = l.match(/RMS level dB: (-?[\d.]+|-inf)/))) rms[ch] = m[1] === '-inf' ? -Infinity : parseFloat(m[1]);
      if ((m = l.match(/DC offset: (-?[\d.e+-]+)/))) dc[ch] = parseFloat(m[1]);
      if ((m = l.match(/Bit depth: (\S+)/))) bits[ch] = m[1];
    }
    res.rms = rms; res.dc = dc; res.bitDepth = bits;
    return res;
  }

  AA.panels = { infoHtml, measHtml, drawLoudChart, reportText, specHtml, specState, computeSpec, findPeaks, drawSpec, ffHtml, parseFfCheck, LOSSLESS };
})(globalThis.AA = globalThis.AA || {});
