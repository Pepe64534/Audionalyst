/* Harald: a small hand-drawn guide. A button left of the language menu starts a tour of the open tool:
   Harald jumps out of the button, flies to each important control, points at it and explains it in a speech bubble.
   Plain SVG + CSS + JS (works offline, in Chrome, Firefox and Safari). With "reduce motion" he fades instead of flying. */
(function (AA) {
  'use strict';
  const t = (s, v) => AA.t(s, v);
  const SIZE = 132;                // Harald's box on screen (px); the drawing uses a 240×220 view box
  const VB = { x: -20, y: -10, w: 240, h: 220 }, K = SIZE / VB.w;

  /* ---------------- drawing (hand-drawn look: seeded wobble, so the lines stay the same) ---------------- */
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  function wob(pts, j = 1.6, closed = true) {
    const P = pts.map(([x, y]) => [x + rnd() * j, y + rnd() * j]), n = P.length;
    const g = (i) => P[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
    let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
      d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d + (closed ? 'Z' : '');
  }
  function box(cx, cy, w, h, r) {
    const pts = [];
    for (const [x, y, a0] of [[cx + w / 2 - r, cy - h / 2 + r, -90], [cx + w / 2 - r, cy + h / 2 - r, 0], [cx - w / 2 + r, cy + h / 2 - r, 90], [cx - w / 2 + r, cy - h / 2 + r, 180]])
      for (let i = 0; i <= 10; i++) { const a = (a0 + i * 9) * Math.PI / 180; pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]); }
    return pts;
  }
  const PATHS = (() => {
    seed = 3;
    const body = wob(box(100, 108, 120, 110, 34), 2.4), body2 = wob(box(101, 107, 116, 108, 32), 3.2), ant = wob([[100, 53], [99, 36]], 0.8, false);
    seed = 21;
    const gl = wob(box(80, 96, 30, 26, 10), 0.8), gr = wob(box(120, 96, 30, 26, 10), 0.8);
    seed = 5;
    const legL = wob([[84, 163], [82, 178]], 0.6, false), legR = wob([[116, 163], [118, 178]], 0.6, false);
    return { body, body2, ant, gl, gr, legL, legR };
  })();
  const JIT = Array.from({ length: 15 }, (_, i) => Math.sin(i * 2.3) * 0.6); // fixed small unevenness of the mouth line
  function mouthPath(x0, x1, y, smile, amp, per, ph) {
    let d = '';
    for (let i = 0; i <= 14; i++) { const u = i / 14, x = x0 + (x1 - x0) * u, yy = y + smile * Math.sin(Math.PI * u) + amp * Math.sin(ph + u * Math.PI * 2 * per) * Math.sin(Math.PI * u) + JIT[i]; d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + yy.toFixed(1); }
    return d;
  }
  function svg() {
    return `<svg viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" aria-hidden="true">
      <ellipse class="hs" cx="100" cy="200" rx="40" ry="6"/>
      <g class="hb">
        <path class="hf" d="${PATHS.body}"/><path class="hl" d="${PATHS.body}" stroke-width="4.5"/><path class="hl" d="${PATHS.body2}" stroke-width="2" opacity=".55"/>
        <path class="hl" d="${PATHS.ant}" stroke-width="4.5"/><circle class="hl" cx="99" cy="30" r="6" stroke-width="4"/>
        <path class="hg" d="${PATHS.gl}" stroke-width="4.5"/><path class="hg" d="${PATHS.gr}" stroke-width="4.5"/><path class="hl" d="M95 94 Q100 90 105 94" stroke-width="4"/>
        <g class="eyes"><ellipse class="hp" cx="82" cy="98" rx="5.2" ry="5.6"/><ellipse class="hp" cx="122" cy="98" rx="5.2" ry="5.6"/></g>
        <g class="happy" style="display:none"><path class="hl" d="M72 100 Q80 90 88 100" stroke-width="4.5"/><path class="hl" d="M112 100 Q120 90 128 100" stroke-width="4.5"/></g>
        <path class="hl brows" d="" stroke-width="4"/>
        <path class="hl mouth" d="" stroke-width="4.5"/>
        <path class="hl armL" d="" stroke-width="4.5"/><path class="hl armR" d="" stroke-width="4.5"/>
        <path class="hl" d="${PATHS.legL}" stroke-width="4.5"/><path class="hl" d="${PATHS.legR}" stroke-width="4.5"/>
        <text class="ht" x="150" y="44" style="display:none">?</text>
        <path class="hr" d="M147 40 Q155 47 148 55 M169 40 Q161 47 168 55 M150 37 Q158 44 166 37 M150 58 Q158 51 166 58" stroke-width="4.5" style="display:none"/>
      </g></svg>`;
  }

  /* ---------------- state and animation ---------------- */
  const H = { el: null, btn: null, bub: null, spot: null, on: false, x: 0, y: 0, rot: 0, sx: 1, sy: 1, scale: 0, flying: false,
    expr: 'idle', talk: 0, madUntil: 0, look: { x: 0, y: 0 }, point: null, raf: 0, t0: 0, stops: [], i: 0, token: 0 };
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const ease = (u) => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  function tween(ms, fn) { return new Promise(res => { const a = performance.now(); const step = (n) => { const u = Math.min(1, (n - a) / ms); fn(u); if (u < 1) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); }); }

  // arm from the shoulder (x, y) towards the angle a (radians, screen coordinates), with a small hand
  function arm(x, y, a, len = 30) {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len, mx = (x + ex) / 2 - Math.sin(a) * 4, my = (y + ey) / 2 + Math.cos(a) * 4;
    const h1 = a + 2.4, h2 = a - 2.4;
    return `M${x} ${y} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)} M${(ex + Math.cos(h1) * 7).toFixed(1)} ${(ey + Math.sin(h1) * 7).toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)} L${(ex + Math.cos(h2) * 7).toFixed(1)} ${(ey + Math.sin(h2) * 7).toFixed(1)}`;
  }
  function frame(now) {
    if (!H.on && H.scale <= 0) { H.raf = 0; return; }
    const s = (now - H.t0) / 1000, q = (c) => H.el.querySelector(c);
    // shaken while dragged: angry until he was held still for a moment
    if (H.drag && H.dst) calmOnTarget(H.dst, now); // also when he is held still over something
    const ex = H.drag && now < H.madUntil ? 'angry' : H.expr, talk = H.talk, mad = ex === 'angry';
    H.el.classList.toggle('mad', mad); H.bub.classList.toggle('mad', mad && H.bub.classList.contains('show'));
    // mouth: a sine wave that swings while Harald talks
    const amp = ex === 'wow' ? 7 : 1.6 + talk * (2.5 + 3 * Math.abs(Math.sin(s * 9))), ph = s * (talk ? 14 : 2.5);
    q('.mouth').setAttribute('d', mad ? mouthPath(80, 120, 138, -9, 1.2 + talk * 2, 3, s * 30) : ex === 'wow' ? mouthPath(90, 110, 134, 0, 7, 1, 1.6 + Math.sin(s * 3) * 0.3) : ex === 'happy' ? mouthPath(74, 126, 126, 9, 2 + talk * 2, 1.5, ph) : ex === 'think' ? mouthPath(82, 118, 132, -1, 2, 1, 0) : mouthPath(74, 126, 130, 5, amp, 2, ph));
    // eyes: look towards the target, blink now and then
    const bl = (now - H.t0) % 3900, blink = bl > 3700 ? Math.sin((bl - 3700) / 200 * Math.PI) : 0;
    q('.eyes').style.display = ex === 'happy' ? 'none' : ''; q('.happy').style.display = ex === 'happy' ? '' : 'none';
    [...H.el.querySelectorAll('.hp')].forEach((e, i) => {
      e.setAttribute('cx', ((i ? 120 : 80) + 2 + H.look.x * 5).toFixed(1)); e.setAttribute('cy', (97 + H.look.y * 4).toFixed(1));
      if (mad) e.setAttribute('cy', (100 + H.look.y * 2).toFixed(1));
      const big = ex === 'wow' ? 1.35 : mad ? 0.8 : 1; e.setAttribute('rx', (5.2 * big).toFixed(2)); e.setAttribute('ry', (5.6 * big * (1 - 0.9 * blink)).toFixed(2));
    });
    q('.brows').setAttribute('d', mad ? 'M64 70 L93 85 M107 85 L136 70' : ex === 'wow' ? 'M68 72 Q80 64 92 70 M108 70 Q120 64 132 72' : ex === 'think' ? 'M68 80 L90 82 M110 74 Q120 68 132 74' : ex === 'explain' ? 'M68 76 L90 73 M110 73 L132 76' : '');
    q('.ht').style.display = ex === 'think' ? '' : 'none';
    q('.hr').style.display = mad && (s * 3) % 1 < 0.7 ? '' : 'none';
    // arms: wave, point at the target, or hang loosely
    const wave = Math.sin(s * 10) * 0.35;
    let aL = Math.PI * 0.75, aR = Math.PI * 0.25 + Math.sin(s * 2) * 0.05;
    if (ex === 'wave') aR = -Math.PI * 0.35 + wave;
    if (ex === 'happy' || ex === 'wow') { aL = -Math.PI * 0.72 + wave * 0.3; aR = -Math.PI * 0.28 - wave * 0.3; }
    if (mad) { const f = Math.sin(s * 24) * 0.28; aL = -Math.PI * 0.7 + f; aR = -Math.PI * 0.3 - f; } // shakes his fists
    else if (H.drag) { aL = -Math.PI * 0.8 + Math.sin(s * 7) * 0.12; aR = -Math.PI * 0.2 - Math.sin(s * 7 + 1) * 0.12; }
    else if (H.point != null) { if (Math.cos(H.point) >= 0) aR = H.point; else aL = H.point; }
    q('.armL').setAttribute('d', arm(40, 116, aL)); q('.armR').setAttribute('d', arm(160, 112, aR));
    // while dragged: follow the pointer with a little lag and lean into the movement
    if (H.drag) {
      const vx = (H.tx - H.x) * 0.3; H.x += vx; H.y += (H.ty - H.y) * 0.3;
      H.rot += (Math.max(-20, Math.min(20, vx * 1.6)) - H.rot) * 0.25; H.scale = Math.min(1, H.scale + 0.1);
    }
    // position: gentle hovering when not flying
    const bob = H.flying || H.drag || reduce() ? 0 : Math.sin(s * 2.2) * 3;
    const shiver = mad && !reduce() ? Math.sin(s * 70) * 1.6 : 0; // trembling with rage
    H.el.style.transform = `translate(${(H.x - SIZE / 2 + shiver).toFixed(1)}px, ${(H.y - SIZE / 2 + bob).toFixed(1)}px) rotate(${H.rot.toFixed(2)}deg) scale(${(H.scale * H.sx).toFixed(3)}, ${(H.scale * H.sy).toFixed(3)})`;
    H.el.querySelector('.hs').style.opacity = H.flying ? 0.15 : 0.5;
    H.raf = requestAnimationFrame(frame);
  }
  function startLoop() { if (!H.raf) { H.t0 = H.t0 || performance.now(); H.raf = requestAnimationFrame(frame); } }

  async function flyTo(x, y, tok) {
    if (reduce()) {
      await tween(160, (u) => { H.el.style.opacity = String(1 - u); });
      H.x = x; H.y = y; await tween(200, (u) => { H.el.style.opacity = String(u); }); return;
    }
    const x0 = H.x, y0 = H.y, dist = Math.hypot(x - x0, y - y0); if (dist < 4) return;
    const ms = Math.max(550, Math.min(1250, 350 + dist * 0.9));
    const cx = (x0 + x) / 2 + (y - y0) * 0.2, cy = Math.min(y0, y) - Math.min(180, 60 + dist * 0.25);
    H.flying = true; H.point = null; H.expr = 'idle';
    await tween(ms, (u) => {
      if (tok !== H.token) return;
      const e = ease(u), a = 1 - e;
      const nx = a * a * x0 + 2 * a * e * cx + e * e * x, ny = a * a * y0 + 2 * a * e * cy + e * e * y;
      const vx = nx - H.x; H.x = nx; H.y = ny;
      H.rot = Math.max(-16, Math.min(16, vx * 1.3));
      const sp = Math.sin(u * Math.PI); H.sx = 1 + sp * 0.1; H.sy = 1 - sp * 0.08;
      H.look = { x: Math.sign(x - x0) * 0.9, y: Math.sign(y - y0) * 0.4 };
    });
    await tween(240, (u) => { if (tok !== H.token) return; const k = Math.sin(u * Math.PI); H.sx = 1 + k * 0.12; H.sy = 1 - k * 0.12; H.rot *= 0.75; });
    if (tok !== H.token) { H.sx = H.sy = 1; return; }
    H.rot = 0; H.sx = H.sy = 1; H.flying = false;
  }

  /* ---------------- tour stops ---------------- */
  // el: selector(s) of the element to explain (first visible one; an array of several is shown as one area)
  const VIEW = (s) => () => document.querySelector(`.view[data-view="${AA.suite.current}"] ${s}`);
  const TOURS = {
    home: [
      { expr: 'wave', title: 'Hallo, ich bin Harald!', text: 'Ich zeige dir kurz, was es hier gibt. Weiter geht es mit „Weiter“ oder der Pfeiltaste, mit Esc hörst du auf.' },
      { el: '#homeTools', title: 'Die Werkzeuge', text: 'Jede Kachel öffnet ein Werkzeug: den A/V-Analysator zum Messen und die Generatoren für Testtöne, Testbilder und A/V-Sync-Videos.' },
      { el: '#homeTools .tool', title: 'A/V-Analysator', text: 'Das ist das Herzstück: Hier öffnest du Audio- und Videodateien und misst sie genau. Dort habe ich dir noch mehr zu erzählen.' },
      { el: '#homeLinks', title: '3D-Audio', text: 'Hier geht es zu den Testdateien und Infos für Dolby Atmos und DTS:X.' },
      { el: ['#suiteLang', '#suiteTheme'], title: 'Sprache und Aussehen', text: 'Oben rechts wählst du die Sprache und das Farbschema, zum Beispiel hell oder dunkel.' },
      { end: true, expr: 'happy', title: 'Das war’s schon!', text: 'Wenn du mich wieder brauchst, klick einfach hier auf mich. Oder zieh mich auf etwas, das du nicht kennst, dann erkläre ich es dir.' },
    ],
    analyser: [
      { expr: 'wave', title: 'Hallo, ich bin Harald!', text: 'Ich zeige dir die wichtigsten Knöpfe im A/V-Analysator. Weiter geht es mit „Weiter“ oder der Pfeiltaste, mit Esc hörst du auf.' },
      { el: '#bOpen', title: 'Dateien öffnen', text: 'Hier öffnest du Audio- und Videodateien. Du kannst sie auch einfach ins Fenster ziehen. Alles bleibt auf deinem Rechner.' },
      { el: '.view[data-view="analyser"] aside.files', title: 'Geöffnete Dateien', text: 'Alle geöffneten Dateien stehen hier. Ein Klick wechselt zwischen ihnen. Mit « klappst du die Leiste ein.' },
      { el: '#bPlay', title: 'Abspielen', text: 'Dieser Knopf startet und stoppt die Wiedergabe, auch mit der Leertaste. Ist ein Bereich markiert, wird nur dieser gespielt.' },
      { el: '#bFollow', title: 'Folgen', text: 'Hier legst du fest, ob die Ansicht beim Abspielen mitläuft: seitenweise, mittig oder gar nicht.' },
      { el: '#lcd', title: 'Zeitanzeige', text: 'Zeigt die aktuelle Position. Ein Klick wechselt das Format, zum Beispiel Sekunden oder Samples.' },
      { el: ['#bZin', '#bZfit'], title: 'Zoom', text: 'Mit diesen Knöpfen vergrößerst und verkleinerst du die Ansicht, zoomst auf die Auswahl oder zeigst die ganze Datei. Mit dem Mausrad zoomst du direkt in der Ansicht.' },
      { el: '#bCurs', title: 'Messcursor', text: 'Damit schaltest du die Messcursor ein. Mit ihnen misst du Zeitabstände, Pegel und Frequenzen.' },
      { el: '#segMode', title: 'Ansicht', text: 'Hier wählst du, ob die Wellenform, das Spektrogramm oder beides untereinander zu sehen ist.' },
      { el: '#bCh', title: 'Spuren', text: 'Hier blendest du Kanäle, die Bildleiste, die Helligkeitslinie und die Frames-Spur ein und aus.' },
      { el: ['#empty .drop', '#cvOv'], title: 'Die Ansicht', text: 'Ein Klick setzt den Cursor, Ziehen markiert einen Bereich. Die Trennlinien zwischen den Zeilen kannst du mit der Maus verschieben.' },
      { el: '.view[data-view="analyser"] .side .tabs', title: 'Infos und Messwerte', text: 'Rechts stehen Datei-Infos, Messwerte wie Lautheit und True Peak, das Spektrum, die Cursorwerte und bei Videos der Reiter „Bild“.' },
      { el: '#bSettings', title: 'Einstellungen', text: 'Hier stellst du Clipping-Schwelle, Zeitformat und weitere Messdetails ein.' },
      { el: ['#suiteLang', '#suiteTheme'], title: 'Sprache und Aussehen', text: 'Oben rechts wählst du die Sprache und das Farbschema.' },
      { end: true, expr: 'happy', title: 'Viel Spaß beim Messen!', text: 'Wenn du mich wieder brauchst, klick einfach hier auf mich. Oder zieh mich auf etwas, das du nicht kennst, dann erkläre ich es dir.' },
    ],
    gen: [
      { expr: 'wave', title: 'Hallo, ich bin Harald!', text: 'Mit diesem Werkzeug erzeugst du Testdateien. Ich zeige dir kurz, wie es geht.' },
      { el: VIEW('form.set'), title: 'Einstellungen', text: 'Hier stellst du das Testsignal ein. Jede Änderung siehst du sofort in der Vorschau.' },
      { el: VIEW('.pic'), title: 'Vorschau', text: 'Hier siehst oder hörst du die Datei schon, bevor du sie erzeugst.' },
      { el: VIEW('.actions .b.primary'), title: 'Erzeugen und prüfen', text: 'Dieser Knopf erzeugt die Datei auf deinem Rechner und prüft sie danach selbst. Das Ergebnis steht darunter.' },
      { el: ['#suiteLang', '#suiteTheme'], title: 'Sprache und Aussehen', text: 'Oben rechts wählst du die Sprache und das Farbschema.' },
      { end: true, expr: 'happy', title: 'Das war’s schon!', text: 'Wenn du mich wieder brauchst, klick einfach hier auf mich. Oder zieh mich auf etwas, das du nicht kennst, dann erkläre ich es dir.' },
    ],
    immersive: [
      { expr: 'wave', title: 'Hallo, ich bin Harald!', text: 'Hier dreht sich alles um 3D-Audio mit Dolby Atmos und DTS:X.' },
      { el: VIEW('.card'), title: 'Testdateien und Infos', text: 'In den Karten findest du Testdateien und Erklärungen, was dein Gerät dafür können muss.' },
      { el: '#m_check', title: 'Datei prüfen', text: 'Hier prüfst du eine heruntergeladene Datei, auch ganz ohne Internet.' },
      { end: true, expr: 'happy', title: 'Das war’s schon!', text: 'Wenn du mich wieder brauchst, klick einfach hier auf mich. Oder zieh mich auf etwas, das du nicht kennst, dann erkläre ich es dir.' },
    ],
  };
  TOURS['audio-generator'] = TOURS['video-generator'] = TOURS['av-sync'] = TOURS.gen;

  function visible(e) {
    if (!e || !e.getClientRects().length) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
    for (let p = e; p; p = p.parentElement) { if (p.hidden) return false; const cs = getComputedStyle(p); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return false; }
    return true;
  }
  function find1(s) { if (typeof s === 'function') { const e = s(); return visible(e) ? e : null; } return [...document.querySelectorAll(s)].find(visible) || null; }
  function rectOf(stop) {
    if (stop.end) { const r = H.btn.getBoundingClientRect(); return r; }
    if (stop.rect) return stop.rect();
    if (stop.node) return stop.node.isConnected && visible(stop.node) ? stop.node.getBoundingClientRect() : null;
    if (!stop.el) return null;
    const list = Array.isArray(stop.el) ? stop.el : [stop.el];
    if (Array.isArray(stop.el) && stop.el.length === 2 && typeof stop.el[0] === 'string' && stop.el[0].startsWith('#') && stop.el[1].startsWith('#') && !/drop|cvOv/.test(stop.el[0])) {
      // two corners of one area (e.g. first and last zoom button)
      const a = find1(stop.el[0]), b = find1(stop.el[1]); if (!a || !b) return null;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return { left: Math.min(ra.left, rb.left), top: Math.min(ra.top, rb.top), right: Math.max(ra.right, rb.right), bottom: Math.max(ra.bottom, rb.bottom), width: Math.max(ra.right, rb.right) - Math.min(ra.left, rb.left), height: Math.max(ra.bottom, rb.bottom) - Math.min(ra.top, rb.top) };
    }
    for (const s of list) { const e = find1(s); if (e) return e.getBoundingClientRect(); }
    return null;
  }

  /* ---------------- bubble and placement ---------------- */
  function layout(stop, r) {
    const b = H.bub, bw = b.offsetWidth, bh = b.offsetHeight, W = innerWidth, Hh = innerHeight, m = 12, gap = 16, hw = SIZE * 0.62;
    let bx, by, side;
    if (!r) { bx = (W - bw) / 2 + hw / 2; by = Math.max(80, (Hh - bh) / 2 - 40); side = 'left'; }
    else {
      const cx = (r.left + r.right) / 2;
      const below = r.bottom + gap, above = r.top - gap - bh;
      // big areas (the whole view, a panel): bubble inside, near the top
      if (r.height > Hh * 0.45 || r.width > W * 0.6 && r.height > 160) { by = Math.max(m, r.top + 24); bx = Math.min(W - bw - m - hw, Math.max(m + hw, cx - bw / 2)); }
      else if (below + bh < Hh - m) { by = below; bx = cx - bw / 2; }
      else if (above > m) { by = above; bx = cx - bw / 2; }
      else { by = Math.max(m, Math.min(Hh - bh - m, r.top)); bx = r.left - bw - gap - hw > m ? r.left - bw - gap - hw : r.right + gap + hw; }
      bx = Math.max(m + hw, Math.min(W - bw - m - hw, bx));
      side = bx + bw / 2 > W / 2 ? 'left' : 'right';
      if (side === 'right' && bx + bw + hw + m > W) side = 'left';
      if (side === 'left' && bx - hw < m) side = 'right';
    }
    b.style.left = bx + 'px'; b.style.top = by + 'px';
    b.dataset.side = side;
    const hx = side === 'left' ? bx - hw * 0.78 : bx + bw + hw * 0.78, hy = by + Math.min(bh - 20, 46);
    return { hx, hy, bx, by, bw, bh };
  }
  function showSpot(r) {
    const s = H.spot;
    if (!r) { s.style.opacity = '0'; return; }
    const pad = 6;
    Object.assign(s.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + 2 * pad + 'px', height: r.height + 2 * pad + 'px', opacity: '1' });
  }
  const tx = (stop, k) => stop.raw ? stop[k] : t(stop[k], stop.v);
  function fillBubble(stop, n, total) {
    const last = n === total - 1, esc = AA.ui.esc;
    const foot = H.mode === 'explain'
      ? `<span class="hbn">${esc(t('Zieh mich auf etwas anderes'))}</span><button type="button" class="b primary" data-h="next">${esc(t('Danke!'))}</button>`
      : `<span class="hbn">${n + 1} / ${total}</span>
      ${n > 0 ? `<button type="button" class="b" data-h="back">${esc(t('Zurück'))}</button>` : ''}
      <button type="button" class="b primary" data-h="next">${esc(t(last ? 'Fertig' : 'Weiter'))}</button>`;
    H.bub.innerHTML = `<div class="hbt">${esc(tx(stop, 'title'))}</div><div class="hbx"></div>
      <div class="hbf">${foot}</div>
      <button type="button" class="hbc" data-h="close" title="${AA.ui.esc(t('Rundgang beenden (Esc)'))}" aria-label="${AA.ui.esc(t('Rundgang beenden (Esc)'))}">×</button>`;
  }
  async function typeText(stop, tok) {
    const el = H.bub.querySelector('.hbx'), txt = tx(stop, 'text');
    H.talk = 1;
    if (reduce()) el.textContent = txt;
    else for (let i = 1; i <= txt.length; i += 2) { if (tok !== H.token) return; el.textContent = txt.slice(0, i); await sleep(16); }
    el.textContent = txt;
    await sleep(Math.min(1400, txt.length * 6));
    if (tok === H.token) H.talk = 0;
    // after scolding he calms down again
    if (stop.expr === 'angry') { await sleep(2600); if (tok === H.token && H.expr === 'angry') H.expr = 'explain'; }
  }

  /* ---------------- drag Harald onto something: he explains it ---------------- */
  // parts of the page, checked from the dropped-on element upwards (first match wins)
  const PARTS = [
    // header
    ['.hbtn', 'Das bin ich!', 'Ein Klick startet meinen Rundgang. Du kannst mich auch aus dem Knopf ziehen und auf etwas fallen lassen, dann erkläre ich es dir.'],
    ['#suiteHome, #suiteHomeBtn', 'Startseite', 'Dieser Knopf bringt dich zurück zur Übersicht mit allen Werkzeugen.'],
    ['#suiteCrumb', 'Wo du gerade bist', 'Hier siehst du, welches Werkzeug gerade offen ist.'],
    ['#suiteLang', 'Sprache', 'Hier stellst du die Sprache ein. „Automatisch“ übernimmt die Sprache deines Browsers.'],
    ['#suiteTheme', 'Farbschema', 'Hier wählst du das Aussehen, zum Beispiel hell oder dunkel. „Automatisch“ folgt der Einstellung deines Systems.'],
    ['#suiteFull', 'Vollbild', 'Damit zeigst du Audionalyst über den ganzen Bildschirm. Mit Esc oder demselben Knopf geht es zurück.'],
    // home
    ['#homeTools a.tool[href="#analyser"]', 'A/V-Analysator', 'Dieses Werkzeug öffnet Audio- und Videodateien und misst sie genau: Pegel, Lautheit, Spektrum, Videobilder, Bitrate und HDR.'],
    ['#homeTools a.tool[href="#audio-generator"]', 'Audiogenerator', 'Dieses Werkzeug erzeugt Testtöne, Sweeps, Rauschen und Kanal-Idents als Datei, in vielen Formaten und Kanal-Layouts.'],
    ['#homeTools a.tool[href="#video-generator"]', 'Videogenerator', 'Dieses Werkzeug erzeugt Testbilder und Testvideos, zum Beispiel Farbbalken, Bewegungstests oder HDR10.'],
    ['#homeTools a.tool[href="#av-sync"]', 'A/V-Sync-Testgenerator', 'Dieses Werkzeug erzeugt Videos, in denen ein Blitz und ein Piepton genau gleichzeitig kommen. Damit misst du, ob Bild und Ton bei deinem Gerät zusammenpassen.'],
    ['#homeLinks a', '3D-Audio', 'Hier findest du Testdateien und Infos für Dolby Atmos und DTS:X.'],
    // analyser: toolbar
    ['#bOpen, #bOpen2, #bOpenR', 'Dateien öffnen', 'Damit öffnest du Audio- und Videodateien. Sie werden nur auf deinem Rechner gelesen, nichts wird hochgeladen.'],
    ['#bStart', 'Zum Anfang', 'Dieser Knopf setzt den Cursor an den Anfang der Datei (Taste Pos1).'],
    ['#bPlay', 'Abspielen', 'Dieser Knopf startet und pausiert die Wiedergabe (Leertaste). Ist ein Bereich markiert, wird nur dieser gespielt.'],
    ['#bStop', 'Stopp', 'Dieser Knopf hält die Wiedergabe an und springt zurück zum Cursor.'],
    ['#bLoop', 'Schleife', 'Damit wird der markierte Bereich immer wieder abgespielt (Taste L).'],
    ['#bFollow, #followMenu', 'Folgen', 'Hier legst du fest, ob die Ansicht beim Abspielen mitläuft: seitenweise, mittig oder gar nicht.'],
    ['#lcdTime', 'Zeitanzeige', 'Hier steht die Position des Cursors oder der Wiedergabe. Ein Klick wechselt das Format, zum Beispiel zu Sekunden, Samples oder Timecode.'],
    ['#lcdRate', 'Samplerate', 'Das ist die Samplerate. So oft pro Sekunde wird das Audiosignal abgetastet, bei 48 kHz zum Beispiel 48.000-mal.'],
    ['#lcdCh', 'Kanäle', 'Hier steht, wie viele Audiokanäle die Datei hat.'],
    ['#bZin', 'Vergrößern', 'Dieser Knopf zoomt in die Ansicht hinein (Taste +). Mit dem Mausrad geht das auch direkt in der Ansicht.'],
    ['#bZout', 'Verkleinern', 'Dieser Knopf zoomt aus der Ansicht heraus (Taste −).'],
    ['#bZsel', 'Auf Auswahl zoomen', 'Damit zeigt die Ansicht genau den markierten Bereich (Taste Z).'],
    ['#bZfit', 'Ganze Datei', 'Damit zeigt die Ansicht die ganze Datei auf einmal (Taste F).'],
    ['#bCurs', 'Messcursor', 'Damit schaltest du die Messcursor ein (Taste C). A und B messen die Zeit, Y1 und Y2 den Pegel, F1 und F2 die Frequenz. Die Werte stehen im Reiter „Cursor“.'],
    ['#vol', 'Lautstärke', 'Die Lautstärke gilt nur für das Abhören. Sie ändert nichts an der Datei und an keiner Messung.'],
    ['#bSettings', 'Einstellungen', 'Hier stellst du Clipping-Schwelle, RMS-Art, Zeitformat, Stille-Erkennung und weitere Messdetails ein.'],
    // analyser: file list and view controls
    ['#bAdd', 'Datei hinzufügen', 'Damit öffnest du weitere Dateien zusätzlich zu den schon geöffneten.'],
    ['#bColL', 'Leiste einklappen', 'Damit klappst du die Dateileiste ein, und die Ansicht bekommt mehr Platz.'],
    ['#flist .fi, #flist > *', 'Geöffnete Datei', 'Ein Klick zeigt diese Datei. Das × schließt sie wieder.'],
    ['#engineState', 'Decoder', 'Hier siehst du, ob ffmpeg geladen ist. ffmpeg läuft im Browser und liest fast jedes Audio- und Videoformat.'],
    ['#segMode', 'Ansicht', 'Hier wählst du, ob die Wellenform, das Spektrogramm oder beides untereinander zu sehen ist.'],
    ['#bCh, #chMenu', 'Spuren', 'Hier blendest du einzelne Kanäle, die Bildleiste, die Helligkeitslinie und die Frames-Spur ein und aus.'],
    ['#ampScale', 'Amplitude', 'Linear zeigt die Wellenform wie sie ist. dB zeigt auch leise Stellen gut, weil die Skala logarithmisch ist.'],
    ['#specSize', 'FFT-Größe', 'Eine größere FFT trennt Frequenzen feiner, zeigt die Zeit aber gröber. Eine kleinere FFT ist zeitlich genauer, trennt die Frequenzen aber gröber.'],
    ['#specWin', 'Fensterfunktion', 'Die Fensterfunktion formt jeden Ausschnitt vor der FFT. Blackman-Harris trennt laute und leise Töne gut, Flat-Top misst Pegel am genauesten, und Rechteck ist am schärfsten, verschmiert aber am meisten.'],
    ['#specScale', 'Frequenzachse', 'Linear gibt allen Frequenzen gleich viel Platz. Log gibt tiefen Tönen mehr Platz, so wie wir hören.'],
    ['#specRange', 'Dynamikbereich', 'Der Dynamikbereich legt fest, wie viele dB unter dem Maximum noch Farbe bekommen. Mit mehr dB siehst du auch sehr leises Rauschen.'],
    ['#specMap', 'Farben', 'Das ist die Farbskala des Spektrogramms. Hell bedeutet laut, dunkel bedeutet leise.'],
    ['#curBar', 'Cursorwerte', 'Hier stehen die Werte der Messcursor. Du kannst sie auch direkt eintippen.'],
    ['#overview', 'Übersicht', 'Hier siehst du die ganze Datei im Kleinen. Der helle Rahmen zeigt, welcher Teil gerade groß zu sehen ist. Klicken oder Ziehen verschiebt die Ansicht.'],
    ['#cvRuler', 'Zeitleiste', 'Das ist die Zeitachse der Ansicht im gewählten Zeitformat.'],
    ['#stCursor', 'Cursor', 'Hier steht, wo der Cursor gerade ist.'],
    ['#stHover', 'Maus', 'Hier stehen Zeit und Wert genau unter der Maus.'],
    ['#stSel', 'Auswahl', 'Hier stehen Anfang, Ende und Länge des markierten Bereichs.'],
    ['#stZoom', 'Zoom', 'Hier steht, wie viele Samples auf einen Bildschirmpunkt kommen.'],
    ['#empty .drop', 'Hier geht es los', 'Zieh eine Audio- oder Videodatei hierher oder klick auf „Dateien öffnen“.'],
    // analyser: side panel
    ['.tab[data-tab="info"]', 'Info', 'Hier steht alles über die Datei: Format, Codec, Kanäle, Bitrate, Video, HDR, Tags und Hinweise auf Auffälligkeiten.'],
    ['.tab[data-tab="meas"]', 'Messwerte', 'Hier stehen Pegel je Kanal, True Peak, Lautheit nach EBU R128, Stereo-Werte und Stille. Bei einer Auswahl gelten die Werte nur für diesen Bereich.'],
    ['.tab[data-tab="spec"]', 'Spektrum', 'Hier siehst du, wie stark jede Frequenz am Cursor oder in der Auswahl ist, mit einer Liste der stärksten Spitzen.'],
    ['.tab[data-tab="cur"]', 'Cursor', 'Hier stehen die Werte der Messcursor: Zeitabstand, Pegelunterschied und Frequenzen.'],
    ['.tab[data-tab="pic"]', 'Bild', 'Hier siehst du das Videobild am Cursor mit Waveform-Monitor, Vektorskop und Histogramm.'],
    ['.tab[data-tab="ff"]', 'ffmpeg', 'Hier wird die Datei zur Kontrolle ein zweites Mal mit ffmpeg gemessen, und die Werte werden verglichen.'],
    ['#bColR, #sideHandle', 'Leiste einklappen', 'Damit klappst du die rechte Leiste ein oder aus.'],
    ['#cvLoud', 'Lautheitsverlauf', 'Hier siehst du die Lautheit über die Zeit: Short-term als Linie, Momentary als Fläche.'],
    ['#cvVec', 'Vektorskop', 'Das Vektorskop zeigt die Farben des Bildes als Punkte. Die Richtung ist der Farbton, der Abstand zur Mitte die Sättigung. Die Kästchen sind die Ziele für Farbbalken, die Linie zeigt Hauttöne.'],
    ['#cvHist', 'Histogramm', 'Das Histogramm zeigt, wie viele Pixel welche Helligkeit haben. Stapeln sich viele ganz links oder rechts, ist das Bild abgeschnitten.'],
    ['#dlgSettings', 'Einstellungen', 'Hier stellst du ein, wie gemessen und angezeigt wird. Die Änderungen gelten sofort.'],
    // generators
    ['.view.gen .actions .b.primary, #a_go, #g_go, #v_go', 'Erzeugen und prüfen', 'Dieser Knopf erzeugt die Datei auf deinem Rechner und misst sie danach selbst nach. Ob alles stimmt, steht darunter.'],
    ['.sum', 'Zusammenfassung', 'Hier stehen die wichtigsten Daten der Datei, die gleich erzeugt wird.'],
    ['.msgs', 'Hinweise', 'Hier steht, wenn eine Einstellung nicht passt oder etwas zu beachten ist.'],
    ['.gstatus', 'Fortschritt', 'Hier siehst du, was gerade passiert und wie weit das Erzeugen ist.'],
    ['.grep', 'Prüfbericht', 'Die Datei wurde nach dem Erzeugen noch einmal gemessen. Grün heißt: Sie ist genau so, wie eingestellt.'],
    ['.gsys', 'Dein System', 'Hier steht, was dein Browser kann, zum Beispiel welche Codecs er abspielt.'],
    ['.view.gen .pic, #v_prev, #g_canvas', 'Vorschau', 'Hier siehst oder hörst du die Datei schon, bevor du sie erzeugst. Jede Änderung zeigt sich sofort.'],
    ['.grp', 'Gruppe', 'Die Einstellungen darunter gehören zusammen.'],
    // immersive
    ['#m_check, #m_file', 'Datei prüfen', 'Hier prüfst du eine Atmos- oder DTS:X-Datei auf deinem Rechner, auch ganz ohne Internet.'],
    ['#m_report', 'Prüfbericht', 'Hier steht, was in der geprüften Datei steckt und ob sie in Ordnung ist.'],
  ];
  // table rows and headings by their label (German source; the shown label may be translated)
  const TERMS = {
    'Sample-Peak': 'Das ist der höchste einzelne Samplewert. 0 dBFS ist das Maximum, mehr geht digital nicht.',
    'True Peak': 'Der True Peak ist die echte Spitze zwischen den Samples, wie sie nach dem Wandeln entsteht. Er kann über dem Sample-Peak liegen. Für Streaming wird meist höchstens −1 dBTP empfohlen.',
    'Inter-Sample-Peak': 'Hier wird die Spitze zwischen den Samples noch feiner gesucht.',
    'RMS': 'Der RMS ist der Effektivwert, also eine Art Durchschnittspegel. Er sagt mehr über die gefühlte Lautstärke aus als die Spitze.',
    'Crest-Faktor': 'Der Crest-Faktor ist der Abstand zwischen Spitze und RMS. Ein hoher Wert bedeutet viel Dynamik, ein niedriger starke Kompression.',
    'DC-Offset': 'Ist die Mitte des Signals verschoben? Gut ist ein Wert nahe 0.',
    'Clipping-Ereignisse': 'Das sind Stellen, an denen das Signal am Maximum abgeschnitten ist. Das klingt verzerrt.',
    'Geclippte Samples': 'Hier steht, wie viele einzelne Samples am Maximum kleben.',
    'Overs': 'Das sind Samples über 0 dBFS. Die gibt es nur in Float-Dateien.',
    'Digitale Null': 'Das sind Samples, die genau 0 sind, also echte digitale Stille.',
    'Genutzte Bits': 'Wie viele Bits wirklich benutzt werden. Sind es weniger als die Datei angibt, wurde sie vermutlich nur aufgeblasen.',
    'Min. Wert': 'Das ist der kleinste Samplewert. −1 ist das Minimum.',
    'Max. Wert': 'Das ist der größte Samplewert. 1 ist das Maximum.',
    'Lautheit': 'Die Lautheit wird nach ITU-R BS.1770 und EBU R128 gemessen, also so, wie Menschen Lautstärke empfinden.',
    'Integriert': 'Das ist die Lautheit über die ganze Datei in LUFS. Das Fernsehen zielt auf −23 LUFS, Streaming meist auf −14 bis −16.',
    'Relative Schwelle': 'Leise Stellen unter dieser Schwelle zählen bei der integrierten Lautheit nicht mit.',
    'Momentary': 'Das ist die lauteste Stelle, gemessen in kurzen Fenstern von 400 ms.',
    'Short-term': 'Das ist die lauteste Stelle, gemessen in Fenstern von 3 Sekunden.',
    'Loudness Range': 'Die Loudness Range zeigt in LU, wie stark die Lautheit schwankt. Ein kleiner Wert bedeutet gleichmäßig laut.',
    'LRA': 'Die Loudness Range zeigt in LU, wie stark die Lautheit schwankt. Ein kleiner Wert bedeutet gleichmäßig laut.',
    'Kanalgewichte': 'Das zeigt, wie stark jeder Kanal in die Lautheit eingeht. Surround-Kanäle zählen etwas mehr, der LFE gar nicht.',
    'Stereo': 'Diese Werte zeigen, wie die ersten beiden Kanäle zusammenpassen.',
    'Korrelation': '+1 bedeutet, dass beide Kanäle gleich sind (Mono). 0 bedeutet unabhängig und ein negativer Wert gegenphasig. Negativ ist oft ein Fehler.',
    'Balance': 'Ist links oder rechts lauter? 0 dB heißt ausgeglichen.',
    'Mitte / Seite': 'Das sind die Pegel der Mitte (L+R) und der Seite (L−R). Viel Seite bedeutet sehr breites Stereo.',
    'Kanäle identisch': 'Ja heißt: Es ist eigentlich Mono in zwei Kanälen.',
    'Phase invertiert': 'Ja heißt: Ein Kanal ist umgedreht. Zusammen gemischt löschen sie sich dann aus.',
    'Stille am Anfang': 'Hier steht, wie lange die Datei am Anfang still ist.',
    'Stille am Ende': 'Hier steht, wie lange die Datei am Ende still ist.',
    'Obere Bandgrenze': 'Das zeigt, bis zu welcher Frequenz wirklich Signal vorhanden ist. Liegt der Wert deutlich unter der halben Samplerate, deutet das auf eine hochgerechnete Datei oder eine verlustbehaftete Codierung hin.',
    'Samplerate': 'Die Samplerate gibt an, wie oft pro Sekunde abgetastet wird. Die höchste mögliche Frequenz ist die Hälfte davon.',
    'Bittiefe': 'Die Bittiefe bestimmt, wie fein die Lautstärke abgestuft ist. 16 Bit ist CD-Qualität, 24 Bit Studioqualität.',
    'Kanäle': 'Hier stehen Anzahl und Anordnung der Audiokanäle, zum Beispiel Stereo oder 5.1.',
    'Codec': 'Der Codec ist das Verfahren, mit dem Ton oder Bild gespeichert werden, zum Beispiel AAC, PCM, H.264 oder AV1.',
    'Bitrate': 'Die Bitrate gibt an, wie viele Daten pro Sekunde gespeichert sind. Mehr bedeutet meist bessere Qualität.',
    'Gesamtbitrate': 'Das ist die Datenmenge pro Sekunde für die ganze Datei, alle Spuren zusammen.',
    'Dauer': 'So lang ist die Datei.',
    'Container': 'Die Hülle der Datei, in der Ton, Bild, Untertitel und Tags zusammen stecken, zum Beispiel MP4, MKV oder WAV. Der Container bestimmt, welche Codecs hinein dürfen.',
    'Encoder-Delay': 'Das ist die Stille, die der Encoder am Anfang und am Ende einfügt. Gute Player schneiden sie weg.',
    'Auflösung': 'Die Auflösung ist die Breite mal die Höhe des Bildes in Pixeln.',
    'Bildrate': 'Die Bildrate gibt an, wie viele Bilder pro Sekunde gezeigt werden.',
    'Pixelformat': 'Das Pixelformat legt fest, wie die Farben gespeichert sind, zum Beispiel yuv420p mit 8 Bit oder yuv420p10 mit 10 Bit.',
    'Farbraum': 'Der Farbraum sagt, welche Farbnorm gilt, zum Beispiel BT.709 für HD oder BT.2020 für UHD und HDR.',
    'Übertragung': 'Das ist die Übertragungskurve. PQ und HLG bedeuten HDR, BT.709 bedeutet normales SDR.',
    'Profil': 'Das Profil legt fest, welche Teile des Codecs benutzt werden. Davon hängt ab, welche Geräte die Datei abspielen können.',
    'Seitenverhältnis': 'Das ist das Verhältnis von Breite zu Höhe, zum Beispiel 16:9.',
    'Abtastung': 'Progressiv bedeutet ganze Bilder, interlaced bedeutet Halbbilder.',
    'HDR': 'Das sind Daten für HDR-Bildschirme. Sie sagen, wie hell das Mastering-Display war (Mastering-Display) und wie hell das Video selbst wird (MaxCLL, MaxFALL).',
    'Hinweise': 'Hier stehen Auffälligkeiten, die mir bei der Datei aufgefallen sind, zum Beispiel Clipping oder eine aufgeblasene Bittiefe.',
    'Tags': 'Tags sind Textangaben in der Datei, zum Beispiel Titel, Künstler oder Encoder.',
    'Frame': 'Hier stehen Nummer, Typ (I, P oder B), Zeit und Datenmenge des Bildes am Cursor.',
    'Waveform-Monitor': 'Zeigt die Helligkeit jeder Bildspalte. Unten ist schwarz, oben weiß. So siehst du, ob etwas zu dunkel oder zu hell ist.',
    'Vektorskop': 'Das Vektorskop zeigt die Farben des Bildes. Die Richtung ist der Farbton, der Abstand zur Mitte die Sättigung.',
    'Histogramm': 'Das Histogramm zeigt, wie viele Pixel welche Helligkeit haben.',
    'Gegenprüfung': 'ffmpeg misst die Datei ein zweites Mal. Kleine Unterschiede in der letzten Stelle sind normal.',
    'Pegel je Kanal': 'Hier stehen Spitzen- und Durchschnittspegel jedes Kanals.',
    'Werte je Kanal': 'Hier stehen die Werte jedes Kanals an den Cursorn.',
    'Stärkste Spitzen': 'Das sind die Frequenzen, die am stärksten vertreten sind.',
  };
  const TKEYS = Object.keys(TERMS).sort((a, b) => b.length - a.length);
  // generator settings by the end of their id (a_freq, v_freq …)
  const FIELDS = {
    sig: 'Hier wählst du das Testsignal: Sinuston, Rauschen, Sweep, Kanal-Ident, Ton-Folge, Bursts oder Stille.',
    btype: 'Hier wählst du, wie ein Burst aussieht: ein hart ein- und ausgeschalteter Sinus, ein mit Hann-Fenster geformter Sinus oder Rauschen.',
    freq: 'Hier stellst du die Tonhöhe in Hertz ein. 1000 Hz ist der klassische Messton.',
    f1: 'Bei dieser Frequenz beginnt der Sweep.', f2: 'Bei dieser Frequenz endet der Sweep.',
    ntype: 'Rosa Rauschen klingt ausgewogen und wird oft zum Einmessen benutzt, weißes Rauschen klingt heller.',
    lvl: 'Hier stellst du ein, wie laut das Signal ist. 0 dBFS ist das digitale Maximum, −20 dBFS ein üblicher Messpegel.',
    rms: 'Hier stellst du den Durchschnittspegel des Rauschens ein.',
    hp: 'Der Hochpass schneidet tiefe Frequenzen unter diesem Wert ab. 0 schaltet ihn aus.', lp: 'Der Tiefpass schneidet hohe Frequenzen über diesem Wert ab. 0 schaltet ihn aus.',
    corr: 'Hier wählst du, ob jeder Kanal eigenes Rauschen bekommt oder alle Kanäle das gleiche.',
    bon: 'So lange dauert ein Burst.', bcyc: 'So viele Schwingungen hat ein geformter Burst.', boff: 'So lang ist die Pause zwischen zwei Bursts.',
    bbase: 'Hier stellst du ein, wie leise es in der Pause ist. 0 bedeutet echte Stille.',
    int: 'So groß ist der Abstand zwischen zwei Tönen oder Blitzen.', blen: 'So lange dauert ein einzelner Ton.', flen: 'So lange ist der Blitz zu sehen.',
    fl: 'Legt leises Rauschen oder einen Ton darunter, damit es nie ganz still ist.', flt: 'Hier wählst du, was im Hintergrund läuft.', fll: 'So laut ist der Hintergrund.', flf: 'Das ist die Frequenz des Hintergrundtons.',
    gap: 'So lang ist die Pause, bevor der Ton zum nächsten Kanal wandert.',
    dur: 'So lang wird die Datei.', pre: 'Das ist Stille am Anfang, damit Geräte Zeit zum Einrasten haben.',
    codec: 'Das Format legt fest, wie der Ton gespeichert wird, zum Beispiel verlustfrei als PCM oder komprimiert als AAC oder AC-3.',
    br: 'Die Bitrate ist die Datenmenge pro Sekunde. Mehr bedeutet bessere Qualität, aber auch eine größere Datei.',
    sr: 'Die Abtastrate gibt an, wie oft pro Sekunde abgetastet wird, zum Beispiel 48 kHz für Video.',
    lay: 'Hier wählst du, wie viele Kanäle es gibt und wie sie angeordnet sind, zum Beispiel Stereo oder 5.1.', chs: 'Hier wählst du, auf welchen Kanälen das Signal läuft.',
    out: 'Hier wählst du, ob nur eine Audiodatei entsteht oder ein Video mit Bild. Manche Geräte brauchen ein Bild, um die Datei abzuspielen.',
    pic: 'Hier wählst du, was im Video zu sehen ist.', res: 'Hier wählst du die Bildgröße in Pixeln.',
    pat: 'Hier wählst du das Testbild, zum Beispiel Farbbalken, Verläufe oder ein bewegtes Muster.',
    win: 'So viel der Bildfläche nimmt das weiße Fenster ein.',
    speed: 'So schnell bewegt sich das Muster.', per: 'So lange dauert eine Hin- und Herbewegung.',
    fps: 'Die Bildrate gibt an, wie viele Bilder pro Sekunde gezeigt werden.', scan: 'Progressiv bedeutet ganze Bilder, interlaced bedeutet Halbbilder.',
    dyn: 'Hier wählst du SDR für normale Bildschirme oder HDR für helle HDR-Bildschirme.',
    cs: 'Hier wählst du die Farbnorm, zum Beispiel BT.709 für HD oder BT.2020 für UHD.', rng: 'Der Wertebereich ist entweder begrenzt (16 bis 235, wie im Fernsehen) oder voll (0 bis 255).',
    vc: 'Hier wählst du den Video-Codec, zum Beispiel H.264, H.265 oder ProRes.', bits: 'Die Bittiefe bestimmt, wie fein die Helligkeit abgestuft ist. HDR braucht 10 Bit.',
    chroma: 'Das bestimmt, wie fein die Farbe gespeichert wird. 4:2:0 ist üblich, 4:4:4 hat die volle Farbauflösung.',
    cont: 'Der Container ist das Dateiformat außen herum, zum Beispiel MP4, MOV oder MKV.',
    md: 'Hier gibst du an, wie hell und farbig der Bildschirm war, auf dem das Video gemastert wurde.',
    cll: 'MaxCLL ist die Helligkeit des hellsten Pixels im ganzen Video.', fall: 'MaxFALL ist die mittlere Helligkeit des hellsten Bildes.',
    cnt: 'Damit werden Bildnummer und Timecode ins Bild eingeblendet.',
    off: 'Verschiebt den Ton absichtlich gegen das Bild, zum Beispiel um ein Gerät zu prüfen. 0 heißt genau gleichzeitig.',
    slate: 'Damit erscheint am Anfang zwei Sekunden lang eine Tafel mit allen Einstellungen.',
  };
  const LANES = {
    wave: ['Wellenform', 'Die Wellenform zeigt den Verlauf des Signals über die Zeit. Oben und unten ist die Vollaussteuerung, rote Stellen sind Clipping.'],
    spec: ['Spektrogramm', 'Das Spektrogramm zeigt, welche Frequenzen wann klingen. Unten sind die tiefen, oben die hohen Töne, und je heller, desto lauter.'],
    film: ['Bildleiste', 'Kleine Bilder aus dem Video an der jeweiligen Stelle. Ein Klick setzt den Cursor genau auf den Anfang eines Bildes.'],
    frames: ['Frames', 'Jeder Balken ist ein Bild im Video. Die Höhe zeigt die Datenmenge, die Farbe den Typ: I-Frames sind ganze Bilder, P und B speichern nur Änderungen. Die Linie ist die Bitrate.'],
    gut: ['Skala', 'Das ist die Pegel- oder Frequenzskala der Zeile daneben.'],
  };

  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  function termOf(label) {
    label = clean(label); if (!label) return null;
    for (const k of TKEYS) { const tk = t(k); if (label === tk || label.startsWith(tk + ' ') || label.startsWith(tk + ' (') || label.startsWith(tk)) return k; }
    return null;
  }
  function nameOf(a) {
    const l = a.id && document.querySelector(`label[for="${CSS.escape(a.id)}"]`);
    if (l) return clean(l.textContent);
    const lab = a.closest('label'); if (lab) return clean(lab.textContent.replace(a.textContent || '', ''));
    return clean(a.getAttribute('aria-label')) || (a.matches('select, input') ? '' : clean(a.textContent).slice(0, 40));
  }
  // the general text plus the value-dependent facts (codec pros and cons, what the measured value means …)
  const more = (a, b) => [a, b].filter(Boolean).join('\n\n');
  function rowFacts(tr, k) {
    if (!AA.facts) return '';
    try {
      const ctx = {};
      for (const r of tr.closest('table').rows) { if (!r.cells.length) continue; const kk = termOf(clean(r.cells[0].textContent)); const val = clean([...r.cells].slice(1).map(c => c.textContent).join(' ')); if (kk && !(kk in ctx)) ctx[kk] = val; ctx['#' + clean(r.cells[0].textContent)] = val; }
      // the file table holds the container; the codec of a video table comes from the same table
      return AA.facts.row(k, [...tr.cells].slice(1).map(c => clean(c.textContent)), ctx);
    } catch (err) { return ''; }
  }
  function explainAt(x, y) {
    const e = document.elementsFromPoint(x, y).find(n => !n.closest('.harald, .hbub, .hspot'));
    if (!e) return null;
    // a lane of the analyser view
    if (e.id === 'cvOv' || e.id === 'cvMain') {
      const d = AA.app && AA.app.display, r = e.getBoundingClientRect();
      const ln = d && d.doc && d.laneAt(y - r.top);
      if (ln) {
        const G = AA.Display.GUT || 56, gut = x - r.left < G, L = LANES[gut ? 'gut' : ln.type] || LANES.wave;
        const rect = () => { const q = e.getBoundingClientRect(), l = (d._lanes || []).find(o => o.type === ln.type && o.ch === ln.ch) || ln; return { left: q.left, top: q.top + l.y, width: gut ? G : q.width, height: l.h, right: gut ? q.left + G : q.right, bottom: q.top + l.y + l.h }; };
        return { rect, title: L[0], text: L[1] };
      }
    }
    for (let a = e; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      for (const [sel, title, text] of PARTS) if (a.matches(sel)) return { node: a, title, text };
      if (a.tagName === 'TR' && a.cells.length) {
        const lab = clean(a.cells[0].textContent), k = termOf(lab);
        if (k) {
          const vid = k === 'Bittiefe' && [...a.closest('table').rows].some(r => r.cells.length && termOf(clean(r.cells[0].textContent)) === 'Auflösung');
          return { node: a, title: lab, text: more(t(vid ? 'Wie fein Helligkeit und Farbe abgestuft sind. 8 Bit sind 256 Stufen, 10 Bit schon 1024.' : TERMS[k]), rowFacts(a, k)), raw: true };
        }
        if (a.title) return { node: a, title: lab, text: a.title, raw: true };
      }
      if (a.tagName === 'H3') { const lab = clean(a.textContent), k = termOf(lab); if (k || a.title) return { node: a, title: lab, text: k ? t(TERMS[k]) : a.title, raw: true }; }
      if (a.matches('.big3 .tile')) {
        const l = a.querySelector('.l'), v = a.querySelector('.v'), lab = clean(l && l.textContent), val = clean(v && v.textContent);
        const k = /LUFS/.test(val) ? 'Integriert' : /dBTP/.test(val) ? 'True Peak' : /LU\b/.test(val) ? 'LRA' : termOf(lab);
        const f = AA.facts ? AA.facts.tile(lab, val) : '';
        if (k || f) return { node: a, title: lab, text: more(k ? t(TERMS[k]) : '', f), raw: true };
      }
      if (a.matches('input, select, textarea') && a.id) {
        const k = a.id.replace(/^[a-z]_/, ''), name = nameOf(a) || a.id, box = a.closest('form.set > div, .chks label') || a;
        let text = FIELDS[k] ? t(FIELDS[k]) : '';
        if (!text && a.title) text = a.title;
        if (!text) text = t('Hier stellst du „{n}“ ein.', { n: name });
        if (a.tagName === 'SELECT' && a.selectedOptions[0]) text += ' ' + t('Gerade gewählt ist {v}.', { v: clean(a.selectedOptions[0].textContent) });
        const pre = a.id.slice(0, 2), get = (n) => { const o = document.getElementById(pre + n); return o ? o.value : ''; };
        try { text = more(text, AA.facts ? AA.facts.field(k, a.value, get) : ''); } catch (err) { /* no extra facts */ }
        return { node: box, title: name, text, raw: true };
      }
      if (a.title && !/^(BODY|MAIN|SECTION|ASIDE)$/.test(a.tagName)) return { node: a, title: nameOf(a) || clean(a.title.split(/[.:(]/)[0]), text: a.title, raw: true };
      if (a.matches('.hint, .note')) return { node: a, title: t('Hinweis'), text: clean(a.textContent).slice(0, 400), raw: true };
    }
    return null;
  }

  // dragging: from the button or Harald himself
  function dragStart(e, from) {
    if (e.button || (from === 'harald' && H.el.hidden)) return; // also while he flies back into his button
    const st = { x0: e.clientX, y0: e.clientY, from, id: e.pointerId, moved: false, hit: null,
      sx: { ext: e.clientX, dir: 0 }, sy: { ext: e.clientY, dir: 0 }, rev: [] };
    H.madUntil = 0; H.dst = st;
    const move = (ev) => {
      if (ev.pointerId !== st.id) return;
      if (!st.moved) { if (Math.hypot(ev.clientX - st.x0, ev.clientY - st.y0) < 7) return; st.moved = true; begin(ev); }
      ev.preventDefault();
      H.tx = ev.clientX; H.ty = ev.clientY - 52;
      shake(st, ev);
      const hit = explainAt(ev.clientX, ev.clientY); st.hit = hit;
      calmOnTarget(st, performance.now());
      showSpot(hit ? rectOf(hit) : null); H.expr = hit ? 'wow' : 'idle';
      H.look = { x: 0, y: 1 };
    };
    const up = (ev) => {
      if (ev.pointerId !== st.id) return;
      removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
      if (!st.moved) return;
      H.justDragged = true; setTimeout(() => { H.justDragged = false; }, 0); AA.prefs && AA.prefs.set('haraldHint', 99);
      H.drag = false; H.rot = 0; document.body.classList.remove('hdrag');
      const br = H.btn.getBoundingClientRect();
      const mad = performance.now() < H.madUntil; H.madUntil = 0;
      if (ev.type === 'pointercancel' || (!mad && Math.hypot(ev.clientX - (br.left + br.width / 2), ev.clientY - (br.top + br.height / 2)) < 36)) return stop();
      if (mad && !st.hit) return sulk(); // angry but dropped on something: he calms down and explains it
      explain(st.hit || { title: 'Hm …', text: 'Dazu weiß ich leider nichts. Zieh mich auf einen Knopf, eine Anzeige, eine Spur oder einen Messwert.', expr: 'think' });
    };
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  }
  // angry, but now over something and no longer shaken (no turn for a moment): he calms down at once
  function calmOnTarget(st, now) {
    if (!st.hit || now >= H.madUntil) return;
    const last = st.rev.length ? st.rev[st.rev.length - 1] : 0;
    if (now - last > 300 || st.rev.filter(t => now - t < 600).length < 2) H.madUntil = 0;
  }
  // shaking = the pointer turns back and forth quickly and strongly: 6 turns of at least 90 px within 1.2 s make him angry
  function shake(st, ev) {
    const now = performance.now();
    for (const [a, v] of [[st.sx, ev.clientX], [st.sy, ev.clientY]]) {
      if ((v - a.ext) * (a.dir || 1) > 0 && a.dir) a.ext = v;
      else if (Math.abs(v - a.ext) >= 90) { if (a.dir) st.rev.push(now); a.dir = Math.sign(v - a.ext); a.ext = v; }
    }
    st.rev = st.rev.filter(t => now - t < 1200);
    if (st.rev.length >= 6) {
      if (now >= H.madUntil && !reduce() && H.el.animate) H.el.animate([{ filter: 'none' }, { filter: 'drop-shadow(0 0 10px rgba(230,50,50,.8))' }, { filter: 'none' }], { duration: 500 });
      H.madUntil = now + 1400;
    }
  }
  // let go while angry: no speech bubble, he just fumes for a moment, then calms down and goes back into his button
  async function sulk() {
    const tok = ++H.token; H.mode = 'explain'; H.bub.classList.remove('show'); showSpot(null); H.talk = 0; H.point = null; H.expr = 'angry';
    await sleep(1800); if (tok !== H.token) return;
    H.expr = 'idle'; await sleep(400); if (tok === H.token) stop();
  }
  function begin(ev) {
    ++H.token; H.mode = 'explain'; H.bub.classList.remove('show'); H.talk = 0; H.point = null;
    if (!H.on && !H.el.hidden) { H.on = true; H.sx = H.sy = 1; H.btn.classList.add('on'); H.btn.setAttribute('aria-pressed', 'true'); } // caught on his way back
    if (!H.on) {
      const br = H.btn.getBoundingClientRect();
      H.on = true; H.x = br.left + br.width / 2; H.y = br.top + br.height / 2; H.scale = 0.2; H.rot = 0;
      H.btn.classList.add('on'); H.btn.setAttribute('aria-pressed', 'true');
      H.el.style.opacity = '1'; H.el.hidden = false; startLoop();
      if (!reduce()) H.btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(.8)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
    }
    H.flying = false; H.drag = true; H.tx = ev.clientX; H.ty = ev.clientY - 52;
    if (reduce()) { H.x = H.tx; H.y = H.ty; H.scale = 1; }
    document.body.classList.add('htour', 'hdrag');
  }
  function explain(info) {
    H.mode = 'explain'; H.stops = [Object.assign({ expr: 'explain' }, info)]; H.i = 0;
    document.body.classList.add('htour');
    go(0);
  }

  async function go(i) {
    const stops = H.stops; if (!H.on) return;
    // skip stops whose element is not on screen
    const dir = i >= H.i ? 1 : -1;
    while (i > 0 && i < stops.length - 1 && stops[i].el && !rectOf(stops[i])) i += dir;
    if (i < 0) i = 0;
    if (i >= stops.length) return stop();
    H.i = i; const tok = ++H.token, s = stops[i];
    H.bub.classList.remove('show'); H.talk = 0;
    let r = rectOf(s);
    showSpot(s.end ? null : r);
    fillBubble(s, i, stops.length);
    H.bub.querySelector('.hbx').textContent = tx(s, 'text'); // measure with the full text
    const L = layout(s, s.end ? r : r);
    H.bub.querySelector('.hbx').textContent = '';
    await flyTo(L.hx, L.hy, tok);
    if (tok !== H.token) return;
    // the page may have moved a little meanwhile (a panel finished drawing): place spot and bubble again
    const r2 = rectOf(s);
    if (r2 && r && Math.abs(r2.top - r.top) + Math.abs(r2.left - r.left) + Math.abs(r2.height - r.height) > 2) {
      r = r2; if (!s.end) showSpot(r);
      H.bub.querySelector('.hbx').textContent = tx(s, 'text'); const L2 = layout(s, r); H.bub.querySelector('.hbx').textContent = '';
      await flyTo(L2.hx, L2.hy, tok); if (tok !== H.token) return;
    }
    // point at the element and look at it
    if (r && !s.end) { const ax = (r.left + r.right) / 2 - H.x, ay = (r.top + r.bottom) / 2 - H.y; H.point = Math.atan2(ay, ax); const d = Math.hypot(ax, ay) || 1; H.look = { x: ax / d, y: ay / d }; }
    else if (s.end) { const ax = (r.left + r.right) / 2 - H.x, ay = (r.top + r.bottom) / 2 - H.y; H.point = Math.atan2(ay, ax); H.look = { x: 0.6, y: -0.6 }; }
    else { H.point = null; H.look = { x: L.hx < L.bx ? 1 : -1, y: 0 }; }
    H.expr = s.expr || 'explain';
    H.bub.classList.add('show');
    H.bub.querySelector('[data-h="next"]').focus({ preventScroll: true });
    await typeText(s, tok);
  }
  function relayout() {
    if (!H.on || H.flying) return;
    const s = H.stops[H.i]; if (!s) return;
    const r = rectOf(s); showSpot(s.end ? null : r);
    const L = layout(s, r); H.x = L.hx; H.y = L.hy;
  }

  async function start() {
    if (H.on) return stop();
    const view = AA.suite.current || 'home';
    H.stops = TOURS[view] || TOURS.home;
    H.hideHint && H.hideHint(); H.on = true; H.mode = 'tour'; H.i = 0; H.btn.classList.add('on'); H.btn.setAttribute('aria-pressed', 'true');
    const br = H.btn.getBoundingClientRect();
    H.x = br.left + br.width / 2; H.y = br.top + br.height / 2; H.scale = 0; H.expr = 'wave'; H.point = null;
    H.el.style.opacity = '1'; H.el.hidden = false; startLoop();
    document.body.classList.add('htour');
    // out of the button: the button squeezes, Harald pops out and drops below it
    if (!reduce()) {
      H.btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(.8)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
      await tween(560, (u) => { const k = 1 - Math.pow(1 - u, 3); H.scale = k * (1 + 0.22 * Math.sin(u * Math.PI)); H.y = br.top + br.height / 2 + 90 * k; H.rot = Math.sin(u * Math.PI * 2) * 10; });
    }
    H.scale = 1; H.rot = 0;
    go(0);
  }
  async function stop() {
    if (!H.on) return;
    H.on = false; H.drag = false; H.mode = null; const tok = ++H.token;
    H.bub.classList.remove('show'); showSpot(null); H.talk = 0; H.point = null; H.expr = 'wave';
    document.body.classList.remove('hdrag'); // 'htour' stays until he is gone, so he can be caught on his way back
    const br = H.btn.getBoundingClientRect();
    if (!reduce()) {
      await flyTo(br.left + br.width / 2, br.top + br.height / 2 + 70, tok);
      if (tok !== H.token) return;
      await tween(360, (u) => { if (tok === H.token) { H.scale = 1 - u; H.y = br.top + br.height / 2 + 70 * (1 - u); } });
      if (tok !== H.token) return;
    }
    H.scale = 0; H.el.hidden = true; H.btn.classList.remove('on'); H.btn.setAttribute('aria-pressed', 'false');
    document.body.classList.remove('htour');
  }

  function init() {
    const lang = document.getElementById('suiteLang'); if (!lang || H.btn) return;
    const b = H.btn = document.createElement('button');
    b.type = 'button'; b.className = 'b hbtn'; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = svg().replace('<svg ', '<svg class="hmini" ');
    lang.before(b);
    // small speech bubble under the button: he says his name and that he can be dragged
    const hint = H.hint = document.createElement('div'); hint.className = 'hhint'; hint.setAttribute('aria-hidden', 'true');
    document.body.appendChild(hint);
    H.setTip = () => {
      b.removeAttribute('title'); b.setAttribute('aria-label', t('Harald: Klick für einen Rundgang, oder zieh ihn auf etwas, dann erklärt er es.'));
      hint.innerHTML = `<b>${AA.ui.esc(t('Hallo, ich bin Harald!'))}</b><span>${AA.ui.esc(t('Klick mich für einen Rundgang oder zieh mich auf etwas, dann erkläre ich es dir.'))}</span>`;
    };
    H.setTip();
    // the small Harald in the button: calm face, arms hanging down beside his body
    const m = b.querySelector('svg'); m.setAttribute('viewBox', '16 18 168 166');
    m.querySelector('.mouth').setAttribute('d', mouthPath(78, 122, 129, 4, 2, 1.5, 0.6));
    m.querySelector('.armL').setAttribute('d', arm(38, 118, Math.PI * 0.68, 26)); m.querySelector('.armR').setAttribute('d', arm(162, 118, Math.PI * 0.32, 26));
    m.querySelectorAll('.hs, .ht, .hr, .hl[opacity]').forEach(e => e.remove());
    m.querySelectorAll('.hp').forEach(e => { e.setAttribute('rx', '6.5'); e.setAttribute('ry', '7'); e.setAttribute('cx', +e.getAttribute('cx') + 2); });
    // the hint: on hover, and by itself for a few seconds on the first visits until he was dragged once
    let hintT = 0;
    const showHint = (ms) => {
      if (H.on) return;
      const r = b.getBoundingClientRect(); if (!r.width) return;
      hint.style.top = r.bottom + 10 + 'px'; hint.style.left = Math.max(8, Math.min(innerWidth - hint.offsetWidth - 8, r.left + r.width / 2 - 34)) + 'px';
      hint.style.setProperty('--tail', (r.left + r.width / 2 - parseFloat(hint.style.left)) + 'px');
      hint.classList.add('show'); clearTimeout(hintT); if (ms) hintT = setTimeout(hideHint, ms);
    };
    const hideHint = () => { clearTimeout(hintT); hint.classList.remove('show'); };
    H.hideHint = hideHint;
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { clearTimeout(hintT); hintT = setTimeout(() => showHint(0), 350); } });
    b.addEventListener('pointerleave', hideHint);
    b.addEventListener('pointerdown', hideHint, true);
    const seen = +(AA.prefs && AA.prefs.get('haraldHint')) || 0;
    if (seen < 3) setTimeout(() => {
      AA.prefs && AA.prefs.set('haraldHint', seen + 1);
      showHint(8000);
      if (!reduce()) b.querySelector('svg').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-12deg)' }, { transform: 'rotate(10deg)' }, { transform: 'rotate(-6deg)' }, { transform: 'rotate(0)' }], { duration: 900, delay: 200, easing: 'ease-in-out' });
    }, 1500);
    H.el = document.createElement('div'); H.el.className = 'harald'; H.el.hidden = true; H.el.innerHTML = svg(); document.body.appendChild(H.el);
    H.spot = document.createElement('div'); H.spot.className = 'hspot'; document.body.appendChild(H.spot);
    H.bub = document.createElement('div'); H.bub.className = 'hbub'; H.bub.setAttribute('role', 'dialog'); H.bub.setAttribute('aria-live', 'polite'); document.body.appendChild(H.bub);
    b.addEventListener('click', () => { if (!H.justDragged) start(); });
    b.addEventListener('pointerdown', (e) => dragStart(e, 'button'));
    H.el.addEventListener('pointerdown', (e) => dragStart(e, 'harald'));
    b.addEventListener('dragstart', (e) => e.preventDefault());
    H.bub.addEventListener('click', (e) => {
      const a = e.target.closest('[data-h]'); if (!a) return;
      if (a.dataset.h === 'next') { if (H.mode === 'explain' || H.i >= H.stops.length - 1) stop(); else go(H.i + 1); }
      else if (a.dataset.h === 'back') go(Math.max(0, H.i - 1));
      else stop();
    });
    // keys while the tour runs (caught before the tools see them)
    addEventListener('keydown', (e) => {
      if (!H.on) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); }
      else if (H.mode !== 'tour') return;
      else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !e.target.closest('.hbub button'))) { e.preventDefault(); e.stopPropagation(); if (H.i >= H.stops.length - 1) stop(); else go(H.i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(Math.max(0, H.i - 1)); }
      else if (e.key === ' ' && !e.target.closest('.hbub')) { e.stopPropagation(); }
    }, true);
    addEventListener('resize', relayout);
    // another tool opened: stop the tour
    addEventListener('hashchange', () => { if (H.on) stop(); });
  }

  AA.buddy = { init, start, stop, TOURS, explainAt, onLang: () => { H.setTip && H.setTip(); if (H.on) stop(); } };
})(globalThis.AA = globalThis.AA || {});
