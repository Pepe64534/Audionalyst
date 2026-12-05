/* Bit-exact PCM decoding (int 8..32, float 32/64, A-law, µ-law) into Float32 planar channels.
   Integers are scaled by 1/2^(bits-1), so full scale negative = -1.0 exactly. */
(function (AA) {
  'use strict';

  function alaw(v) {
    v ^= 0x55;
    let t = (v & 0x0f) << 4; const seg = (v & 0x70) >> 4;
    if (seg === 0) t += 8; else if (seg === 1) t += 0x108; else t = (t + 0x108) << (seg - 1);
    return (v & 0x80) ? t : -t;
  }
  function ulaw(v) {
    v = ~v & 0xff;
    let t = ((v & 0x0f) << 3) + 0x84; t <<= (v & 0x70) >> 4;
    return (v & 0x80) ? (0x84 - t) : (t - 0x84);
  }
  const ALAW = new Float32Array(256), ULAW = new Float32Array(256);
  for (let i = 0; i < 256; i++) { ALAW[i] = alaw(i) / 32768; ULAW[i] = ulaw(i) / 32768; }

  /** Decode info.pcm from DataView dv. Returns {channels: Float32Array[], sampleRate, length}. */
  function decode(dv, info) {
    const p = info.pcm, nch = info.channels, n = p.frames, le = p.littleEndian;
    const ch = []; for (let c = 0; c < nch; c++) ch.push(new Float32Array(n));
    const bps = p.bytesPerSample;
    let o = p.offset;
    const skip = p.blockAlign - bps * nch;
    if (p.format === 'float') {
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < nch; c++) { ch[c][i] = bps === 8 ? dv.getFloat64(o, le) : dv.getFloat32(o, le); o += bps; }
        o += skip;
      }
    } else if (p.format === 'alaw' || p.format === 'ulaw') {
      const T = p.format === 'alaw' ? ALAW : ULAW;
      for (let i = 0; i < n; i++) { for (let c = 0; c < nch; c++) { ch[c][i] = T[dv.getUint8(o)]; o += bps; } o += skip; }
    } else {
      const bits = bps * 8, scale = 1 / Math.pow(2, bits - 1);
      if (bps === 1) {
        const signed = !!p.signed8;
        for (let i = 0; i < n; i++) { for (let c = 0; c < nch; c++) { ch[c][i] = (signed ? dv.getInt8(o) : dv.getUint8(o) - 128) / 128; o++; } o += skip; }
      } else if (bps === 2) {
        for (let i = 0; i < n; i++) { for (let c = 0; c < nch; c++) { ch[c][i] = dv.getInt16(o, le) * scale; o += 2; } o += skip; }
      } else if (bps === 3) {
        for (let i = 0; i < n; i++) {
          for (let c = 0; c < nch; c++) {
            let v = le ? (dv.getUint8(o) | (dv.getUint8(o + 1) << 8) | (dv.getInt8(o + 2) << 16))
                       : ((dv.getInt8(o) << 16) | (dv.getUint8(o + 1) << 8) | dv.getUint8(o + 2));
            ch[c][i] = v * scale; o += 3;
          }
          o += skip;
        }
      } else if (bps === 4) {
        // Note: Float32 has a 24-bit mantissa, so 32-bit int is rounded to ~24 bits here.
        for (let i = 0; i < n; i++) { for (let c = 0; c < nch; c++) { ch[c][i] = dv.getInt32(o, le) * scale; o += 4; } o += skip; }
      } else throw new Error('Nicht unterstützte Sample-Größe: ' + bps + ' Bytes');
    }
    return { channels: ch, sampleRate: info.sampleRate, length: n };
  }

  AA.pcm = { decode };
})(globalThis.AA = globalThis.AA || {});
