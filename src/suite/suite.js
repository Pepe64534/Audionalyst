/* Suite shell: start page with tool tiles, shared header (language, theme), simple hash routing.
   A tool registers itself with AA.suite.register({ id, init, show, hide, onTheme, onLang }).
   init() runs once, the first time the tool is opened. To add a tool: add it to TOOLS, add its
   <section class="view" data-view="id"> markup and register it. */
(function (AA) {
  'use strict';
  const t = (s, v) => AA.t(s, v);
  const $ = (id) => document.getElementById(id);

  // Tiles on the start page, two per row: analyser | A/V sync, audio | video. ready:false shows the tile greyed out with "kommt später".
  const TOOLS = [
    { id: 'analyser', icon: 'i-wave', name: 'A/V-Analysator', desc: 'Audio- und Videodateien öffnen und genau messen: Wellenform, Spektrum, Lautheit, True Peak, Videobilder, Waveform-Monitor, Vektorskop, Bitrate, HDR.', ready: true },
    { id: 'av-sync', icon: 'i-sync', name: 'A/V-Sync-Testgenerator', desc: 'Testvideos zum Messen des Versatzes zwischen Bild und Ton.', ready: true },
    { id: 'audio-generator', icon: 'i-sine', name: 'Audiogenerator', desc: 'Testtöne, Sweeps und Rauschen als Audiodatei erzeugen.', ready: true },
    { id: 'video-generator', icon: 'i-film', name: 'Videogenerator', desc: 'Testbilder und Testvideos erzeugen.', ready: true },
  ];
  // Small link tiles under the main tools.
  const LINKS = [
    { id: 'immersive', icon: 'i-atmos', name: 'Dolby Atmos & DTS:X', desc: '3D-Audio', ready: true },
  ];

  const tools = {}, inited = {};
  const suite = { current: null, register, go, TOOLS };
  AA.suite = suite;

  function register(tool) { tools[tool.id] = tool; }

  function tileHtml(x, small) {
    const tag = x.ready ? 'a' : 'div';
    return `<${tag} class="tool${small ? ' small' : ''}${x.ready ? '' : ' off'}"${x.ready ? ` href="#${x.id}"` : ' aria-disabled="true"'}>
      ${small ? '' : `<span class="pv" data-id="${x.id}"></span>`}
      <span class="ti">${AA.logo.toolIcon(x.id, small ? 38 : 48)}</span>
      <span class="tt"><b>${AA.ui.esc(t(x.name))}</b><span>${AA.ui.esc(t(x.desc))}</span></span>
      ${x.ready ? '' : `<span class="badge">${AA.ui.esc(t('kommt später'))}</span>`}
    </${tag}>`;
  }
  function renderHome() {
    $('homeTools').innerHTML = TOOLS.map(x => tileHtml(x, false)).join('');
    $('homeLinks').innerHTML = LINKS.map(x => tileHtml(x, true)).join('');
    // redraw each picture at its real size (the tiles grow and shrink with the window)
    if (!pvObs) pvObs = new ResizeObserver(es => es.forEach(e => drawPv(e.target)));
    pvObs.disconnect();
    $('homeTools').querySelectorAll('.pv').forEach(el => { drawPv(el); pvObs.observe(el); });
    ttObs.observe($('homeTools')); evenText();
  }
  // all text bars as high as the tallest one, so the pictures and text bars of all tiles line up
  function evenText() {
    const tt = [...$('homeTools').querySelectorAll('.tool .tt')];
    tt.forEach(el => { el.style.minHeight = ''; });
    const h = Math.max(0, ...tt.map(el => el.getBoundingClientRect().height));
    if (h) tt.forEach(el => { el.style.minHeight = Math.ceil(h) + 'px'; });
  }
  // measured again whenever the width of the tiles changes (also when the start page becomes visible or the fonts arrive)
  let ttW = -1;
  const ttObs = new ResizeObserver(es => { const w = Math.round(es[0].contentRect.width); if (w && w !== ttW) { ttW = w; evenText(); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ttW = -1; if ($('homeTools')) evenText(); });
  let pvObs = null;
  function drawPv(el) {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h || (el.dataset.sz === w + 'x' + h && el.firstElementChild)) return;
    el.dataset.sz = w + 'x' + h; el.innerHTML = AA.previews.get(el.dataset.id, w, h);
  }

  function fillSelects() {
    const lang = AA.i18n.lang, th = $('suiteTheme'), lg = $('suiteLang');
    th.innerHTML = [`<option value="auto">${AA.ui.esc(t('Theme: Automatisch'))}</option>`]
      .concat(AA.themes.list.map(x => `<option value="${x.id}">${AA.ui.esc(t('Theme: {n}', { n: x.name[lang] || x.name.de }))}</option>`)).join('');
    th.value = AA.prefs.get('theme');
    if (th.value !== AA.prefs.get('theme')) th.value = 'auto';
    lg.innerHTML = [`<option value="auto">${AA.ui.esc(t('Sprache: Automatisch'))}</option>`]
      .concat(Object.entries(AA.i18n.LANGS).map(([k, n]) => `<option value="${k}">${AA.ui.esc(t('Sprache: {n}', { n }))}</option>`)).join('');
    lg.value = AA.prefs.get('lang');
  }

  function applyTheme() {
    AA.themes.apply(AA.prefs.get('theme'));
    AA.logo.favicon();
    for (const id in inited) tools[id].onTheme && tools[id].onTheme();
  }
  function applyLang() {
    AA.i18n.set(AA.prefs.get('lang'));
    AA.i18n.apply(document);
    fillSelects(); renderHome(); crumb();
    if (AA.buddy) AA.buddy.onLang();
    for (const id in inited) tools[id].onLang && tools[id].onLang();
  }

  function crumb() {
    const x = TOOLS.concat(LINKS).find(k => k.id === suite.current);
    $('suiteCrumb').textContent = x ? t(x.name) : '';
    document.title = x ? t(x.name) + ' · Audionalyst' : 'Audionalyst';
  }

  function routeFromHash() {
    const id = (location.hash || '').replace(/^#\/?/, '');
    return tools[id] && TOOLS.concat(LINKS).some(k => k.id === id && k.ready) ? id : 'home';
  }

  function show(id) {
    if (id === suite.current) return;
    const prev = suite.current;
    if (prev && tools[prev] && tools[prev].hide) tools[prev].hide();
    suite.current = id;
    document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== id; });
    document.body.dataset.view = id;
    if (tools[id] && !inited[id]) { inited[id] = true; tools[id].init && tools[id].init(); }
    if (tools[id] && tools[id].show) tools[id].show();
    crumb();
  }

  function go(id) {
    const hash = id === 'home' ? '' : '#' + id;
    if (location.hash !== hash) { try { history.pushState(null, '', hash || location.pathname + location.search); } catch (e) { } }
    show(id);
  }

  function start() {
    AA.themes.install();
    AA.i18n.set(AA.prefs.get('lang'));
    AA.themes.apply(AA.prefs.get('theme'));
    AA.i18n.apply(document);
    $('suiteLogo').innerHTML = AA.logo.svg(30); AA.logo.favicon();
    fillSelects(); renderHome();
    if (AA.buddy) AA.buddy.init();

    $('suiteTheme').onchange = (e) => { AA.prefs.set('theme', e.target.value); applyTheme(); };
    // full screen for the whole suite (hidden where the browser does not allow it, e.g. inside some frames)
    const fsBtn = $('suiteFull'), root = document.documentElement;
    const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const fsSync = () => {
      fsBtn.querySelector('use').setAttribute('href', fsOn() ? '#i-fsx' : '#i-fs');
      fsBtn.title = t(fsOn() ? 'Vollbild beenden' : 'Vollbild');
    };
    if (document.fullscreenEnabled || document.webkitFullscreenEnabled) {
      fsBtn.hidden = false;
      fsBtn.onclick = () => {
        if (fsOn()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else { const r = (root.requestFullscreen || root.webkitRequestFullscreen).call(root); if (r && r.catch) r.catch(() => {}); }
      };
      document.addEventListener('fullscreenchange', fsSync); document.addEventListener('webkitfullscreenchange', fsSync);
      fsSync();
    }
    $('suiteLang').onchange = (e) => { AA.prefs.set('lang', e.target.value); applyLang(); };
    $('suiteHome').onclick = (e) => { e.preventDefault(); go('home'); };
    $('suiteHomeBtn').onclick = (e) => { e.preventDefault(); go('home'); };
    $('homeTools').onclick = (e) => { const a = e.target.closest('a.tool'); if (a) { e.preventDefault(); go(a.getAttribute('href').slice(1)); } };

    // 'auto' follows the viewer's theme attribute and the system setting
    new MutationObserver(() => { if (AA.prefs.get('theme') === 'auto') applyTheme(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (AA.prefs.get('theme') === 'auto') applyTheme(); });
    addEventListener('languagechange', () => { if (AA.prefs.get('lang') === 'auto') applyLang(); });
    addEventListener('popstate', () => show(routeFromHash()));
    addEventListener('hashchange', () => show(routeFromHash()));

    show(routeFromHash());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(globalThis.AA = globalThis.AA || {});
