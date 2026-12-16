<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/harald-hallo-dark.svg">
    <img src="docs/img/harald-hallo-light.svg" width="760" alt="Harald, der kleine Helfer von Audionalyst, sagt: Hallo, ich bin Harald! Ich wohne oben rechts in Audionalyst. Zieh mich auf irgendwas, dann erkläre ich es dir: Codecs, Bitraten, Messwerte und deine Datei.">
  </picture>
</p>

# Audionalyst 2.2

Eine Sammlung von Werkzeugen zum Messen und Testen von Audio und Video, die komplett im Browser läuft,
auch **ganz ohne Internet**. Dateien verlassen den Rechner nicht.

**Herunterladen:** `audionalyst.html` aus dem [neuesten Release](https://github.com/Pepe64534/Audionalyst/releases/latest)
laden und per Doppelklick öffnen. Kein Server und keine Installation nötig.

![Startseite von Audionalyst](docs/img/startseite.png)

Die Startseite zeigt die Werkzeuge als Kacheln:

| | |
|---|---|
| **A/V-Analysator**: Audio- und Videodateien öffnen und genau messen | **A/V-Sync-Testgenerator**: Testvideos für den Versatz zwischen Bild und Ton |
| **Audiogenerator**: Testtöne, Sweeps, Rauschen und Bursts als Datei | **Videogenerator**: Testbilder, Bewegungs- und Local-Dimming-Tests als Video |

Darunter liegt die kleine Kachel **Dolby Atmos & DTS:X**.

Sprache (Deutsch, Englisch, Automatisch) und Theme gelten für die ganze Suite und werden im Browser gespeichert.
Auf breiten Bildschirmen füllt die Startseite das Fenster: Die großen Kacheln wachsen und schrumpfen mit der
Fensterhöhe, ihre Bilder werden dabei in der passenden Größe neu gezeichnet.

### Neu in 2.2

- **Audiogenerator mit 88,2 und 192 kHz:** PCM, FLAC und TrueHD gibt es jetzt mit 44,1, 48, 88,2, 96 und
  192 kHz. In M2TS gehen PCM und TrueHD mit 48, 96 oder 192 kHz (PCM mit 192 kHz bis 5.1).
- **Korrektur:** Die Sweep-Prüfung liefert bei manchen Kombinationen (z. B. Mono 44,1 kHz) keinen leeren Wert mehr.
- **Lizenzen:** Die Lizenztexte aller eingebauten Bibliotheken und Schriften stehen in
  [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) und sind auch in `audionalyst.html` eingebettet.

### Neu in 2.1

- **Schneller:** Die Analyse nutzt alle Prozessorkerne. Eine 10-minütige WAV-Datei ist in gut 3 statt 29 Sekunden
  fertig. Die Messwerte bleiben dabei bitgenau gleich. Das Spektrogramm wird im Hintergrund berechnet.
- **Neues Design mit mehr Tiefe:** plastische Knöpfe, Kacheln und Leisten mit Licht und Schatten und dezente
  Hover-Effekte.
- **Flüssige Seitenleisten:** Ein- und Ausklappen läuft über die Grafikkarte und ruckelt auch auf älteren Laptops
  nicht mehr. Eingeklappt zeigen beide Leisten einheitliche Kacheln, und lange Dateinamen werden mit Anfang und Ende
  gekürzt („avs…p25“).
- **Aufgeräumt:** In den Info-Tabellen beginnen die Werte in allen Abschnitten auf derselben Linie. Die Startseite
  hat breitere Kacheln, und bei Videos mit Ton ist die Bildleiste anfangs ausgeblendet.

### Neu in 2.0

- **Harald**, ein kleiner Helfer oben rechts: Er führt auf Wunsch durch jedes Werkzeug. Zieht man ihn auf ein Feld,
  einen Messwert oder eine Einstellung, erklärt er sie, mit Vor- und Nachteilen von Codecs, passenden Bitraten,
  geeigneten Testsignalen und den Werten der gerade geöffneten Datei.
- **Video im Analysator:** Bildleiste und Frames-Spur (Frame-Typen, Größen, Bitrate), Reiter „Bild“ mit
  Waveform-Monitor, Vektorskop und Histogramm, HDR-Angaben, AV1 über WebCodecs. Über „Spuren“ lassen sich Ton- und
  Bildspuren einzeln ein- und ausblenden.
- **Genauere Messungen:** Lautheit nach EBU Tech 3341 geprüft, Bild-Messung direkt in Y'CbCr vom Dekoder,
  verbesserte Bandgrenze.
- **Videogenerator:** neue Tests für Local Dimming und Blooming (Mini-LED, OLED) und eine animierte Vorschau
  der Bewegungstests.

## A/V-Analysator

Dekodiert wird lokal mit **ffmpeg (WebAssembly)**, gemessen mit eigenem JavaScript-Code.
Gedacht für Testzwecke, deshalb liegt der Schwerpunkt auf **genauen Messwerten**.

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
- **Messcursor** wie beim Oszilloskop (Knopf „Cursor“ oder Taste C): Zeit A/B mit Δt und 1/Δt, Pegel Y1/Y2 mit ΔdB,
  Frequenz F1/F2 mit Δf; Werte je Kanal im Tab „Cursor“. Tasten A/B setzen die Zeit-Cursor an die Mausposition.
  Messwerte als kleine Tabelle über der Ansicht (Zeilen Zeit, Pegel, Frequenz; Spalten 1, 2, Abstand); jede Cursor-Art einzeln an/aus,
  Einheit je Zeile wählbar (Zeit: s, ms, µs, Samples; Pegel: dBFS, linear, % FS; Frequenz: Hz, kHz).
- **Folgen** (Knopf neben der Wiedergabe): die Ansicht folgt der grünen Abspiellinie. Über den kleinen Pfeil wählbar:
  aus, seitenweise (blättert um, wenn die Linie den Rand erreicht) oder mitlaufend (Linie bleibt in der Mitte).
- **Spektrum:** gemittelt und Max-Hold über Auswahl, sichtbaren Bereich oder ganze Datei, mit Spitzenliste.
- **Video:** Bildleiste über der Wellenform (rausgezoomt als Bildstreifen), Frames-Spur mit Frame-Typen (I/P/B),
  Größen und Bitrate, Reiter **Bild** mit dem Bild am Cursor, Waveform-Monitor (Luma, RGB-Parade, Y'CbCr,
  −7 % bis 109 %), Vektorskop und Histogramm. Videos ohne Ton lassen sich ebenso öffnen und abspielen.
- **Spuren:** Jede Tonspur, das Bild, die Helligkeitslinie und die Frames-Spur einzeln ein- und ausblendbar.
  Bei Videos mit Ton ist die Bildleiste anfangs ausgeblendet, bei Videos ohne Ton sichtbar.
  Ist nur Bild sichtbar, verschwinden die Einstellungen für Wellenform und Spektrogramm.
- **Gegenprüfung:** misst auf Knopfdruck ein zweites Mal mit ffmpeg (`ebur128`, `astats`) und zeigt die Abweichungen.
- **Themes:** Automatisch, Hell, Dunkel, Studio, Gruvbox, Dracula, Hoher Kontrast, Testfile-Generator hell und dunkel (Farben der ursprünglichen testfile-generator.html).

![A/V-Analysator mit Wellenform, Spektrogramm, Bildleiste und Messwerten](docs/img/analysator.png)

![Reiter „Bild“ mit Waveform-Monitor, Vektorskop und Histogramm](docs/img/analysator-bild.png)

## A/V-Sync-Testgenerator

Erzeugt Testvideos zum Messen des Versatzes zwischen Bild und Ton: Bei jedem weißen Blitz-Frame beginnt
ein Ton-Burst, auf das Sample genau (optional mit gewolltem Versatz). Übernommen 1:1 aus dem Video-Teil
des bisherigen Testdatei-Generators; gleiche Einstellungen, gleiche Dateien (geprüft: Bild- und Tonspur
bitgenau gleich).

- **Container:** MKV, M2TS (Blu-ray), MP4, MOV, AVI. **Ton:** PCM, AAC, Dolby Digital, Dolby Digital Plus,
  DTS, TrueHD, Mono bis 7.1. **Bild:** 720p bis 2160p, 23,976 bis 60 fps.
- **Video-Codec:** Standard ist wie bisher H.264 8 Bit (Constrained Baseline). Zur Auswahl: H.264 10 Bit (High 10),
  Apple ProRes 422 HQ, MPEG-2 und FFV1 (verlustfrei), je nachdem, was der Container erlaubt. H.265, VP9 und AV1
  stehen ausgegraut da: Diese Encoder laufen in der Browser-Version von FFmpeg nicht (hängen bzw. fehlen).
- Infotafel am Anfang, Framezähler, Rauschteppich (rosa, weiß oder Sinus) als Hintergrund.
- **Prüfung** nach dem Erzeugen: Streams, jedes einzelne Bild, jeder Ton, Versatz, Pegel, Frequenz,
  Stille in ungenutzten Kanälen. Erst danach wird die Datei zum Speichern angeboten.
- Extras: Vorschau der Bilder (Infotafel, normales Bild, Blitz) und Knopf „Im Analysator öffnen“.
- Aufbau: Eingaben und Vorschau links, Knopf, Prüfbericht und Encoder-Angabe rechts in einem Kasten. Auf breiten Bildschirmen füllt die Seite das Fenster; gescrollt wird nur innerhalb der Kästen.

![A/V-Sync-Testgenerator](docs/img/av-sync.png)

## Audiogenerator

Erzeugt Testsignale als Audiodatei oder als MKV/M2TS mit Bild. Übernommen 1:1 aus dem Audio-Teil des bisherigen
Testdatei-Generators (geprüft: 21 Einstellungen, gleiche Dateien und gleiche Prüfberichte).

- **Signale:** Sinuston, Rauschen (rosa/weiß, Hoch-/Tiefpass, korreliert oder nicht), logarithmischer Sweep,
  Kanal-Ident (Ton läuft durch die Kanäle), Ton-Folge (Sync-Beeps, optional mit Rauschteppich), Bursts, digitale Stille.
- **Bursts:** Sinus-Burst (an/aus, optional mit Grundpegel in der Pause, z. B. für Kompressoren), geformter Burst
  (Sinus über n Perioden mit Hann-Fenster, z. B. 6,5 Perioden wie CEA-2010) und Rausch-Burst (rosa oder weiß).
  Prüfung: bei verlustfreien Formaten Sample für Sample gleich dem Soll-Signal; sonst Einsatz-Zeitpunkt,
  Pegel je Burst, Pegel in der Pause, Anzahl und Frequenz.
- **Formate:** WAV (PCM), FLAC, MP3, AAC (M4A), Dolby Digital, Dolby Digital Plus, DTS, TrueHD; Mono bis 7.1.
- **Mit Bild:** schwarz, Infotafel oder eigenes Bild, 720p oder 1080p.
- **Prüfung** nach dem Erzeugen: Länge, Stille vor dem Signal, Frequenz, Pegel, Kanalbelegung, Stille auf den übrigen Kanälen, Bild.
- Aufbau wie beim A/V-Sync-Testgenerator: Eingaben links, Vorschau der Kanäle in der Mitte, Prüfbericht rechts.

![Audiogenerator](docs/img/audiogenerator.png)

## Videogenerator

Erzeugt Testbilder und Bewegungstests als Videodatei und prüft sie danach.

- **Testbilder:** Farbbalken 75 % (EBU) und 100 %, SMPTE-Balken (nach RP 219, vereinfacht), 11 Graustufen,
  Verläufe (Grau, Rot, Grün, Blau), Auflösung/Schärfe (Linien 1 bis 8 Pixel), Konvergenzgitter,
  Sicherheitsbereiche (Action 93 %, Title 90 %, 4:3-Linien), PLUGE (−4 bis +4 %), Weiß-Clipping (95 bis 109 %).
- **Bewegung:** bewegter Balken, Lauftext (Ruckeln/Judder), Pendel (Bewegungsunschärfe). Optional Framezähler
  mit Timecode (Drop-Frame bei 29,97/59,94). Die Vorschau spielt die Bewegung in der gewählten Bildrate ab.
- **Local Dimming und Blooming (Mini-LED, OLED):** Weißfenster auf Schwarz (1 bis 100 % der Bildfläche, für
  Blooming und Helligkeitsbegrenzung), Sternenhimmel, Halo und Schattendetails (gleiche dunkle Felder neben einem
  hellen Kreis und am Rand, dazu ein Untertitel), ANSI-Schachbrett und ein bewegtes Weißquadrat auf Schwarz.
  Bei HDR10 haben die hellen Objekte 1000 cd/m².
- **Format:** SD bis UHD, 23,976 bis 120 Bilder/s, Vollbilder oder Halbbilder (1080i, 576i, 480i, oberes Halbbild
  zuerst), SDR, HDR10 (PQ, mit Mastering-Display und MaxCLL/MaxFALL) oder HLG, BT.709/BT.2020/BT.601, begrenzter oder
  voller Wertebereich, 8 oder 10 Bit, 4:2:0/4:2:2/4:4:4.
- **Codecs:** H.264, Apple ProRes, FFV1 (verlustfrei), MPEG-2; Container MKV, MP4, MOV, M2TS. Was nicht zusammenpasst,
  ist ausgegraut (z. B. ProRes nur 10 Bit, HDR10-Metadaten nur mit H.264).
- **Genauigkeit:** Die Testbilder werden hier als exakte Y'CbCr-Codewerte berechnet (Tabelle der Sollwerte unter der
  Vorschau); FFmpeg verkleinert nur noch die Farbauflösung und kodiert. Bewegungen verschieben ein Fenster über ein
  größeres Bild, jedes Bild bleibt also pixelgenau.
- **Prüfung:** Codec, Auflösung, Bildrate, Pixelformat, Wertebereich, Farbkennung, Halbbildfolge, Anzahl Bilder,
  Zeitstempel, HDR10-Metadaten (direkt aus dem Datenstrom gelesen) und die Codewerte aller Messfelder im ersten und
  letzten Bild, bei Bewegung auch die Position des Objekts. Verlustfrei (FFV1) muss jeder Wert exakt stimmen,
  verlustbehaftet gilt eine kleine Toleranz (H.264/ProRes ±1 bei 8 Bit bzw. ±3 bei 10 Bit, MPEG-2 ±2).

![Videogenerator mit dem Testbild „Halo und Schattendetails“](docs/img/videogenerator.png)

## Dolby Atmos & DTS:X

Atmos und DTS:X lassen sich mit freien Werkzeugen nicht erzeugen. Die Seite listet geprüftes Testmaterial aus
Originalquellen (Dolby-Dateien zum Laden, Spears & Munsil als Disc) und prüft geladene oder selbst ausgewählte
Dateien: Fingerabdruck (SHA-256), Spuren, Atmos-Kennung, vollständiges Decodieren, Pegel je Kanal und
Ton-zu-Blitz-Abstand. Die Links brauchen Internet, die Prüfung nicht.

## Harald

Harald wohnt im Knopf oben rechts. Ein Klick startet einen Rundgang durch das gerade offene Werkzeug.
Zieht man ihn auf etwas, erklärt er es: Einstellungen, Fachbegriffe, Messwerte und die Werte der geöffneten Datei,
zum Beispiel ob eine Bitrate für den Codec reicht oder welches Testsignal sich für welchen Test eignet.
Die Texte stehen in `src/suite/buddy.js` und `src/suite/facts.js`.

## Selbst bauen

Voraussetzung: [Node.js](https://nodejs.org) ab Version 18.

```sh
npm install      # lädt ffmpeg-core (ca. 31 MB) und die Schriften
npm run build    # baut alles nach dist/
```

Danach gibt es zwei Versionen:

- **`dist/audionalyst.html`**: eine einzige Datei (ca. 14 MB) mit allem drin, auch ffmpeg und den Schriften.
  Einfach doppelklicken, läuft ohne Internet und ohne Server. Der erste Start eines Werkzeugs dauert 1 bis 2 Sekunden,
  weil ffmpeg dabei entpackt wird.
- **`dist/index.html`** plus Worker- und ffmpeg-Dateien: die normale Version für einen Webserver
  (`npm run serve`, dann `http://localhost:8080`). Ein Doppelklick auf diese `index.html` reicht **nicht**.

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
| C | Messcursor ein/aus |
| A / B | Zeit-Cursor A bzw. B an die Mausposition |
| 1 / 2 / 3 | Wellenform / Beides / Spektrogramm |
| Pos1 / Ende | Anfang / Ende |

## Aufbau

```
src/suite/       Startseite, gemeinsame Kopfzeile, Umschalten zwischen den Werkzeugen
src/shared/      gemeinsam für alle Werkzeuge: Themes, Sprachen, Grund-CSS, Helfer, Asset-Lader
src/analyser/    der A/V-Analysator (Ansicht, Panels, Wiedergabe)
src/gen/         gemeinsam für die Generatoren: Codecs, Signale, ffmpeg-Ablauf, Prüfung, Bericht
src/avsync/      der A/V-Sync-Testgenerator
src/audiogen/    der Audiogenerator
src/videogen/    der Videogenerator
src/immersive/   die Seite Dolby Atmos & DTS:X
assets/          Schrift für die Infotafel im Video (DejaVu Sans Mono, Teilmenge)
src/core/        Byte-Helfer, FFT + Fensterfunktionen, MD5, PCM-Decoder
src/parsers/     eigene Container-Parser (WAV, AIFF, MP3, ADTS, FLAC, Ogg, MP4) für Details, die ffprobe nicht zeigt
src/analysis/    Messungen (Pegel, True Peak, Lautheit, Spektrum, ...), reines JavaScript ohne DOM
src/engine/      Anbindung an ffmpeg.wasm (läuft in einem Worker)
src/workers/     Worker für ffmpeg und für die Analyse
build.mjs        bündelt alles nach dist/
test/            Vergleichstests gegen ein lokal installiertes ffmpeg
docs/img/        Bilder für diese README (Screenshots, Haralds Begrüßung)
```

### Neues Theme hinzufügen

In `src/shared/themes.js` ein Objekt an die Liste `THEMES` anhängen (Name auf Deutsch und Englisch,
hell oder dunkel, und alle Farben aus `KEYS`). Es erscheint dann automatisch in der Auswahl aller Werkzeuge.

### Logo

Das Logo (`src/shared/logo.js`) wird aus den Theme-Farben gezeichnet und passt sich so jedem Theme an,
auch das Symbol im Browser-Tab.

### Texte und Sprachen

Im Code stehen die deutschen Texte, umschlossen von `t('…')`. Die englische Übersetzung steht in
`src/shared/lang-en.js` (deutscher Text → englischer Text). Fehlt ein Eintrag, bleibt der Text deutsch.

### Neues Werkzeug

Kachel in `TOOLS` in `src/suite/suite.js` auf `ready: true` setzen, eine `view.html` mit
`<section class="view" data-view="…">` anlegen, in `build.mjs` eintragen und das Werkzeug mit
`AA.suite.register({ id, init, show, hide, onTheme, onLang })` anmelden. Die Klassen aus
`src/shared/base.css` (Knöpfe, Auswahlfelder, Tabellen, Dialoge) sorgen für das gleiche Aussehen.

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

Copyright (C) 2026 Pepe64534

Audionalyst steht unter der GPL-3.0 oder später (siehe [`LICENSE`](LICENSE)). Es enthält ffmpeg.wasm
(`@ffmpeg/core`, GPL-2.0 oder später) mit FFmpeg und weiteren Bibliotheken, die Schriften IBM Plex
(SIL Open Font License) und DejaVu Sans Mono (Bitstream-Vera-/DejaVu-Lizenz). Die Schrift in Haralds Sprechblase
oben (Caveat, SIL Open Font License) steckt nur als Umriss in den Bildern.
Alle Lizenztexte, Versionen und die Fundstellen des Quelltexts stehen in
[`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).

### Haftungsausschluss und Marken

Audionalyst wird ohne jede Gewähr bereitgestellt, so wie es ist. Die Messwerte sind keine zertifizierte Messung und
ersetzen kein geprüftes Messgerät. Die Haftung ist im Rahmen der GPL ausgeschlossen (Abschnitte 15 und 16).

Dolby, Dolby Atmos, DTS, DTS:X, Apple ProRes und weitere genannte Namen sind Marken ihrer jeweiligen Inhaber.
Sie werden nur beschreibend verwendet, um Dateiformate zu benennen. Audionalyst ist nicht mit diesen Firmen
verbunden und wird von ihnen weder unterstützt noch empfohlen. Für einige Codecs (zum Beispiel H.264, H.265,
AC-3, DTS) können in manchen Ländern Patente gelten. Wer die Software nutzt oder weitergibt, prüft das selbst.
