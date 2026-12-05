const fs = require('fs');
global.AA = {};
for (const f of ['shared/lang-en.js','shared/i18n.js','core/bytes.js','parsers/id3.js','parsers/riff.js','parsers/mpeg.js','parsers/xiph.js','parsers/mp4.js','parsers/index.js']) require('../src/' + f);
for (const file of process.argv.slice(2)) {
  const b = fs.readFileSync(file); const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const i = AA.formats.parse(dv, b.length, file);
  const short = { kind: i.kind, container: i.container, codec: i.codec, sr: i.sampleRate, ch: i.channels, bits: i.bitDepth, br: i.bitrate && Math.round(i.bitrate), mode: i.bitrateMode, dur: i.duration, samples: i.totalSamples, enc: i.encoder, err: i.error, warn: i.warnings, md5: i.md5, delay: i.encoderDelay, pad: i.encoderPadding };
  console.log('\n==', file, JSON.stringify(short));
  if (i.video && i.video.length) console.log('  video', JSON.stringify(i.video));
  if (i.extra) console.log('  extra', JSON.stringify(i.extra).slice(0, 600));
  if (i.tags && Object.keys(i.tags).length) console.log('  tags', JSON.stringify(i.tags).slice(0, 300));
}
