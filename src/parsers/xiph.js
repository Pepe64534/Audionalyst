/* FLAC (native) and Ogg (Vorbis, Opus, FLAC, Speex) parsers. Ogg pages are CRC-checked. */
(function (AA) {
  'use strict';
  const B = AA.bytes, L = (s, v) => AA.L(s, v);

  function streamInfo(dv, o) {
    const u8 = new Uint8Array(dv.buffer, dv.byteOffset + o, 34);
    const br = new B.BitReader(u8);
    const s = {
      minBlock: br.read(16), maxBlock: br.read(16), minFrame: br.read(24), maxFrame: br.read(24),
      sampleRate: br.read(20), channels: br.read(3) + 1, bits: br.read(5) + 1, totalSamples: br.read(36),
    };
    let md5 = ''; for (let i = 18; i < 34; i++) md5 += u8[i].toString(16).padStart(2, '0');
    s.md5 = md5;
    return s;
  }

  const FLAC_LAYOUT = { 1: 'Mono', 2: 'FL FR', 3: 'FL FR FC', 4: 'FL FR BL BR', 5: 'FL FR FC BL BR', 6: 'FL FR FC LFE BL BR', 7: 'FL FR FC LFE BC SL SR', 8: 'FL FR FC LFE BL BR SL SR' };

  function parseFlac(dv, fileSize) {
    const info = { container: 'FLAC', tags: {}, extra: [], warnings: [], codec: 'FLAC', codecShort: 'FLAC', lossless: true };
    let off = 0;
    const id3 = AA.id3.parseV2(dv, 0);
    if (id3) { off = id3.size; info.warnings.push(L('ID3v2-Tag vor FLAC-Stream (nicht standardkonform)')); Object.assign(info.tags, id3.tags); }
    if (B.str(dv, off, 4) !== 'fLaC') throw new Error(AA.t('Kein fLaC-Marker'));
    off += 4;
    const blocks = [];
    let last = false, si = null;
    while (!last && off + 4 <= dv.byteLength) {
      const h = dv.getUint8(off); last = !!(h & 0x80);
      const type = h & 0x7f, len = B.u24be(dv, off + 1), body = off + 4;
      blocks.push(['STREAMINFO', 'PADDING', 'APPLICATION', 'SEEKTABLE', 'VORBIS_COMMENT', 'CUESHEET', 'PICTURE'][type] || 'Typ ' + type);
      if (type === 0) si = streamInfo(dv, body);
      else if (type === 4) {
        const vc = B.vorbisComment(dv, body, body + len);
        info.encoder = vc.vendor; Object.assign(info.tags, B.flatTags(vc.tags));
      } else if (type === 6) info.extra.push(['Cover', L('{n} Bytes', { n: len })]);
      off = body + len;
    }
    if (!si) throw new Error(AA.t('FLAC ohne STREAMINFO'));
    info.audioOffset = off;
    info.sampleRate = si.sampleRate; info.channels = si.channels; info.bitDepth = si.bits;
    info.channelLayout = FLAC_LAYOUT[si.channels];
    info.totalSamples = si.totalSamples || null;
    if (info.totalSamples) info.duration = si.totalSamples / si.sampleRate;
    else info.warnings.push(L('STREAMINFO enthält keine Gesamtzahl an Samples'));
    const audioBytes = fileSize - off;
    if (info.duration) info.bitrate = audioBytes * 8 / info.duration;
    info.bitrateMode = 'VBR';
    info.md5 = /^0+$/.test(si.md5) ? null : si.md5;
    info.extra.push(['Metadaten-Blöcke', blocks.join(', ')]);
    info.extra.push(['Blockgröße', si.minBlock === si.maxBlock ? String(si.minBlock) : si.minBlock + '–' + si.maxBlock]);
    info.extra.push(['Framegröße', L('{a}–{b} Bytes', { a: si.minFrame, b: si.maxFrame })]);
    info.extra.push(['MD5 (STREAMINFO)', info.md5 || L('nicht gesetzt')]);
    if (info.duration) info.extra.push(['Kompression', L('{p} % der PCM-Größe', { p: Math.round(1000 * audioBytes / (info.totalSamples * si.channels * si.bits / 8)) / 10 })]);
    return info;
  }

  /* ---------- Ogg ---------- */
  const CRC = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let r = i << 24; for (let j = 0; j < 8; j++) r = (r & 0x80000000) ? ((r << 1) ^ 0x04c11db7) : (r << 1); CRC[i] = r >>> 0; }
  function oggCrc(u8, start, len, crcPos) {
    let c = 0;
    for (let i = 0; i < len; i++) {
      const b = (i >= crcPos && i < crcPos + 4) ? 0 : u8[start + i];
      c = ((c << 8) ^ CRC[((c >>> 24) ^ b) & 0xff]) >>> 0;
    }
    return c >>> 0;
  }

  function parseOgg(dv, fileSize) {
    const info = { container: 'Ogg', tags: {}, extra: [], warnings: [], lossless: false };
    const u8 = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    const streams = new Map();
    let off = 0, pages = 0, crcErr = 0, garbage = 0;
    while (off + 27 <= dv.byteLength) {
      if (!(u8[off] === 0x4f && u8[off + 1] === 0x67 && u8[off + 2] === 0x67 && u8[off + 3] === 0x53)) {
        off++; garbage++; continue;
      }
      const type = u8[off + 5];
      const gLo = dv.getUint32(off + 6, true), gHi = dv.getInt32(off + 10, true);
      const granule = gHi === -1 && gLo === 0xffffffff ? -1 : gHi * 4294967296 + gLo;
      const serial = dv.getUint32(off + 14, true);
      const crc = dv.getUint32(off + 22, true);
      const nseg = u8[off + 26];
      if (off + 27 + nseg > dv.byteLength) break;
      let bodyLen = 0; for (let i = 0; i < nseg; i++) bodyLen += u8[off + 27 + i];
      const pageLen = 27 + nseg + bodyLen;
      if (off + pageLen > dv.byteLength) { info.warnings.push(L('Letzte Ogg-Seite abgeschnitten')); break; }
      if (oggCrc(u8, off, pageLen, 22) !== crc) crcErr++;
      let s = streams.get(serial);
      if (!s) { s = { serial, packets: [], cur: [], bytes: 0, lastGranule: -1, firstGranule: -1, pages: 0 }; streams.set(serial, s); }
      s.pages++; s.bytes += pageLen;
      if (granule >= 0) { s.lastGranule = granule; if (s.firstGranule < 0) s.firstGranule = granule; }
      if (s.packets.length < 3) {
        let p = off + 27 + nseg;
        for (let i = 0; i < nseg && s.packets.length < 3; i++) {
          const l = u8[off + 27 + i];
          s.cur.push(u8.subarray(p, p + l)); p += l;
          if (l < 255) {
            const tot = s.cur.reduce((a, b) => a + b.length, 0), pk = new Uint8Array(tot);
            let q = 0; for (const c of s.cur) { pk.set(c, q); q += c.length; }
            s.packets.push(pk); s.cur = [];
          }
        }
      }
      pages++;
      off += pageLen;
    }
    if (!streams.size) throw new Error(AA.t('Keine Ogg-Seiten gefunden'));
    if (crcErr) info.warnings.push(L('{n} Ogg-Seite(n) mit CRC-Fehler', { n: crcErr }));
    if (garbage) info.warnings.push(L('{n} Bytes außerhalb von Ogg-Seiten', { n: garbage }));
    if (streams.size > 1) info.extra.push(['Logische Streams', String(streams.size)]);
    info.extra.push(['Ogg-Seiten', crcErr ? L('{n}', { n: pages }) : L('{n} (CRC alle OK)', { n: pages })]);

    // Pick first audio stream we understand
    for (const s of streams.values()) {
      const p0 = s.packets[0]; if (!p0) continue;
      const pdv = new DataView(p0.buffer, p0.byteOffset, p0.byteLength);
      const sig = B.str(pdv, 0, 8);
      if (sig.startsWith('\x01vorbis')) {
        info.codec = 'Vorbis'; info.codecShort = 'Vorbis'; info.container = 'Ogg';
        info.channels = pdv.getUint8(11); info.sampleRate = pdv.getUint32(12, true);
        const bmax = pdv.getInt32(16, true), bnom = pdv.getInt32(20, true), bmin = pdv.getInt32(24, true);
        if (bnom > 0) info.bitrateNominal = bnom;
        info.extra.push(['Bitraten (max/nominal/min)', [bmax, bnom, bmin].map(v => v > 0 ? Math.round(v / 1000) + ' k' : '–').join(' / ')]);
        info.extra.push(['Blockgrößen', (1 << (pdv.getUint8(28) & 15)) + ' / ' + (1 << (pdv.getUint8(28) >> 4))]);
        info.totalSamples = s.lastGranule;
        info.bitrateMode = bmax === bmin && bmax > 0 ? 'CBR' : 'VBR';
        const c = s.packets[1];
        if (c) { const cdv = new DataView(c.buffer, c.byteOffset, c.byteLength); const vc = B.vorbisComment(cdv, 7, c.length); info.encoder = vc.vendor; Object.assign(info.tags, B.flatTags(vc.tags)); }
      } else if (sig === 'OpusHead') {
        info.codec = 'Opus'; info.codecShort = 'Opus'; info.container = 'Ogg';
        info.channels = pdv.getUint8(9);
        const preskip = pdv.getUint16(10, true), inRate = pdv.getUint32(12, true), gain = pdv.getInt16(16, true) / 256;
        info.sampleRate = 48000; info.preSkip = preskip;
        info.extra.push(['Opus-Version', String(pdv.getUint8(8))]);
        info.extra.push(['Pre-Skip', L('{n} Samples', { n: preskip })]);
        info.extra.push(['Original-Samplerate (Info)', inRate ? inRate + ' Hz' : '–']);
        info.extra.push(['Output-Gain', gain.toFixed(2) + ' dB']);
        info.extra.push(['Mapping-Familie', String(pdv.getUint8(18))]);
        info.originalSampleRate = inRate;
        info.outputGain = gain;
        info.totalSamples = Math.max(0, s.lastGranule - preskip);
        info.encoderDelay = preskip;
        info.bitrateMode = 'VBR';
        const c = s.packets[1];
        if (c) { const cdv = new DataView(c.buffer, c.byteOffset, c.byteLength); const vc = B.vorbisComment(cdv, 8, c.length); info.encoder = vc.vendor; Object.assign(info.tags, B.flatTags(vc.tags)); }
      } else if (sig.startsWith('\x7fFLAC')) {
        info.codec = 'FLAC'; info.codecShort = 'FLAC'; info.container = 'Ogg'; info.lossless = true;
        const si = streamInfo(pdv, 17);
        info.sampleRate = si.sampleRate; info.channels = si.channels; info.bitDepth = si.bits;
        info.totalSamples = si.totalSamples || s.lastGranule;
        info.md5 = /^0+$/.test(si.md5) ? null : si.md5;
        info.bitrateMode = 'VBR';
        const c = s.packets[1];
        if (c && (c[0] & 0x7f) === 4) { const cdv = new DataView(c.buffer, c.byteOffset, c.byteLength); const vc = B.vorbisComment(cdv, 4, c.length); info.encoder = vc.vendor; Object.assign(info.tags, B.flatTags(vc.tags)); }
      } else if (sig.startsWith('Speex')) {
        info.codec = 'Speex'; info.codecShort = 'Speex'; info.container = 'Ogg';
        info.sampleRate = pdv.getUint32(36, true); info.channels = pdv.getUint32(48, true);
        info.totalSamples = s.lastGranule;
        info.warnings.push(L('Speex wird von Browsern meist nicht dekodiert.'));
      } else continue;
      info.streamBytes = s.bytes;
      break;
    }
    if (!info.codec) throw new Error(AA.t('Unbekannter Codec im Ogg-Container'));
    info.duration = info.totalSamples / info.sampleRate;
    info.bitrate = (info.streamBytes || fileSize) * 8 / info.duration;
    if (info.codec === 'Opus' || info.codec === 'Vorbis') info.container = info.codec === 'Opus' ? 'Ogg (Opus)' : 'Ogg (Vorbis)';
    return info;
  }

  AA.parsers = AA.parsers || {};
  AA.parsers.flac = parseFlac;
  AA.parsers.ogg = parseOgg;
})(globalThis.AA = globalThis.AA || {});
