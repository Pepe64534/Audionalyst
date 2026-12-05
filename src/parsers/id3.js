/* ID3v2.2/2.3/2.4 and ID3v1 tag reader. */
(function (AA) {
  'use strict';
  const B = AA.bytes;

  const NAMES = {
    TIT2: 'Titel', TT2: 'Titel', TPE1: 'Interpret', TP1: 'Interpret', TALB: 'Album', TAL: 'Album',
    TPE2: 'Albuminterpret', TP2: 'Albuminterpret', TRCK: 'Track', TRK: 'Track', TPOS: 'Disc', TPA: 'Disc',
    TYER: 'Jahr', TYE: 'Jahr', TDRC: 'Datum', TCON: 'Genre', TCO: 'Genre', TCOM: 'Komponist', TCM: 'Komponist',
    TSSE: 'Encoder-Einstellungen', TSS: 'Encoder-Einstellungen', TENC: 'Kodiert von', TEN: 'Kodiert von',
    TBPM: 'BPM', TBP: 'BPM', TKEY: 'Tonart', TSRC: 'ISRC', TCOP: 'Copyright', TPUB: 'Label', TLEN: 'Länge (ms)',
    COMM: 'Kommentar', COM: 'Kommentar', USLT: 'Liedtext', APIC: 'Cover', PIC: 'Cover', TXXX: 'TXXX', WXXX: 'URL',
    TDEN: 'Kodierzeit', TDTG: 'Taggingzeit', TLAN: 'Sprache', TMED: 'Medium', TOPE: 'Originalinterpret', PRIV: 'PRIV',
  };

  function decodeText(dv, off, len, enc) {
    if (len <= 0) return '';
    switch (enc) {
      case 1: { // UTF-16 with BOM
        const b0 = dv.getUint8(off), b1 = dv.getUint8(off + 1);
        if (b0 === 0xff && b1 === 0xfe) return B.str(dv, off + 2, len - 2, 'utf16le');
        if (b0 === 0xfe && b1 === 0xff) return B.str(dv, off + 2, len - 2, 'utf16be');
        return B.str(dv, off, len, 'utf16le');
      }
      case 2: return B.str(dv, off, len, 'utf16be');
      case 3: return B.str(dv, off, len, 'utf8');
      default: return B.str(dv, off, len, 'latin1');
    }
  }

  /** Find the end of a NUL-terminated string in encoding enc. */
  function termEnd(dv, off, end, enc) {
    const wide = enc === 1 || enc === 2;
    for (let i = off; i < end; i += wide ? 2 : 1) {
      if (wide) { if (i + 1 < end && dv.getUint16(i) === 0) return { end: i, next: i + 2 }; }
      else if (dv.getUint8(i) === 0) return { end: i, next: i + 1 };
    }
    return { end, next: end };
  }

  function unsync(u8) {
    const out = [];
    for (let i = 0; i < u8.length; i++) { out.push(u8[i]); if (u8[i] === 0xff && u8[i + 1] === 0x00) i++; }
    return new Uint8Array(out);
  }

  function syncsafe(dv, off) {
    return ((dv.getUint8(off) & 0x7f) << 21) | ((dv.getUint8(off + 1) & 0x7f) << 14) | ((dv.getUint8(off + 2) & 0x7f) << 7) | (dv.getUint8(off + 3) & 0x7f);
  }

  /** Parse ID3v2 at off. Returns {version, size (incl. header), tags, raw:[{id,value}]} or null. */
  function parseV2(dv, off = 0) {
    if (off + 10 > dv.byteLength || B.str(dv, off, 3) !== 'ID3') return null;
    const major = dv.getUint8(off + 3), rev = dv.getUint8(off + 4), flags = dv.getUint8(off + 5);
    const size = syncsafe(dv, off + 6);
    const total = 10 + size + (flags & 0x10 ? 10 : 0);
    let body = new Uint8Array(dv.buffer, dv.byteOffset + off + 10, Math.min(size, dv.byteLength - off - 10));
    if ((flags & 0x80) && major < 4) body = unsync(body);
    const bdv = new DataView(body.buffer, body.byteOffset, body.byteLength);
    let p = 0;
    if (flags & 0x40) { // extended header
      p = major === 4 ? syncsafe(bdv, 0) : bdv.getUint32(0) + 4;
    }
    const tags = {}, raw = [];
    const idLen = major === 2 ? 3 : 4, hdrLen = major === 2 ? 6 : 10;
    while (p + hdrLen <= body.length) {
      const id = B.str(bdv, p, idLen);
      if (!/^[A-Z0-9]+$/.test(id)) break;
      let fsize = major === 2 ? B.u24be(bdv, p + 3) : major === 4 ? syncsafe(bdv, p + 4) : bdv.getUint32(p + 4);
      const fflags = major === 2 ? 0 : bdv.getUint16(p + 8);
      let fo = p + hdrLen, fend = Math.min(fo + fsize, body.length);
      let fdv = bdv;
      if (major === 4 && (fflags & 0x0002)) { // per-frame unsync
        const u = unsync(body.subarray(fo, fend));
        fdv = new DataView(u.buffer); fo = 0; fend = u.length;
      }
      if (major === 4 && (fflags & 0x0001)) fo += 4; // data length indicator
      let value = '';
      try {
        if (id[0] === 'T' && id !== 'TXXX' && id !== 'TXX') {
          const enc = fdv.getUint8(fo);
          value = B.clean(decodeText(fdv, fo + 1, fend - fo - 1, enc));
        } else if (id === 'TXXX' || id === 'TXX') {
          const enc = fdv.getUint8(fo);
          const d = termEnd(fdv, fo + 1, fend, enc);
          const desc = decodeText(fdv, fo + 1, d.end - fo - 1, enc);
          value = desc + ': ' + B.clean(decodeText(fdv, d.next, fend - d.next, enc));
        } else if (id === 'COMM' || id === 'COM' || id === 'USLT' || id === 'ULT') {
          const enc = fdv.getUint8(fo);
          const d = termEnd(fdv, fo + 4, fend, enc);
          const desc = B.clean(decodeText(fdv, fo + 4, d.end - fo - 4, enc));
          value = (desc ? desc + ': ' : '') + B.clean(decodeText(fdv, d.next, fend - d.next, enc));
        } else if (id === 'APIC' || id === 'PIC') {
          value = '[Bild, ' + (fend - fo) + ' Bytes]';
        } else if (id === 'PRIV') {
          const d = termEnd(fdv, fo, fend, 0);
          value = B.str(fdv, fo, d.end - fo) + ' (' + (fend - d.next) + ' Bytes)';
        } else if (id[0] === 'W') {
          value = B.clean(B.str(fdv, fo, fend - fo));
        } else {
          value = '[' + (fend - fo) + ' Bytes]';
        }
      } catch (e) { value = '[defekt]'; }
      raw.push({ id, value });
      const name = NAMES[id] || id;
      tags[name] = tags[name] ? tags[name] + ' / ' + value : value;
      p += hdrLen + fsize;
    }
    return { version: '2.' + major + '.' + rev, size: total, tags, raw };
  }

  const GENRES = ['Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise', 'AlternRock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave', 'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta', 'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave', 'Psychadelic', 'Rave', 'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock'];

  /** ID3v1 at end of file. */
  function parseV1(dv) {
    const off = dv.byteLength - 128;
    if (off < 0 || B.str(dv, off, 3) !== 'TAG') return null;
    const t = {};
    const put = (k, v) => { v = B.clean(v); if (v) t[k] = v; };
    put('Titel', B.str(dv, off + 3, 30)); put('Interpret', B.str(dv, off + 33, 30));
    put('Album', B.str(dv, off + 63, 30)); put('Jahr', B.str(dv, off + 93, 4));
    if (dv.getUint8(off + 125) === 0 && dv.getUint8(off + 126) !== 0) {
      put('Kommentar', B.str(dv, off + 97, 28)); t['Track'] = String(dv.getUint8(off + 126));
    } else put('Kommentar', B.str(dv, off + 97, 30));
    const g = dv.getUint8(off + 127);
    if (g < GENRES.length) t['Genre'] = GENRES[g];
    return { version: dv.getUint8(off + 125) === 0 ? '1.1' : '1.0', size: 128, tags: t };
  }

  /** APEv2 footer before ID3v1 (common on MP3/APE). Returns {size} or null. */
  function apeFooter(dv, endOff) {
    const off = endOff - 32;
    if (off < 0 || B.str(dv, off, 8) !== 'APETAGEX') return null;
    const size = dv.getUint32(off + 12, true), flags = dv.getUint32(off + 20, true);
    const total = size + ((flags & 0x80000000) ? 32 : 0);
    const tags = {};
    try {
      let p = endOff - size; const n = dv.getUint32(off + 16, true);
      for (let i = 0; i < n; i++) {
        const vlen = dv.getUint32(p, true); p += 8;
        let k = p; while (dv.getUint8(k) !== 0) k++;
        const key = B.str(dv, p, k - p); p = k + 1;
        tags[key] = B.str(dv, p, vlen, 'utf8'); p += vlen;
      }
    } catch (e) { }
    return { size: total, tags };
  }

  AA.id3 = { parseV2, parseV1, apeFooter, syncsafe };
})(globalThis.AA = globalThis.AA || {});
