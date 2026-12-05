/* Byte helpers shared by all container parsers. Plain script, attaches to globalThis.AA. */
(function (AA) {
  'use strict';

  const latin1 = new TextDecoder('latin1');
  const utf8 = new TextDecoder('utf-8');
  const utf16le = new TextDecoder('utf-16le');
  const utf16be = new TextDecoder('utf-16be');

  function view(buf) {
    return buf instanceof DataView ? buf : new DataView(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength);
  }

  function str(dv, off, len, enc) {
    if (off < 0 || off + len > dv.byteLength) len = Math.max(0, dv.byteLength - off);
    const u8 = new Uint8Array(dv.buffer, dv.byteOffset + off, len);
    const d = enc === 'utf8' ? utf8 : enc === 'utf16le' ? utf16le : enc === 'utf16be' ? utf16be : latin1;
    return d.decode(u8);
  }

  function fourcc(dv, off) { return str(dv, off, 4); }

  /** Strip trailing NULs and whitespace. */
  function clean(s) { return (s || '').replace(/\u0000+$/g, '').replace(/\u0000/g, ' ').trim(); }

  function u24be(dv, off) { return (dv.getUint8(off) << 16) | (dv.getUint8(off + 1) << 8) | dv.getUint8(off + 2); }
  function u64be(dv, off) { return dv.getUint32(off) * 4294967296 + dv.getUint32(off + 4); }
  function u64le(dv, off) { return dv.getUint32(off + 4, true) * 4294967296 + dv.getUint32(off, true); }

  /** IEEE 754 80-bit extended (AIFF sample rate). */
  function float80be(dv, off) {
    const expon = dv.getUint16(off) & 0x7fff;
    const sign = dv.getUint8(off) & 0x80 ? -1 : 1;
    const hi = dv.getUint32(off + 2), lo = dv.getUint32(off + 6);
    if (expon === 0 && hi === 0 && lo === 0) return 0;
    return sign * (hi * Math.pow(2, expon - 16383 - 31) + lo * Math.pow(2, expon - 16383 - 63));
  }

  /** MSB-first bit reader over a Uint8Array. */
  class BitReader {
    constructor(u8, byteOff = 0) { this.u8 = u8; this.pos = byteOff * 8; }
    read(n) {
      let v = 0;
      for (let i = 0; i < n; i++) {
        const byte = this.u8[this.pos >> 3];
        v = v * 2 + ((byte >> (7 - (this.pos & 7))) & 1);
        this.pos++;
      }
      return v;
    }
    skip(n) { this.pos += n; }
    get bytePos() { return this.pos >> 3; }
  }

  /** Vorbis comment block (Vorbis, Opus, FLAC). Returns {vendor, tags:{KEY:[values]}} */
  function vorbisComment(dv, off, end) {
    const out = { vendor: '', tags: {} };
    try {
      const vlen = dv.getUint32(off, true); off += 4;
      out.vendor = str(dv, off, vlen, 'utf8'); off += vlen;
      const n = dv.getUint32(off, true); off += 4;
      for (let i = 0; i < n && off + 4 <= end; i++) {
        const len = dv.getUint32(off, true); off += 4;
        const s = str(dv, off, len, 'utf8'); off += len;
        const eq = s.indexOf('=');
        if (eq < 0) continue;
        const k = s.slice(0, eq).toUpperCase(), v = s.slice(eq + 1);
        if (k === 'METADATA_BLOCK_PICTURE') { (out.tags[k] = out.tags[k] || []).push('[Bild, ' + v.length + ' Zeichen base64]'); continue; }
        (out.tags[k] = out.tags[k] || []).push(v);
      }
    } catch (e) { /* truncated */ }
    return out;
  }

  function flatTags(obj) {
    const t = {};
    for (const k in obj) t[k] = Array.isArray(obj[k]) ? obj[k].join(' / ') : obj[k];
    return t;
  }

  AA.bytes = { view, str, fourcc, clean, u24be, u64be, u64le, float80be, BitReader, vorbisComment, flatTags };
})(globalThis.AA = globalThis.AA || {});
