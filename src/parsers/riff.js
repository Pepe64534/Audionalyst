/* WAV / RF64 / BW64 / W64-less RIFF and AIFF / AIFF-C parser. PCM is decoded bit-exactly by AA.pcm. */
(function (AA) {
  'use strict';
  const B = AA.bytes, L = (s, v) => AA.L(s, v);

  const SPEAKERS = ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'FLC', 'FRC', 'BC', 'SL', 'SR', 'TC', 'TFL', 'TFC', 'TFR', 'TBL', 'TBC', 'TBR'];
  function maskToLayout(mask) {
    const out = [];
    for (let i = 0; i < SPEAKERS.length; i++) if (mask & (1 << i)) out.push(SPEAKERS[i]);
    return out;
  }
  AA.channelMaskToLayout = maskToLayout;

  const WAVE_TAGS = {
    0x0001: 'PCM', 0x0002: 'Microsoft ADPCM', 0x0003: 'IEEE Float', 0x0006: 'A-law', 0x0007: 'µ-law',
    0x0011: 'IMA ADPCM', 0x0031: 'GSM 6.10', 0x0050: 'MPEG Layer 1/2', 0x0055: 'MPEG Layer 3', 0x0092: 'Dolby AC-3 SPDIF',
    0x00FF: 'AAC', 0x0161: 'WMA', 0x0162: 'WMA Pro', 0x0163: 'WMA Lossless', 0x2000: 'Dolby AC-3', 0x2001: 'DTS',
    0x674F: 'Vorbis', 0x6750: 'Vorbis', 0xF1AC: 'FLAC', 0xFFFE: 'Extensible',
  };

  const INFO = { INAM: 'Titel', IART: 'Interpret', IPRD: 'Album', ICRD: 'Datum', ICMT: 'Kommentar', IGNR: 'Genre', ISFT: 'Software', ITRK: 'Track', IPRT: 'Track', ICOP: 'Copyright', IENG: 'Ingenieur', ISRC: 'Quelle', ISBJ: 'Thema', IKEY: 'Stichwörter', ITCH: 'Techniker' };

  function pcmCodecName(fmt, bits, le) {
    if (fmt === 'float') return 'PCM Float ' + bits + '-bit' + (le ? ' LE' : ' BE');
    if (fmt === 'alaw') return 'A-law (G.711)';
    if (fmt === 'ulaw') return 'µ-law (G.711)';
    if (bits <= 8) return 'PCM unsigned 8-bit';
    return 'PCM signed ' + bits + '-bit' + (le ? ' LE' : ' BE');
  }

  function parseWav(dv, fileSize) {
    const riff = B.fourcc(dv, 0);
    const info = { container: riff === 'RIFF' ? 'WAV' : riff === 'RF64' ? 'RF64' : riff === 'BW64' ? 'BW64' : 'RIFX', tags: {}, extra: [], warnings: [], chunks: [] };
    const le = riff !== 'RIFX';
    const u32 = (o) => dv.getUint32(o, le), u16 = (o) => dv.getUint16(o, le);
    let ds64Data = null;
    let off = 12, fmt = null, dataOff = -1, dataLen = 0, factSamples = null;
    while (off + 8 <= dv.byteLength) {
      const id = B.fourcc(dv, off);
      let size = u32(off + 4);
      const body = off + 8;
      if (id === 'data' && size === 0xffffffff && ds64Data != null) size = ds64Data;
      info.chunks.push(id.trim() + ' (' + size + ')');
      if (id === 'ds64') {
        ds64Data = B.u64le(dv, body + 8);
      } else if (id === 'fmt ') {
        const tag = u16(body);
        fmt = {
          tag, channels: u16(body + 2), sampleRate: u32(body + 4), byteRate: u32(body + 8),
          blockAlign: u16(body + 12), bits: u16(body + 14), validBits: null, mask: null, sub: null,
        };
        if (tag === 0xfffe && size >= 40) {
          fmt.validBits = u16(body + 18);
          fmt.mask = u32(body + 20);
          fmt.sub = u16(body + 24);
        }
      } else if (id === 'data') {
        dataOff = body; dataLen = size;
        if (size === 0 || size === 0xffffffff || body + size > fileSize) {
          if (body + size > fileSize) info.warnings.push(L('data-Chunk größer als Datei (abgeschnittene Datei?)'));
          dataLen = fileSize - body;
        }
        if (body + size >= dv.byteLength) break; // nothing (we know of) after data
      } else if (id === 'fact') {
        factSamples = u32(body);
      } else if (id === 'LIST' && B.fourcc(dv, body) === 'INFO') {
        let p = body + 4;
        while (p + 8 <= body + size) {
          const k = B.fourcc(dv, p), l = u32(p + 4);
          const v = B.clean(B.str(dv, p + 8, l, 'utf8'));
          if (v) info.tags[INFO[k] || k] = v;
          p += 8 + l + (l & 1);
        }
      } else if (id === 'bext' && size >= 602) {
        const put = (k, v) => { v = B.clean(v); if (v) info.extra.push(['BWF ' + k, v]); };
        put('Beschreibung', B.str(dv, body, 256));
        put('Urheber', B.str(dv, body + 256, 32));
        put('Urheber-Ref.', B.str(dv, body + 288, 32));
        put('Datum', B.str(dv, body + 320, 10) + ' ' + B.str(dv, body + 330, 8));
        const tr = B.u64le(dv, body + 338);
        info.bwfTimeReference = tr;
        info.extra.push(['BWF Zeitreferenz', L('{n} Samples', { n: tr })]);
        info.extra.push(['BWF Version', String(u16(body + 346))]);
        if (u16(body + 346) >= 2) {
          const lufs = dv.getInt16(body + 412, true);
          if (lufs !== 0x7fff && lufs !== 0) info.extra.push(['BWF Loudness (gespeichert)', (lufs / 100).toFixed(2) + ' LUFS']);
        }
        put('Coding History', B.str(dv, body + 602, size - 602));
      } else if (id === 'id3 ' || id === 'ID3 ') {
        const t = AA.id3.parseV2(dv, body);
        if (t) Object.assign(info.tags, t.tags);
      } else if (id === 'iXML') {
        info.extra.push(['iXML', L('{n} Bytes', { n: size })]);
      }
      if (size > 0xfffffff0 && id !== 'data') break;
      off = body + size + (size & 1);
    }
    if (!fmt) throw new Error(AA.t('WAV ohne fmt-Chunk'));
    if (dataOff < 0) throw new Error(AA.t('WAV ohne data-Chunk'));

    let tag = fmt.tag === 0xfffe ? fmt.sub : fmt.tag;
    const tagName = WAVE_TAGS[tag] || ('0x' + tag.toString(16).padStart(4, '0'));
    info.sampleRate = fmt.sampleRate;
    info.channels = fmt.channels;
    info.formatTag = (fmt.tag === 0xfffe ? 'WAVE_FORMAT_EXTENSIBLE / ' : '') + tagName + ' (0x' + tag.toString(16).padStart(4, '0') + ')';
    if (fmt.mask != null) info.channelLayout = maskToLayout(fmt.mask).join(' ') + ' (0x' + fmt.mask.toString(16) + ')';
    info.dataBytes = dataLen;
    info.dataOffset = dataOff;
    info.lossless = tag === 1 || tag === 3;

    let pcmFormat = null;
    if (tag === 1) pcmFormat = 'int';
    else if (tag === 3) pcmFormat = 'float';
    else if (tag === 6) pcmFormat = 'alaw';
    else if (tag === 7) pcmFormat = 'ulaw';

    if (pcmFormat) {
      const bytesPer = fmt.blockAlign / fmt.channels;
      info.bitDepth = fmt.validBits || fmt.bits;
      info.containerBits = fmt.bits;
      if (fmt.validBits && fmt.validBits !== fmt.bits) info.extra.push(['Gültige Bits / Container-Bits', fmt.validBits + ' / ' + fmt.bits]);
      info.codec = pcmCodecName(pcmFormat, info.bitDepth, le);
      info.totalSamples = Math.floor(dataLen / fmt.blockAlign);
      if (dataLen % fmt.blockAlign) info.warnings.push(L('data-Länge ist kein Vielfaches von blockAlign ({n} Restbytes)', { n: dataLen % fmt.blockAlign }));
      info.pcm = { offset: dataOff, frames: info.totalSamples, format: pcmFormat, bytesPerSample: bytesPer, bits: fmt.bits, blockAlign: fmt.blockAlign, littleEndian: le };
      info.bitrate = fmt.sampleRate * fmt.blockAlign * 8;
      info.bitrateMode = 'CBR';
      if (fmt.byteRate !== fmt.sampleRate * fmt.blockAlign) info.warnings.push(L('Header-ByteRate ({n}) passt nicht zu SampleRate × BlockAlign', { n: fmt.byteRate }));
    } else {
      info.codec = L('{c} in WAV', { c: tagName });
      info.bitrate = fmt.byteRate * 8;
      if (factSamples) info.totalSamples = factSamples;
      info.warnings.push(L('Komprimiertes Format im WAV-Container.'));
    }
    if (info.totalSamples != null) info.duration = info.totalSamples / info.sampleRate;
    else if (fmt.byteRate) info.duration = dataLen / fmt.byteRate;
    return info;
  }

  const AIFC_NAMES = { NONE: 'PCM', twos: 'PCM', sowt: 'PCM (little-endian)', fl32: 'Float 32', FL32: 'Float 32', fl64: 'Float 64', FL64: 'Float 64', alaw: 'A-law', ALAW: 'A-law', ulaw: 'µ-law', ULAW: 'µ-law', in24: 'PCM 24', in32: 'PCM 32', ima4: 'IMA4 ADPCM', MAC3: 'MACE 3:1', MAC6: 'MACE 6:1' };

  function parseAiff(dv, fileSize) {
    const form = B.fourcc(dv, 8);
    const info = { container: form === 'AIFC' ? 'AIFF-C' : 'AIFF', tags: {}, extra: [], warnings: [], chunks: [] };
    let off = 12, comm = null, ssnd = -1, ssndLen = 0;
    while (off + 8 <= dv.byteLength) {
      const id = B.fourcc(dv, off), size = dv.getUint32(off + 4), body = off + 8;
      info.chunks.push(id.trim() + ' (' + size + ')');
      if (id === 'COMM') {
        comm = { channels: dv.getUint16(body), frames: dv.getUint32(body + 2), bits: dv.getUint16(body + 6), rate: B.float80be(dv, body + 8), comp: 'NONE' };
        if (form === 'AIFC' && size >= 22) {
          comm.comp = B.fourcc(dv, body + 18);
          const nl = dv.getUint8(body + 22);
          comm.compName = B.str(dv, body + 23, nl);
        }
      } else if (id === 'SSND') {
        const o = dv.getUint32(body);
        ssnd = body + 8 + o; ssndLen = Math.min(size - 8 - o, fileSize - ssnd);
      } else if (id === 'NAME' || id === 'AUTH' || id === '(c) ' || id === 'ANNO') {
        const k = { NAME: 'Titel', AUTH: 'Interpret', '(c) ': 'Copyright', ANNO: 'Kommentar' }[id];
        info.tags[k] = B.clean(B.str(dv, body, size));
      } else if (id === 'ID3 ' || id === 'id3 ') {
        const t = AA.id3.parseV2(dv, body); if (t) Object.assign(info.tags, t.tags);
      }
      off = body + size + (size & 1);
    }
    if (!comm || ssnd < 0) throw new Error(AA.t('AIFF ohne COMM/SSND'));
    info.sampleRate = Math.round(comm.rate * 1000) / 1000;
    info.channels = comm.channels;
    info.totalSamples = comm.frames;
    info.duration = comm.frames / comm.rate;
    info.formatTag = comm.comp + (comm.compName ? ' "' + comm.compName + '"' : '');
    let fmt = null, bits = comm.bits, le = false;
    switch (comm.comp) {
      case 'NONE': case 'twos': fmt = 'int'; break;
      case 'sowt': fmt = 'int'; le = true; break;
      case 'in24': fmt = 'int'; bits = 24; break;
      case 'in32': fmt = 'int'; bits = 32; break;
      case 'fl32': case 'FL32': fmt = 'float'; bits = 32; break;
      case 'fl64': case 'FL64': fmt = 'float'; bits = 64; break;
      case 'alaw': case 'ALAW': fmt = 'alaw'; bits = 8; break;
      case 'ulaw': case 'ULAW': fmt = 'ulaw'; bits = 8; break;
    }
    if (fmt) {
      const bytesPer = Math.ceil(bits / 8);
      info.bitDepth = fmt === 'alaw' || fmt === 'ulaw' ? null : comm.bits;
      info.codec = fmt === 'int' ? 'PCM signed ' + comm.bits + '-bit ' + (le ? 'LE' : 'BE') : pcmCodecName(fmt, bits, le);
      info.lossless = fmt === 'int' || fmt === 'float';
      const blockAlign = bytesPer * comm.channels;
      const frames = Math.min(comm.frames, Math.floor(ssndLen / blockAlign));
      if (frames < comm.frames) info.warnings.push(L('SSND enthält weniger Frames als COMM angibt ({a} < {b})', { a: frames, b: comm.frames }));
      info.pcm = { offset: ssnd, frames, format: fmt, bytesPerSample: bytesPer, bits: bytesPer * 8, blockAlign, littleEndian: le, signed8: true };
      info.bitrate = Math.round(comm.rate * blockAlign * 8);
      info.bitrateMode = 'CBR';
    } else {
      info.codec = AIFC_NAMES[comm.comp] || comm.comp;
      info.warnings.push(L('Kompressionstyp {c} wird nicht selbst dekodiert.', { c: comm.comp }));
      info.bitrate = ssndLen * 8 / info.duration;
    }
    return info;
  }

  AA.parsers = AA.parsers || {};
  AA.parsers.wav = parseWav;
  AA.parsers.aiff = parseAiff;
})(globalThis.AA = globalThis.AA || {});
