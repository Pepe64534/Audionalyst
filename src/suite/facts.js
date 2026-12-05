/* Harald's technical knowledge: extra facts for what he is dropped on, chosen by the actual value.
   Codecs (pros, cons, good for), bitrates (judged by codec, channels, resolution and frame rate), test signals,
   test patterns, and the measured values of the open file ("Your file has …, that means …").
   Texts are kept here in both languages as pairs [German, English]; L() picks the current language. */
(function (AA) {
  'use strict';
  const en = () => AA.i18n && AA.i18n.lang === 'en';
  const L = (de, e) => (en() ? e : de);
  const lines = (...a) => a.filter(Boolean).join('\n');
  const PC = (pro, con, use) => lines(pro && L('Vorteile: ', 'Pros: ') + pro, con && L('Nachteile: ', 'Cons: ') + con, use && L('Gut für: ', 'Good for: ') + use);
  const fmt = (v, d = 1) => (+v).toLocaleString(en() ? 'en-US' : 'de-DE', { maximumFractionDigits: d }).replace(/^-/, '−');
  // first number in a shown value ("−1,2 dBTP", "1.536 kbit/s", "1,536 kbit/s")
  function num(s) {
    s = String(s || '').replace(/[−–]/g, '-').replace(/ /g, ' ');
    const m = s.match(/-?\d[\d.,']*/); if (!m) return NaN;
    let x = m[0];
    if (en()) x = x.replace(/[,']/g, ''); else x = x.replace(/[.']/g, '').replace(',', '.');
    return parseFloat(x);
  }
  const nums = (arr) => arr.map(num).filter(v => !isNaN(v));

  /* ---------------- audio codecs ---------------- */
  function aKey(s) {
    s = String(s || '').toLowerCase();
    if (/truehd|mlp/.test(s)) return 'truehd';
    if (/e-?ac-?3|dolby digital plus|\beac3/.test(s)) return 'eac3';
    if (/\bac-?3\b|dolby digital/.test(s)) return 'ac3';
    if (/\bdts|\bdca\b/.test(s)) return 'dts';
    if (/flac/.test(s)) return 'flac';
    if (/alac|apple lossless/.test(s)) return 'alac';
    if (/opus/.test(s)) return 'opus';
    if (/vorbis/.test(s)) return 'vorbis';
    if (/\baac|mp4a|he-aac/.test(s)) return 'aac';
    if (/mp3|layer ?(iii|3)|libmp3lame/.test(s)) return 'mp3';
    if (/mp2|layer ?(ii|2)\b/.test(s)) return 'mp2';
    if (/pcm|wav|lpcm|uncompress|unkomprim/.test(s)) return 'pcm';
    if (/wma|wmav/.test(s)) return 'wma';
    return null;
  }
  const ACODEC = {
    pcm: () => PC(
      L('PCM ist unkomprimiert und exakt, hat kein Encoder-Delay, und jedes Gerät kann es abspielen. Damit ist es ideal für Messungen und Sync-Tests.', 'Uncompressed and exact, no encoder delay, every device plays it. Ideal for measurements and sync tests.'),
      L('Die Dateien sind groß: Stereo mit 48 kHz und 24 Bit braucht 2,3 Mbit/s. Über S/PDIF und HDMI-ARC gehen meist nur 2 Kanäle.', 'Large files: stereo at 48 kHz and 24 bit needs 2.3 Mbit/s. S/PDIF and HDMI ARC usually carry only 2 channels.'),
      L('Referenzdateien, Pegel- und Zeitmessungen, Studio und Schnitt.', 'Reference files, level and timing measurements, studio and editing.')),
    flac: () => PC(
      L('FLAC ist verlustfrei, also Bit für Bit wie das Original, aber nur etwa 50 bis 70 % so groß wie PCM. Tags und eine Prüfsumme sind eingebaut.', 'Lossless, bit for bit identical, but only about 50 to 70 % of the PCM size. With tags and a checksum.'),
      L('Viele AV-Receiver, Fernseher und Videoplayer spielen es in Videos nicht ab. Außerdem schwankt die Bitrate mit dem Inhalt.', 'Many AV receivers, TVs and video players will not play it inside videos. The bitrate varies with the content.'),
      L('Musik-Archiv, verlustfreie Testdateien für Musikplayer und Streamer.', 'Music archives, lossless test files for music players and streamers.')),
    alac: () => PC(
      L('ALAC ist verlustfrei wie FLAC und läuft auf allen Apple-Geräten.', 'Lossless like FLAC and at home on all Apple devices.'),
      L('Außerhalb der Apple-Welt wird es seltener unterstützt, und es ist etwas weniger effizient als FLAC.', 'Less supported outside Apple, slightly less efficient than FLAC.'),
      L('Verlustfreie Musik in iTunes und Apple Music.', 'Lossless music in iTunes and Apple Music.')),
    aac: () => PC(
      L('AAC ist sehr effizient: Stereo klingt ab etwa 128 kbit/s für die meisten Hörer wie das Original. Es ist der Standard in MP4, bei Streaming, YouTube und Apple und kann auch 5.1 und 7.1.', 'Very efficient: stereo sounds like the original to most listeners from about 128 kbit/s. Standard in MP4, streaming, YouTube and Apple. Also does 5.1 and 7.1.'),
      L('AAC ist verlustbehaftet. Der Encoder fügt am Anfang Stille ein (meist 1024 oder 2112 Samples), die nicht jeder Player entfernt. Viele Fernseher geben AAC-Mehrkanal nicht über S/PDIF weiter, sondern rechnen es um.', 'AAC is lossy. The encoder adds silence at the start (usually 1024 or 2112 samples) that not every player removes. Many TVs do not pass multichannel AAC over S/PDIF but convert it.'),
      L('Streaming, Handy, Web-Videos, MP4-Dateien.', 'Streaming, phones, web videos, MP4 files.')),
    mp3: () => PC(
      L('MP3 läuft wirklich überall, auch auf sehr alten Geräten.', 'Plays practically everywhere, even on very old devices.'),
      L('MP3 ist älter und weniger effizient als AAC und kann höchstens 2 Kanäle und 320 kbit/s. Oft werden Höhen ab etwa 16 bis 20 kHz abgeschnitten. Player behandeln Encoder-Delay und Padding unterschiedlich, deshalb taugt MP3 nicht für Zeitmessungen.', 'Older and less efficient than AAC, at most 2 channels and 320 kbit/s. Often cuts treble above about 16 to 20 kHz. Players handle encoder delay and padding differently, so it is poor for timing tests.'),
      L('Musik, wenn maximale Verträglichkeit wichtiger ist als Qualität.', 'Music when maximum compatibility matters more than quality.')),
    mp2: () => PC(
      L('MP2 ist sehr robust und einfach und war lange der Standard im Rundfunk (DVB, DAB).', 'Very robust and simple, long the broadcast standard (DVB, DAB).'),
      L('Es braucht viel Bitrate für gute Qualität und wird kaum noch neu verwendet.', 'Needs a lot of bitrate for good quality, rarely used for new work.'),
      L('Ältere Rundfunk- und DVD-Ton-Spuren.', 'Older broadcast and DVD audio tracks.')),
    ac3: () => PC(
      L('Jeder AV-Receiver und fast jeder Fernseher kann es. 5.1 passt durch S/PDIF und HDMI-ARC. Standard auf DVD, Blu-ray und im Fernsehen.', 'Every AV receiver and almost every TV supports it. 5.1 fits through S/PDIF and HDMI ARC. Standard on DVD, Blu-ray and TV.'),
      L('AC-3 kann höchstens 5.1 und 640 kbit/s, ist wenig effizient und verlustbehaftet. Dialnorm und Dynamikkompression in den Metadaten können den Pegel beim Abspielen verändern.', 'At most 5.1 and 640 kbit/s, not very efficient. Lossy. Dialnorm and dynamic range compression in the metadata can change the level at playback.'),
      L('Surround-Tests, die auf jedem Gerät laufen sollen, Prüfung von S/PDIF und ARC.', 'Surround tests that should run on every device, checking S/PDIF and ARC.')),
    eac3: () => PC(
      L('E-AC-3 ist effizienter als AC-3, kann bis 7.1 und trägt die Atmos-Erweiterung (JOC). Netflix, Disney+ und andere Streamingdienste nutzen es als Standard.', 'More efficient than AC-3, up to 7.1 and with the Atmos extension (JOC). Standard at Netflix, Disney+ and the like.'),
      L('Ältere Receiver und S/PDIF können es nicht, dann wird auf AC-3 umgerechnet. Außerdem ist es verlustbehaftet.', 'Older receivers and S/PDIF cannot handle it, then it is converted to AC-3. Lossy.'),
      L('Streaming-Ton, HDMI-ARC und eARC prüfen, Atmos im Streaming.', 'Streaming audio, checking HDMI ARC and eARC, Atmos in streaming.')),
    dts: () => PC(
      L('DTS arbeitet mit hoher Bitrate (bis 1536 kbit/s) und hat daher wenig hörbare Verluste. Fast alle AV-Receiver können es, und viele Blu-rays nutzen es.', 'High bitrate (up to 1536 kbit/s), so few audible losses. Supported by almost all AV receivers, on many Blu-rays.'),
      L('Die Dateien sind groß, und viele Fernseher und Streaming-Geräte spielen es nicht ab. Meist muss es als Bitstream an den Receiver gehen.', 'Large files, many TVs and streaming devices cannot play it. Usually has to be sent to the receiver as a bitstream.'),
      L('Heimkino-Tests mit Blu-ray-Playern und AV-Receivern.', 'Home cinema tests with Blu-ray players and AV receivers.')),
    truehd: () => PC(
      L('TrueHD ist verlustfrei, kann bis 7.1 und trägt Dolby Atmos auf Blu-ray.', 'Lossless, up to 7.1 and the carrier for Dolby Atmos on Blu-ray.'),
      L('Die Datenmenge ist sehr groß, und es geht nur als Bitstream über HDMI. Kaum ein Fernseher oder Streaming-Gerät kann es.', 'Very high data rate, only goes over HDMI as a bitstream. Hardly any TV or streaming device supports it.'),
      L('Blu-ray-Heimkino mit AV-Receiver.', 'Blu-ray home cinema with an AV receiver.')),
    opus: () => PC(
      L('Opus gilt als effizientester moderner Audio-Codec: Stereo ist ab etwa 96 kbit/s kaum vom Original zu unterscheiden. Die Latenz ist sehr gering, und es ist frei von Lizenzen.', 'The most efficient modern audio codec: stereo is hard to tell from the original from about 96 kbit/s. Very low latency, royalty free.'),
      L('Opus arbeitet intern immer mit 48 kHz. AV-Receiver und ältere Geräte kennen es oft nicht.', 'Always works at 48 kHz internally. AV receivers and older devices often do not know it.'),
      L('Web-Videos (WebM, YouTube), Sprache, Videokonferenzen.', 'Web videos (WebM, YouTube), speech, video calls.')),
    vorbis: () => PC(
      L('Vorbis ist frei von Lizenzen und bei mittleren Bitraten besser als MP3.', 'Royalty free and better than MP3 at medium bitrates.'),
      L('Es wurde von Opus abgelöst und wird von vielen Geräten nicht unterstützt.', 'Superseded by Opus, not supported on many devices.'),
      L('Ältere WebM- und Ogg-Dateien, Spiele.', 'Older WebM and Ogg files, games.')),
    wma: () => PC(
      L('WMA war früher auf jedem Windows-Rechner vorhanden.', 'Used to be everywhere on Windows PCs.'),
      L('Außerhalb von Windows wird es kaum unterstützt, und es ist veraltet.', 'Hardly supported outside Windows and outdated.'), '')
  };

  /* ---------------- video codecs ---------------- */
  function vKey(s) {
    s = String(s || '').toLowerCase();
    if (/hevc|h\.?265|hvc1|hev1/.test(s)) return 'hevc';
    if (/h\.?264|avc|x264/.test(s)) return 'h264';
    if (/av1|av01/.test(s)) return 'av1';
    if (/vp9/.test(s)) return 'vp9';
    if (/vp8/.test(s)) return 'vp8';
    if (/prores|apch|apcn|ap4h/.test(s)) return 'prores';
    if (/ffv1/.test(s)) return 'ffv1';
    if (/dnx/.test(s)) return 'dnxhd';
    if (/mpeg-?2|mpeg2video/.test(s)) return 'mpeg2';
    if (/mpeg-?4|xvid|divx/.test(s)) return 'mpeg4';
    if (/mjpeg|motion jpeg/.test(s)) return 'mjpeg';
    return null;
  }
  const VCODEC = {
    h264: () => PC(
      L('H.264 läuft wirklich überall, und jedes Gerät decodiert es in Hardware. Schon bei mittlerer Bitrate ist die Qualität gut.', 'Plays practically everywhere, every device decodes it in hardware. Good quality at medium bitrates.'),
      L('Es braucht für die gleiche Qualität etwa doppelt so viel Bitrate wie HEVC oder AV1. 10 Bit und HDR mit H.264 können viele Geräte nicht abspielen.', 'Needs about twice the bitrate of HEVC or AV1 for the same quality. Many devices cannot play 10 bit or HDR with it.'),
      L('Web, Blu-ray, Testvideos, die auf jedem Gerät laufen sollen.', 'Web, Blu-ray, test videos that should run on every device.')),
    hevc: () => PC(
      L('HEVC braucht bei gleicher Qualität etwa 40 bis 50 % weniger Bitrate als H.264 und ist der Standard für UHD, HDR10 und Dolby Vision.', 'About 40 to 50 % less bitrate than H.264 for the same quality. Standard for UHD, HDR10 and Dolby Vision.'),
      L('Es kostet Lizenzgebühren, und das Encodieren ist langsam. Browser spielen es nicht überall ab: Firefox zum Beispiel nur eingeschränkt und nur, wenn das Betriebssystem einen HEVC-Decoder mitbringt.', 'It costs licence fees and encoding is slow. Browsers do not play it everywhere: Firefox, for example, only in a limited way and only when the operating system provides an HEVC decoder.'),
      L('UHD- und HDR-Inhalte, UHD-Blu-ray, Streaming in 4K.', 'UHD and HDR content, UHD Blu-ray, 4K streaming.')),
    av1: () => PC(
      L('AV1 ist noch effizienter als HEVC, frei von Lizenzen und kann HDR und 10 Bit.', 'Even more efficient than HEVC and royalty free. Supports HDR and 10 bit.'),
      L('Nur neuere Geräte decodieren es in Hardware, ältere ruckeln dabei. Das Encodieren ist sehr langsam.', 'Only newer devices decode it in hardware, older ones stutter. Encoding is very slow.'),
      L('Streaming (YouTube, Netflix), Web-Videos.', 'Streaming (YouTube, Netflix), web videos.')),
    vp9: () => PC(
      L('VP9 ist frei von Lizenzen und etwa so effizient wie HEVC. YouTube nutzt es viel.', 'Royalty free, about as efficient as HEVC. YouTube uses it a lot.'),
      L('Ältere Apple-Geräte und viele Fernseher unterstützen es schlecht, und das Encodieren ist langsam.', 'Older Apple devices and many TVs support it poorly, encoding is slow.'),
      L('Web-Videos in WebM.', 'Web videos in WebM.')),
    vp8: () => PC(L('VP8 ist frei von Lizenzen.', 'VP8 is royalty free.'), L('Es ist veraltet und wenig effizient.', 'It is outdated and not very efficient.'), L('Alte WebM-Dateien, Videotelefonie.', 'Old WebM files, video calls.')),
    prores: () => PC(
      L('ProRes hat eine sehr hohe Qualität und speichert jedes Bild für sich (nur I-Frames). Dadurch läuft der Schnitt flüssig, und auch mehrmaliges Speichern kostet kaum Qualität.', 'Very high quality, every frame stored on its own (I-frames only). Smooth editing and hardly any loss when saved again and again.'),
      L('Die Dateien sind riesig: ProRes 422 HQ braucht in 1080p25 etwa 184 Mbit/s. Abspielen lässt es sich fast nur in Schnittprogrammen und auf Apple-Geräten.', 'Huge files: ProRes 422 HQ at 1080p25 needs about 184 Mbit/s. Plays almost only in editing software and on Apple devices.'),
      L('Schnitt, Farbkorrektur, Austausch zwischen Studios.', 'Editing, colour grading, exchange between studios.')),
    dnxhd: () => PC(
      L('DNxHD ist ein Schnittcodec mit nur I-Frames, ähnlich wie ProRes, und läuft gut unter Windows und in Avid.', 'Editing codec with I-frames only, similar to ProRes, good on Windows and in Avid.'),
      L('Die Dateien sind groß, und Abspielgeräte unterstützen es kaum.', 'Large files, hardly supported by playback devices.'), L('Schnitt und Austausch.', 'Editing and exchange.')),
    ffv1: () => PC(
      L('FFV1 ist verlustfrei: Jedes Pixel bleibt exakt wie im Original. Es hat Prüfsummen und ist offen dokumentiert.', 'Lossless: every pixel is exactly like the original. With checksums, openly documented.'),
      L('Die Dateien sind sehr groß, und Fernseher und Player spielen es nicht ab.', 'Very large files, TVs and players will not play it.'),
      L('Archiv, Referenzdateien und exakte Bildmessungen.', 'Archiving, reference files and exact picture measurements.')),
    mpeg2: () => PC(
      L('MPEG-2 ist bei DVD, DVB und älterem Rundfunk sehr verbreitet und einfach zu decodieren.', 'Very common on DVD, DVB and older broadcast, easy to decode.'),
      L('Es ist wenig effizient und braucht etwa doppelt so viel Bitrate wie H.264.', 'Not efficient: needs about twice the bitrate of H.264.'),
      L('Tests für DVD-Player und ältere Rundfunkgeräte.', 'Tests for DVD players and older broadcast equipment.')),
    mpeg4: () => PC(L('MPEG-4 Part 2 (DivX, Xvid) läuft auf vielen alten Geräten.', 'MPEG-4 Part 2 (DivX, Xvid) plays on many old devices.'), L('Es ist veraltet, H.264 ist deutlich besser.', 'It is outdated, H.264 is much better.'), ''),
    mjpeg: () => PC(L('Jedes Bild ist ein eigenes JPEG. Das ist einfach und robust.', 'Every frame is its own JPEG. That is simple and robust.'), L('Es ist sehr ineffizient, und die Dateien werden groß.', 'It is very inefficient, and files get large.'), L('Webcams und alte Kameras.', 'Webcams and old cameras.'))
  };

  /* ---------------- bitrate judgement ---------------- */
  function audioBitrate(kbps, codec, ch) {
    const k = aKey(codec); ch = ch || 2;
    if (!kbps || isNaN(kbps) || !k) return '';
    const per = kbps / ch, f = fmt(kbps, 0), pc = fmt(per, 0);
    const your = ch > 1 ? L(`Hier sind es ${f} kbit/s, also etwa ${pc} kbit/s je Kanal. `, `Here it is ${f} kbit/s, about ${pc} kbit/s per channel. `) : L(`Hier sind es ${f} kbit/s für einen Kanal. `, `Here it is ${f} kbit/s for one channel. `);
    if (k === 'pcm') return L('Bei PCM ist die Bitrate fest: Samplerate × Bittiefe × Kanäle. Mehr sagt sie über die Qualität nicht aus.', 'With PCM the bitrate is fixed: sample rate × bit depth × channels. It says nothing more about quality.');
    if (k === 'flac' || k === 'alac' || k === 'truehd') return L(`Hier sind es ${f} kbit/s. Bei verlustfreien Codecs schwankt die Bitrate mit dem Inhalt: Rauschen braucht viel, Stille fast nichts. Die Qualität ist immer exakt gleich.`, `Here it is ${f} kbit/s. With lossless codecs the bitrate follows the content: noise needs a lot, silence almost nothing. The quality is always exactly the same.`);
    let v;
    if (k === 'aac') v = per < 32 ? L('Das ist sehr wenig, Artefakte und dumpfe Höhen sind hörbar.', 'That is very little, artefacts and dull treble are audible.') : per < 56 ? L('Für Sprache ist das in Ordnung, bei Musik hört man Verluste.', 'Fine for speech, with music you hear losses.') : per < 96 ? L('Das ist gute Qualität, typisch für Streaming.', 'That is good quality, typical for streaming.') : L('Das ist sehr gut und für die meisten Hörer nicht vom Original zu unterscheiden.', 'That is very good and indistinguishable from the original for most listeners.');
    else if (k === 'mp3') v = kbps < 128 ? L('Unter 128 kbit/s hört man deutliche Artefakte.', 'Below 128 kbit/s artefacts are clearly audible.') : kbps < 192 ? L('Das ist brauchbar, aber kritische Hörer hören Unterschiede.', 'Usable, critical listeners hear differences.') : L('Das ist gute bis sehr gute MP3-Qualität. 320 kbit/s ist das Maximum.', 'Good to very good MP3 quality. 320 kbit/s is the maximum.');
    else if (k === 'opus') v = per < 24 ? L('Das ist wenig, reicht aber für Sprache.', 'Low, but fine for speech.') : per < 48 ? L('Das ist gute Qualität.', 'Good quality.') : L('Das ist sehr gut und praktisch nicht vom Original zu unterscheiden.', 'Very good, practically transparent.');
    else if (k === 'ac3') v = ch >= 6 ? (kbps < 384 ? L('Für 5.1 ist das eher wenig.', 'Rather low for 5.1.') : kbps < 640 ? L('Das ist typisch für DVD und Fernsehen (384 bis 448 kbit/s).', 'Typical for DVD and TV (384 to 448 kbit/s).') : L('Das ist das Maximum von AC-3, wie auf Blu-ray.', 'The AC-3 maximum, as on Blu-ray.')) : (ch === 1 ? (kbps < 96 ? L('Für Mono ist das eher wenig.', 'Rather low for mono.') : L('Für Mono ist das reichlich.', 'Plenty for mono.')) : kbps < 160 ? L('Das ist eher wenig.', 'Rather low.') : L('Für Stereo ist das üblich und gut.', 'Common and good for stereo.'));
    else if (k === 'eac3') v = ch >= 6 ? (kbps < 384 ? L('Das ist sparsam, wie bei manchem Streaming.', 'Economical, like some streaming.') : L('Das ist gute Streaming-Qualität. Netflix nutzt für 5.1 bis zu 640 kbit/s, für Atmos bis zu 768 kbit/s.', 'That is good streaming quality. Netflix uses up to 640 kbit/s for 5.1 and up to 768 kbit/s for Atmos.')) : L('Für Stereo ist das reichlich.', 'Plenty for stereo.');
    else if (k === 'dts') v = kbps >= 1500 ? L('Das ist die volle DTS-Bitrate wie auf Blu-ray.', 'Full DTS bitrate as on Blu-ray.') : L('Das ist die halbe DTS-Bitrate wie auf vielen DVDs.', 'Half DTS bitrate as on many DVDs.');
    else v = '';
    return your + v;
  }
  function videoBitrate(kbps, codec, w, h, fps) {
    if (!kbps || isNaN(kbps)) return '';
    const k = vKey(codec), mb = kbps / 1000;
    let s = L(`Hier sind es ${fmt(mb, 1)} Mbit/s.`, `Here it is ${fmt(mb, 1)} Mbit/s.`);
    if (k === 'prores' || k === 'ffv1' || k === 'dnxhd' || k === 'mjpeg') return s + ' ' + L('Bei diesem Codec ist eine hohe Bitrate normal, weil jedes Bild einzeln gespeichert wird.', 'A high bitrate is normal for this codec, because every frame is stored on its own.');
    if (w && h && fps) {
      const bpp = kbps * 1000 / (w * h * fps), eff = k === 'hevc' || k === 'av1' || k === 'vp9' ? 2 : k === 'mpeg2' ? 0.5 : 1, q = bpp * eff;
      s += ' ' + L(`Das sind ${fmt(bpp, 3)} Bit pro Pixel und Bild.`, `That is ${fmt(bpp, 3)} bits per pixel and frame.`) + ' ' +
        (q < 0.04 ? L('Das ist sehr knapp: Bei Bewegung und auf dunklen Flächen sieht man Blöcke und Streifen.', 'Very tight: blocks and banding show in motion and dark areas.') :
          q < 0.08 ? L('Das ist typisch für Streaming. Ruhige Szenen sehen gut aus, schnelle Bewegung kann matschig werden.', 'Typical for streaming. Calm scenes look good, fast motion can get mushy.') :
            q < 0.2 ? L('Das ist gute Qualität, wie bei einer Blu-ray.', 'Good quality, like a Blu-ray.') : L('Das ist sehr viel, Verluste sind kaum zu sehen.', 'Very high, hardly any visible loss.'));
    }
    return s + '\n' + L('Zum Vergleich: Eine Blu-ray in 1080p mit H.264 hat meist 20 bis 35 Mbit/s, eine UHD-Blu-ray mit HEVC meist 40 bis 100 Mbit/s, und Netflix streamt 4K im Mittel mit etwa 16 Mbit/s. Die Bewertung nach Bit pro Pixel ist eine Faustregel.', 'For comparison: a 1080p Blu-ray in H.264 usually has 20 to 35 Mbit/s, a UHD Blu-ray in HEVC usually 40 to 100 Mbit/s, and Netflix streams 4K at about 16 Mbit/s on average. The rating by bits per pixel is a rule of thumb.');
  }

  /* ---------------- measured and file values ---------------- */
  function sampleRate(hz) {
    if (!hz) return '';
    const k = hz >= 1000 ? hz / 1000 : hz; hz = k * 1000;
    const base = L(`Deine Datei hat ${fmt(k, 1)} kHz. Damit sind Töne bis ${fmt(k / 2, 2)} kHz möglich.`, `Your file has ${fmt(k, 1)} kHz. That allows tones up to ${fmt(k / 2, 2)} kHz.`);
    const v = hz === 44100 ? L('Das ist der CD-Standard, typisch für Musik.', 'That is the CD standard, typical for music.') :
      hz === 48000 ? L('Das ist der Standard für Video, Fernsehen und Film.', 'That is the standard for video, TV and film.') :
        hz > 48000 ? L('Das ist Hi-Res. Hören kann man den Unterschied kaum, es hilft aber bei der Bearbeitung und bei Messungen über 20 kHz.', 'Hi-res. Hardly audible, but useful for processing and measurements above 20 kHz.') :
          L('Das ist weniger als bei der CD. Es fehlen Höhen, typisch für Sprache oder Telefon.', 'Below CD: treble is missing, typical for speech or telephone.');
    return base + ' ' + v;
  }
  function bitDepth(b) {
    if (!b) return '';
    return L(`Deine Datei hat ${b} Bit. Das ergibt etwa ${fmt(b * 6.02, 0)} dB Dynamik zwischen dem lautesten Ton und dem Grundrauschen.`, `Your file has ${b} bit. That gives about ${fmt(b * 6.02, 0)} dB of dynamic range between the loudest sound and the noise floor.`) + ' ' +
      (b <= 16 ? L('Für fertige Musik reicht das völlig.', 'That is plenty for finished music.') : L('Mehr als jedes Ohr braucht, aber gut für Aufnahme und Bearbeitung.', 'More than any ear needs, but good for recording and processing.'));
  }
  function channels(n) {
    if (!n) return '';
    const m = { 1: L('Das ist Mono, also ein Kanal ohne Raumklang.', 'Mono: one channel, no spatial sound.'), 2: L('Das ist Stereo, also links und rechts.', 'Stereo: left and right.'),
      6: L('Das ist 5.1: vorne links und rechts, Center, Subwoofer (LFE) und zwei Surround-Kanäle.', '5.1: front left, right, centre, subwoofer (LFE) and two surround channels.'),
      8: L('Das ist 7.1, also 5.1 plus zwei hintere Surround-Kanäle.', '7.1: like 5.1 plus two rear surround channels.') };
    return L(`Deine Datei hat ${n} Kanäle. `, `Your file has ${n} channels. `) + (m[n] || '');
  }
  function frameRate(f) {
    if (!f) return '';
    const near = (x) => Math.abs(f - x) < 0.02;
    const v = near(23.976) ? L('Das ist die Kino-Bildrate für NTSC-Länder (24 × 1000/1001).', 'Cinema film for NTSC countries (24 × 1000/1001).') : near(24) ? L('Das ist die echte Kino-Bildrate.', 'True cinema frame rate.') :
      near(25) ? L('Das ist der europäische Fernsehstandard (PAL).', 'European TV standard (PAL).') : near(29.97) ? L('Das ist der Fernsehstandard in Amerika und Japan (NTSC).', 'TV standard in America and Japan (NTSC).') :
        near(30) ? L('Das ist typisch für Handys und Web-Videos.', 'Typical for phones and web videos.') : near(50) ? L('Das ergibt flüssige Bewegung, typisch für europäisches HD-Fernsehen und Sport.', 'Smooth motion, European HD TV and sport.') :
          near(59.94) || near(60) ? L('Das ergibt flüssige Bewegung, typisch für Spiele, Sport und amerikanisches HD.', 'Smooth motion, typical for games, sport and American HD.') :
            f > 60 ? L('Das ist eine hohe Bildrate, zum Beispiel für Zeitlupe oder schnelle Spiele.', 'High frame rate, for example for slow motion or fast games.') : '';
    return L(`Dein Video hat ${fmt(f, 3)} Bilder pro Sekunde. `, `Your video has ${fmt(f, 3)} frames per second. `) + v;
  }
  function resolution(w, h) {
    if (!w || !h) return '';
    const v = h >= 2100 ? 'UHD / 4K' : h >= 1400 ? 'QHD (1440p)' : h >= 1000 ? 'Full HD (1080p)' : h >= 700 ? 'HD (720p)' : 'SD';
    return L(`Dein Video hat ${w} × ${h} Pixel, also ${v}. Das sind ${fmt(w * h / 1e6, 2)} Millionen Pixel pro Bild.`, `Your video has ${w} × ${h} pixels, that is ${v}. That is ${fmt(w * h / 1e6, 2)} million pixels per frame.`);
  }
  function container(s, name) {
    s = String(s || '').toLowerCase();
    const m = /matroska|mkv|webm/.test(s) ? (/\.webm$/i.test(name || '') || (/webm/.test(s) && !/matroska|mkv/.test(s)) ? L('WebM ist für Web-Videos mit VP9 oder AV1 und Opus gedacht.', 'WebM: for web videos with VP9 or AV1 and Opus.') : L('MKV kann fast jeden Codec, viele Ton- und Untertitelspuren und Kapitel. Manche Fernseher und Apple-Geräte spielen es nicht.', 'MKV holds almost any codec, many audio and subtitle tracks and chapters. Some TVs and Apple devices will not play it.')) :
      /mp4|m4a|mov|quicktime|isom/.test(s) ? (/mov|quicktime/.test(s) && !/mp4/.test(s) ? L('MOV ist Apples Format, beliebt im Schnitt, auch für ProRes und PCM.', 'MOV is Apple\'s format, popular in editing, also for ProRes and PCM.') : L('MP4 läuft fast überall, im Web, auf Handys und auf Fernsehern. Es nimmt aber nicht jeden Codec auf, PCM zum Beispiel wird darin kaum unterstützt.', 'MP4 plays almost everywhere, on the web, on phones and on TVs. But it does not take every codec, PCM for example is hardly supported in it.')) :
        /mpegts|m2ts|transport/.test(s) ? L('MPEG-TS ist robust für Übertragung und Blu-ray: Fehler betreffen nur kleine Stücke.', 'MPEG-TS is robust for broadcast and Blu-ray: errors only affect small pieces.') :
          /wav|riff|w64|rf64/.test(s) ? L('WAV ist der einfachste Behälter für PCM, ohne große Extras. Über 4 GB braucht man RF64 oder W64.', 'WAV is the simplest container for PCM, without many extras. Over 4 GB you need RF64 or W64.') :
            /flac/.test(s) ? L('Das ist eine reine FLAC-Datei, verlustfrei und mit Tags.', 'A plain FLAC file, lossless with tags.') :
              /ogg/.test(s) ? L('Ogg ist ein freier Behälter für Opus, Vorbis oder FLAC.', 'Ogg is a free container for Opus, Vorbis or FLAC.') : '';
    return m;
  }
  function pixFmt(s) {
    s = String(s || '');
    const ch = /444/.test(s) ? L('4:4:4 speichert die Farbe in voller Auflösung, ideal für Grafik und Text.', '4:4:4 stores colour at full resolution, ideal for graphics and text.') :
      /422/.test(s) ? L('4:2:2 halbiert die Farbauflösung waagrecht, üblich in Studio und Schnitt.', '4:2:2 halves the colour resolution horizontally, common in studio and editing.') :
        /420/.test(s) ? L('4:2:0 speichert die Farbe nur in viertel Auflösung. Das ist bei fast allen Videos so und fällt bei Filmen kaum auf, an feiner farbiger Schrift aber schon.', '4:2:0 stores colour at only a quarter of the resolution. Almost all videos do this, it hardly shows in films but does on fine coloured text.') : '';
    const b = /p1[02]/.test(s) ? L('10 oder 12 Bit verhindern Streifen in Verläufen und sind für HDR nötig.', '10 or 12 bit prevent banding in gradients and are needed for HDR.') : /yuv|nv12/.test(s) ? L('8 Bit reichen für SDR, bei feinen Verläufen sieht man aber manchmal Stufen.', '8 bit is enough for SDR, but fine gradients sometimes show steps.') : '';
    return lines(ch, b);
  }
  const maxOf = (vals) => vals.length ? Math.max(...vals) : NaN;
  const minOf = (vals) => vals.length ? Math.min(...vals) : NaN;
  function truePeak(v) {
    if (isNaN(v)) return '';
    return L(`Der True Peak deiner Datei liegt bei ${fmt(v, 1)} dBTP. `, `The true peak of your file is ${fmt(v, 1)} dBTP. `) +
      (v > 0 ? L('Das ist über 0: Nach dem Wandeln oder beim Encodieren entsteht Verzerrung. Senke den Pegel ab oder nutze einen True-Peak-Limiter.', 'That is above 0: distortion appears after conversion or encoding. Lower the level or use a true-peak limiter.') :
        v > -1 ? L('Das liegt knapp unter 0. Für Streaming wird meist höchstens −1 dBTP empfohlen, für sehr laute Mischungen und AAC oder MP3 besser −2.', 'Just below 0. Streaming usually asks for at most −1 dBTP, for AAC and MP3 better −2.') :
          L('Das ist genug Abstand zur Vollaussteuerung und damit sicher.', 'That is enough headroom to full scale, so it is safe.'));
  }
  function samplePeak(v) {
    if (isNaN(v)) return '';
    return L(`Die höchste Spitze deiner Datei liegt bei ${fmt(v, 2)} dBFS. `, `The highest peak of your file is ${fmt(v, 2)} dBFS. `) + (v >= -0.01 ? L('Das erreicht das Maximum. Vermutlich ist etwas abgeschnitten oder hart limitiert.', 'That reaches the maximum, probably something is clipped or hard limited.') : v > -1 ? L('Das ist sehr nah am Maximum, achte auf den True Peak.', 'Very close to the maximum, keep an eye on the true peak.') : L('Bis zum Maximum ist noch Reserve.', 'With headroom to the maximum.'));
  }
  function integrated(v) {
    if (isNaN(v)) return '';
    const s = L(`Deine Datei hat eine Lautheit von ${fmt(v, 1)} LUFS. `, `Your file has a loudness of ${fmt(v, 1)} LUFS. `);
    return s + (v > -9 ? L('Das ist sehr laut, typisch für stark komprimierte Popmusik. Streamingdienste drehen das leiser.', 'That is very loud, typical for heavily compressed pop. Streaming services turn it down.') :
      v > -13 ? L('Das ist laut. Spotify und YouTube regeln auf etwa −14 LUFS herunter.', 'That is loud. Spotify and YouTube turn it down to about −14 LUFS.') :
        v > -17 ? L('Das passt gut zu Streaming (Spotify und YouTube etwa −14, Apple Music −16 LUFS).', 'That fits streaming well (Spotify and YouTube about −14, Apple Music −16 LUFS).') :
          v > -21 ? L('Das ist eher ruhig, zum Beispiel für Podcasts mit viel Dynamik.', 'Rather quiet, for example for dynamic podcasts.') :
            v > -25 ? L('Das passt zum Fernsehen: EBU R128 verlangt −23 LUFS, in den USA (ATSC A/85) sind es −24.', 'That fits TV: EBU R128 asks for −23 LUFS, in the US (ATSC A/85) it is −24.') :
              L('Das ist sehr leise, typisch für Kino-Mischungen oder Messsignale.', 'Very quiet, typical for cinema mixes or test signals.'));
  }
  function lra(v) {
    if (isNaN(v)) return '';
    return L(`Die Lautheit deiner Datei schwankt um ${fmt(v, 1)} LU. `, `The loudness of your file varies by ${fmt(v, 1)} LU. `) + (v < 1 ? L('Der Pegel bleibt praktisch gleich, typisch für Testtöne und Rauschen.', 'The level stays practically constant, typical for test tones and noise.') : v < 5 ? L('Das ist sehr gleichmäßig laut, typisch für Pop, Werbung oder Radio.', 'Very even loudness, typical for pop, adverts or radio.') : v < 12 ? L('Das ist normale Dynamik, typisch für Fernsehen und viele Filme.', 'Normal dynamics, typical for TV and many films.') : L('Das ist große Dynamik, wie bei Klassik oder Kinofilmen. Leise Stellen können im Alltag untergehen.', 'Large dynamics, like classical music or cinema. Quiet parts can get lost in everyday listening.'));
  }
  function crest(v) {
    if (isNaN(v)) return '';
    return L(`Deine Datei hat einen Crest-Faktor von ${fmt(v, 1)} dB. `, `Your file has a crest factor of ${fmt(v, 1)} dB. `) + (v < 4.5 ? L('Das ist kaum mehr als bei einem Sinus (3 dB). Es gibt fast keine Spitzen, also ist es sehr stark komprimiert oder ein Testton.', 'Hardly more than a sine (3 dB): almost no peaks, very heavily compressed or a test tone.') : v < 10 ? L('Das ist wenig Dynamik, also stark komprimiert.', 'Little dynamics, heavily compressed.') : v < 16 ? L('Das ist normale Dynamik für Musik.', 'Normal dynamics for music.') : L('Das ist viel Dynamik, kaum komprimiert.', 'Lots of dynamics, hardly compressed.'));
  }
  function correlation(v) {
    if (isNaN(v)) return '';
    return L(`Die Korrelation deiner Datei liegt bei ${fmt(v, 2)}. `, `The correlation of your file is ${fmt(v, 2)}. `) + (v > 0.95 ? L('Das ist fast Mono, beide Kanäle sind nahezu gleich.', 'That is almost mono, both channels are nearly the same.') : v > 0.3 ? L('Das ist gesundes Stereo, das auch in Mono gut klingt.', 'That is healthy stereo that also sounds fine in mono.') : v >= 0 ? L('Das ist sehr breites Stereo. In Mono kann es dünner klingen.', 'Very wide stereo. In mono it may sound thinner.') : L('Das ist gegenphasig! In Mono löschen sich Teile aus. Ist ein Kabel oder Kanal verpolt?', 'Out of phase! In mono parts cancel out. Is a cable or channel reversed?'));
  }
  function bandLimit(khz, srKhz) {
    if (isNaN(khz)) return '';
    const s = L(`Deine Datei hat Signal bis etwa ${fmt(khz, 1)} kHz. `, `Your file has signal up to about ${fmt(khz, 1)} kHz. `);
    return s + (khz < 15.5 ? L('Das ist früh abgeschnitten, typisch für MP3 oder AAC mit wenig Bitrate oder für eine alte Quelle.', 'That is cut early, typical for low-bitrate MP3 or AAC or an old source.') :
      khz < 19.5 ? L('Das ist typisch für verlustbehaftete Codecs, die oberhalb von 16 bis 19 kHz abschneiden.', 'Typical for lossy codecs that cut above 16 to 19 kHz.') :
        srKhz && khz < srKhz / 2 * 0.8 && srKhz > 50 ? L('Die Samplerate würde mehr erlauben, das Signal reicht aber nicht so weit. Vermutlich ist die Datei hochgerechnet und kein echtes Hi-Res.', 'The sample rate would allow more, the signal does not: probably upsampled (not true hi-res).') :
          L('Das ist die volle Bandbreite, wie man sie von einer guten Quelle erwartet.', 'Full bandwidth, as expected from a good source.'));
  }

  /* ---------------- generator choices ---------------- */
  const SIG = {
    sine: () => L('Gut für: Pegel einstellen und Kanäle abgleichen (1 kHz), Klirrfaktor messen, Frequenzgang Punkt für Punkt prüfen. Tiefe Töne (30 bis 80 Hz) zeigen Subwoofer und Raummoden.\nWeniger gut für: das Einpegeln von Lautsprechern im Raum, weil ein einzelner Ton stark von Raumresonanzen abhängt. Dafür ist rosa Rauschen besser.',
      'Good for: setting levels and matching channels (1 kHz), measuring distortion, checking frequency response point by point. Low tones (30 to 80 Hz) reveal subwoofers and room modes.\nLess good for: leveling speakers in a room, because a single tone depends heavily on room resonances. Pink noise is better for that.'),
    noise: () => L('Gut für: Lautsprecher mit einem Schallpegelmesser einpegeln (rosa Rauschen, oft −20 dBFS = 75 oder 85 dB SPL), Raum mit einem Analysator messen, Codecs an ihre Grenzen bringen (Rauschen ist schwer zu komprimieren).\nRosa Rauschen hat gleich viel Energie pro Oktave und klingt ausgewogen, weißes gleich viel pro Hertz und klingt hell.',
      'Good for: leveling speakers with an SPL meter (pink noise, often −20 dBFS = 75 or 85 dB SPL), measuring a room with an analyser, pushing codecs to their limits (noise is hard to compress).\nPink noise has equal energy per octave and sounds balanced, white noise equal energy per hertz and sounds bright.'),
    sweep: () => L('Gut für: Frequenzgang und Impulsantwort messen, Resonanzen und klappernde Teile finden, prüfen, wo ein Gerät oder Codec Höhen oder Bässe abschneidet. Im Spektrogramm sieht man den Sweep als ansteigende Linie, Verzerrungen als zusätzliche Linien darüber.',
      'Good for: measuring frequency response and impulse response, finding resonances and rattling parts, checking where a device or codec cuts treble or bass. In the spectrogram the sweep is a rising line, distortion shows as extra lines above it.'),
    ident: () => L('Gut für: prüfen, ob jeder Lautsprecher richtig angeschlossen ist und an der richtigen Stelle steht. Der Ton wandert der Reihe nach durch alle Kanäle, so hörst du sofort vertauschte Kabel.',
      'Good for: checking that each speaker is connected correctly and in the right place. The tone walks through all channels in turn, so swapped cables are obvious at once.'),
    beeps: () => L('Gut für: Zeitmessungen, Latenz, Lippensynchronität (A/V-Sync) und Aussetzer finden. Kurze Töne in festem Abstand lassen sich in der Wellenform genau ablesen.',
      'Good for: timing, latency, lip sync (A/V sync) and finding dropouts. Short tones at fixed intervals are easy to read precisely in the waveform.'),
    burst: () => L('Gut für: Ein- und Ausschwingen von Lautsprechern, Verhalten von Limitern, Kompressoren und Noise-Gates (Attack und Release) und das Prüfen von Geräten, die bei Stille abschalten und zu spät wieder einschalten.',
      'Good for: speaker attack and decay, how limiters, compressors and noise gates react (attack and release), and devices that switch off in silence and wake up too late.'),
    silence: () => L('Gut für: das Grundrauschen eines Geräts messen und prüfen, ob ein Gerät bei digitaler Stille stummschaltet, Dither oder Rauschen hinzufügt.',
      'Good for: measuring a device\'s noise floor and checking whether it mutes on digital silence or adds dither or noise.')
  };
  const BURST = {
    sine: () => L('Das ist ein Sinus, der hart ein- und ausgeschaltet wird. Er eignet sich für Attack und Release von Limitern und Kompressoren. Das harte Schalten erzeugt Klicks mit breitem Spektrum.', 'A sine switched hard on and off. Good for limiter and compressor attack and release. The hard switching creates clicks with a wide spectrum.'),
    shaped: () => L('Das ist ein Sinus mit weichem Hann-Fenster. Er bleibt ohne Klicks auf eine Frequenz begrenzt. Damit prüfst du Lautsprecher und Raum bei genau einer Frequenz und testest Hochtöner, ohne sie zu überlasten.', 'A sine with a soft Hann window. It stays limited to one frequency, without clicks. Good for speaker and room behaviour at exactly one frequency and for tweeter tests without overload.'),
    noise: () => L('Das sind kurze Rauschstöße. Damit prüfst du Kompressoren und automatische Pegelregelungen mit einem breitbandigen Signal.', 'Short bursts of noise. Good for testing compressors and automatic level control with a broadband signal.')
  };
  const NOISE = {
    pink: () => L('Rosa Rauschen hat gleich viel Energie pro Oktave, so wie Musik meist verteilt ist. Es ist der Standard zum Einpegeln von Lautsprechern und für Raummessungen.', 'Pink noise has equal energy per octave, much like music. The standard for leveling speakers and for room measurements.'),
    white: () => L('Weißes Rauschen hat gleich viel Energie pro Hertz und klingt sehr hell. Es eignet sich für elektrische Messungen, Filter und Codec-Tests. Vorsicht: Bei hohem Pegel kann es Hochtöner überlasten.', 'White noise has equal energy per hertz and sounds very bright. Good for electrical measurements, filters and codec tests, but careful with tweeters at high level.')
  };
  const PAT = {
    bars75: () => L('Das ist der Standard für Farbe und Pegel im Rundfunk (EBU). Damit prüfst du, ob Farben richtig übertragen werden. Im Vektorskop treffen die Punkte genau die Kästchen.', 'The broadcast standard for colour and level (EBU). Checks that colours are carried correctly. In the vectorscope the dots hit the boxes exactly.'),
    bars100: () => L('Das sind Farbbalken mit voller Sättigung. Sie zeigen, ob ein Gerät bei kräftigen Farben übersteuert oder Farben abschneidet.', 'Colour bars at full saturation. Shows whether a device overloads or clips strong colours.'),
    smpte: () => L('Das sind Farbbalken nach SMPTE mit PLUGE-Feldern unten. Damit stellst du Helligkeit, Kontrast und Farbe am Bildschirm ein.', 'SMPTE colour bars with PLUGE fields at the bottom. Use them to set brightness, contrast and colour on a display.'),
    grey: () => L('Das sind elf Graustufen von Schwarz bis Weiß. Damit prüfst du das Gamma und ob alle Stufen sichtbar und farbneutral sind.', 'Eleven grey steps from black to white. Checks gamma and whether every step is visible and neutral.'),
    ramp: () => L('Das sind weiche Verläufe. Sie zeigen Streifen (Banding) durch zu wenige Bits oder zu starke Kompression. Mit 10 Bit sollten sie glatt sein.', 'Smooth gradients. Show banding from too few bits or too much compression. With 10 bit they should be smooth.'),
    sharp: () => L('Das sind feine Linienmuster. Sie zeigen, ob ein Gerät skaliert, nachschärft oder Auflösung verliert. Pixelgenaue Linien sollten ohne Moiré zu sehen sein.', 'Fine line patterns. Show whether a device scales, sharpens or loses resolution. Pixel-exact lines should appear without moiré.'),
    grid: () => L('Das ist ein Gitter für Geometrie und Konvergenz, zum Beispiel bei Beamern. Die Linien sollen gerade und gleich weit auseinander sein.', 'A grid for geometry and convergence, for example on projectors: the lines should be straight and evenly spaced.'),
    safe: () => L('Das Bild zeigt die Sicherheitsbereiche. Damit prüfst du, ob ein Fernseher den Bildrand abschneidet (Overscan).', 'Shows the safe areas. Checks whether a TV crops the picture edge (overscan).'),
    pluge: () => L('Damit stellst du den Schwarzwert ein: Der Balken knapp unter Schwarz soll unsichtbar sein, der knapp darüber gerade noch sichtbar.', 'For setting the black level: the bar just below black should be invisible, the one just above barely visible.'),
    clip: () => L('Das sind Stufen über 100 % Weiß. Sie zeigen, ob ein Gerät helle Details abschneidet und ob der Kontrast zu hoch eingestellt ist.', 'Steps above 100 % white. Shows whether a device clips bright details and whether contrast is set too high.'),
    bar: () => L('Ein bewegter Balken zeigt Bewegungsunschärfe, Nachziehen und Ruckeln bei der Bildwiedergabe.', 'A moving bar. Shows motion blur, smearing and stutter in frame playback.'),
    scroll: () => L('Der Lauftext macht Ruckeln (Judder) sichtbar, zum Beispiel wenn 24 Bilder pro Sekunde auf einem 60-Hz-Bildschirm laufen.', 'Scrolling text. Makes judder visible, for example when 24 fps is shown on a 60 Hz display.'),
    pendel: () => L('Ein Pendel schwingt mit wechselnder Geschwindigkeit. Es zeigt Bewegungsunschärfe und Zwischenbildberechnung (Motion Smoothing).', 'A swinging pendulum with changing speed. Shows motion blur and frame interpolation (motion smoothing).'),
    win: () => L('Ein weißes Fenster auf Schwarz ist der Grundtest für Local Dimming. Bei Mini-LED und anderen LCDs mit Zonen siehst du, ob um das Fenster ein heller Schein entsteht (Blooming) und wie schwarz der Rest bleibt. Mit verschiedenen Fenstergrößen misst du außerdem die Spitzenhelligkeit: Viele Bildschirme werden bei großen Fenstern dunkler, weil die Helligkeitsbegrenzung (ABL) eingreift. Das trifft OLEDs besonders stark.', 'A white window on black is the basic test for local dimming. On mini-LED and other LCDs with zones you see whether a bright glow appears around the window (blooming) and how black the rest stays. With different window sizes you can also measure peak brightness: many displays get darker with large windows because the brightness limiter (ABL) steps in. This affects OLEDs most.'),
    stars: () => L('Der Sternenhimmel zeigt viele kleine helle Punkte auf Schwarz. Das ist für Local Dimming die schwerste Aufgabe: Bei Mini-LED leuchtet um jeden Stern eine ganze Zone auf, oder das Gerät dimmt die kleinen Punkte so stark ab, dass sie fast verschwinden. Eine OLED zeigt jeden Punkt einzeln und daneben echtes Schwarz.', 'The star field shows many small bright points on black. This is the hardest task for local dimming: on mini-LED a whole zone lights up around every star, or the device dims the small points so much that they almost disappear. An OLED shows every point on its own with true black next to it.'),
    halo: () => L('Hier liegen dunkle Graufelder mit 2, 5 und 10 % einmal direkt neben einem hellen Kreis und einmal weit weg am Rand. Auf einem guten Bildschirm sehen beide Reihen gleich aus. Sind die Felder neben dem Kreis heller, ist das der Halo einer leuchtenden Zone. Verschwinden die Felder am Rand, drückt das Local Dimming die Schattendetails weg. Der Untertitel zeigt den typischen Schein um weiße Schrift.', 'Dark grey patches at 2, 5 and 10 % sit once right next to a bright circle and once far away at the edge. On a good display both rows look the same. If the patches next to the circle are brighter, that is the halo of a lit zone. If the patches at the edge disappear, local dimming is crushing the shadow detail. The subtitle shows the typical glow around white text.'),
    ansi: () => L('Das ANSI-Schachbrett hat 16 Felder, je acht weiße und acht schwarze. Der ANSI-Kontrast ist der Mittelwert der weißen Felder geteilt durch den Mittelwert der schwarzen. Er zeigt den Kontrast innerhalb eines Bildes, der bei Beamern und LCDs viel kleiner ist als der Kontrast zwischen einem ganz weißen und einem ganz schwarzen Bild.', 'The ANSI checkerboard has 16 fields, eight white and eight black. ANSI contrast is the mean of the white fields divided by the mean of the black fields. It shows the contrast within one picture, which on projectors and LCDs is much lower than the contrast between an all-white and an all-black picture.'),
    bloommove: () => L('Ein weißes Quadrat wandert über schwarzen Grund. Bei Local Dimming sieht man, ob die Zonen mitkommen: Hängt die Helligkeit nach, zieht das Quadrat einen Schein hinter sich her, oder es wird beim Wechsel in eine neue Zone kurz dunkler. Je schneller, desto deutlicher.', 'A white square moves across black. With local dimming you see whether the zones keep up: if the brightness lags, the square drags a glow behind it, or it briefly gets darker when it enters a new zone. The faster it moves, the clearer this gets.')
  };
  const DYN = {
    sdr: () => L('SDR ist das normale Bild für jeden Bildschirm. Gemastert wird es für etwa 100 cd/m².', 'SDR: normal picture for every display, up to about 100 cd/m².'),
    pq: () => L('HDR10 nutzt die PQ-Kurve, die absolute Helligkeiten bis 10.000 cd/m² beschreibt. Es braucht 10 Bit und einen HDR-Bildschirm und ist Standard bei UHD-Blu-ray und Streaming.', 'HDR10 with the PQ curve: absolute brightness up to 10,000 cd/m², needs 10 bit and an HDR display. Standard on UHD Blu-ray and streaming.'),
    hlg: () => L('HLG ist HDR für das Fernsehen. Es sieht auch auf SDR-Bildschirmen ordentlich aus und braucht keine Metadaten.', 'HLG: HDR for broadcast TV. Still looks fine on SDR displays and needs no metadata.')
  };

  function field(k, v, get) {
    if (k === 'sig') return SIG[v] ? SIG[v]() : '';
    if (k === 'btype') return BURST[v] ? BURST[v]() : '';
    if (k === 'ntype') return NOISE[v] ? NOISE[v]() : '';
    if (k === 'pat') return PAT[v] ? PAT[v]() : '';
    if (k === 'win' && +v) return +v === 100 ? L('100 % ist ein ganz weißes Bild. Damit siehst du, wie stark der Bildschirm bei voller Fläche die Helligkeit begrenzt.', '100 % is an all-white picture. It shows how much the display limits brightness over the full area.')
      : +v <= 2 ? L(`${v} % ist ein sehr kleines Fenster. Daran messen Testberichte die Spitzenhelligkeit für kleine Glanzlichter, und hier fällt Blooming am stärksten auf.`, `${v} % is a very small window. Reviews measure peak brightness for small highlights with it, and blooming is most visible here.`)
      : +v === 10 ? L('10 % ist die übliche Fenstergröße für die Spitzenhelligkeit bei HDR.', '10 % is the usual window size for HDR peak brightness.') : '';
    if (k === 'dyn') return DYN[v] ? DYN[v]() : '';
    if (k === 'codec') { const c = aKey(v); return c && ACODEC[c] ? ACODEC[c]() : ''; }
    if (k === 'vc') { const c = vKey(v); return c && VCODEC[c] ? VCODEC[c]() : ''; }
    if (k === 'br') {
      const c = get('codec'), lay = get('lay') || 'stereo', ch = { mono: 1, stereo: 2, '5.1': 6, '7.1': 8 }[lay] || 2;
      if (aKey(c) === 'pcm' || aKey(c) === 'flac') return +v ? bitDepth(+v).replace(/^Deine Datei hat/, 'Gewählt sind').replace(/^Your file has/, 'Chosen:') : '';
      if (!/^\d+$/.test(v)) return '';
      const kb = +v * (c === 'aac' ? ch : 1);
      return audioBitrate(kb, c, ch).replace(/^Hier sind es/, 'Das sind').replace(/^Here it is/, 'That is');
    }
    if (k === 'sr') return sampleRate(+v).replace(/^Deine Datei hat/, 'Gewählt sind').replace(/^Your file has/, 'Chosen:');
    if (k === 'freq' && +v) {
      const f = +v;
      return f < 100 ? L('Das ist ein tiefer Ton. Er eignet sich für Subwoofer, Raummoden und die Suche nach Brummen.', 'A low tone: good for subwoofers, room modes and hum.') : f === 1000 ? L('1 kHz ist der klassische Messton für Pegel und Abgleich.', '1 kHz is the classic test tone for level and alignment.') : f > 12000 ? L('Das ist ein sehr hoher Ton. Damit prüfst du, ob ein Codec oder Gerät Höhen abschneidet. Ältere Ohren hören ihn oft nicht mehr.', 'A very high tone: good for checking whether a codec or device cuts treble. Older ears often cannot hear it.') : '';
    }
    if (k === 'chroma') return pixFmt('yuv' + v + 'p').split('\n')[0];
    if (k === 'bits') return +v >= 10 ? L('10 Bit verhindern Streifen in Verläufen und sind für HDR nötig. Nicht jedes Gerät kann 10 Bit mit H.264.', '10 bit prevents banding in gradients and is required for HDR. Not every device handles 10 bit H.264.') : L('8 Bit spielt jedes Gerät ab, und für SDR reicht es.', '8 bit plays on every device and is enough for SDR.');
    if (k === 'cont') return container(v);
    if (k === 'fps') { const p = String(v).split('/'); return frameRate(p[1] ? +p[0] / +p[1] : +v).replace(/^Dein Video hat/, 'Gewählt sind').replace(/^Your video has/, 'Chosen:'); }
    if (k === 'rng') return v === 'pc' ? L('Voll (0 bis 255) nutzen Computer. Spielt man das als Fernsehbild ab, wirken Schwarz und Weiß falsch.', 'Full (0 to 255) is used by computers. Played back as TV video, black and white look wrong.') : L('Begrenzt (16 bis 235) ist der Fernseh- und Video-Standard. Fast alle Videos sind so.', 'Limited (16 to 235) is the TV and video standard. Almost all videos use it.');
    if (k === 'scan') return v === 'i' ? L('Interlaced bedeutet zwei Halbbilder nacheinander, wie im alten Fernsehen. Moderne Bildschirme müssen das umrechnen, deshalb eignet es sich für Deinterlacing-Tests.', 'Interlaced: two fields one after another, from old TV. Modern displays have to convert it, good for deinterlacing tests.') : L('Progressiv bedeutet ganze Bilder, wie bei allen modernen Videos.', 'Progressive: whole frames, as in all modern video.');
    return '';
  }

  // a row in the analyser's info or measurement tables: k = the German term, cells = the shown values, ctx = the other rows of the table
  function row(k, cells, ctx) {
    const v = cells.join(' ');
    switch (k) {
      case 'Codec': { const a = aKey(v), c = ctx['Auflösung'] ? vKey(v) : null; return c && VCODEC[c] ? VCODEC[c]() : a && ACODEC[a] ? ACODEC[a]() : ''; }
      case 'Bitrate': case 'Gesamtbitrate': {
        const kb = num(v) * (/Mbit/.test(v) ? 1000 : 1);
        if (k === 'Gesamtbitrate') return kb ? L(`Deine Datei hat ${fmt(kb, 0)} kbit/s für alle Spuren zusammen. Eine Minute braucht damit etwa ${fmt(kb * 60 / 8 / 1000, 1)} MB.`, `Your file has ${fmt(kb, 0)} kbit/s for all tracks together. One minute takes about ${fmt(kb * 60 / 8 / 1000, 1)} MB.`) : '';
        if (ctx['Auflösung']) { const r = String(ctx['Auflösung']).match(/(\d+)\s*×\s*(\d+)/); return videoBitrate(kb, ctx['Codec'], r && +r[1], r && +r[2], num(ctx['Bildrate'])); }
        return audioBitrate(kb, ctx['Codec'], num(ctx['Kanäle']) || 2);
      }
      case 'Samplerate': return sampleRate(num(v));
      case 'Bittiefe': { const b = num(v); return b ? (ctx['Auflösung'] ? (b >= 10 ? L(`Dein Video hat ${b} Bit: weiche Verläufe ohne Streifen, für HDR nötig.`, `Your video has ${b} bit: smooth gradients without banding, required for HDR.`) : L(`Dein Video hat ${b} Bit, der Standard für SDR.`, `Your video has ${b} bit, the standard for SDR.`)) : bitDepth(b)) : ''; }
      case 'Kanäle': return channels(num(v));
      case 'Bildrate': return frameRate(num(v));
      case 'Auflösung': { const r = v.match(/(\d+)\s*×\s*(\d+)/); return r ? resolution(+r[1], +r[2]) : ''; }
      case 'Pixelformat': return pixFmt(v);
      case 'True Peak': return truePeak(maxOf(nums(cells)));
      case 'Sample-Peak': return samplePeak(maxOf(nums(cells)));
      case 'Integriert': return integrated(num(v));
      case 'LRA': case 'Loudness Range': return lra(num(v));
      case 'Crest-Faktor': return crest(minOf(nums(cells)));
      case 'Korrelation': return correlation(num(v));
      case 'Obere Bandgrenze': return bandLimit(num(v) / (/kHz/.test(v) ? 1 : 1000), num(ctx['Samplerate']) / 1000 || 0);
      case 'Container': return container(v, ctx['#Name']);
      default: return '';
    }
  }
  // the three big tiles above the measurement table
  function tile(label, value) {
    const v = num(value);
    if (/LUFS/.test(value)) return integrated(v);
    if (/dBTP/.test(value)) return truePeak(v);
    if (/LU\b/.test(value)) return lra(v);
    return '';
  }

  AA.facts = { field, row, tile, aKey, vKey };
})(globalThis.AA = globalThis.AA || {});
