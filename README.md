# Audionalyst

Ein Audio-Analyser, der komplett im Browser läuft. Die Datei verlässt den Rechner nicht:
dekodiert wird lokal mit **ffmpeg (WebAssembly)**, gemessen mit eigenem JavaScript-Code.

Gedacht für Testzwecke, deshalb liegt der Schwerpunkt auf **genauen Messwerten**.

## Was er kann

- **Formate:** praktisch alles, was ffmpeg kennt, z. B. WAV/BWF/RF64, AIFF, FLAC, MP3, AAC/M4A, ALAC,
  Ogg Vorbis, Opus, WMA, AC-3, E-AC-3, DTS, APE, WavPack, sowie die Tonspur von MP4, MOV, MKV und WebM.
- **Anzeige:** Dateiliste, Wellenform je Kanal (bis auf einzelne Samples zoombar), Spektrogramm
  (FFT-Größe, Fenster, lineare/log. Frequenzachse, Farbschema), Übersichtsleiste, Zeitleiste, Abspielen.
- **Info:** Container, Codec, Profil, Encoder, Samplerate, Kanäle mit Layout, Bittiefe, Bitrate
  (gemessen und laut Header), CBR/VBR, Encoder-Delay/Padding, Tags, **Video-Spezifikationen**
  (Codec, Profil/Level, Auflösung, Bildrate, Pixelformat, Farbraum, HDR).
- **Messwerte** (ganze Datei oder Auswahl): Sample-Peak, True Peak (ITU-R BS.1770-4, 4× überabgetastet)
  plus genauere Feinsuche, RMS, Crest-Faktor, DC-Offset, Clipping, Overs, genutzte Bits,
  Lautheit nach BS.1770-4 / EBU R128 (integriert, Momentary, Short-term, LRA), Stereo-Korrelation,
  Stille am Anfang/Ende, geschätzte obere Bandgrenze, MD5-Prüfung bei FLAC.
- **Spektrum:** gemittelt und Max-Hold über Auswahl, sichtbaren Bereich oder ganze Datei, mit Spitzenliste.
- **Gegenprüfung:** misst auf Knopfdruck ein zweites Mal mit ffmpeg (`ebur128`, `astats`) und zeigt die Abweichungen.
- **Themes:** Automatisch, Hell, Dunkel, Studio, Hoher Kontrast.

## Starten

Voraussetzung: [Node.js](https://nodejs.org) ab Version 18.

```sh
npm install      # lädt ffmpeg-core (ca. 31 MB)
npm run build    # baut alles nach dist/
npm run serve    # startet einen lokalen Webserver auf http://localhost:8080
```

Dann `http://localhost:8080` im Browser öffnen und eine Datei hineinziehen.
Ein Doppelklick auf `dist/index.html` reicht **nicht**: Browser erlauben Web Worker und WebAssembly
nur über einen Webserver.

## Tastatur

| Taste | Funktion |
|---|---|
| Leertaste | Abspielen / Stopp |
| Mausrad | Zoom an der Mausposition (mit Shift: verschieben) |
| Alt + Mausrad | Wellenform vertikal vergrößern |
| Ziehen | Bereich markieren, Shift + Klick erweitert |
| Doppelklick, Strg+A | alles markieren |
| Z / F | auf Auswahl zoomen / ganze Datei |
| + / − | zoomen |
| ← / → | verschieben |
| L | Schleife ein/aus |
| 1 / 2 / 3 | Wellenform / Beides / Spektrogramm |
| Pos1 / Ende | Anfang / Ende |

## Aufbau

```
src/core/        Byte-Helfer, FFT + Fensterfunktionen, MD5, PCM-Decoder
src/parsers/     eigene Container-Parser (WAV, AIFF, MP3, ADTS, FLAC, Ogg, MP4) für Details, die ffprobe nicht zeigt
src/analysis/    Messungen (Pegel, True Peak, Lautheit, Spektrum, ...), reines JavaScript ohne DOM
src/engine/      Anbindung an ffmpeg.wasm (läuft in einem Worker)
src/workers/     Worker für ffmpeg und für die Analyse
src/ui/          Oberfläche (HTML, CSS, Anzeige, Panels)
build.mjs        bündelt alles nach dist/
test/            Vergleichstests gegen ein lokal installiertes ffmpeg
```

Der Code ist bewusst ohne Framework geschrieben, damit er später ohne Umbau in eine
Desktop-App (Electron oder Tauri, Linux und Windows) passt.

## Genauigkeit

- Dekodiert wird ohne Resampling und ohne Kanal-Mix, als 32-bit Float. Für Quellen bis 24 bit ist das verlustfrei.
- Encoder-Delay und Padding (MP3/LAME, AAC, Opus) werden von ffmpeg entfernt; die Info zeigt, ob die
  dekodierte Sample-Zahl exakt zum Container passt.
- Lautheit, Sample-Peak und True Peak stimmen in den Tests auf etwa 0,05 dB mit ffmpeg überein.

Tests (brauchen ein lokal installiertes `ffmpeg`):

```sh
sh test/make-testfiles.sh
npm test
```

## Lizenz

GPL-3.0. ffmpeg.wasm (`@ffmpeg/core`) steht ebenfalls unter GPL.
