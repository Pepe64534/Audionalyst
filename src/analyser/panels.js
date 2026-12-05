/* Side panel: Info, Messwerte, Spektrum, ffmpeg. Values from files are always escaped. */
(function (AA) {
  'use strict';
  const U = AA.ui, M = AA.measure, esc = U.esc, t = (s, v) => AA.t(s, v), T = (x) => AA.T(x);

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
  AA.shortNames = (names, n) => names && names.length === 1 ? ['Mono'] : names ? names.map(x => SHORT[x] || x) : Array.from({ length: n }, (_, i) => t('K{n}', { n: i + 1 }));

  const rate = (s) => { if (!s || s === '0/0') return null; const [a, b] = s.split('/').map(Number); return b ? a / b : a; };
  // rows: [label (German, translated here), value (string, number or lazy text), css class, value is trusted HTML]
  const kv = (rows) => '<table class="kv">' + rows.filter(r => r && r[1] != null && r[1] !== '' && r[1] !== '–').map(r => `<tr><td>${esc(t(r[0]))}</td><td class="${r[2] || ''}">${r[3] ? r[1] : esc(T(r[1]))}</td></tr>`).join('') + '</table>';

  /* ================= INFO ================= */
  function infoHtml(doc) {
    if (!doc) return '<p class="note">' + t('Noch keine Datei geöffnet.') + '</p>';
    const p = doc.probe || {}, f = p.format || {}, own = doc.own || {};
    const streams = p.streams || [];
    const audio = streams.filter(s => s.codec_type === 'audio');
    const video = streams.filter(s => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
    const other = streams.filter(s => s.codec_type !== 'audio' && !video.includes(s));
    const a = audio[doc.audioIndex || 0] || {};
    let h = '';

    // ---- file ----
    const fmtName = own.container && !own.error ? T(own.container) : (f.format_long_name || f.format_name);
    h += '<h3>' + t('Datei') + '</h3>' + kv([
      ['Name', doc.name], ['Größe', U.bytes(doc.size)], ['Container', fmtName + (f.format_name ? ' (' + f.format_name + ')' : '')],
      ['Dauer', doc.length ? U.time(doc.length / doc.sr, 'hms', doc.sr) + ' (' + U.num(doc.length / doc.sr, 3) + ' s)' : (f.duration ? U.time(+f.duration, 'hms') : '–')],
      ['Gesamtbitrate', f.bit_rate ? U.kbps(+f.bit_rate) : (doc.size && f.duration ? U.kbps(doc.size * 8 / f.duration) : '–')],
      ['Streams', [t('{n} Audio', { n: audio.length }), video.length ? t('{n} Video', { n: video.length }) : '', other.length ? t('{n} weitere', { n: other.length }) : ''].filter(Boolean).join(', ')],
      ['Kapitel', p.chapters && p.chapters.length ? String(p.chapters.length) : null],
    ]);

    // ---- audio ----
    if (audio.length) {
      const lossless = LOSSLESS.test(a.codec_name || '') || own.lossless;
      let bits = '–';
      if (lossless) {
        const b = +(a.bits_per_raw_sample || 0) || +(a.bits_per_sample || 0) || own.bitDepth;
        bits = b ? b + ' bit' + (a.sample_fmt ? ' (' + a.sample_fmt + ')' : '') : '–';
      } else bits = t('verlustbehaftet, keine feste Bittiefe');
      const measuredBr = own.bitrate && !own.error ? own.bitrate : null;
      const brTag = a.tags && (a.tags.BPS || a.tags['BPS-eng']);
      const layoutTxt = (a.channel_layout || own.channelLayout || '') + (doc.chNames ? ' · ' + AA.shortNames(doc.chNames).join(' ') : '');
      const sel = audio.length > 1 ? `<div class="row"><label>${t('Tonspur')} <select id="selStream">${audio.map((s, i) => `<option value="${i}" ${i === (doc.audioIndex || 0) ? 'selected' : ''}>#${i + 1}: ${esc(s.codec_name)} ${esc((s.tags && s.tags.language) || '')}</option>`).join('')}</select></label></div>` : '';
      h += `<h3>Audio${audio.length > 1 ? ' ' + t('(Spur {a} von {b})', { a: (doc.audioIndex || 0) + 1, b: audio.length }) : ''}</h3>` + sel + kv([
        ['Codec', (own.codec && !own.error ? T(own.codec) : (a.codec_long_name || a.codec_name)) + (a.codec_name ? ' [' + a.codec_name + ']' : '')],
        ['Profil', a.profile || T(own.profile)],
        ['Encoder', own.encoder || (a.tags && (a.tags.encoder || a.tags.ENCODER)) || (f.tags && (f.tags.encoder || f.tags.ENCODER))],
        ['Samplerate', a.sample_rate ? U.hz(+a.sample_rate) : own.sampleRate ? U.hz(own.sampleRate) : '–'],
        ['Kanäle', (a.channels || own.channels) + (layoutTxt ? ' (' + layoutTxt + ')' : '')],
        ['Bittiefe', bits],
        ['Bitrate (gemessen)', measuredBr ? U.kbps(measuredBr) : null],
        ['Bitrate (Stream-Angabe)', a.bit_rate ? U.kbps(+a.bit_rate) : brTag ? U.kbps(+brTag) + ' (Tag)' : own.bitrateNominal ? U.kbps(own.bitrateNominal) + ' ' + t('(nominal)') : null],
        ['Bitraten-Modus', own.bitrateMode && !own.error ? T(own.bitrateMode) : null],
        ['Samples (laut Container)', own.totalSamples ? U.int(own.totalSamples) : a.duration_ts && a.time_base === '1/' + a.sample_rate ? U.int(+a.duration_ts) : null],
        ['Encoder-Delay / Padding', own.encoderDelay != null ? t('{a} / {b} Samples', { a: own.encoderDelay, b: own.encoderPadding != null ? own.encoderPadding : '–' }) : (a.initial_padding ? t('{n} Samples Delay', { n: +a.initial_padding }) : null)],
        ['Sprache', a.tags && a.tags.language],
        ['Titel der Spur', a.tags && a.tags.title],
      ]);
      if (own.extra && own.extra.length && !own.error) h += '<details open><summary>' + t('Container-Details') + '</summary>' + kv(own.extra.map(r => [r[0], r[1]])) + '</details>';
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
      h += `<h3>${t('Video')}${video.length > 1 ? ' ' + (i + 1) : ''}</h3>` + kv([
        ['Codec', (v.codec_long_name || v.codec_name) + ' [' + v.codec_name + ']'],
        ['Profil / Level', [v.profile, v.level != null && v.level > 0 ? t('Level') + ' ' + (v.codec_name === 'h264' ? (v.level / 10).toFixed(1) : v.codec_name === 'hevc' ? (v.level / 30).toFixed(1) : v.level) : ''].filter(Boolean).join(' · ') || (own4 && own4.profile)],
        ['Auflösung', v.width + ' × ' + v.height + (v.coded_width && (v.coded_width !== v.width || v.coded_height !== v.height) ? ' ' + t('(kodiert {w} × {h})', { w: v.coded_width, h: v.coded_height }) : '')],
        ['Seitenverhältnis', [v.display_aspect_ratio && v.display_aspect_ratio !== '0:1' ? 'DAR ' + v.display_aspect_ratio : '', v.sample_aspect_ratio && v.sample_aspect_ratio !== '1:1' && v.sample_aspect_ratio !== '0:1' ? 'SAR ' + v.sample_aspect_ratio : ''].filter(Boolean).join(', ')],
        ['Bildrate', fps ? U.num(fps, 3) + ' fps' + (v.avg_frame_rate && v.avg_frame_rate !== '0/0' ? ' (' + v.avg_frame_rate + ')' : '') + (vfr || (own4 && own4.vfr) ? ', ' + t('variabel (VFR)') : ', ' + t('konstant')) : null],
        ['Bitrate', v.bit_rate ? U.kbps(+v.bit_rate) : brTag ? U.kbps(+brTag) + ' (Tag)' : own4 && own4.bitrate ? U.kbps(own4.bitrate) + ' ' + t('(gemessen)') : null],
        ['Frames', v.nb_frames ? U.int(+v.nb_frames) : own4 && own4.frames ? U.int(own4.frames) : null],
        ['Pixelformat', v.pix_fmt],
        ['Bittiefe', vbits ? vbits + ' bit' : null],
        ['Farbe', [v.color_range && v.color_range !== 'unknown' ? (v.color_range === 'tv' ? 'Limited' : v.color_range === 'pc' ? 'Full' : v.color_range) : '', v.color_space, v.color_primaries && 'Prim. ' + v.color_primaries, v.color_transfer && 'Transfer ' + v.color_transfer].filter(x => x && !/unknown/.test(x)).join(' · ') || (own4 && own4.color)],
        ['HDR / Seitendaten', hdr || (/smpte2084|arib-std-b67/.test(v.color_transfer || '') ? (v.color_transfer === 'smpte2084' ? 'PQ (HDR10)' : 'HLG') : null)],
        ['Abtastung', v.field_order && v.field_order !== 'unknown' ? (v.field_order === 'progressive' ? t('progressiv') : 'interlaced (' + v.field_order + ')') : null],
        ['Rotation', rot ? rot.rotation + '°' : (v.tags && v.tags.rotate ? v.tags.rotate + '°' : null)],
        ['Dauer', v.duration ? U.time(+v.duration, 'hms') : (v.tags && v.tags.DURATION) || null],
        ['Encoder', (v.tags && (v.tags.encoder || v.tags.ENCODER)) || (own4 && own4.encoderName)],
        ['Sprache', v.tags && v.tags.language && v.tags.language !== 'und' ? v.tags.language : null],
      ]);
      const hd = hdrRows(v, doc.film && doc.film.vs === v ? doc.film.hdr : (doc.film && doc.film.vs && doc.film.vs.index === v.index ? doc.film.hdr : null));
      if (hd) h += '<h3>HDR</h3>' + hd;
    });

    if (other.length) {
      h += '<h3>' + t('Weitere Streams') + '</h3>' + kv(other.map(s => [`#${s.index} ${s.codec_type}`, (s.codec_long_name || s.codec_name || '?') + (s.tags && s.tags.language ? ' (' + s.tags.language + ')' : '') + (s.disposition && s.disposition.attached_pic ? ' – ' + t('Coverbild') : '')]));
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
    if (tk.length) h += '<h3>' + t('Tags') + '</h3>' + kv(tk.map(k => [k, tags[k]]));

    // ---- decode ----
    if (doc.decode) {
      const exp = own.totalSamples && !own.error ? own.totalSamples : null;
      const diff = exp != null ? doc.length - exp : null;
      h += '<h3>' + t('Dekodierung') + '</h3>' + kv([
        ['Decoder', T(doc.decode.engine)],
        ['Ausgabe', t('32-bit Float planar, {sr}, {n} Kanäle', { sr: U.hz(doc.sr), n: doc.channels.length })],
        ['Resampling / Remix', t('keines')],
        ['Dekodierte Samples', U.int(doc.length)],
        ['Abweichung zum Container', diff == null ? null : diff === 0 ? '<span class="ok">' + t('0 Samples, exakt') + '</span>' : `<span class="warn">${diff > 0 ? '+' : ''}${U.int(diff)} Samples (${U.num(diff / doc.sr * 1000, 2)} ms)</span>`, '', true],
        ['Dauer gekürzt', doc.decode.truncated ? t('ja, auf {n} Minuten (Einstellungen)', { n: doc.decode.truncated }) : null],
      ]);
    }
    const warn = [].concat(own.warnings || [], own.error ? [t('Eigener Parser: {e}', { e: own.error })] : [], doc.warnings || []);
    if (warn.length) h += '<h3>' + t('Hinweise') + '</h3><ul class="wlist">' + warn.map(w => '<li>' + esc(T(w)) + '</li>').join('') + '</ul>';
    return h;
  }

  /* ================= CURSORS ================= */
  /** All cursor readings. Levels at F1/F2 are the spectrogram values (same FFT settings) at time cursor A. */
  function cursorValues(doc, D) {
    const c = D.curs, sr = doc.sr, L = doc.length;
    const at = (s) => Math.min(L - 1, Math.max(0, s));
    const dt = (c.b - c.a) / sr;
    const db = (v) => 20 * Math.log10(Math.abs(v) + 1e-40);
    const chans = doc.channels.map((x, ch) => {
      const va = x[at(c.a)], vb = x[at(c.b)];
      const fa = D.specValueAt(ch, c.a, c.f1), fb = D.specValueAt(ch, c.a, c.f2);
      return { ch, va, vb, dva: vb - va, f1: fa, f2: fb, df: fb - fa };
    });
    return {
      a: c.a, b: c.b, dt, ds: c.b - c.a, freq: dt ? 1 / Math.abs(dt) : null,
      y1: c.y1, y2: c.y2, dy: c.y2 - c.y1, y1db: db(c.y1), y2db: db(c.y2), dydb: db(c.y2) - db(c.y1),
      f1: c.f1, f2: c.f2, dfHz: c.f2 - c.f1, oct: c.f1 > 0 && c.f2 > 0 ? Math.log2(c.f2 / c.f1) : null, chans,
    };
  }

  /* Units chosen in the cursor bar (settings.cuTU / cuYU / cuFU). */
  function fmtTime(sec, sr, unit, abs, timeFmt) {
    if (unit === 's') return U.num(sec, 6) + ' s';
    if (unit === 'ms') return U.num(sec * 1e3, 3) + ' ms';
    if (unit === 'us') return U.num(sec * 1e6, 1) + ' µs';
    if (unit === 'smp') return U.int(Math.round(sec * sr)) + ' ' + t('Samples');
    if (abs) return U.time(sec, timeFmt, sr, 6);
    const a = Math.abs(sec);
    return a >= 1 ? U.num(sec, 6) + ' s' : a >= 1e-3 ? U.num(sec * 1e3, 3) + ' ms' : U.num(sec * 1e6, 1) + ' µs';
  }
  function fmtLevel(v, vdb, unit, d) {
    if (unit === 'lin') return U.num(v, d);
    if (unit === 'db') return U.db(vdb, 2) + ' dBFS';
    if (unit === 'pct') return U.num(v * 100, 2) + ' %';
    return U.num(v, d) + ' (' + U.db(vdb, 2) + ' dBFS)';
  }
  function fmtDLevel(dv, ddb, unit, d) {
    if (unit === 'lin') return U.num(dv, d);
    if (unit === 'db') return U.db(ddb, 2) + ' dB';
    if (unit === 'pct') return U.num(dv * 100, 2) + ' %';
    return U.num(dv, d) + ' · ' + U.db(ddb, 2) + ' dB';
  }
  function fmtFreq(f, unit, d) {
    if (unit === 'hz') return U.num(f, d) + ' Hz';
    if (unit === 'khz') return U.num(f / 1000, d + 3) + ' kHz';
    return U.hz(Math.round(f * Math.pow(10, d)) / Math.pow(10, d));
  }

  /** Cursor table above the view: per row [value 1, value 2, difference, extra]. null without a file. */
  function cursorRows(doc, D, settings) {
    if (!doc || !doc.channels) return null;
    const v = cursorValues(doc, D), sr = doc.sr, fmt = settings.timeFmt, tu = settings.cuTU, yu = settings.cuYU, fu = settings.cuFU;
    const fInv = v.freq ? fmtFreq(v.freq, fu === 'khz' && v.freq >= 1000 ? 'khz' : 'hz', v.freq < 100 ? 3 : 1) : '–';
    const lv = (x, xdb) => fmtLevel(x, xdb, yu, 4);
    return {
      T: [fmtTime(v.a / sr, sr, tu, true, fmt), fmtTime(v.b / sr, sr, tu, true, fmt), fmtTime(v.dt, sr, tu, false, fmt),
        '1/Δt ' + fInv + (tu === 'smp' ? '' : ' · ' + U.int(v.ds) + ' ' + t('Samples'))],
      Y: [lv(v.y1, v.y1db), lv(v.y2, v.y2db), fmtDLevel(v.dy, v.dydb, yu, 4),
        yu === 'db' ? t('linear') + ' ' + U.num(v.y1, 4) + ' / ' + U.num(v.y2, 4) : U.db(v.y1db, 2) + ' / ' + U.db(v.y2db, 2) + ' dBFS'],
      F: [fmtFreq(v.f1, fu, 0), fmtFreq(v.f2, fu, 0), fmtFreq(v.dfHz, fu === 'auto' ? 'hz' : fu, 0), v.oct != null ? U.num(v.oct, 2) + ' ' + t('Oktaven') : '–'],
    };
  }

  function cursorHtml(doc, D, settings) {
    if (!doc || !doc.channels) return `<p class="note">${esc(t('Noch keine Datei geöffnet.'))}</p>`;
    let h = '';
    if (!D.curs.on) h += `<p class="note">${esc(t('Die Cursor sind ausgeschaltet. Einschalten mit dem Cursor-Knopf oben oder Taste C.'))}</p>`;
    const v = cursorValues(doc, D), c = D.curs, sr = doc.sr, fmt = settings.timeFmt, names = AA.shortNames(doc.chNames, doc.channels.length);
    const tu = settings.cuTU, yu = settings.cuYU, fu = settings.cuFU;
    if (c.t) h += `<h3>${esc(t('Zeit (A / B)'))}</h3>` + kv([
      ['Cursor A', fmtTime(v.a / sr, sr, tu, true, fmt) + (tu === 'smp' ? '' : ' · ' + U.int(v.a) + ' ' + t('Samples'))],
      ['Cursor B', fmtTime(v.b / sr, sr, tu, true, fmt) + (tu === 'smp' ? '' : ' · ' + U.int(v.b) + ' ' + t('Samples'))],
      ['Abstand Δt', fmtTime(v.dt, sr, tu, false, fmt)],
      ['Abstand in Samples', U.int(v.ds)],
      ['Frequenz 1/Δt', v.freq ? fmtFreq(v.freq, fu === 'khz' && v.freq >= 1000 ? 'khz' : 'hz', 3) : '–'],
    ]);
    if (c.y) h += `<h3>${esc(t('Pegel (Y1 / Y2)'))}</h3>` + kv([
      ['Y1', fmtLevel(v.y1, v.y1db, yu, 5)],
      ['Y2', fmtLevel(v.y2, v.y2db, yu, 5)],
      ['Abstand ΔY', fmtDLevel(v.dy, v.dydb, yu, 5)],
    ]);
    if (c.f) h += `<h3>${esc(t('Frequenz (F1 / F2)'))}</h3>` + kv([
      ['F1', fmtFreq(v.f1, fu, 1)], ['F2', fmtFreq(v.f2, fu, 1)],
      ['Abstand Δf', fmtFreq(v.dfHz, fu === 'auto' ? 'hz' : fu, 1)],
      ['Verhältnis', v.oct != null ? U.num(v.f2 / v.f1, 3) + ' (' + U.num(v.oct, 3) + ' ' + t('Oktaven') + ')' : '–'],
    ]);
    h += `<h3>${esc(t('Werte je Kanal'))}</h3><div class="mwrap"><table class="m"><tr><th></th>${names.map(n => `<th>${esc(n)}</th>`).join('')}</tr>`
      + [['Wert bei A', c => U.num(c.va, 6)], ['dBFS bei A', c => U.db(20 * Math.log10(Math.abs(c.va) + 1e-40), 2)],
         ['Wert bei B', c => U.num(c.vb, 6)], ['dBFS bei B', c => U.db(20 * Math.log10(Math.abs(c.vb) + 1e-40), 2)],
         ['Differenz B − A', c => U.num(c.dva, 6)],
         ['Pegel bei F1 (dB)', c => U.db(c.f1, 1)], ['Pegel bei F2 (dB)', c => U.db(c.f2, 1)], ['F2 − F1 (dB)', c => U.db(c.df, 1)]]
        .map(([l, f]) => `<tr><td>${esc(t(l))}</td>${v.chans.map(c => `<td>${f(c)}</td>`).join('')}</tr>`).join('') + '</table></div>';
    h += `<p class="note">${esc(t('Pegel bei F1/F2: Spektrogramm-Wert zum Zeitpunkt von Cursor A, mit FFT-Größe und Fenster der Ansicht, Skala Sinus-Amplitude.'))}</p>`;
    return h;
  }

  /* ================= MEASUREMENTS ================= */
  function measHtml(doc, scope, settings) {
    if (!doc) return '<p class="note">' + t('Noch keine Datei geöffnet.') + '</p>';
    if (doc.noAudio) return '<p class="note">' + t('Diese Datei hat keine Tonspur. Es wird nur das Bild angezeigt.') + '</p>';
    if (!doc.analysis) return '<p class="note">' + t('Messung läuft …') + '</p>';
    const hasSel = !!doc.selRange;
    const r = scope === 'sel' && doc.selAnalysis ? doc.selAnalysis : doc.analysis;
    const isSel = r === doc.selAnalysis;
    const names = AA.shortNames(doc.chNames, doc.channels.length);
    const sr = doc.sr, fmt = settings.timeFmt;
    const rmsAdd = settings.rms === 'aes17' ? 3.0103 : 0;
    const L = r.loudness, lv = r.levels, tp = r.truePeak;
    const maxTp = Math.max(...tp.map(t => t.truePeakDb));
    const cls = (v, warnAt, badAt) => v >= badAt ? 'bad' : v >= warnAt ? 'warn' : '';
    let h = `<div class="row"><div class="seg" id="segScope"><button data-s="file" class="${!isSel ? 'on' : ''}">${t('Ganze Datei')}</button><button data-s="sel" class="${isSel ? 'on' : ''}" ${hasSel ? '' : 'disabled title="' + esc(t('Erst einen Bereich markieren')) + '"'}>${t('Auswahl')}</button></div>
      <span class="grow"></span><button class="b solid" id="bCopyReport" title="${esc(t('Messbericht als Text kopieren'))}"><svg class="i"><use href="#i-copy"/></svg>${t('Kopieren')}</button></div>`;
    if (isSel) h += `<p class="note">${t('Auswahl {a} bis {b} ({d} s)', { a: U.time(doc.selRange.a / sr, fmt, sr), b: U.time(doc.selRange.b / sr, fmt, sr), d: U.time((doc.selRange.b - doc.selRange.a) / sr, 'sec', sr) })}</p>`;
    h += `<div class="big3">
      <div class="tile"><div class="l">${t('Integrierte Lautheit')}</div><div class="v">${U.db(L.integrated, 1)}<span class="u">LUFS</span></div></div>
      <div class="tile"><div class="l">${t('True Peak max.')}</div><div class="v ${cls(maxTp, -1, 0)}">${U.db(maxTp, 1)}<span class="u">dBTP</span></div></div>
      <div class="tile"><div class="l">${t('Lautheitsbereich')}</div><div class="v">${U.db(L.lra, 1)}<span class="u">LU</span></div></div></div>`;

    const head = '<tr><th></th>' + names.map(n => `<th>${esc(n)}</th>`).join('') + '</tr>';
    const row = (label, fn, title) => `<tr${title ? ` title="${esc(t(title))}"` : ''}><td>${esc(t(label))}</td>${lv.map((x, i) => `<td>${fn(x, i)}</td>`).join('')}</tr>`;
    const jump = (s, txt, c) => `<button class="link ${c || ''}" data-jump="${Math.round(s)}">${txt}</button>`;
    h += '<h3>' + t('Pegel je Kanal') + '</h3><div class="mwrap"><table class="m">' + head +
      row('Sample-Peak (dBFS)', (x) => jump(x.peakPos, U.db(x.peakDb, 2), cls(x.peakDb, -0.5, -0.0001)), 'Höchster Samplewert. Klicken springt zur Stelle.') +
      row(t('True Peak (dBTP, {f}×)', { f: tp[0].factor }), (x, i) => jump(tp[i].pos, U.db(tp[i].truePeakDb, 2), cls(tp[i].truePeakDb, -1, 0)), t('ITU-R BS.1770-4 Annex 2, {f}-fach überabgetastet', { f: tp[0].factor })) +
      row('Inter-Sample-Peak fein', (x, i) => U.db(tp[i].finePeakDb, 2), 'Feinsuche mit kontinuierlicher Sinc-Interpolation (1/32 Sample + Parabel), genauer als der 4×-Standardwert') +
      row(rmsAdd ? 'RMS (dBFS, AES17)' : 'RMS (dBFS)', (x) => U.db(x.rmsDb + rmsAdd, 2)) +
      row('Crest-Faktor (dB)', (x) => U.db(x.crestDb, 2)) +
      row('DC-Offset (%)', (x) => (x.dc === 0 ? '0' : U.num(x.dc * 100, 4)), 'Mittelwert des Signals in Prozent von Vollaussteuerung') +
      row('Min. Wert', (x) => U.num(x.min, 4)) +
      row('Max. Wert', (x) => U.num(x.max, 4)) +
      row('Clipping-Ereignisse', (x) => x.clipEvents ? jump(x.clipPos[0], U.int(x.clipEvents), 'bad') : '<span class="ok">0</span>', t('≥ {n} aufeinanderfolgende Samples ≥ {d} dBFS. Klicken springt zum ersten.', { n: settings.clipRun, d: settings.clipDb })) +
      row('Geclippte Samples', (x) => x.clipSamples ? `<span class="bad">${U.int(x.clipSamples)}</span>` : '0') +
      row('Overs (> 0 dBFS)', (x) => x.overs ? `<span class="bad">${U.int(x.overs)}</span>` : '0', 'Nur bei Float-Daten möglich') +
      row('Digitale Null', (x) => U.int(x.digitalZeros), 'Samples mit exakt 0') +
      (lv[0].usedBits !== undefined ? row('Genutzte Bits', (x) => x.usedBits == null ? t('Float / nicht ganzzahlig') : (x.usedBits < doc.sourceBits ? `<span class="warn">${t('{a} von {b}', { a: x.usedBits, b: doc.sourceBits })}</span>` : t('{a} von {b}', { a: x.usedBits, b: doc.sourceBits })), 'Wie viele der Quellbits tatsächlich genutzt werden. Weniger deutet auf aufgeblasene Bittiefe hin.') : '') +
      '</table></div>';

    h += '<h3>' + t('Lautheit (ITU-R BS.1770-4 / EBU R128)') + '</h3>' + kv([
      ['Integriert', U.db(L.integrated, 2) + ' LUFS'],
      ['Relative Schwelle', U.db(L.relGate, 2) + ' LUFS'],
      ['Momentary max. (400 ms)', U.db(L.momentaryMax, 2) + ' LUFS'],
      ['Short-term max. (3 s)', U.db(L.shortTermMax, 2) + ' LUFS'],
      ['Loudness Range (LRA)', t('{a} LU ({b} bis {c} LUFS)', { a: U.db(L.lra, 2), b: U.db(L.lraLow, 1), c: U.db(L.lraHigh, 1) })],
      ['Kanalgewichte', L.weights.map((w, i) => names[i] + ' ' + U.num(w, 2)).join(', ')],
    ]);
    h += '<div class="chart small"><canvas id="cvLoud"></canvas></div><p class="note">' + t('Verlauf: Short-term (Linie) und Momentary (Fläche), Skala −60 bis 0 LUFS.') + '</p>';

    if (r.stereo) {
      const s = r.stereo;
      h += '<h3>' + t('Stereo (Kanal 1 und 2)') + '</h3>' + kv([
        ['Korrelation', U.num(s.correlation, 3), s.correlation < 0 ? 'bad' : s.correlation < 0.2 ? 'warn' : ''],
        ['Balance (L − R)', U.db(s.balanceDb, 2) + ' dB'],
        ['Mitte / Seite', U.db(s.midDb, 1) + ' / ' + U.db(s.sideDb, 1) + ' dBFS'],
        ['Kanäle identisch', s.identical ? t('ja (Dual-Mono)') : t('nein'), s.identical ? 'warn' : ''],
        ['Phase invertiert', s.inverted ? t('ja') : t('nein'), s.inverted ? 'bad' : ''],
      ]);
    }
    if (!isSel) {
      const a = doc.analysis;
      const bw = a.bandwidth;
      let bwNote = '';
      if (bw && bw.ratio < 0.93) bwNote = ' · ' + (bw.hz < 16500 && doc.sr >= 44100 ? t('typisch für verlustbehaftete Quelle oder Tiefpass') : t('Frequenzband endet unter Nyquist'));
      h += '<h3>' + t('Datei') + '</h3>' + kv([
        ['Stille am Anfang', U.num(a.silence.leading * 1000, 1) + ' ms (< ' + a.silence.thresholdDb + ' dBFS)'],
        ['Stille am Ende', U.num(a.silence.trailing * 1000, 1) + ' ms'],
        ['Obere Bandgrenze (geschätzt)', bw ? '≈ ' + t('{a} von {b}', { a: U.hz(Math.round(bw.hz / 10) * 10), b: U.hz(bw.nyquist) }) + bwNote : null, bw && bw.ratio < 0.93 ? 'warn' : ''],
        ['MD5 (FLAC)', doc.own && doc.own.md5 ? (a.md5 ? (a.md5 === doc.own.md5 ? '<span class="ok">' + t('stimmt überein') + '</span>' : '<span class="bad">' + t('abweichend') + '</span> (' + esc(a.md5) + ')') : t('nicht geprüft')) : null, '', true],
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
    const lines = [t('Datei') + ': ' + doc.name, t('Bereich') + ': ' + (r === doc.selAnalysis ? t('Auswahl') + ' ' + doc.selRange.a + '–' + doc.selRange.b + ' Samples' : t('ganze Datei')),
      t('Samplerate') + ': ' + doc.sr + ' Hz, ' + t('Kanäle') + ': ' + doc.channels.length + ', Samples: ' + doc.length, '',
      t('Integriert') + ': ' + f(r.loudness.integrated) + ' LUFS', 'LRA: ' + f(r.loudness.lra) + ' LU', 'Momentary max: ' + f(r.loudness.momentaryMax) + ' LUFS', 'Short-term max: ' + f(r.loudness.shortTermMax) + ' LUFS', ''];
    r.levels.forEach((x, i) => {
      lines.push(`[${names[i]}] Sample-Peak ${f(x.peakDb, 3)} dBFS @${x.peakPos} | True Peak ${f(r.truePeak[i].truePeakDb, 3)} dBTP (${t('fein')} ${f(r.truePeak[i].finePeakDb, 3)}) | RMS ${f(x.rmsDb + (settings.rms === 'aes17' ? 3.0103 : 0), 3)} dBFS | DC ${x.dc.toExponential(3)} | Clipping ${t('{a} Ereignisse / {b} Samples', { a: x.clipEvents, b: x.clipSamples })} | Overs ${x.overs}` + (x.usedBits != null ? ` | Bits ${x.usedBits}` : ''));
    });
    if (r.stereo) lines.push('', t('Korrelation') + ': ' + f(r.stereo.correlation, 4) + ', Balance: ' + f(r.stereo.balanceDb) + ' dB');
    lines.push('', t('Erstellt mit Audionalyst, Decoder: {d}', { d: doc.decode ? T(doc.decode.engine) : '?' }));
    return lines.join('\n');
  }

  /* ================= SPECTRUM ================= */
  const specState = { size: 8192, window: 'blackmanharris', mode: 'both', ch: 'all', scale: 'log', src: 'auto', floor: -140 };
  function specHtml(doc) {
    if (!doc || !doc.channels) return '<p class="note">' + t('Noch keine Datei geöffnet.') + '</p>';
    if (doc.noAudio) return '<p class="note">' + t('Diese Datei hat keine Tonspur. Es wird nur das Bild angezeigt.') + '</p>';
    const s = specState, names = AA.shortNames(doc.chNames, doc.channels.length);
    const o = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`;
    return `<div class="row">
      <label>${t('Quelle')} <select id="spSrc">${o('auto', t('Auswahl, sonst sichtbar'), s.src)}${o('view', t('Sichtbarer Bereich'), s.src)}${o('file', t('Ganze Datei'), s.src)}${o('cursor', t('Am Cursor (1 Fenster)'), s.src)}</select></label>
      <label>${t('Kanal')} <select id="spCh">${o('all', t('Alle (Mittel)'), s.ch)}${names.map((n, i) => o(i, esc(n), s.ch)).join('')}</select></label></div>
      <div class="row"><label>FFT <select id="spSize">${[1024, 2048, 4096, 8192, 16384, 32768, 65536].map(n => o(n, n, s.size)).join('')}</select></label>
      <label>${t('Fenster')} <select id="spWin">${Object.entries(AA.dsp.WINDOWS).map(([k, v]) => o(k, t(v.name), s.window)).join('')}</select></label></div>
      <div class="row"><label>${t('Anzeige')} <select id="spMode">${o('both', t('Mittel + Max'), s.mode)}${o('avg', t('Mittelwert'), s.mode)}${o('max', 'Max-Hold', s.mode)}</select></label>
      <label>${t('Frequenz')} <select id="spScale">${o('log', 'log', s.scale)}${o('lin', t('linear'), s.scale)}</select></label>
      <label>${t('Boden')} <select id="spFloor">${[-80, -100, -120, -140, -160, -180].map(v => o(v, v + ' dB', s.floor)).join('')}</select></label></div>
      <div class="chart"><canvas id="cvSpec"></canvas></div>
      <div class="note" id="spInfo"></div>
      <h3>${t('Stärkste Spitzen')}</h3><div id="spPeaks"></div>`;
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

  function drawSpec(cv, sp, hover, curs) {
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
    if (curs && curs.on && curs.f) { // frequency cursors F1/F2 with the average level at each
      ctx.save(); ctx.font = '600 10.5px ' + U.cssVar('--mono'); ctx.textBaseline = 'middle';
      const col = U.cssVar('--good');
      [['F1', curs.f1, 0], ['F2', curs.f2, 1]].forEach(([n, f, i]) => {
        if (f < fmin && s.scale === 'log') return;
        const x = Math.round(fx(f)) + 0.5; if (x < padL || x > padL + pw) return;
        ctx.strokeStyle = col; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, 6 + ph); ctx.stroke(); ctx.setLineDash([]);
        const k = Math.max(0, Math.min(sp.avg.length - 1, Math.round(f / sp.binHz)));
        const txt = n + ' ' + U.db(10 * Math.log10(sp.avg[k] + 1e-40), 1) + ' dB', tw = ctx.measureText(txt).width + 8;
        const bx = Math.min(w - tw - 2, x + 2), by = 10 + i * 16;
        ctx.fillStyle = col; ctx.fillRect(bx, by, tw, 14); ctx.fillStyle = U.cssVar('--bg'); ctx.textAlign = 'left'; ctx.fillText(txt, bx + 4, by + 7.5);
      });
      ctx.restore();
    }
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
      ['Status', app.ffState === 'ready' ? '<span class="ok">' + t('geladen') + '</span>' : app.ffState === 'error' ? '<span class="bad">' + t('nicht verfügbar') + '</span>' : t('lädt …'), '', true],
      ['ffmpeg-Version', ff && ff.version ? ff.version : null],
      ['libavcodec', ff && ff.libavcodec ? ff.libavcodec.replace(/\s+/g, ' ') : null],
      ['Build', 'ffmpeg.wasm 0.12 (WebAssembly, single-thread)'],
    ]);
    if (app.ffError) h += `<p class="err">${esc(T(app.ffError))}</p>`;
    if (!doc) return h + '<p class="note">' + t('Noch keine Datei geöffnet.') + '</p>';
    h += '<h3>' + t('Gegenprüfung') + '</h3><p class="note">' + t('Misst die Datei ein zweites Mal unabhängig mit ffmpeg (Filter ebur128 mit True Peak und astats) und stellt die Werte den eigenen gegenüber.') + '</p>';
    h += `<div class="row"><button class="b solid" id="bFfCheck" ${app.ffState !== 'ready' || !doc.analysis || doc.ffBusy ? 'disabled' : ''}>${doc.ffBusy ? t('Läuft …') : t('Gegenprüfung starten')}</button></div>`;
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
        (c.rms || []).forEach((v, i) => { if (a.levels[i]) rows.push([t('RMS K{n} (dBFS)', { n: i + 1 }), a.levels[i].rmsDb, v, 0.05]); });
        (c.dc || []).forEach((v, i) => { if (a.levels[i]) rows.push([t('DC K{n} (×10⁻⁶)', { n: i + 1 }), a.levels[i].dc * 1e6, v * 1e6, 5]); });
        h += '<table class="m"><tr><th>' + t('Wert') + '</th><th>' + t('eigen') + '</th><th>ffmpeg</th><th>Δ</th></tr>' + rows.map(r => `<tr><td>${esc(t(r[0]))}</td><td>${U.num(r[1], 2)}</td><td>${U.num(r[2], 2)}</td><td>${d(r[1], r[2], r[3])}</td></tr>`).join('') + '</table>';
        h += '<p class="note">' + t('ffmpeg rundet seine ebur128-Ausgabe auf 0,1. Kleine True-Peak-Abweichungen entstehen durch verschiedene Interpolationsfilter.') + '</p>';
        if (c.bitDepth && c.bitDepth.length) h += kv([['Bittiefe laut astats', c.bitDepth.join(', ')]]);
      }
    }
    if (doc.probe) h += `<details><summary>${t('ffprobe-Ausgabe (JSON)')}</summary><div class="row"><button class="b solid" id="bCopyProbe"><svg class="i"><use href="#i-copy"/></svg>${t('Kopieren')}</button></div><pre class="json">${esc(JSON.stringify(doc.probe, null, 2))}</pre></details>`;
    if (doc.decode && doc.decode.logs) h += `<details><summary>${t('Dekodier-Protokoll')}</summary><pre class="json">${esc(doc.decode.logs.join('\n'))}</pre></details>`;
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

  /* ---------------- picture tab (video frame instruments) ---------------- */
  const picState = { wf: 'luma', hist: 'rgb' };
  function picHtml(doc) {
    if (!doc || !doc.film) return `<p class="note">${esc(t('Nur bei Videodateien: Messinstrumente für das Bild am Cursor.'))}</p>`;
    const seg = (id, items, on) => `<div class="seg sm" id="${id}">${items.map(([k, n, tip]) => `<button data-k="${k}" class="${k === on ? 'on' : ''}" title="${esc(t(tip))}">${esc(t(n))}</button>`).join('')}</div>`;
    const tipWf = t('Waveform-Monitor: zeigt die Helligkeit jeder Bildspalte. Links im Bild ist links im Monitor, oben ist hell (100 % = Weiß), unten dunkel (0 % = Schwarz).');
    const tipVec = t('Vektorskop: zeigt die Farben. Die Richtung ist der Farbton, der Abstand zur Mitte die Sättigung. Die Kästchen markieren 75-%-Farbbalken, die schräge Linie den Hautton.');
    const tipHist = t('Histogramm: wie oft jede Helligkeit vorkommt, links dunkel, rechts hell. Ein hoher Berg ganz am Rand heißt: Schwarz oder Weiß ist abgeschnitten.');
    const h3 = (txt, tip) => `<h3 class="tip" title="${esc(tip)}">${esc(t(txt))}</h3>`;
    return `<p class="note" style="margin:0 0 4px">${esc(t('Zeigt das Bild am Cursor, beim Abspielen am Abspielkopf.'))}</p>
      ${h3('Frame', t('Angaben zum Bild am Cursor: Nummer, Typ (I, P oder B), Zeit, Datenmenge und Abstand zum letzten Keyframe.'))}<div id="picInfo"></div>
      ${h3('Waveform-Monitor', tipWf)}${seg('segWf', [['luma', 'Luma', 'Nur die Helligkeit'], ['rgb', 'RGB-Parade', 'Rot, Grün und Blau nebeneinander'], ['ycc', 'YCbCr', 'Helligkeit (Y) und die zwei Farbanteile (Cb, Cr) nebeneinander']], picState.wf)}
      <canvas id="cvWfm" class="scope" style="height:190px" title="${esc(tipWf)}"></canvas>
      <div class="scopes2"><div>${h3('Vektorskop', tipVec)}<canvas id="cvVec" class="scope sq" title="${esc(tipVec)}"></canvas></div>
      <div>${h3('Histogramm', tipHist)}${seg('segHist', [['rgb', 'RGB', 'Rot, Grün und Blau übereinander'], ['luma', 'Luma', 'Nur die Helligkeit']], picState.hist)}<canvas id="cvHist" class="scope" style="height:120px" title="${esc(tipHist)}"></canvas><div class="note" id="picStats"></div></div></div>
      <p class="note" id="picSrc"></p>`;
  }
  /** Frame details (number, type, time, size, distance to the last key frame) for the frame at axis time t. */
  function picInfoHtml(doc, t0) {
    const f = doc.film; if (!f) return '';
    const i = f.packetAt(t0), pk = f.pk, rows = [];
    const ty = i >= 0 ? f.typeOf(i) : '';
    rows.push(['Nummer', i >= 0 ? U.int(i) : (f.cfr ? U.int(f.frameNo(t0)) : '–')]);
    rows.push(['Typ', ty ? ty + '-Frame' + (pk.key[i] ? ' (' + t('Keyframe') + ')' : '') : (pk ? '–' : t('wird gelesen …'))]);
    rows.push(['Zeit', U.time(t0, 'hms') + ' (PTS ' + U.num(t0 + f.a0, 3) + ' s)']);
    if (i >= 0) {
      rows.push(['Größe', pk.size[i] < 1000 ? pk.size[i] + ' B' : U.num(pk.size[i] / 1000, 1) + ' kB']);
      let j = i; while (j > 0 && !pk.key[j]) j--;
      if (pk.key[j]) rows.push(['Letzter Keyframe', U.time(pk.t[j], 'hms') + ' · ' + t('{n} Frames davor', { n: i - j })]);
      rows.push(['Bitrate (1 s)', U.kbps(f.rateAt(pk.t[i]))]);
    }
    return kv(rows);
  }
  /** HDR section for the info tab: transfer, primaries, mastering display, light levels, dynamic metadata. */
  function hdrRows(v, frameSide) {
    const side = (v.side_data_list || []).concat(frameSide || []);
    const find = (re) => side.find(s => re.test(s.side_data_type || ''));
    const md = find(/Mastering display/i), cll = find(/Content light level/i), dovi = find(/DOVI|Dolby Vision/i), h10p = find(/2094-40|HDR10\+/i);
    const tr = v.color_transfer || '', pq = tr === 'smpte2084', hlg = tr === 'arib-std-b67';
    if (!pq && !hlg && !md && !cll && !dovi && !h10p) return null;
    const r = (x) => { const m = String(x || '').split('/'); return +m[0] / (+m[1] || 1); };
    const prim = (o) => {
      const p = [r(o.red_x), r(o.red_y), r(o.green_x), r(o.green_y), r(o.blue_x), r(o.blue_y)];
      const sets = { 'BT.2020': [0.708, 0.292, 0.170, 0.797, 0.131, 0.046], 'Display P3': [0.680, 0.320, 0.265, 0.690, 0.150, 0.060], 'BT.709': [0.640, 0.330, 0.300, 0.600, 0.150, 0.060] };
      for (const [n, q] of Object.entries(sets)) if (q.every((x, k) => Math.abs(x - p[k]) < 0.005)) return n;
      return p.map(x => x.toFixed(3)).join(' ');
    };
    const rows = [
      ['Übertragung', pq ? 'PQ (SMPTE ST 2084)' : hlg ? 'HLG (ARIB STD-B67)' : tr || null],
      ['Farbraum', v.color_primaries === 'bt2020' ? 'BT.2020' : v.color_primaries || null],
    ];
    if (md) {
      if (md.red_x) rows.push(['Mastering-Display', prim(md) + (md.white_point_x ? ', ' + t('Weißpunkt') + ' ' + r(md.white_point_x).toFixed(4) + ' / ' + r(md.white_point_y).toFixed(4) : '')]);
      if (md.max_luminance) rows.push(['Mastering-Helligkeit', U.num(r(md.min_luminance), 4) + ' – ' + U.num(r(md.max_luminance), 0) + ' cd/m²']);
    }
    if (cll) { rows.push(['MaxCLL', U.int(+cll.max_content) + ' cd/m²']); rows.push(['MaxFALL', U.int(+cll.max_average) + ' cd/m²']); }
    rows.push(['Dynamische Metadaten', [h10p ? 'HDR10+' : '', dovi ? 'Dolby Vision' + (dovi.dv_profile != null ? ' ' + t('Profil') + ' ' + dovi.dv_profile + (dovi.dv_bl_signal_compatibility_id != null ? '.' + dovi.dv_bl_signal_compatibility_id : '') : '') : ''].filter(Boolean).join(', ') || t('keine gefunden')]);
    if (!md && !cll && pq) rows.push(['Hinweis', t('Keine statischen HDR10-Metadaten gefunden')]);
    return kv(rows);
  }

  AA.panels = { picState, picHtml, picInfoHtml, hdrRows, cursorRows, cursorHtml, infoHtml, measHtml, drawLoudChart, reportText, specHtml, specState, computeSpec, findPeaks, drawSpec, ffHtml, parseFfCheck, LOSSLESS };
})(globalThis.AA = globalThis.AA || {});
