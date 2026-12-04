/* Format detection and dispatch to the own container parsers. ffprobe results are merged in by AA.info. */
(function (AA) {
  'use strict';
  const B = AA.bytes;

  function detect(dv, name) {
    const s4 = B.str(dv, 0, 4), s8 = B.str(dv, 4, 4);
    const ext = (name || '').toLowerCase().split('.').pop();
    if ((s4 === 'RIFF' || s4 === 'RF64' || s4 === 'BW64' || s4 === 'RIFX') && B.str(dv, 8, 4) === 'WAVE') return 'wav';
    if (s4 === 'FORM' && (B.str(dv, 8, 4) === 'AIFF' || B.str(dv, 8, 4) === 'AIFC')) return 'aiff';
    if (s4 === 'fLaC') return 'flac';
    if (s4 === 'OggS') return 'ogg';
    if (s8 === 'ftyp' || s8 === 'moov' || s8 === 'mdat' || s8 === 'wide' || s8 === 'free' || s8 === 'skip') return 'mp4';
    if (dv.getUint32(0) === 0x1a45dfa3) return 'matroska';
    if (s4 === 'MAC ') return 'ape';
    if (s4 === 'wvpk') return 'wavpack';
    if (s4 === 'caff') return 'caf';
    if (B.str(dv, 0, 4) === '0&²u') return 'asf';
    if (s4 === 'DSD ') return 'dsf';
    if (s4 === 'FRM8') return 'dff';
    if (s4.startsWith('ID3')) {
      const id3 = AA.id3.parseV2(dv, 0);
      const o = id3 ? id3.size : 0;
      if (o + 4 <= dv.byteLength) {
        if (B.str(dv, o, 4) === 'fLaC') return 'flac';
        if (AA.mpeg.adtsHeader(dv, o)) return 'adts';
      }
      return 'mp3';
    }
    if (dv.byteLength > 2 && dv.getUint8(0) === 0xff) {
      if (AA.mpeg.adtsHeader(dv, 0)) return 'adts';
      if (AA.mpeg.header(dv, 0)) return 'mp3';
    }
    if (dv.getUint16(0) === 0x0b77) return 'ac3';
    if (ext === 'mp3' || ext === 'mp2') return 'mp3';
    if (ext === 'aac') return 'adts';
    return 'unknown';
  }

  /** Run the matching own parser. Never throws: on failure returns {error}. */
  function parse(dv, fileSize, name) {
    const kind = detect(dv, name);
    const p = AA.parsers[kind];
    if (!p) return { kind, unsupported: true };
    try { const info = p(dv, fileSize); info.kind = kind; return info; }
    catch (e) { return { kind, error: e.message || String(e) }; }
  }

  AA.formats = { detect, parse };
})(globalThis.AA = globalThis.AA || {});
