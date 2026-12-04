/* MPEG-1/2/2.5 Layer I/II/III parser with full frame scan, Xing/Info/LAME/VBRI headers. Also ADTS AAC. */
(function (AA) {
  'use strict';
  const B = AA.bytes, L = (s, v) => AA.L(s, v);

  const BR = {
    // [version 1][layer], [version 2/2.5][layer]  (kbps)
    V1L1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
    V1L2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
    V1L3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    V2L1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
    V2L23: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  };
  const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  const MODES = ['Stereo', 'Joint Stereo', 'Dual Channel', 'Mono'];
  const EMPH = ['keine', '50/15 µs', 'reserviert', 'CCITT J.17'].map(x => L(x));

  function header(dv, off) {
    if (off + 4 > dv.byteLength) return null;
    const h = dv.getUint32(off);
    if ((h >>> 21) !== 0x7ff) return null;
    const ver = (h >>> 19) & 3, layer = (h >>> 17) & 3, bri = (h >>> 12) & 15, sri = (h >>> 10) & 3;
    if (ver === 1 || layer === 0 || bri === 15 || bri === 0 || sri === 3) return null; // free format unsupported
    const pad = (h >>> 9) & 1, mode = (h >>> 6) & 3;
    const L = 4 - layer; // 1,2,3
    const table = ver === 3 ? (L === 1 ? BR.V1L1 : L === 2 ? BR.V1L2 : BR.V1L3) : (L === 1 ? BR.V2L1 : BR.V2L23);
    const kbps = table[bri], sr = SR[ver][sri];
    let len, spf;
    if (L === 1) { len = (Math.floor(12000 * kbps / sr) + pad) * 4; spf = 384; }
    else if (L === 2 || ver === 3) { len = Math.floor(144000 * kbps / sr) + pad; spf = 1152; }
    else { len = Math.floor(72000 * kbps / sr) + pad; spf = 576; }
    return {
      ver, verName: ver === 3 ? 'MPEG-1' : ver === 2 ? 'MPEG-2' : 'MPEG-2.5', layer: L, crc: !((h >>> 16) & 1),
      kbps, sr, pad, mode, modeExt: (h >>> 4) & 3, copyright: (h >>> 3) & 1, original: (h >>> 2) & 1, emphasis: h & 3,
      len, spf, channels: mode === 3 ? 1 : 2,
    };
  }

  function sideInfoLen(h) { return h.ver === 3 ? (h.channels === 1 ? 17 : 32) : (h.channels === 1 ? 9 : 17); }

  function readXing(dv, off, h) {
    const x = off + 4 + sideInfoLen(h);
    const id = B.str(dv, x, 4);
    if (id === 'Xing' || id === 'Info') {
      const flags = dv.getUint32(x + 4);
      let p = x + 8; const r = { type: id, cbr: id === 'Info' };
      if (flags & 1) { r.frames = dv.getUint32(p); p += 4; }
      if (flags & 2) { r.bytes = dv.getUint32(p); p += 4; }
      if (flags & 4) { r.toc = true; p += 100; }
      if (flags & 8) { r.quality = dv.getUint32(p); p += 4; }
      const enc = B.str(dv, p, 9);
      if (/^(LAME|Lavf|Lavc|GOGO|L3.99)/.test(enc)) {
        r.encoder = B.clean(enc);
        const rv = dv.getUint8(p + 9);
        r.lameVbrMethod = [L('unbekannt'), 'CBR', 'ABR', 'VBR (rh)', 'VBR (mtrh)', 'VBR (rh)', 'VBR', 'reserviert', 'CBR 2-pass', 'ABR 2-pass'][rv & 15] || String(rv & 15);
        r.lowpass = dv.getUint8(p + 10) * 100;
        const peak = dv.getFloat32(p + 11);
        if (peak > 0) r.peak = peak;
        r.abrBitrate = dv.getUint8(p + 20);
        const d = B.u24be(dv, p + 21);
        r.encDelay = d >> 12; r.encPadding = d & 0xfff;
        const misc = dv.getUint8(p + 24);
        r.stereoMode = ['Mono', 'Stereo', 'Dual', 'Joint', 'Force', 'Auto', 'Intensity', 'undefiniert'][(misc >> 2) & 7];
        r.musicLength = dv.getUint32(p + 28);
      }
      return r;
    }
    const v = off + 4 + 32;
    if (B.str(dv, v, 4) === 'VBRI') {
      return { type: 'VBRI', encDelay: dv.getUint16(v + 6), quality: dv.getUint16(v + 8), bytes: dv.getUint32(v + 10), frames: dv.getUint32(v + 14) };
    }
    return null;
  }

  function findSync(dv, start, end) {
    for (let i = start; i < end - 4; i++) {
      if (dv.getUint8(i) !== 0xff) continue;
      const h = header(dv, i);
      if (!h) continue;
      const n = header(dv, i + h.len);
      if (n && n.ver === h.ver && n.layer === h.layer && n.sr === h.sr) return { off: i, h };
      if (i + h.len >= end) return { off: i, h };
    }
    return null;
  }

  function parseMp3(dv, fileSize) {
    const info = { container: 'MPEG Audio', tags: {}, extra: [], warnings: [] };
    let start = 0;
    const id3 = AA.id3.parseV2(dv, 0);
    if (id3) { start = id3.size; Object.assign(info.tags, id3.tags); info.extra.push(['ID3v2', L('{v} ({n} Bytes)', { v: id3.version, n: id3.size })]); }
    // Some files have multiple ID3v2 tags back-to-back
    let more; while ((more = AA.id3.parseV2(dv, start))) { start += more.size; }
    let end = dv.byteLength;
    const v1 = AA.id3.parseV1(dv);
    if (v1) { end -= 128; for (const k in v1.tags) if (!info.tags[k]) info.tags[k] = v1.tags[k]; info.extra.push(['ID3v1', v1.version]); }
    const ape = AA.id3.apeFooter(dv, end);
    if (ape) { end -= ape.size; info.extra.push(['APEv2-Tag', L('{n} Bytes', { n: ape.size })]); for (const k in ape.tags) if (!info.tags[k]) info.tags[k] = ape.tags[k]; }

    const first = findSync(dv, start, Math.min(end, start + 65536 * 4));
    if (!first) throw new Error(AA.t('Kein gültiger MPEG-Audio-Frame gefunden'));
    if (first.off > start) info.warnings.push(L('{n} Bytes Müll vor dem ersten Frame', { n: first.off - start }));
    const h0 = first.h;
    const xing = readXing(dv, first.off, h0);

    // Full frame scan
    let off = first.off, frames = 0, audioBytes = 0, lost = 0, crcFrames = 0;
    const hist = new Map(); let minK = 1e9, maxK = 0, modes = new Set();
    let skipFirst = !!xing;
    while (off + 4 <= end) {
      const h = header(dv, off);
      if (!h || h.sr !== h0.sr || h.layer !== h0.layer) {
        const re = findSync(dv, off + 1, end);
        if (!re) { lost += end - off; break; }
        lost += re.off - off; off = re.off; continue;
      }
      if (off + h.len > end) { info.warnings.push(L('Letzter Frame abgeschnitten ({a} von {b} Bytes)', { a: end - off, b: h.len })); break; }
      if (skipFirst) { skipFirst = false; off += h.len; continue; }
      frames++; audioBytes += h.len;
      hist.set(h.kbps, (hist.get(h.kbps) || 0) + 1);
      if (h.kbps < minK) minK = h.kbps; if (h.kbps > maxK) maxK = h.kbps;
      modes.add(h.mode); if (h.crc) crcFrames++;
      off += h.len;
    }
    if (lost > 0) info.warnings.push(L('{n} Bytes ohne gültige Frames (Sync-Verlust)', { n: lost }));

    info.codec = h0.verName + ' Layer ' + ['I', 'II', 'III'][h0.layer - 1];
    info.codecShort = h0.layer === 3 ? 'MP3' : h0.layer === 2 ? 'MP2' : 'MP1';
    info.container = h0.layer === 3 ? 'MP3' : 'MPEG Audio';
    info.sampleRate = h0.sr;
    info.channels = h0.channels;
    info.channelMode = modes.size > 1 ? L('{m} (wechselnd)', { m: MODES[h0.mode] }) : MODES[h0.mode];
    info.lossless = false;
    info.frames = frames;
    info.samplesPerFrame = h0.spf;
    const rawSamples = frames * h0.spf;
    info.totalSamplesRaw = rawSamples;
    info.duration = rawSamples / h0.sr;
    info.bitrate = audioBytes * 8 / info.duration;
    info.bitrateMode = minK === maxK ? 'CBR' : (xing && xing.lameVbrMethod && /ABR/.test(String(xing.lameVbrMethod)) ? 'ABR' : 'VBR');
    info.extra.push(['Frames', L('{n} × {s} Samples', { n: frames, s: h0.spf })]);
    info.extra.push(['Bitraten-Bereich', minK === maxK ? minK + ' kbit/s' : minK + '–' + maxK + ' kbit/s']);
    if (hist.size > 1) {
      const arr = [...hist.entries()].sort((a, b) => a[0] - b[0]);
      info.bitrateHistogram = arr;
    }
    info.extra.push(['Kanalmodus', info.channelMode]);
    info.extra.push(['Emphasis', EMPH[h0.emphasis]]);
    info.extra.push(['CRC-Schutz', crcFrames ? L('{n} Frames', { n: crcFrames }) : L('nein')]);
    info.extra.push(['Copyright / Original', L('{a} / {b}', { a: L(h0.copyright ? 'ja' : 'nein'), b: L(h0.original ? 'ja' : 'nein') })]);
    if (xing) {
      info.extra.push([xing.type + '-Header', L('{f} Frames, {b} Bytes, Qualität {q}', { f: xing.frames != null ? xing.frames : '–', b: xing.bytes != null ? xing.bytes : '–', q: xing.quality != null ? xing.quality : '–' })]);
      if (xing.frames != null && xing.frames !== frames) info.warnings.push(L('{t}-Header nennt {a} Frames, gezählt wurden {b}', { t: xing.type, a: xing.frames, b: frames }));
      if (xing.encoder) {
        info.encoder = xing.encoder;
        info.extra.push(['LAME-Modus', xing.abrBitrate ? L('{m} ({k} kbit/s)', { m: xing.lameVbrMethod, k: xing.abrBitrate }) : xing.lameVbrMethod]);
        if (xing.lowpass) info.extra.push(['Tiefpass (Encoder)', xing.lowpass + ' Hz']);
        if (xing.peak) info.extra.push(['Peak laut LAME-Tag', (20 * Math.log10(xing.peak)).toFixed(2) + ' dBFS']);
      }
      if (xing.encDelay != null) {
        info.encoderDelay = xing.encDelay; info.encoderPadding = xing.encPadding || 0;
        info.extra.push(['Encoder-Delay / Padding', L('{a} / {b} Samples', { a: xing.encDelay, b: xing.encPadding || 0 })]);
        const gapless = rawSamples - xing.encDelay - (xing.encPadding || 0);
        info.totalSamples = gapless;
        info.duration = gapless / h0.sr;
        info.extra.push(['Samples (gapless)', L('{n}', { n: gapless })]);
      }
    }
    if (info.totalSamples == null) info.totalSamples = rawSamples;
    if (!info.encoder && info.tags['Encoder-Einstellungen']) info.encoder = info.tags['Encoder-Einstellungen'];
    return info;
  }

  /* ---------- ADTS (raw .aac) ---------- */
  const AAC_SR = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const AOT = { 1: 'AAC Main', 2: 'AAC LC', 3: 'AAC SSR', 4: 'AAC LTP', 5: 'HE-AAC (SBR)', 29: 'HE-AAC v2 (SBR+PS)', 23: 'AAC LD', 39: 'AAC ELD', 42: 'xHE-AAC (USAC)' };
  AA.aacSampleRates = AAC_SR;
  AA.aacObjectTypes = AOT;

  function adtsHeader(dv, off) {
    if (off + 7 > dv.byteLength) return null;
    if (dv.getUint8(off) !== 0xff || (dv.getUint8(off + 1) & 0xf6) !== 0xf0) return null;
    const b1 = dv.getUint8(off + 1), b2 = dv.getUint8(off + 2), b3 = dv.getUint8(off + 3);
    const len = ((b3 & 3) << 11) | (dv.getUint8(off + 4) << 3) | (dv.getUint8(off + 5) >> 5);
    const sri = (b2 >> 2) & 15;
    if (sri > 12 || len < 7) return null;
    return {
      mpeg: b1 & 8 ? 2 : 4, crc: !(b1 & 1), profile: (b2 >> 6) + 1, sr: AAC_SR[sri],
      channels: ((b2 & 1) << 2) | (b3 >> 6), len, blocks: (dv.getUint8(off + 6) & 3) + 1,
    };
  }

  function parseAdts(dv) {
    const info = { container: L('ADTS (AAC roh)'), tags: {}, extra: [], warnings: [] };
    let off = 0;
    const id3 = AA.id3.parseV2(dv, 0);
    if (id3) { off = id3.size; Object.assign(info.tags, id3.tags); }
    while (off < dv.byteLength - 7 && !adtsHeader(dv, off)) off++;
    const h0 = adtsHeader(dv, off);
    if (!h0) throw new Error(AA.t('Kein ADTS-Frame gefunden'));
    let frames = 0, bytes = 0, blocks = 0;
    while (off + 7 <= dv.byteLength) {
      const h = adtsHeader(dv, off);
      if (!h) break;
      frames++; bytes += h.len; blocks += h.blocks; off += h.len;
    }
    info.codec = (AOT[h0.profile] || 'AAC ' + h0.profile) + ' (MPEG-' + h0.mpeg + ' ADTS)';
    info.codecShort = 'AAC';
    info.profile = AOT[h0.profile];
    info.sampleRate = h0.sr;
    info.channels = h0.channels || 2;
    info.lossless = false;
    info.totalSamples = blocks * 1024;
    info.duration = info.totalSamples / h0.sr;
    info.bitrate = bytes * 8 / info.duration;
    info.bitrateMode = L('unbekannt');
    info.extra.push(['ADTS-Frames', L('{n}', { n: frames })]);
    info.extra.push(['Hinweis', L('Bei HE-AAC (SBR) nennt ADTS die halbe Ausgabe-Samplerate')]);
    info.sbrPossible = h0.sr <= 24000;
    return info;
  }

  AA.parsers = AA.parsers || {};
  AA.parsers.mp3 = parseMp3;
  AA.parsers.adts = parseAdts;
  AA.mpeg = { header, adtsHeader };
})(globalThis.AA = globalThis.AA || {});
