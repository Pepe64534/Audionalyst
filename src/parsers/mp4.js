/* ISO-BMFF parser: MP4, M4A, M4B, MOV, 3GP. Audio + video track specs, iTunes tags, gapless info. */
(function (AA) {
  'use strict';
  const B = AA.bytes, L = (s, v) => AA.L(s, v);

  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'edts', 'dinf', 'ilst', 'mvex', 'moof', 'traf', 'tref', 'sinf', 'schi']);

  function boxes(dv, start, end, cb, depth = 0, parent = '') {
    let off = start;
    while (off + 8 <= end) {
      let size = dv.getUint32(off), type = B.fourcc(dv, off + 4), hdr = 8;
      if (size === 1) { size = B.u64be(dv, off + 8); hdr = 16; }
      else if (size === 0) size = end - off;
      if (size < hdr) break;
      const bEnd = Math.min(off + size, end);
      const r = cb(type, off + hdr, bEnd, depth, parent);
      if (r !== false) {
        if (type === 'meta') boxes(dv, off + hdr + (looksFullBox(dv, off + hdr) ? 4 : 0), bEnd, cb, depth + 1, type);
        else if (CONTAINERS.has(type)) boxes(dv, off + hdr, bEnd, cb, depth + 1, type);
      }
      off += size;
    }
  }
  // QuickTime 'meta' is not a full box, ISO 'meta' is.
  function looksFullBox(dv, off) { return dv.getUint32(off) === 0; }

  function descLen(dv, p) {
    let len = 0, i = 0, b;
    do { b = dv.getUint8(p + i); len = (len << 7) | (b & 0x7f); i++; } while ((b & 0x80) && i < 4);
    return { len, n: i };
  }

  /** AudioSpecificConfig */
  function asc(u8) {
    const br = new B.BitReader(u8);
    const aot = () => { let a = br.read(5); if (a === 31) a = 32 + br.read(6); return a; };
    const rate = () => { const i = br.read(4); return i === 15 ? br.read(24) : AA.aacSampleRates[i]; };
    const r = { aot: aot(), sampleRate: 0, channelConfig: 0 };
    r.sampleRate = rate(); r.channelConfig = br.read(4);
    if (r.aot === 5 || r.aot === 29) { r.sbr = true; r.ps = r.aot === 29; r.extRate = rate(); r.coreAot = aot(); }
    return r;
  }

  function parseEsds(dv, s, e) {
    const out = {};
    let p = s + 4; // fullbox
    while (p < e) {
      const tag = dv.getUint8(p); const L = descLen(dv, p + 1); const body = p + 1 + L.n;
      if (tag === 3) { const flags = dv.getUint8(body + 2); let q = body + 3; if (flags & 0x80) q += 2; if (flags & 0x40) q += 1 + dv.getUint8(q); if (flags & 0x20) q += 2; p = q; continue; }
      if (tag === 4) {
        out.oti = dv.getUint8(body); out.maxBitrate = dv.getUint32(body + 5); out.avgBitrate = dv.getUint32(body + 9);
        p = body + 13; continue;
      }
      if (tag === 5) { out.asc = asc(new Uint8Array(dv.buffer, dv.byteOffset + body, L.len)); out.ascBytes = new Uint8Array(dv.buffer.slice(dv.byteOffset + body, dv.byteOffset + body + L.len)); }
      p = body + L.len;
    }
    return out;
  }

  const AUDIO_4CC = {
    mp4a: 'AAC', alac: 'ALAC (Apple Lossless)', 'ac-3': 'Dolby Digital (AC-3)', 'ec-3': 'Dolby Digital Plus (E-AC-3)', 'ac-4': 'Dolby AC-4',
    Opus: 'Opus', fLaC: 'FLAC', '.mp3': 'MP3', lpcm: 'LPCM', sowt: 'PCM LE', twos: 'PCM BE', ipcm: 'PCM (ISO)', fpcm: 'PCM Float (ISO)',
    in24: 'PCM 24-bit', in32: 'PCM 32-bit', fl32: 'PCM Float 32', fl64: 'PCM Float 64', samr: 'AMR-NB', sawb: 'AMR-WB', dtsc: 'DTS', dtsh: 'DTS-HD', dtsl: 'DTS-HD MA', mha1: 'MPEG-H 3D Audio', ulaw: 'µ-law', alaw: 'A-law', raw: 'PCM unsigned 8-bit',
  };
  const VIDEO_4CC = { avc1: 'H.264 / AVC', avc3: 'H.264 / AVC', hvc1: 'H.265 / HEVC', hev1: 'H.265 / HEVC', av01: 'AV1', vp09: 'VP9', vp08: 'VP8', mp4v: 'MPEG-4 Visual', apcn: 'ProRes 422', apch: 'ProRes 422 HQ', apcs: 'ProRes 422 LT', apco: 'ProRes 422 Proxy', ap4h: 'ProRes 4444', ap4x: 'ProRes 4444 XQ', jpeg: 'Motion JPEG', mjpa: 'Motion JPEG', dvh1: 'Dolby Vision (HEVC)', dvhe: 'Dolby Vision (HEVC)', s263: 'H.263' };
  const AVC_PROFILES = { 66: 'Baseline', 77: 'Main', 88: 'Extended', 100: 'High', 110: 'High 10', 122: 'High 4:2:2', 244: 'High 4:4:4' };
  const HEVC_PROFILES = { 1: 'Main', 2: 'Main 10', 3: 'Main Still', 4: 'RExt' };
  const PRIMARIES = { 1: 'BT.709', 5: 'BT.601 PAL', 6: 'BT.601 NTSC', 9: 'BT.2020', 12: 'Display P3' };
  const TRANSFER = { 1: 'BT.709', 13: 'sRGB', 14: 'BT.2020 10-bit', 16: 'PQ (HDR10)', 18: 'HLG' };
  const ILST = { '©nam': 'Titel', '©ART': 'Interpret', aART: 'Albuminterpret', '©alb': 'Album', '©day': 'Datum', '©gen': 'Genre', gnre: 'Genre', '©wrt': 'Komponist', '©too': 'Encoder', '©cmt': 'Kommentar', '©lyr': 'Liedtext', trkn: 'Track', disk: 'Disc', tmpo: 'BPM', cprt: 'Copyright', '©enc': 'Kodiert von', covr: 'Cover', desc: 'Beschreibung', '©grp': 'Gruppierung', sonm: 'Sortiertitel', soar: 'Sortierinterpret' };

  function parseMp4(dv, fileSize) {
    const info = { container: 'MP4', tags: {}, extra: [], warnings: [], tracks: [], video: [] };
    let movie = {}, cur = null, mdat = 0, fragmented = false, freeForm = {};
    let ftyp = null;

    boxes(dv, 0, dv.byteLength, (type, s, e, depth, parent) => {
      switch (type) {
        case 'ftyp': {
          ftyp = { major: B.fourcc(dv, s), compat: [] };
          for (let p = s + 8; p + 4 <= e; p += 4) ftyp.compat.push(B.fourcc(dv, p));
          return;
        }
        case 'mdat': mdat += e - s; return false;
        case 'moof': fragmented = true; return false;
        case 'mvhd': {
          const v = dv.getUint8(s);
          movie.timescale = v ? dv.getUint32(s + 20) : dv.getUint32(s + 12);
          movie.duration = v ? B.u64be(dv, s + 24) : dv.getUint32(s + 16);
          return;
        }
        case 'trak': cur = { kind: null, sampleCount: 0, sampleBytes: 0, sttsTotal: 0, sttsDeltas: new Set(), edits: [] }; info.tracks.push(cur); return;
        case 'tkhd': {
          const v = dv.getUint8(s);
          cur.id = v ? dv.getUint32(s + 20) : dv.getUint32(s + 12);
          const o = v ? s + 88 : s + 76;
          cur.tkW = dv.getUint32(o) / 65536; cur.tkH = dv.getUint32(o + 4) / 65536;
          cur.enabled = !!(dv.getUint8(s + 3) & 1);
          return;
        }
        case 'mdhd': {
          const v = dv.getUint8(s);
          cur.timescale = v ? dv.getUint32(s + 20) : dv.getUint32(s + 12);
          cur.duration = v ? B.u64be(dv, s + 24) : dv.getUint32(s + 16);
          const l = dv.getUint16(v ? s + 32 : s + 20);
          cur.lang = String.fromCharCode(((l >> 10) & 31) + 0x60, ((l >> 5) & 31) + 0x60, (l & 31) + 0x60);
          return;
        }
        case 'hdlr': {
          if (!cur || parent !== 'mdia') return;
          const h = B.fourcc(dv, s + 8);
          cur.kind = h === 'soun' ? 'audio' : h === 'vide' ? 'video' : h === 'text' || h === 'sbtl' || h === 'subt' ? 'text' : h;
          return;
        }
        case 'elst': {
          const v = dv.getUint8(s), n = dv.getUint32(s + 4); let p = s + 8;
          for (let i = 0; i < n && i < 16; i++) {
            const dur = v ? B.u64be(dv, p) : dv.getUint32(p);
            const mt = v ? B.u64be(dv, p + 8) : dv.getInt32(p + 4);
            cur.edits.push({ dur, mediaTime: mt }); p += v ? 20 : 12;
          }
          return;
        }
        case 'stsd': {
          const ent = s + 8; // first entry
          const esize = dv.getUint32(ent), fmt = B.fourcc(dv, ent + 4), eEnd = ent + esize, b = ent + 8;
          cur.fourcc = fmt;
          if (cur.kind === 'audio') {
            const ver = dv.getUint16(b + 8);
            cur.channels = dv.getUint16(b + 16); cur.sampleSize = dv.getUint16(b + 18);
            cur.sampleRate = dv.getUint32(b + 24) / 65536;
            let child = b + 28;
            if (ver === 1) child += 16;
            if (ver === 2) { cur.sampleRate = dv.getFloat64(b + 32); cur.channels = dv.getUint32(b + 40); cur.sampleSize = dv.getUint32(b + 48); child = b + 64; }
            boxes(dv, child, eEnd, (t, cs, ce) => {
              if (t === 'wave') return true;
              if (t === 'esds') cur.esds = parseEsds(dv, cs, ce);
              else if (t === 'alac') { const o = cs + 4; cur.alac = { frameLen: dv.getUint32(o), bits: dv.getUint8(o + 5), channels: dv.getUint8(o + 9), avgBitrate: dv.getUint32(o + 16), rate: dv.getUint32(o + 20) }; }
              else if (t === 'dOps') { cur.opus = { channels: dv.getUint8(cs + 1), preSkip: dv.getUint16(cs + 2), inRate: dv.getUint32(cs + 4), gain: dv.getInt16(cs + 8) / 256 }; }
              else if (t === 'dfLa') { const si = cs + 4 + 4; const br = new B.BitReader(new Uint8Array(dv.buffer, dv.byteOffset + si + 10, 8)); cur.flac = { rate: br.read(20), channels: br.read(3) + 1, bits: br.read(5) + 1 }; }
              else if (t === 'dac3') { const v3 = B.u24be(dv, cs); cur.ac3 = { acmod: (v3 >> 11) & 7, lfe: (v3 >> 10) & 1, bitrateCode: (v3 >> 5) & 31 }; }
              else if (t === 'btrt') cur.btrt = { max: dv.getUint32(cs + 4), avg: dv.getUint32(cs + 8) };
              return false;
            });
            if (fmt === 'mp4a' && !cur.esds) { // QuickTime: esds inside wave
              boxes(dv, child, eEnd, (t, cs, ce) => { if (t === 'esds') cur.esds = parseEsds(dv, cs, ce); return t === 'wave'; });
            }
          } else if (cur.kind === 'video') {
            cur.width = dv.getUint16(b + 24); cur.height = dv.getUint16(b + 26);
            const cn = dv.getUint8(b + 42); cur.compressor = B.clean(B.str(dv, b + 43, Math.min(cn, 31)));
            cur.depth = dv.getUint16(b + 74);
            boxes(dv, b + 78, eEnd, (t, cs, ce) => {
              if (t === 'avcC') cur.avc = { profile: dv.getUint8(cs + 1), compat: dv.getUint8(cs + 2), level: dv.getUint8(cs + 3) };
              else if (t === 'hvcC') { const pb = dv.getUint8(cs + 1); cur.hevc = { tier: (pb >> 5) & 1, profile: pb & 31, level: dv.getUint8(cs + 12), chroma: dv.getUint8(cs + 16) & 3, bitDepth: (dv.getUint8(cs + 17) & 7) + 8 }; }
              else if (t === 'av1C') { const b1 = dv.getUint8(cs + 1), b2 = dv.getUint8(cs + 2); cur.av1 = { profile: b1 >> 5, level: b1 & 31, tier: b2 >> 7, bitDepth: b2 & 0x40 ? (b2 & 0x20 ? 12 : 10) : 8, mono: !!(b2 & 0x10) }; }
              else if (t === 'vpcC') { cur.vp = { profile: dv.getUint8(cs + 4), level: dv.getUint8(cs + 5), bitDepth: dv.getUint8(cs + 6) >> 4 }; }
              else if (t === 'colr' && B.fourcc(dv, cs) === 'nclx') { cur.color = { prim: dv.getUint16(cs + 4), trans: dv.getUint16(cs + 6), matrix: dv.getUint16(cs + 8), full: !!(dv.getUint8(cs + 10) & 0x80) }; }
              else if (t === 'pasp') cur.pasp = [dv.getUint32(cs), dv.getUint32(cs + 4)];
              else if (t === 'btrt') cur.btrt = { max: dv.getUint32(cs + 4), avg: dv.getUint32(cs + 8) };
              return false;
            });
          }
          return false;
        }
        case 'stts': {
          const n = dv.getUint32(s + 4);
          for (let i = 0; i < n; i++) { const c = dv.getUint32(s + 8 + i * 8), d = dv.getUint32(s + 12 + i * 8); cur.sttsTotal += c * d; if (cur.sttsDeltas.size < 50) cur.sttsDeltas.add(d); }
          return;
        }
        case 'stsz': {
          const ss = dv.getUint32(s + 4), n = dv.getUint32(s + 8);
          cur.sampleCount = n;
          if (ss) cur.sampleBytes = ss * n;
          else { let t = 0; for (let i = 0; i < n; i++) t += dv.getUint32(s + 12 + i * 4); cur.sampleBytes = t; }
          cur.stsz = { off: s, size: ss, count: n };
          return;
        }
        case 'stco': case 'co64': cur.chunkOffsets = { off: s, type }; return;
        case 'stsc': cur.stsc = { off: s }; return;
        case 'ilst': return true;
        default:
          if (parent === 'ilst') {
            const key = type;
            let mean = '', name = '';
            boxes(dv, s, e, (t, cs, ce) => {
              if (t === 'mean') mean = B.str(dv, cs + 4, ce - cs - 4);
              else if (t === 'name') name = B.str(dv, cs + 4, ce - cs - 4);
              else if (t === 'data') {
                const dtype = dv.getUint32(cs) & 0xffffff, vo = cs + 8, vl = ce - vo;
                let val;
                if (key === 'trkn' || key === 'disk') val = dv.getUint16(vo + 2) + (dv.getUint16(vo + 4) ? '/' + dv.getUint16(vo + 4) : '');
                else if (key === 'covr') val = '[Bild, ' + vl + ' Bytes]';
                else if (key === 'gnre') val = String(dv.getUint16(vo));
                else if (dtype === 1) val = B.str(dv, vo, vl, 'utf8');
                else if (dtype === 21 || dtype === 0) val = vl === 1 ? dv.getInt8(vo) : vl === 2 ? dv.getInt16(vo) : vl === 4 ? dv.getInt32(vo) : B.str(dv, vo, vl, 'utf8');
                else val = '[' + vl + ' Bytes]';
                if (key === '----') freeForm[name] = String(val);
                else info.tags[ILST[key] || key] = String(val);
              }
              return false;
            });
            return false;
          }
      }
    });

    if (ftyp) {
      info.extra.push(['Brand', L('{m} (kompatibel: {c})', { m: ftyp.major, c: ftyp.compat.join(', ') })]);
      const m = ftyp.major.trim();
      info.container = m === 'qt' ? 'QuickTime (MOV)' : m === 'M4A' ? 'MP4 (M4A)' : m === 'M4B' ? L('MP4 (M4B Hörbuch)') : /^3g/.test(m) ? '3GP' : 'MP4';
    }
    if (fragmented) info.extra.push(['Fragmentiert', L('ja (moof)')]);
    for (const k in freeForm) info.tags[k] = freeForm[k];

    const audio = info.tracks.filter(t => t.kind === 'audio');
    const video = info.tracks.filter(t => t.kind === 'video');
    if (!audio.length) {
      if (video.length) info.warnings.push(L('Keine Tonspur in der Datei.'));
      else throw new Error(AA.t('Keine Audio- oder Videospur gefunden'));
    }
    if (audio.length > 1) info.extra.push(['Tonspuren', L('{n} (angezeigt wird die gewählte)', { n: audio.length })]);
    info.audioTracks = audio.map(describeAudio);

    const a = audio[0];
    if (a) Object.assign(info, info.audioTracks[0]);

    // gapless: iTunSMPB or edit list
    if (freeForm.iTunSMPB) {
      const f = freeForm.iTunSMPB.trim().split(/\s+/).map(x => parseInt(x, 16));
      if (f.length >= 4) {
        info.encoderDelay = f[1]; info.encoderPadding = f[2];
        info.extra.push(['iTunSMPB Delay / Padding', L('{a} / {b} Samples', { a: f[1], b: f[2] })]);
        if (f[3]) { info.totalSamples = f[3]; info.duration = f[3] / info.sampleRate; }
      }
    } else if (a && a.edits.length) {
      const ed = a.edits.find(x => x.mediaTime >= 0);
      if (ed && ed.mediaTime > 0) { info.encoderDelay = Math.round(ed.mediaTime * info.sampleRate / a.timescale); info.extra.push(['Edit-List Priming', L('{n} Samples', { n: info.encoderDelay })]); }
      if (ed && ed.dur && movie.timescale) {
        const pres = ed.dur / movie.timescale;
        info.totalSamples = Math.round(pres * info.sampleRate);
        info.duration = pres;
        if (info.totalSamplesRaw && info.totalSamplesRaw > info.totalSamples) info.encoderPadding = info.totalSamplesRaw - info.totalSamples - (info.encoderDelay || 0);
      }
    }

    info.video = video.map(describeVideo);
    if (movie.timescale) info.containerDuration = movie.duration / movie.timescale;
    info.overallBitrate = info.containerDuration ? fileSize * 8 / info.containerDuration : null;
    if (!a && info.containerDuration) info.duration = info.containerDuration;
    return info;
  }

  function describeAudio(t) {
    const r = { extra: [] };
    r.sampleRate = t.sampleRate; r.channels = t.channels;
    r.trackDurationSec = t.duration / t.timescale;
    r.duration = r.trackDurationSec;
    r.language = t.lang && t.lang !== 'und' ? t.lang : undefined;
    r.fourcc = t.fourcc;
    r.codec = AUDIO_4CC[t.fourcc] || t.fourcc;
    r.lossless = ['alac', 'fLaC', 'lpcm', 'sowt', 'twos', 'ipcm', 'fpcm', 'in24', 'in32', 'fl32', 'fl64'].includes(t.fourcc);
    r.codecShort = r.codec;
    if (t.esds) {
      const e = t.esds;
      if (e.oti === 0x69 || e.oti === 0x6b) { r.codec = 'MP3 (in MP4)'; r.codecShort = 'MP3'; }
      else if (e.oti === 0x40 && e.asc) {
        const name = AA.aacObjectTypes[e.asc.aot] || 'MPEG-4 Audio AOT ' + e.asc.aot;
        r.codec = name; r.codecShort = 'AAC'; r.profile = name;
        r.ascSampleRate = e.asc.sampleRate;
        if (e.asc.sbr) { r.sbr = true; r.sampleRate = e.asc.extRate || e.asc.sampleRate * 2; r.extra.push(['AAC Kern-Samplerate', L('{a} Hz (SBR → {b} Hz)', { a: e.asc.sampleRate, b: r.sampleRate })]); }
        else if (e.asc.sampleRate) r.sampleRate = e.asc.sampleRate;
        if (e.asc.channelConfig) r.channels = e.asc.channelConfig === 7 ? 8 : e.asc.channelConfig;
        r.ascBytes = e.ascBytes;
      } else if (e.oti === 0x67 || e.oti === 0x66 || e.oti === 0x68) { r.codec = 'MPEG-2 AAC'; r.codecShort = 'AAC'; }
      if (e.avgBitrate) r.bitrateNominal = e.avgBitrate;
      if (e.maxBitrate) r.extra.push(['Bitrate max. (esds)', Math.round(e.maxBitrate / 1000) + ' kbit/s']);
    }
    if (t.alac) { r.bitDepth = t.alac.bits; r.sampleRate = t.alac.rate || r.sampleRate; r.channels = t.alac.channels || r.channels; }
    if (t.flac) { r.bitDepth = t.flac.bits; r.sampleRate = t.flac.rate; }
    if (t.opus) { r.sampleRate = 48000; r.encoderDelay = t.opus.preSkip; r.originalSampleRate = t.opus.inRate; r.extra.push(['Opus Pre-Skip', L('{n} Samples', { n: t.opus.preSkip })]); }
    if (r.lossless && !r.bitDepth && t.sampleSize) r.bitDepth = t.sampleSize;
    if (t.ac3) { const lay = ['1+1', '1/0', '2/0', '3/0', '2/1', '3/1', '2/2', '3/2'][t.ac3.acmod]; r.channelLayout = lay + (t.ac3.lfe ? ' + LFE' : ''); }
    // exact sample count from stts (in media timescale == sample rate for audio usually)
    if (t.sttsTotal && t.timescale) {
      r.totalSamplesRaw = Math.round(t.sttsTotal * (r.sampleRate / t.timescale));
      r.totalSamples = r.totalSamplesRaw;
      r.duration = t.sttsTotal / t.timescale;
    }
    r.packets = t.sampleCount;
    if (t.sampleBytes && r.duration) { r.bitrate = t.sampleBytes * 8 / r.duration; r.streamBytes = t.sampleBytes; }
    if (t.sttsDeltas.size === 1) r.extra.push(['Frames', L('{n} × {s} Samples', { n: t.sampleCount, s: [...t.sttsDeltas][0] })]);
    else r.extra.push(['Frames', L('{n}', { n: t.sampleCount })]);
    if (t.btrt && t.btrt.avg && !r.bitrateNominal) r.bitrateNominal = t.btrt.avg;
    r.bitrateMode = r.lossless ? 'VBR' : (t.esds && t.esds.maxBitrate && t.esds.avgBitrate && t.esds.maxBitrate === t.esds.avgBitrate ? 'CBR' : 'VBR');
    r.trackId = t.id;
    r.edits = t.edits;
    r.mp4 = t; // tables for demuxing
    return r;
  }

  function describeVideo(t) {
    const v = { codec: VIDEO_4CC[t.fourcc] || t.fourcc, fourcc: t.fourcc, width: t.width, height: t.height };
    v.duration = t.duration / t.timescale;
    if (t.sampleCount && v.duration) v.fps = t.sampleCount / v.duration;
    v.vfr = t.sttsDeltas.size > 1;
    if (t.sttsDeltas.size === 1 && t.timescale) v.fps = t.timescale / [...t.sttsDeltas][0];
    v.frames = t.sampleCount;
    if (t.sampleBytes && v.duration) v.bitrate = t.sampleBytes * 8 / v.duration;
    if (t.avc) { v.profile = (AVC_PROFILES[t.avc.profile] || t.avc.profile) + ' @ L' + (t.avc.level / 10).toFixed(1); }
    if (t.hevc) { v.profile = (HEVC_PROFILES[t.hevc.profile] || t.hevc.profile) + (t.hevc.tier ? ' High' : ' Main') + ' Tier @ L' + (t.hevc.level / 30).toFixed(1); v.bitDepth = t.hevc.bitDepth; v.chroma = ['4:0:0', '4:2:0', '4:2:2', '4:4:4'][t.hevc.chroma]; }
    if (t.av1) { v.profile = ['Main', 'High', 'Professional'][t.av1.profile] + ' @ Level ' + t.av1.level; v.bitDepth = t.av1.bitDepth; }
    if (t.vp) { v.profile = 'Profil ' + t.vp.profile; v.bitDepth = t.vp.bitDepth; }
    if (t.color) v.color = (PRIMARIES[t.color.prim] || 'Prim. ' + t.color.prim) + ', Transfer ' + (TRANSFER[t.color.trans] || t.color.trans) + (t.color.full ? ', Full Range' : ', Limited Range');
    if (t.pasp && t.pasp[0] !== t.pasp[1]) v.par = t.pasp[0] + ':' + t.pasp[1];
    if (t.tkW && (Math.round(t.tkW) !== t.width || Math.round(t.tkH) !== t.height)) v.displaySize = Math.round(t.tkW) + '×' + Math.round(t.tkH);
    if (t.compressor) v.encoderName = t.compressor;
    v.language = t.lang;
    return v;
  }

  AA.parsers = AA.parsers || {};
  AA.parsers.mp4 = parseMp4;
  AA.mp4 = { boxes, asc };
})(globalThis.AA = globalThis.AA || {});
