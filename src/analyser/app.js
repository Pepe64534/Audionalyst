/* Application: file queue, decoding (ffmpeg.wasm with fallback), analysis worker, panels, keyboard, themes. */
(function (AA) {
  'use strict';
  const U = AA.ui, P = AA.panels, $ = U.$, t = (s, v) => AA.t(s, v), L = (s, v) => AA.L(s, v);
  const DEFAULTS = { follow: 'page', curs: false, cuT: true, cuY: true, cuF: true, cuTU: 'auto', cuYU: 'db', cuFU: 'auto', clipDb: -0.01, clipRun: 3, rms: 'plain', timeFmt: 'hms', silenceDb: -60, maxMin: 90, mode: 'both', amp: 'lin', specSize: 2048, specWin: 'blackmanharris', specScale: 'lin', specRange: 120, specMap: 'inferno', tab: 'info', foldL: false, foldR: false, rowWave: 0.42, rowFilm: 84 };
  const MAX_OWN_PARSE = 768 * 1024 * 1024;

  const app = {
    docs: [], cur: null, settings: U.loadSettings(DEFAULTS), ff: null, ffState: 'loading', ffError: '',
    queue: Promise.resolve(), tab: 'info', measScope: 'file', specHover: null, nextId: 1,
  };
  AA.app = app;

  /* ---------------- engine ---------------- */
  function startEngine() {
    app.ff = new AA.FFmpeg();
    renderEngineState();
    app.ff.load().then(() => {
      app.ffState = 'ready'; renderEngineState();
      if (app.tab === 'ff') renderPane();
    }).catch((e) => {
      app.ffState = 'error'; app.ffError = L('ffmpeg konnte nicht geladen werden: {e}. WAV/AIFF werden selbst dekodiert, andere Formate über den Browser (weniger genau).', { e: e.message || String(e) });
      renderEngineState();
      if (app.tab === 'ff') renderPane();
    });
    AA.analysisPool(); // start the analysis workers early
  }
  function renderEngineState() {
    const st = $('engineState');
    st.innerHTML = app.ffState === 'ready' ? t('Decoder: {d} (lokal, WebAssembly)', { d: '<b>ffmpeg ' + U.esc(app.ff.version) + '</b>' })
      : app.ffState === 'error' ? '<span class="bad">' + U.esc(t('ffmpeg nicht verfügbar')) + '</span>, ' + U.esc(t('Notlösung aktiv'))
        : U.esc(t('ffmpeg wird geladen …'));
  }
  /** Measurements on all spare cores (analysis/runner.js); on the page if the workers fail. */
  async function work(kind, d, opts, progress) {
    try { return await AA.analysis.analyse(kind, d.channels, d.sr, opts, progress); }
    catch (e) {
      if (!(await AA.analysisPool()).broken) throw e;
      console.warn('analysis workers failed, measuring on the page', e);
      return AA.analysis.analyse(kind, d.channels, d.sr, opts, progress, AA.analysis.inline);
    }
  }

  /* ---------------- file list ---------------- */
  function addFiles(files) {
    if (AA.suite && AA.suite.current !== 'analyser') AA.suite.go('analyser');
    if (!app.ff) startEngine();
    const added = [];
    for (const f of files) {
      const doc = { id: app.nextId++, file: f, name: f.name, size: f.size, status: 'wartet', progress: 0, audioIndex: 0 };
      app.docs.push(doc); added.push(doc);
    }
    renderList();
    if (added.length && !app.cur) select(added[0]);
    for (const d of added) app.queue = app.queue.then(() => processDoc(d)).catch(() => { });
  }

  function renderList() {
    const el = $('flist');
    // folded list: at most 8 characters; long names keep start and end ("avsy…p25"), so files that only differ at the end stay apart
    const shortName = (n) => { const b = n.replace(/\.[^.]+$/, ''), c = [...b]; return c.length <= 8 ? b : c.slice(0, 4).join('') + '…' + c.slice(-3).join(''); };
    el.innerHTML = app.docs.map(d => {
      const isVideo = d.probe && d.probe.streams && d.probe.streams.some(s => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
      const sub1 = d.error ? '<span class="bad">' + U.esc(d.error.split('\n')[0]) + '</span>' : d.summary ? U.esc(d.summary) : U.esc(t(d.status));
      const vsi = d.noAudio && d.probe.streams.find(s => s.codec_type === 'video');
      const sub2 = d.noAudio ? U.dur(d.length / d.sr) + ' · ' + vsi.width + '×' + vsi.height + ' · ' + t('nur Bild') : d.length ? U.dur(d.length / d.sr) + ' · ' + U.hz(d.sr) + ' · ' + t('{n} K', { n: d.channels.length }) : (d.status === 'bereit' ? t('keine Tonspur') : '');
      const busy = d.status !== 'bereit' && !d.error;
      return `<div class="fi ${app.cur === d ? 'on' : ''}" role="option" tabindex="0" aria-selected="${app.cur === d}" data-id="${d.id}">
        <span class="ic"><svg class="i"><use href="#${isVideo ? 'i-film' : 'i-note'}"/></svg></span>
        <span class="nm" title="${U.esc(d.name)}">${U.esc(d.name)}</span><span class="short">${U.esc(shortName(d.name))}</span>
        <button class="b x" data-close="${d.id}" title="${U.esc(t('Schließen'))}" aria-label="${U.esc(t('Datei schließen'))}"><svg class="i"><use href="#i-x"/></svg></button>
        <span class="sub">${sub1}</span><span class="sub">${sub2}</span>
        ${busy ? `<span class="bar"><i style="width:${Math.round(d.progress * 100)}%"></i></span>` : ''}
      </div>`;
    }).join('');
  }

  function select(doc) {
    app.cur = doc;
    setTimeout(updateCursors, 0);
    app.player.setDoc(doc && doc.channels && doc.status === 'bereit' ? docView(doc) : null);
    app.display.setDoc(doc && doc.channels && doc.status === 'bereit' ? docView(doc) : null);
    $('empty').style.display = doc ? 'none' : '';
    renderChMenu();
    updateLcd(); renderList(); renderPane(); updateStatus();
    showBusy(doc && doc.status !== 'bereit' && !doc.error ? doc : null);
  }
    const CH_DESC = { L: 'Front links', R: 'Front rechts', C: 'Center', LFE: 'Subwoofer (LFE)', Ls: 'Surround links', Rs: 'Surround rechts', Lss: 'Seite links', Rss: 'Seite rechts', Cs: 'Surround Mitte', Lc: 'Front links innen', Rc: 'Front rechts innen', Mono: 'Mono' };
  /** Everything the track menu can switch: the channels, and for video files the picture strip and its brightness line. */
  function trackItems(d) {
    const items = d.channels.map((_, c) => c);
    if (d.film) items.push('film', 'luma', 'frames');
    return items;
  }
  function renderChMenu() {
    const d = app.cur, ok = d && d.channels && d.status === 'bereit' && (d.channels.length > 1 || d.film);
    // a video with only picture tracks switched on: hide the waveform / spectrogram settings until a sound track is back
    const noAudio = !!(ok && d.film && d.hidden && d.channels.every((_, c) => d.hidden.has(c)) && ['film', 'frames'].some(k => !d.hidden.has(k)));
    document.querySelector('.view[data-view="analyser"] .vbar').classList.toggle('noaudio', noAudio);
    $('chWrap').hidden = !ok;
    if (!ok) { $('chMenu').hidden = true; return; }
    d.hidden = d.hidden || new Set();
    const names = AA.shortNames(d.chNames, d.channels.length), items = trackItems(d), on = items.filter(k => !d.hidden.has(k)).length;
    $('chCount').textContent = t('{a} von {b}', { a: on, b: items.length });
    $('bCh').classList.toggle('on', on < items.length);
    const row = (k, nm, ds, sub) => `<label${sub ? ' class="sub"' : ''}><input type="checkbox" data-c="${k}"${d.hidden.has(k) ? '' : ' checked'}${sub && d.hidden.has('film') ? ' disabled' : ''}><span class="nm">${U.esc(nm)}</span><span class="ds">${U.esc(ds)}</span></label>`;
    let h = names.map((nm, c) => row(c, nm, CH_DESC[nm] ? t(CH_DESC[nm]) : '')).join('');
    if (d.film) h += '<div class="sep"></div>' + row('film', t('Bild'), t('Videobilder')) + row('luma', '', t('Helligkeitslinie'), true) + row('frames', t('Frames'), t('Frame-Typen, Größen und Bitrate'));
    $('chList').innerHTML = h;
  }
  function chChanged() { const D = app.display; D.specCache.clear(); D.invalidate(); renderChMenu(); }
  function docView(d) {
    // brightness line and frames lane start switched off; with a sound track the picture lane too ("Spuren" switches it on)
    if (!d.hidden) { d.hidden = new Set(d.noAudio ? ['luma', 'frames'] : ['film', 'luma', 'frames']); }
    const film = AA.Film.forDoc(d);
    if (film) {
      film.onUpdate = () => { if (app.cur === d) { app.display.invalidate('main'); if (app.tab === 'pic') { if (!pic.img) updatePic(); else picInfo(); } } };
      film.onInfo = () => { if (app.cur === d && app.tab === 'info') renderPane(); };
    }
    return { channels: d.channels, sr: d.sr, length: d.length, pyramid: d.pyramid, chNames: AA.shortNames(d.chNames, d.channels.length), hidden: d.hidden, store: d.specStore || (d.specStore = new Map()), film };
  }

  function closeDoc(id) {
    const i = app.docs.findIndex(d => d.id === id); if (i < 0) return;
    const d = app.docs[i];
    if (d.status !== 'bereit' && !d.error) { U.toast(t('Datei wird noch verarbeitet')); return; }
    app.docs.splice(i, 1);
    if (d.film) { d.film.close(); d.film = null; }
    if (app.cur === d) { app.player.stop(true); select(app.docs[i] || app.docs[i - 1] || null); }
    else renderList();
  }

  /* ---------------- processing ---------------- */
  function setProg(doc, p, label) {
    doc.progress = p; if (label) doc.status = label;
    if (app.cur === doc) showBusy(doc);
    renderListThrottled();
  }
  let listT = 0; function renderListThrottled() { if (!listT) listT = setTimeout(() => { listT = 0; renderList(); }, 120); }

  async function readOwn(doc) {
    const f = doc.file;
    if (f.size <= MAX_OWN_PARSE) {
      const buf = await f.arrayBuffer();
      const dv = new DataView(buf);
      doc.own = AA.formats.parse(dv, f.size, f.name);
      if (doc.own && doc.own.pcm) doc._buf = buf; // kept only for the fallback decoder
      return;
    }
    // large files: only MP4/MOV headers (ftyp + moov) are read
    const head = new DataView(await f.slice(0, 64).arrayBuffer());
    if (AA.formats.detect(head, f.name) !== 'mp4') { doc.own = { kind: 'gross', unsupported: true }; return; }
    let off = 0; const parts = [];
    while (off < f.size) {
      const h = new DataView(await f.slice(off, off + 16).arrayBuffer());
      let size = h.getUint32(0); const type = AA.bytes.fourcc(h, 4);
      if (size === 1) size = AA.bytes.u64be(h, 8); else if (size === 0) size = f.size - off;
      if (size < 8) break;
      if (type === 'ftyp' || type === 'moov') parts.push(await f.slice(off, off + size).arrayBuffer());
      off += size;
    }
    const total = parts.reduce((a, b) => a + b.byteLength, 0), u8 = new Uint8Array(total); let o = 0;
    for (const p of parts) { u8.set(new Uint8Array(p), o); o += p.byteLength; }
    doc.own = AA.formats.parse(new DataView(u8.buffer), f.size, f.name);
  }

  async function processDoc(doc) {
    try {
      setProg(doc, 0.03, 'lese Container');
      await readOwn(doc);
      setProg(doc, 0.08, 'warte auf ffmpeg');
      let useFf = true;
      try { await app.ff.load(); } catch (e) { useFf = false; }
      let audio = null, mount = null;
      if (useFf) {
        setProg(doc, 0.1, 'ffprobe');
        mount = await app.ff.mount(doc.file);
        try { doc.probe = await app.ff.probe(mount.path); }
        catch (e) { doc.warnings = (doc.warnings || []).concat(L('ffprobe: {e}', { e: e.message })); }
        const streams = (doc.probe && doc.probe.streams) || [];
        const auds = streams.filter(s => s.codec_type === 'audio');
        audio = auds[doc.audioIndex || 0] || null;
        doc.summary = summary(doc, audio);
        renderList();
        if (!audio) {
          await app.ff.unmount(mount.dir);
          // video without audio: opened anyway, the picture strip fills the view (time axis in virtual 48 kHz samples)
          const vs = streams.find(s => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
          const vDur = vs && (+vs.duration || (doc.probe.format && +doc.probe.format.duration) || 0);
          if (vs && vDur > 0) {
            doc.noAudio = true; doc.sr = 48000; doc.length = Math.round(vDur * doc.sr); doc.channels = []; doc.chNames = [];
            doc.status = 'bereit'; doc.progress = 1; finish(doc); return;
          }
          if (!streams.length) throw new Error(t('Keine lesbaren Streams (Format nicht erkannt oder Datei defekt)'));
          doc.status = 'bereit'; doc.progress = 1; finish(doc); return;
        }
        const ch = +audio.channels, sr = +audio.sample_rate;
        if (!ch || !sr) throw new Error(t('Tonspur ohne Kanäle oder Samplerate (Datei leer oder beschädigt)'));
        const durS = doc.probe.format && +doc.probe.format.duration || (doc.own && doc.own.duration) || 0;
        const maxS = app.settings.maxMin * 60;
        const opts = { stream: doc.audioIndex || 0, channels: ch };
        if (durS > maxS) { opts.maxSeconds = maxS; doc.truncated = app.settings.maxMin; }
        setProg(doc, 0.15, 'dekodiere mit ffmpeg');
        app.ff.onProgress = (p) => { if (p && p.progress > 0 && p.progress <= 1) setProg(doc, 0.15 + 0.5 * p.progress); else if (p && p.time && durS) setProg(doc, 0.15 + 0.5 * Math.min(1, p.time / 1e6 / Math.min(durS, maxS))); };
        let dec;
        try { dec = await app.ff.decode(mount.path, opts); }
        catch (e) { await app.ff.restart().catch(() => { }); throw e; }
        finally { app.ff.onProgress = null; }
        await app.ff.unmount(mount.dir);
        doc.channels = dec.channels; doc.length = dec.length; doc.sr = sr;
        doc.layout = audio.channel_layout;
        doc.chNames = AA.layoutNames(audio.channel_layout, ch);
        doc.decode = { engine: L('ffmpeg {v} (WebAssembly)', { v: app.ff.version }), logs: dec.logs, truncated: doc.truncated };
        if (!dec.length) throw new Error(t('ffmpeg lieferte keine Samples:') + '\n' + (dec.logs || []).slice(-10).join('\n'));
      } else {
        await fallbackDecode(doc);
      }
      delete doc._buf;
      // analysis
      const own = doc.own || {}, codec = audio ? audio.codec_name : '';
      const lossless = P.LOSSLESS.test(codec || '') || own.lossless;
      let bits = audio ? (+audio.bits_per_raw_sample || +audio.bits_per_sample || own.bitDepth) : own.bitDepth;
      if (codec && /^pcm_f/.test(codec)) bits = 0;
      if (own.pcm && own.pcm.format === 'float') bits = 0;
      doc.sourceBits = lossless && bits && bits <= 24 ? bits : 0;
      setProg(doc, 0.68, 'analysiere');
      const opts = { clipDb: app.settings.clipDb, clipRun: app.settings.clipRun, sourceBits: doc.sourceBits, layout: doc.chNames, silenceDb: app.settings.silenceDb, md5Bits: own.md5 && own.bitDepth && !doc.truncated ? own.bitDepth : 0 };
      const res = await work('full', doc, opts, (p) => setProg(doc, 0.68 + 0.3 * p));
      doc.analysis = res; doc.pyramid = res.pyramid;
      doc.status = 'bereit'; doc.progress = 1;
      finish(doc);
    } catch (e) {
      doc.error = (e && e.message) || String(e); doc.status = 'Fehler'; markIdle();
      console.error(e);
      renderList(); if (app.cur === doc) { showBusy(null); renderPane(); }
    }
  }

  function markIdle() { document.body.dataset.idle = app.docs.every(d => d.status === 'bereit' || d.error) ? '1' : '0'; }
  function finish(doc) {
    markIdle();
    renderList();
    if (app.cur === doc) select(doc);
  }

  function summary(doc, a) {
    const p = doc.probe || {}, f = p.format || {}, own = doc.own || {};
    const cont = own.container && !own.error ? AA.T(own.container).replace(/ \(.*\)$/, '') : (f.format_name || '').split(',')[0].toUpperCase();
    let codec = a ? (a.profile && a.codec_name === 'aac' ? 'AAC ' + a.profile : (own.codec && !own.error ? AA.T(own.codec) : a.codec_long_name || a.codec_name)) : t('keine Tonspur');
    if (a && /^pcm_/.test(a.codec_name)) codec = 'Linear PCM (' + (a.codec_name.replace('pcm_', '').replace(/^s/, '').replace(/le$/, ' LE').replace(/be$/, ' BE').replace(/^f/, 'Float ')) + ')';
    return cont + ' / ' + codec;
  }

  async function fallbackDecode(doc) {
    const own = doc.own || {};
    if (own.pcm && doc._buf) {
      setProg(doc, 0.3, 'dekodiere PCM selbst');
      const r = AA.pcm.decode(new DataView(doc._buf), own);
      doc.channels = r.channels; doc.length = r.length; doc.sr = r.sampleRate;
      doc.decode = { engine: L('eigener PCM-Decoder (bitgenau)') };
    } else {
      setProg(doc, 0.3, 'dekodiere über Browser');
      const buf = await doc.file.arrayBuffer();
      const sr = own.sampleRate || 48000, ch = own.channels || 2;
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const ctx = new OAC(ch, Math.max(1, Math.round((own.duration || 1) * sr)), sr);
      const ab = await ctx.decodeAudioData(buf);
      doc.channels = []; for (let c = 0; c < ab.numberOfChannels; c++) doc.channels.push(new Float32Array(ab.getChannelData(c)));
      doc.length = ab.length; doc.sr = ab.sampleRate;
      doc.decode = { engine: L('Browser-Decoder (Notlösung, Werte können abweichen)') };
      doc.warnings = (doc.warnings || []).concat(L('Dekodiert vom Browser statt ffmpeg: Encoder-Delay und Resampling können die Messung beeinflussen.'));
    }
    doc.chNames = AA.layoutNames(null, doc.channels.length);
    doc.summary = (own.container || '?') + ' / ' + (own.codec || '?');
  }

  /* ---------------- busy overlay ---------------- */
  function showBusy(doc) {
    const b = $('busy');
    if (!doc) { b.classList.remove('on'); return; }
    b.classList.add('on');
    $('busyText').textContent = doc.name;
    $('busyBar').style.width = Math.round(doc.progress * 100) + '%';
    $('busySub').textContent = t(doc.status) + ' …';
  }

  /* ---------------- panes ---------------- */
  function renderPane() {
    const pane = $('pane'), d = app.cur;
    const picTab = document.querySelector('.side .tab[data-tab="pic"]'), hasPic = !!(d && d.film);
    if (picTab.hidden === hasPic) { picTab.hidden = !hasPic; if (app.renderHandle) app.renderHandle(); }
    if (app.tab === 'pic' && !hasPic) app.tab = 'info';
    document.querySelectorAll('.tab').forEach(t => { t.classList.toggle('on', t.dataset.tab === app.tab); t.setAttribute('aria-selected', t.dataset.tab === app.tab); });
    if (d && d.error) { pane.innerHTML = `<h3>${U.esc(t('Fehler'))}</h3><p class="err">${U.esc(d.error)}</p>` + (app.tab === 'info' && (d.probe || d.own) ? P.infoHtml(d) : ''); return; }
    if (app.tab === 'info') { pane.innerHTML = P.infoHtml(d); const s = $('selStream'); if (s) s.onchange = () => switchStream(d, +s.value); }
    else if (app.tab === 'meas') {
      pane.innerHTML = P.measHtml(d, app.measScope, app.settings);
      if (d && d.analysis) {
        const r = app.measScope === 'sel' && d.selAnalysis ? d.selAnalysis : d.analysis;
        requestAnimationFrame(() => P.drawLoudChart($('cvLoud'), r.loudness, d.sr));
        pane.querySelectorAll('#segScope button').forEach(b => b.onclick = () => { app.measScope = b.dataset.s; renderPane(); });
        pane.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => jumpTo(+b.dataset.jump));
        const cp = $('bCopyReport'); if (cp) cp.onclick = () => copy(P.reportText(d, app.measScope, app.settings));
      }
    } else if (app.tab === 'spec') {
      pane.innerHTML = P.specHtml(d);
      if (d && d.channels && !d.noAudio) {
        const S = P.specState;
        const bind = (id, key, num) => { const e = $(id); if (e) e.onchange = () => { S[key] = num ? +e.value : e.value; if (key === 'ch' && e.value !== 'all') S.ch = +e.value; updateSpecPane(); }; };
        bind('spSrc', 'src'); bind('spCh', 'ch'); bind('spSize', 'size', true); bind('spWin', 'window'); bind('spMode', 'mode'); bind('spScale', 'scale'); bind('spFloor', 'floor', true);
        const cv = $('cvSpec');
        cv.onpointermove = (e) => { const r = cv.getBoundingClientRect(); app.specHover = { x: e.clientX - r.left }; drawSpecPane(); };
        cv.onpointerleave = () => { app.specHover = null; drawSpecPane(); };
        requestAnimationFrame(updateSpecPane);
      }
    } else if (app.tab === 'cur') {
      pane.innerHTML = P.cursorHtml(d, app.display, app.settings);
    } else if (app.tab === 'pic') {
      pane.innerHTML = P.picHtml(d);
      pic.shown = null;
      const bindSeg = (id, key) => { const e = $(id); if (e) e.querySelectorAll('button').forEach(b => b.onclick = () => { P.picState[key] = b.dataset.k; e.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); drawPic(); }); };
      bindSeg('segWf', 'wf'); bindSeg('segHist', 'hist');
      requestAnimationFrame(() => updatePic(true));
    } else if (app.tab === 'ff') {
      pane.innerHTML = P.ffHtml(d, app);
      const b = $('bFfCheck'); if (b) b.onclick = () => ffCheck(d);
      const c = $('bCopyProbe'); if (c) c.onclick = () => copy(JSON.stringify(d.probe, null, 2));
    }
  }

  /* picture tab: the frame at the cursor (or play line) in a larger size, measured with waveform monitor, vectorscope, histogram */
  const pic = { img: null, shown: null, timer: 0, busy: false, lastT: 0 };
  function picTime() { const v = app.display, d = app.cur; return (v.playhead != null ? v.playhead : v.cursor) / d.sr; }
  function picInfo() {
    const d = app.cur, info = $('picInfo'); if (!d || !d.film || !info) return;
    const t0 = picTime(), fr = d.film.frameAt(t0); info.innerHTML = P.picInfoHtml(d, fr ? fr.t0 : t0);
  }
  function updatePic(now) {
    const d = app.cur; if (!d || !d.film || app.tab !== 'pic') return;
    clearTimeout(pic.timer);
    const run = () => {
      const f = d.film, t0 = picTime(), fr = f.frameAt(t0), key = fr ? d.id + ':' + fr.t0 : null;
      picInfo();
      // frame number, type and size come from the packet list, which is read on demand (also when the frames lane is hidden)
      if (!f.pk && !f.wantPk) { f.wantPk = true; f.pump(); }
      if (!fr) { pic.img = null; drawPic(); if (f.state !== 'error') { f.want = f.want || { t0: t0, t1: t0 + 1, detail: false }; f.pump(); } return; }
      if (pic.shown === key && pic.img && !pic.img.low) return;
      if (app.player.playing) {
        // while playing: the small strip picture (fast); the sharp one follows when playback stops
        const c = fr.c, sp = c.sprite || c.keepSprite, i = c.sprite ? fr.i : c.keepOf[fr.i];
        const k = Math.max(1, Math.floor(8192 / f.TW)), sx = (i % k) * f.TW, sy = Math.floor(i / k) * f.TH;
        const data = sp.getContext('2d').getImageData(sx, sy, f.TW, f.TH).data;
        pic.img = { w: f.TW, h: f.TH, data, low: true, t0: fr.t0 }; pic.shown = key; drawPic(); return;
      }
      if (pic.busy) { pic.timer = setTimeout(run, 120); return; }
      pic.busy = true;
      f.requestGrab(fr.t0).then((img) => {
        pic.busy = false;
        if (img && app.cur === d) { pic.img = img; pic.shown = key; drawPic(); }
        const now2 = d.film && d.film.frameAt(picTime());
        if (app.cur === d && now2 && d.id + ':' + now2.t0 !== pic.shown && !app.player.playing) updatePic();
      });
    };
    if (now) run(); else pic.timer = setTimeout(run, app.player.playing ? 0 : 90);
  }
  function drawPic() {
    const d = app.cur, img = pic.img; if (!d || !d.film || app.tab !== 'pic') return;
    const wf = $('cvWfm'), vec = $('cvVec'), hist = $('cvHist'); if (!wf) return;
    const vs = d.film.vs, mat = AA.scopes.matrixOf(vs);
    if (!img) {
      for (const cv of [wf, vec, hist]) { const { ctx, w, h } = U.fitCanvas(cv); ctx.fillStyle = '#14161a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#9aa'; ctx.font = '12px ' + U.cssVar('--font'); ctx.textAlign = 'center'; ctx.fillText(d.film.failed() ? t('Bild nicht lesbar') : t('Bild wird geladen …'), w / 2, h / 2); }
      $('picSrc').textContent = d.film.failed() ? d.film.errText() : ''; $('picStats').textContent = '';
      return;
    }
    const comp = AA.scopes.ycc(img, mat);
    AA.scopes.waveform(wf, img, P.picState.wf, mat, comp);
    AA.scopes.vectorscope(vec, img, mat, comp);
    const st = AA.scopes.histogram(hist, img, P.picState.hist, mat, comp);
    const pc = (x) => Math.round(x * 100) + ' %';
    $('picStats').textContent = t('Luma min. {a}, max. {b}, Mittel {c}', { a: pc(st.min), b: pc(st.max), c: pc(st.mean) }) + (st.black > 0.01 || st.white > 0.01 ? ' · ' + t('abgeschnitten: {a} schwarz, {b} weiß', { a: pc(st.black), b: pc(st.white) }) : '');
    $('picSrc').textContent = img.low ? t('Beim Abspielen: aus dem kleinen Streifenbild ({w}×{h}).', { w: img.w, h: img.h }) : t('Messbild {w}×{h} (aus {W}×{H}), Matrix BT.{m}', { w: img.w, h: img.h, W: img.full[0], H: img.full[1], m: mat });
  }

  let specT = 0;
  function updateSpecPane() {
    const d = app.cur; if (!d || !d.channels || d.noAudio || app.tab !== 'spec') return;
    clearTimeout(specT);
    specT = setTimeout(() => {
      app.specData = P.computeSpec(d, app.display);
      drawSpecPane();
      const sp = app.specData, info = $('spInfo');
      if (info) info.textContent = t('{a} bis {b} · {n} Fenster · Auflösung {r} Hz/Bin · ENBW {e} Bins · Skala: Sinus-Amplitude in dBFS', { a: U.time(sp.a / d.sr, app.settings.timeFmt, d.sr), b: U.time(sp.b / d.sr, app.settings.timeFmt, d.sr), n: sp.frames, r: U.num(sp.binHz, 2), e: U.num(sp.enbw, 2) });
      const pk = P.findPeaks(sp, 8), el = $('spPeaks');
      if (el) el.innerHTML = '<table class="m"><tr><th>#</th><th>' + t('Frequenz') + '</th><th>' + t('Pegel') + '</th></tr>' + pk.map((p, i) => `<tr><td>${i + 1}</td><td>${U.num(p.hz, p.hz < 100 ? 2 : 1)} Hz</td><td>${U.db(p.db, 2)} dB</td></tr>`).join('') + '</table>';
    }, 120);
  }
  function drawSpecPane() { const cv = $('cvSpec'); if (cv && app.specData) P.drawSpec(cv, app.specData, app.specHover, app.display.curs); }

  /* ---------------- measuring cursors ---------------- */
  let curRaf = 0;
  function updateCursors() {
    if (curRaf) return;
    curRaf = requestAnimationFrame(() => {
      curRaf = 0;
      const D = app.display, bar = $('curBar');
      bar.hidden = !D.curs.on;
      if (D.curs.on) {
        const r = P.cursorRows(app.cur && app.cur.channels ? app.cur : null, D, app.settings);
        for (const k of ['T', 'Y', 'F']) ['1', '2', 'D', 'X'].forEach((c, i) => { $('cu' + k + c).textContent = r ? r[k][i] : '–'; });
        $('curVals').textContent = r ? '' : t('Cursor ein: Linien A/B, Y1/Y2 und F1/F2 mit der Maus ziehen. Tasten A und B setzen die Zeit-Cursor an die Mausposition.');
      }
      if (app.tab === 'cur') renderPane();
      if (app.tab === 'spec') drawSpecPane();
    });
  }
  function toggleCursors(on) {
    const D = app.display;
    D.curs.on = on == null ? !D.curs.on : on;
    app.settings.curs = D.curs.on; U.saveSettings(app.settings);
    $('bCurs').classList.toggle('on', D.curs.on);
    if (D.curs.on && D.doc) { const a = D.sampleToX(D.curs.a), b = D.sampleToX(D.curs.b), w = D.contentW() + AA.Display.GUT; if (a < AA.Display.GUT || a > w || b < AA.Display.GUT || b > w) D.resetCursors(); }
    D.invalidate('ov'); updateCursors();
  }
  app.onCursors = updateCursors;

  async function ffCheck(d) {
    if (!d || app.ffState !== 'ready') return;
    d.ffBusy = true; renderPane();
    try {
      const m = await app.ff.mount(d.file);
      const args = ['-hide_banner', '-nostats', '-loglevel', 'info', '-i', m.path, '-map', '0:a:' + (d.audioIndex || 0), '-vn', '-sn'];
      if (d.truncated) args.push('-t', String(d.truncated * 60));
      args.push('-af', 'ebur128=peak=true+sample,astats', '-f', 'null', '/dev/null');
      const r = await app.ff.exec(args);
      await app.ff.unmount(m.dir);
      d.ffCheck = P.parseFfCheck(r.logs || []);
      if (d.ffCheck.I == null) d.ffCheck.error = t('Keine ebur128-Zusammenfassung erhalten:') + '\n' + (r.logs || []).slice(-8).join('\n');
    } catch (e) { d.ffCheck = { error: e.message }; await app.ff.restart().catch(() => { }); }
    d.ffBusy = false;
    if (app.cur === d) renderPane();
  }

  async function switchStream(d, idx) {
    if (d.status !== 'bereit') return;
    d.audioIndex = idx; d.status = 'wartet'; d.analysis = null; d.selAnalysis = null; d.channels = null; d.length = 0; d.ffCheck = null;
    select(d);
    app.queue = app.queue.then(() => processDoc(d));
  }

  /* ---------------- selection measurement ---------------- */
  let selT = 0;
  function measureSelection() {
    const d = app.cur; if (!d || !d.channels) return;
    clearTimeout(selT);
    const sel = app.display.sel;
    if (!sel || sel.b - sel.a < 2) { d.selRange = null; d.selAnalysis = null; if (app.measScope === 'sel') app.measScope = 'file'; if (app.tab === 'meas') renderPane(); return; }
    selT = setTimeout(async () => {
      // measured on a copy with 64 samples to spare on each side (as before: the fine true peak positions are then
      // computed relative to the copy, exactly as in earlier versions)
      const m = 64, a = Math.max(0, sel.a - m), b = Math.min(d.length, sel.b + m);
      const part = { channels: d.channels.map(c => c.slice(a, b)), sr: d.sr };
      try {
        const res = await work('range', part, { start: sel.a - a, end: sel.b - a, clipDb: app.settings.clipDb, clipRun: app.settings.clipRun, sourceBits: d.sourceBits, layout: d.chNames });
        if (app.display.sel !== sel) return;
        const r = { res };
        // shift positions back to file coordinates
        r.res.levels.forEach(x => { x.peakPos += a; x.clipPos = x.clipPos.map(p => p + a); });
        r.res.truePeak.forEach(x => { x.pos += a; x.finePos += a; });
        d.selRange = { a: sel.a, b: sel.b }; d.selAnalysis = r.res; app.measScope = 'sel';
        if (app.tab === 'meas') renderPane();
      } catch (e) { console.error(e); }
    }, 220);
  }

  /* ---------------- status / lcd ---------------- */
  function updateLcd() {
    const d = app.cur, sr = d && d.sr;
    $('lcdRate').textContent = sr ? U.hz(sr) : '– kHz';
    $('lcdCh').textContent = d && d.noAudio ? t('nur Bild') : d && d.channels ? (d.channels.length === 1 ? 'mono' : d.channels.length === 2 ? 'stereo' : t('{n} Kanäle', { n: d.channels.length })) : '–';
    const s = app.display.playhead != null ? app.display.playhead : app.display.cursor;
    $('lcdTime').textContent = sr ? U.time(s / sr, app.settings.timeFmt, sr) : U.time(0, app.settings.timeFmt, 48000);
  }
  function updateStatus() {
    const d = app.cur, v = app.display, fmt = app.settings.timeFmt;
    if (!d || !d.channels) { ['stCursor', 'stHover', 'stSel', 'stZoom'].forEach(id => $(id).textContent = '–'); return; }
    const sr = d.sr;
    $('stCursor').textContent = U.time(v.cursor / sr, fmt, sr);
    $('stSel').textContent = v.sel ? `${U.time(v.sel.a / sr, fmt, sr)} – ${U.time(v.sel.b / sr, fmt, sr)} (${U.time((v.sel.b - v.sel.a) / sr, fmt === 'samples' ? 'samples' : 'sec', sr, 6)}${fmt === 'samples' ? ' ' + t('Samples') : ' s'})` : '–';
    $('stZoom').textContent = v.spp >= 1 ? U.num(v.spp, v.spp < 10 ? 2 : 0) + ' ' + t('Samples/px') : U.num(1 / v.spp, 1) + ' ' + t('px/Sample');
  }
  app.onHover = (h) => {
    const d = app.cur, v = app.display;
    if (!h || !d || !d.channels) { $('stHover').textContent = '–'; return; }
    const s = v.xToSample(h.x), sr = d.sr, si = Math.floor(s);
    let t = U.time(s / sr, app.settings.timeFmt, sr);
    if (h.lane && si >= 0 && si < d.length) {
      const names = AA.shortNames(d.chNames, d.channels.length);
      if (h.lane.type === 'film') { const ft = d.film && d.film.hoverText(s / sr); if (ft) t += '  ' + ft; }
      else if (h.lane.type === 'frames') { const ft = d.film && d.film.framesHover(s / sr); if (ft) t += '  ' + ft; }
      else if (h.lane.type === 'wave') { const val = d.channels[h.lane.ch][si]; t += `  ${names[h.lane.ch]}: ${U.num(val, 6)} (${U.db(20 * Math.log10(Math.abs(val)), 2)} dBFS)`; }
      else { const f = v.yToFreq(h.y, h.lane); t += `  ${U.hz(Math.round(f))}  ${U.db(v.specValueAt(h.lane.ch, s, f), 1)} dB`; }
    }
    $('stHover').textContent = t;
  };
  app.onCursor = () => { updateLcd(); updateStatus(); if (app.tab === 'spec' && P.specState.src === 'cursor') updateSpecPane(); updatePic(); };
  app.onSelectionLive = () => updateStatus();
  app.onSelection = () => { updateStatus(); measureSelection(); if (app.tab === 'spec') updateSpecPane(); };
  app.onViewChanged = () => { updateStatus(); if (app.tab === 'spec' && (P.specState.src === 'view' || (P.specState.src === 'auto' && !app.display.sel))) updateSpecPane(); };

  function jumpTo(s) {
    const v = app.display;
    v.setCursor(s);
    const w = v.contentW();
    if (v.spp * w > app.cur.sr * 0.05) { v.spp = Math.max(1 / 16, app.cur.sr * 0.02 / w); }
    v.centerOn(s);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); U.toast(t('In die Zwischenablage kopiert')); }
    catch (e) { U.toast(t('Kopieren nicht erlaubt in diesem Fenster')); }
  }

  /* ---------------- playback ---------------- */
  function togglePlay() {
    const d = app.cur; if (!d || !d.channels) return;
    if (app.player.playing) { app.player.stop(); return; }
    const v = app.display;
    const a = v.sel ? v.sel.a : v.cursor, b = v.sel ? v.sel.b : d.length;
    try { app.player.play(a >= d.length ? 0 : a, b); } catch (e) { U.toast(t('Wiedergabe nicht möglich: {e}', { e: e.message })); return; }
    setPlayIcon(true);
    tick();
  }
  function tick() {
    const p = app.player.position();
    const v = app.display;
    if (p == null) { v.playhead = null; v.invalidate('ov'); updateLcd(); updatePic(); return; }
    v.playhead = p;
    if (app.tab === 'pic' && performance.now() - pic.lastT > 200) { pic.lastT = performance.now(); updatePic(true); }
    const fm = app.settings.follow;
    if (fm === 'page') {   // jump a page when the line leaves the view
      const end = v.start + v.contentW() * v.spp;
      if (p > end || p < v.start) { v.start = p - v.contentW() * v.spp * 0.05; v.clampView(); v.invalidate(); }
    } else if (fm === 'center') {   // line stays in the middle, the signal moves underneath
      const s0 = v.start; v.start = p - v.contentW() * v.spp / 2; v.clampView();
      if (v.start !== s0) v.invalidate();
    }
    v.invalidate('ov'); updateLcd();
    requestAnimationFrame(tick);
  }
  function setPlayIcon(on) { $('bPlay').innerHTML = `<svg class="i f"><use href="#${on ? 'i-pause' : 'i-play'}"/></svg>`; }

  /* ---------------- theme / language (set by the suite shell) ---------------- */
  function onTheme() {
    if (!app.display) return;
    app.display.overviewCache = null; app.display.invalidate();
    if (app.tab === 'meas' || app.tab === 'spec') requestAnimationFrame(() => { renderPane(); });
  }
  function onLang() {
    if (!app.display) return;
    renderEngineState(); renderList(); renderPane(); updateLcd(); updateStatus(); updateCursors(); renderChMenu(); if (app.setFollow) app.setFollow(app.settings.follow); if (app.onLangFold) app.onLangFold();
    app.display.overviewCache = null; app.display.invalidate();
    if (app.cur) showBusy(app.cur.status !== 'bereit' && !app.cur.error ? app.cur : null);
  }

  /* ---------------- init ---------------- */
  function init() {
    app.display = new AA.Display(app);
    app.player = new AA.Player();
    app.player.onEnd = () => { setPlayIcon(false); };
    const S = app.settings, D = app.display;
    D.mode = S.mode; D.amp = S.amp; Object.assign(D.spec, { size: S.specSize, window: S.specWin, scale: S.specScale, range: S.specRange, map: S.specMap });
    app.tab = S.tab || 'info';
    const save = () => U.saveSettings(app.settings);

    // toolbar
    const fi = $('fileInput');
    $('dzIcon').innerHTML = AA.logo.toolIcon('analyser', 76); // same symbol as on the start page
    $('bOpen').onclick = $('bOpen2').onclick = $('bAdd').onclick = () => fi.click();
    fi.onchange = () => { if (fi.files.length) addFiles([...fi.files]); fi.value = ''; };
    $('bPlay').onclick = togglePlay;
    $('bStop').onclick = () => { app.player.stop(); };
    $('bStart').onclick = () => { if (!app.cur) return; D.setCursor(0); D.start = 0; D.clampView(); D.invalidate(); };
    $('bLoop').onclick = () => { app.player.loop = !app.player.loop; $('bLoop').classList.toggle('on', app.player.loop); };
    // follow the play line: off / page by page / centred
    const FOLLOW = { off: 'aus', page: 'seitenweise', center: 'mitlaufend' };
    const setFollow = (m) => {
      S.follow = FOLLOW[m] ? m : 'page'; save();
      $('bFollow').classList.toggle('on', S.follow !== 'off');
      $('followMode').textContent = t(FOLLOW[S.follow]);
      $('followMenu').querySelectorAll('button').forEach(b => { const on = b.dataset.f === S.follow; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    };
    const menu = (open) => { $('followMenu').hidden = !open; $('bFollow').setAttribute('aria-expanded', open); };
    $('bFollow').onclick = (e) => { e.stopPropagation(); menu($('followMenu').hidden); };
    $('followMenu').onclick = (e) => { const b = e.target.closest('[data-f]'); if (b) { setFollow(b.dataset.f); menu(false); } };
    addEventListener('click', (e) => { if (!e.target.closest('.fwrap')) menu(false); });
    app.cycleFollow = () => setFollow({ off: 'page', page: 'center', center: 'off' }[S.follow]);
    app.setFollow = setFollow;
    setFollow(S.follow);
    // channel menu: show or hide single channels in the display (per file; measurements and playback keep all channels)
    const chMenu = (open) => { $('chMenu').hidden = !open; $('bCh').setAttribute('aria-expanded', open); };
    $('bCh').onclick = (e) => { e.stopPropagation(); chMenu($('chMenu').hidden); };
    $('chMenu').onclick = (e) => e.stopPropagation();
    $('chMenu').onchange = (e) => { const d = app.cur; if (!d || !d.hidden) return; const v = e.target.dataset.c, c = /^\d+$/.test(v) ? +v : v; if (e.target.checked) d.hidden.delete(c); else d.hidden.add(c); chChanged(); };
    $('chAll').onclick = () => { const d = app.cur; if (d && d.hidden) { d.hidden.clear(); chChanged(); } };
    $('chNone').onclick = () => { const d = app.cur; if (d && d.hidden) { trackItems(d).forEach(k => d.hidden.add(k)); chChanged(); } };
    addEventListener('click', (e) => { if (!e.target.closest('.chwrap')) chMenu(false); });
    $('bZin').onclick = () => D.zoomAt(0.5, AA.Display.GUT + D.contentW() / 2);
    $('bZout').onclick = () => D.zoomAt(2, AA.Display.GUT + D.contentW() / 2);
    $('bZfit').onclick = () => D.fit();
    $('bCurs').onclick = () => toggleCursors();
    // which cursors are shown, and in which unit
    if (!['db', 'lin', 'pct'].includes(S.cuYU)) S.cuYU = 'db';   // 'both' existed before the table
    const cuSync = () => {
      for (const k of ['T', 'Y', 'F']) {
        D.curs[k.toLowerCase()] = S['cu' + k];
        $('cu' + k).checked = S['cu' + k]; $('cu' + k + 'U').value = S['cu' + k + 'U'];
        $('cuRow' + k).classList.toggle('off', !S['cu' + k]);
      }
    };
    for (const k of ['T', 'Y', 'F']) {
      $('cu' + k).onchange = (e) => { S['cu' + k] = e.target.checked; cuSync(); save(); D.invalidate('ov'); updateCursors(); };
      $('cu' + k + 'U').onchange = (e) => { S['cu' + k + 'U'] = e.target.value; save(); updateCursors(); };
    }
    cuSync();
    if (S.curs) toggleCursors(true);
    $('bZsel').onclick = () => { if (D.sel) D.zoomTo(D.sel.a, D.sel.b); };
    $('vol').oninput = (e) => app.player.setVolume(+e.target.value);
    $('lcd').onclick = () => { const order = ['hms', 'sec', 'samples']; S.timeFmt = order[(order.indexOf(S.timeFmt) + 1) % 3]; $('setTime').value = S.timeFmt; save(); updateLcd(); updateStatus(); D.invalidate(); };

    // view bar
    document.querySelectorAll('#segMode button').forEach(b => {
      b.classList.toggle('on', b.dataset.v === S.mode);
      b.onclick = () => { S.mode = D.mode = b.dataset.v; document.querySelectorAll('#segMode button').forEach(x => x.classList.toggle('on', x === b)); $('specCtl').hidden = S.mode === 'wave'; save(); D.specCache.clear(); D.invalidate(); };
    });
    $('specCtl').hidden = S.mode === 'wave';
    const vsel = (id, key, apply, num) => { const e = $(id); e.value = String(S[key]); e.onchange = () => { S[key] = num ? +e.value : e.value; apply(S[key]); save(); D.invalidate(); updateCursors(); }; };
    vsel('ampScale', 'amp', v => { D.amp = v; D.gain = 1; });
    vsel('specSize', 'specSize', v => D.spec.size = v, true);
    vsel('specWin', 'specWin', v => D.spec.window = v);
    vsel('specScale', 'specScale', v => D.spec.scale = v);
    vsel('specRange', 'specRange', v => D.spec.range = v, true);
    vsel('specMap', 'specMap', v => D.spec.map = v);

    // tabs
    document.querySelectorAll('.tab').forEach(t => t.onclick = () => { app.tab = S.tab = t.dataset.tab; save(); renderPane(); renderHandle(); });
    // folding side bars (kept in the settings)
    const mainEl = document.querySelector('[data-view=analyser] .main');
    const renderHandle = app.renderHandle = () => { $('vtList').innerHTML = [...document.querySelectorAll('.side .tab')].filter(t => !t.hidden).map(t => `<button class="vt${t.dataset.tab === app.tab ? ' on' : ''}" data-tab="${t.dataset.tab}"><span>${U.esc(t.textContent)}</span></button>`).join(''); };
    // Folding animation: the grid jumps to its new columns at once (one layout, one redraw of the display) and only
    // transforms are animated, which the graphics card does on its own. Animating the column widths instead made the
    // browser lay out and redraw the whole display for every frame, which stutters on slower computers.
    let foldEnd = null;
    const cols = () => getComputedStyle(mainEl).gridTemplateColumns.split(' ').map(parseFloat);
    const foldAnim = (before, dL, dR) => {
      const after = cols(); if (before.length !== 3 || after.length !== 3) return;
      const files = mainEl.querySelector('.files'), side = mainEl.querySelector('.side'), center = mainEl.querySelector('.center');
      const opt = { duration: 240, easing: 'cubic-bezier(.3,.7,.3,1)' }, anims = [], tmp = [];
      const slide = (el, from, to) => anims.push(el.animate({ transform: [`translateX(${from}px)`, `translateX(${to}px)`] }, opt));
      const filler = (src, left, width, edge) => { // strip in the bar's colour that covers the gap while the display slides into place
        const cs = getComputedStyle(src), f = document.createElement('div'); f.className = 'foldfill';
        Object.assign(f.style, { left: left + 'px', width: width + 'px', backgroundColor: cs.backgroundColor, backgroundImage: cs.backgroundImage, [edge]: cs[edge] });
        mainEl.appendChild(f); tmp.push(f); return f;
      };
      mainEl.classList.add('folding');
      if (dL) {
        const d = before[0] - after[0]; // > 0: folding
        slide(center, d, 0);
        if (d < 0) slide(files, d, 0);
        else slide(filler(files, after[0], d, 'borderRight'), 0, -d);
      }
      if (dR) {
        const d = before[2] - after[2], x = mainEl.clientWidth - after[2];
        if (d > 0) slide(filler(side, x - d, d, 'borderLeft'), 0, d);
        else { // opening: the bar slides in over the display, which only gets narrower once the bar covers it
          mainEl.style.gridTemplateColumns = `${after[0]}px minmax(0,1fr) ${before[2]}px`;
          Object.assign(side.style, { position: 'absolute', top: 0, bottom: 0, right: 0, width: after[2] + 'px' });
          slide(side, -d, 0);
        }
      }
      let done = false;
      const end = foldEnd = () => {
        if (done) return; done = true; if (foldEnd === end) foldEnd = null;
        anims.forEach(a => a.cancel()); tmp.forEach(f => f.remove());
        if (mainEl.style.gridTemplateColumns) app.display.sizeFinal = true;
        mainEl.classList.remove('folding'); mainEl.style.gridTemplateColumns = '';
        for (const k of ['position', 'top', 'bottom', 'right', 'width']) side.style[k] = '';
      };
      Promise.all(anims.map(a => a.finished)).then(end, end);
    };
    const applyFold = (animate) => {
      if (foldEnd) foldEnd();
      const dL = !!S.foldL !== mainEl.classList.contains('lc'), dR = !!S.foldR !== mainEl.classList.contains('rc');
      const anim = animate && (dL || dR) && mainEl.offsetParent && mainEl.animate && getComputedStyle(mainEl).getPropertyValue('--foldAnim').trim() === '1';
      const before = anim ? cols() : null;
      mainEl.classList.toggle('lc', !!S.foldL); mainEl.classList.toggle('rc', !!S.foldR);
      if (anim) { app.display.sizeFinal = !(dR && S.foldR === false); foldAnim(before, dL, dR); } // the new size is final: no need to wait for it to settle
      $('bColL').querySelector('.chev').textContent = S.foldL ? '»' : '«';
      $('bColL').title = t(S.foldL ? 'Dateileiste ausklappen' : 'Dateileiste einklappen'); $('bColL').setAttribute('aria-expanded', !S.foldL);
      renderHandle();
      if (!S.foldR && (app.tab === 'meas' || app.tab === 'spec')) requestAnimationFrame(() => renderPane());
    };
    $('bColL').onclick = () => { S.foldL = !S.foldL; save(); applyFold(true); };
    $('bColR').onclick = () => { S.foldR = true; save(); applyFold(true); };
    $('sideHandle').onclick = (e) => { const v = e.target.closest('.vt'); if (v) { app.tab = S.tab = v.dataset.tab; } S.foldR = false; save(); applyFold(true); renderPane(); };
    app.onLangFold = () => renderHandle();
    D.waveShare = S.rowWave; D.filmH = S.rowFilm;
    app.onRowsChanged = () => { S.rowWave = D.waveShare; S.rowFilm = D.filmH; save(); };
    applyFold();
    // folded file list: full name and details next to the symbol under the mouse
    const tip = document.createElement('div'); tip.className = 'ftip'; tip.hidden = true; document.body.appendChild(tip);
    $('flist').addEventListener('mouseover', (e) => {
      const fi = e.target.closest('.fi'); if (!fi || !S.foldL) { tip.hidden = true; return; }
      const r = fi.getBoundingClientRect();
      tip.innerHTML = `<b>${U.esc(fi.querySelector('.nm').textContent)}</b>` + [...fi.querySelectorAll('.sub')].map(x => `<span>${U.esc(x.textContent)}</span>`).join('');
      tip.style.left = (r.right + 6) + 'px'; tip.style.top = (r.top + 4) + 'px'; tip.hidden = false;
    });
    $('flist').addEventListener('mouseleave', () => { tip.hidden = true; });

    // file list
    $('flist').onclick = (e) => {
      const c = e.target.closest('[data-close]'); if (c) { e.stopPropagation(); closeDoc(+c.dataset.close); return; }
      const it = e.target.closest('.fi'); if (it) { const d = app.docs.find(x => x.id === +it.dataset.id); if (d && d !== app.cur) { app.player.stop(true); setPlayIcon(false); select(d); } }
    };
    $('flist').onkeydown = (e) => { if (e.key === 'Enter') e.target.click(); };

    // settings dialog
    const dlg = $('dlgSettings');
    const sfield = (id, key, num) => { const e = $(id); e.value = String(S[key]); e.onchange = () => { S[key] = num ? +e.value : e.value; save(); settingsChanged(key); }; };
    sfield('setClipDb', 'clipDb', true); sfield('setClipRun', 'clipRun', true); sfield('setRms', 'rms'); sfield('setTime', 'timeFmt'); sfield('setSilence', 'silenceDb', true); sfield('setMaxMin', 'maxMin', true);
    $('bSettings').onclick = () => { dlg.classList.add('on'); $('setClipDb').focus(); };
    $('setClose').onclick = () => dlg.classList.remove('on');
    dlg.onclick = (e) => { if (e.target === dlg) dlg.classList.remove('on'); };

    // drag & drop
    let dragN = 0;
    addEventListener('dragenter', (e) => { e.preventDefault(); if (!visibleOrHome()) return; dragN++; document.body.classList.add('dragging'); });
    addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; document.body.classList.remove('dragging'); } });
    addEventListener('dragover', (e) => e.preventDefault());
    addEventListener('drop', (e) => { e.preventDefault(); dragN = 0; document.body.classList.remove('dragging'); if (!visibleOrHome()) return; const fs = [...(e.dataTransfer.files || [])]; if (fs.length) addFiles(fs); });

    // keyboard
    addEventListener('keydown', (e) => {
      if (!visible()) return;
      if (e.target.closest && e.target.closest('input,select,textarea')) return;
      if (dlg.classList.contains('on')) { if (e.key === 'Escape') dlg.classList.remove('on'); return; }
      const k = e.key;
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'o') { e.preventDefault(); fi.click(); return; }
      if (!app.cur || !app.cur.channels) return;
      if (k === ' ') { e.preventDefault(); togglePlay(); }
      else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'a') { e.preventDefault(); D.setSel(0, app.cur.length); app.onSelection(D.sel); }
      else if (k === 'Home') { D.setCursor(0); D.start = 0; D.clampView(); D.invalidate(); }
      else if (k === 'End') { D.setCursor(app.cur.length); D.start = app.cur.length; D.clampView(); D.invalidate(); }
      else if (k === '+' || k === '=') D.zoomAt(0.5, AA.Display.GUT + D.contentW() / 2);
      else if (k === '-') D.zoomAt(2, AA.Display.GUT + D.contentW() / 2);
      else if (k === 'f' || k === 'F') D.fit();
      else if (k === 'z' || k === 'Z') { if (D.sel) D.zoomTo(D.sel.a, D.sel.b); }
      else if (k === 'l' || k === 'L') $('bLoop').click();
      else if ((k === 'c' || k === 'C') && !e.ctrlKey && !e.metaKey) toggleCursors();
      else if ((k === 'a' || k === 'A' || k === 'b' || k === 'B') && !e.ctrlKey && !e.metaKey && D.curs.on) {
        const s = D.hover && D.hover.x >= AA.Display.GUT ? D.xToSample(D.hover.x) : (D.playhead != null ? D.playhead : D.cursor);
        D.setTimeCursor(k.toLowerCase(), s);
      }
      else if (k === 'Escape') { D.sel = null; D.invalidate('ov'); app.onSelection(null); }
      else if (k === 'ArrowRight') D.scrollBy(D.contentW() * (e.shiftKey ? 0.5 : 0.1));
      else if (k === 'ArrowLeft') D.scrollBy(-D.contentW() * (e.shiftKey ? 0.5 : 0.1));
      else if (k === '1' || k === '2' || k === '3') document.querySelectorAll('#segMode button')[+k - 1].click();
    });

    renderList(); renderPane(); updateLcd();
    window.addEventListener('resize', () => { if (app.tab === 'spec') drawSpecPane(); });
  }

  function settingsChanged(key) {
    updateLcd(); updateStatus(); app.display.invalidate(); updateCursors();
    if (['clipDb', 'clipRun', 'silenceDb'].includes(key)) {
      // re-run measurements for ready docs (cheap compared to decoding)
      for (const d of app.docs) if (d.status === 'bereit' && d.channels) reanalyse(d);
    } else renderPane();
  }
  async function reanalyse(d) {
    const opts = { clipDb: app.settings.clipDb, clipRun: app.settings.clipRun, sourceBits: d.sourceBits, layout: d.chNames, silenceDb: app.settings.silenceDb };
    d.status = 'analysiere'; d.progress = 0.5;
    const md5 = d.analysis && d.analysis.md5;
    try {
      const r = await work('full', d, opts);
      d.analysis = r; d.pyramid = r.pyramid; if (md5) d.analysis.md5 = md5;
    } finally { d.status = 'bereit'; d.progress = 1; if (app.cur === d) select(d); }
  }

  const visible = () => !AA.suite || AA.suite.current === 'analyser';
  const visibleOrHome = () => !AA.suite || AA.suite.current === 'analyser' || AA.suite.current === 'home';

  // usable from outside (tests, later the generators): opens the analyser first
  app.addFiles = (files) => { AA.suite.go('analyser'); addFiles(files); };

  // ffmpeg (32 MB) is loaded only when the analyser is opened for the first time.
  AA.suite.register({
    id: 'analyser', init,
    show() { if (!app.ff) startEngine(); },
    hide() { if (app.player) { app.player.stop(); setPlayIcon(false); } },
    onTheme, onLang,
  });
})(globalThis.AA = globalThis.AA || {});
