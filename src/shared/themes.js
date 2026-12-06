/* Theme registry for the whole suite.
   To add a theme: append one object to THEMES. Every key listed in KEYS must be set.
   The theme is stored once (AA.prefs) and shared by every tool of the suite. */
(function (AA) {
  'use strict';

  // Meaning of each colour key (all tools use only these CSS variables):
  // bg page, panel/panel2 surfaces, bar toolbars, line borders, ink/ink2 text, wave/wave2 signal colour,
  // onWave text on wave-coloured buttons, lane/lane2 display background, grid/zero helper lines,
  // accent highlight, sel/selEdge selection, cursor, play playhead, good/warn/bad states,
  // btn/btnHover/btnActive controls, focus ring, lcd/lcdInk time display.
  const KEYS = ['bg', 'panel', 'panel2', 'bar', 'line', 'ink', 'ink2', 'wave', 'wave2', 'onWave', 'lane', 'lane2', 'grid', 'zero',
    'accent', 'sel', 'selEdge', 'cursor', 'play', 'good', 'warn', 'bad', 'btn', 'btnHover', 'btnActive', 'focus', 'lcd', 'lcdInk'];
  // Optional keys (fall back to panel2 / panel / ink): generator settings box, generator picture box and its text.
  const OPT = ['genSet', 'genPic', 'genPicInk'];

  const THEMES = [
    { id: 'hell', name: { de: 'Hell', en: 'Light' }, dark: false, c: {
      bg: '#e9eef4', panel: '#ffffff', panel2: '#f4f7fa', bar: '#dbe4ee', line: '#c9d4e0', ink: '#1b2430', ink2: '#5a6878',
      wave: '#3b6e8f', wave2: '#7fa6c0', onWave: '#ffffff', lane: '#ffffff', lane2: '#f6f8fb', grid: '#e2e8ef', zero: '#9fb0c2',
      accent: '#d6453d', sel: 'rgba(232,150,120,.25)', selEdge: 'rgba(214,69,61,.7)', cursor: '#d6453d', play: '#1f8f5f',
      good: '#1f8f5f', warn: '#b7791f', bad: '#c53030', btn: '#ffffff', btnHover: '#eef3f8', btnActive: '#d4e2f0', focus: '#2b6cb0',
      lcd: '#f8fafc', lcdInk: '#111a24' } },
    { id: 'dunkel', name: { de: 'Dunkel', en: 'Dark' }, dark: true, c: {
      bg: '#16181d', panel: '#1e2128', panel2: '#23262e', bar: '#1b1e24', line: '#30343d', ink: '#e8ebf0', ink2: '#9aa2ae',
      wave: '#8fb3d9', wave2: '#4f6f91', onWave: '#10151c', lane: '#14161a', lane2: '#181a1f', grid: '#2a2e36', zero: '#454b56',
      accent: '#e8806f', sel: 'rgba(232,128,111,.16)', selEdge: 'rgba(232,128,111,.8)', cursor: '#e8806f', play: '#7fc4a0',
      good: '#7fc4a0', warn: '#e0b25a', bad: '#e8806f', btn: '#262a32', btnHover: '#2d313a', btnActive: '#33445a', focus: '#8fb3d9',
      lcd: '#101215', lcdInk: '#a9cdf0' } },
    { id: 'studio', name: { de: 'Studio', en: 'Studio' }, dark: true, c: {
      bg: '#0b110e', panel: '#111a15', panel2: '#15201a', bar: '#0e1612', line: '#22332a', ink: '#d3eadc', ink2: '#83a593',
      wave: '#3ddc8c', wave2: '#1f7a4d', onWave: '#04140b', lane: '#0c1410', lane2: '#101a15', grid: '#1a2820', zero: '#2f4a3c',
      accent: '#ffb020', sel: 'rgba(255,176,32,.16)', selEdge: 'rgba(255,176,32,.85)', cursor: '#ffb020', play: '#ff5e5e',
      good: '#3ddc8c', warn: '#ffb020', bad: '#ff5e5e', btn: '#15221b', btnHover: '#1b2c23', btnActive: '#24503a', focus: '#ffd27a',
      lcd: '#050a07', lcdInk: '#3ddc8c' } },
    { id: 'gruvbox', name: { de: 'Gruvbox', en: 'Gruvbox' }, dark: true, c: {
      bg: '#1d2021', panel: '#282828', panel2: '#32302f', bar: '#1d2021', line: '#504945', ink: '#ebdbb2', ink2: '#a89984',
      wave: '#83a598', wave2: '#458588', onWave: '#1d2021', lane: '#282828', lane2: '#32302f', grid: '#3c3836', zero: '#665c54',
      accent: '#fe8019', sel: 'rgba(250,189,47,.16)', selEdge: 'rgba(254,128,25,.85)', cursor: '#fe8019', play: '#b8bb26',
      good: '#b8bb26', warn: '#fabd2f', bad: '#fb4934', btn: '#3c3836', btnHover: '#504945', btnActive: '#665c54', focus: '#fabd2f',
      lcd: '#1d2021', lcdInk: '#fabd2f' } },
    { id: 'dracula', name: { de: 'Dracula', en: 'Dracula' }, dark: true, c: {
      bg: '#21222c', panel: '#282a36', panel2: '#2e3040', bar: '#21222c', line: '#44475a', ink: '#f8f8f2', ink2: '#a4abd0',
      wave: '#bd93f9', wave2: '#6272a4', onWave: '#21222c', lane: '#282a36', lane2: '#2e3040', grid: '#343746', zero: '#6272a4',
      accent: '#ff79c6', sel: 'rgba(255,121,198,.16)', selEdge: 'rgba(255,121,198,.85)', cursor: '#ff79c6', play: '#50fa7b',
      good: '#50fa7b', warn: '#f1fa8c', bad: '#ff5555', btn: '#343746', btnHover: '#44475a', btnActive: '#565a75', focus: '#8be9fd',
      lcd: '#191a21', lcdInk: '#8be9fd' } },
    { id: 'kontrast', name: { de: 'Hoher Kontrast', en: 'High contrast' }, dark: true, c: {
      bg: '#000000', panel: '#000000', panel2: '#0a0a0a', bar: '#000000', line: '#ffffff', ink: '#ffffff', ink2: '#e0e0e0',
      wave: '#ffff00', wave2: '#b3b300', onWave: '#000000', lane: '#000000', lane2: '#000000', grid: '#333333', zero: '#888888',
      accent: '#00ffff', sel: 'rgba(0,255,255,.22)', selEdge: '#00ffff', cursor: '#00ffff', play: '#ff00ff',
      good: '#00ff66', warn: '#ffcc00', bad: '#ff3355', btn: '#000000', btnHover: '#222222', btnActive: '#004d4d', focus: '#ff00ff',
      lcd: '#000000', lcdInk: '#ffff00' } },
    // Colours of the original testfile-generator.html (pink settings, emerald picture, black or mint lines)
    { id: 'tfg-hell', name: { de: 'Testfile-Generator hell', en: 'Testfile generator light' }, dark: false, c: {
      bg: '#ffffff', panel: '#ffffff', panel2: '#f4f4f4', bar: '#ffffff', line: '#0b0b0b', ink: '#0b0b0b', ink2: '#3d3d3d',
      wave: '#00a86b', wave2: '#7fd3b0', onWave: '#ffffff', lane: '#ffffff', lane2: '#fafafa', grid: '#e3e3e3', zero: '#9a9a9a',
      accent: '#d0306a', sel: 'rgba(255,214,224,.6)', selEdge: '#d0306a', cursor: '#d0306a', play: '#0b0b0b',
      good: '#00754a', warn: '#8a5a00', bad: '#b00020', btn: '#ffffff', btnHover: '#f2f2f2', btnActive: '#ffd6e0', focus: '#00a86b',
      lcd: '#eafaf2', lcdInk: '#00754a', genSet: '#ffd6e0', genPic: '#00a86b', genPicInk: '#ffffff' } },
    { id: 'tfg-dunkel', name: { de: 'Testfile-Generator dunkel', en: 'Testfile generator dark' }, dark: true, c: {
      bg: '#04140d', panel: '#071c13', panel2: '#0a2419', bar: '#04140d', line: '#cfe3d9', ink: '#eef5f1', ink2: '#a9c2b6',
      wave: '#5fe0a8', wave2: '#2f8a63', onWave: '#04140d', lane: '#04140d', lane2: '#071c13', grid: '#123326', zero: '#3d6a56',
      accent: '#ff8fb0', sel: 'rgba(255,143,176,.18)', selEdge: 'rgba(255,143,176,.85)', cursor: '#ff8fb0', play: '#eef5f1',
      good: '#5fe0a8', warn: '#ffd27a', bad: '#ff8a9a', btn: '#071c13', btnHover: '#2a1a20', btnActive: '#0d5c3e', focus: '#5fe0a8',
      lcd: '#020a06', lcdInk: '#5fe0a8', genSet: '#2a1a20', genPic: '#0d5c3e', genPicInk: '#ffffff' } },
  ];
  const AUTO_LIGHT = 'hell', AUTO_DARK = 'dunkel';
  // Depth and muted accent colours (used by src/shared/depth.css), one set for light and one for dark themes:
  // edge dark outer border, hi top highlight, sh/shSm shadows, well background of input fields,
  // g1-g4 colours of the group headings, t-* colour of each tool.
  const DEPTH = {
    dark: { edge: 'color-mix(in srgb,var(--bg) 38%,#000)', hi: 'rgba(255,255,255,.08)', sh: '0 10px 24px rgba(0,0,0,.42),0 2px 5px rgba(0,0,0,.28)',
      shSm: '0 4px 11px rgba(0,0,0,.35),0 1px 2px rgba(0,0,0,.25)', lift: 'color-mix(in srgb,var(--panel) 92%,#fff)', sink: 'color-mix(in srgb,var(--panel) 85%,#000)',
      bev: '0 1px 2px rgba(0,0,0,.35)', press: 'inset 0 1px 3px rgba(0,0,0,.4)', well: 'color-mix(in srgb,var(--bg) 82%,#000)', glow: 'color-mix(in srgb,var(--wave) 12%,var(--bg))',
      g1: '#c08a5a', g2: '#6f8fb8', g3: '#b07f97', g4: '#5f9e96',
      't-analyser': '#6f8fb8', 't-audio-generator': '#8f82b5', 't-video-generator': '#c08a5a', 't-av-sync': '#5f9e96', 't-immersive': '#b07f97' },
    light: { edge: 'color-mix(in srgb,var(--line) 65%,#4a5868)', hi: 'rgba(255,255,255,.95)', sh: '0 9px 22px rgba(30,45,70,.13),0 2px 4px rgba(30,45,70,.08)',
      shSm: '0 3px 10px rgba(30,45,70,.11)', lift: '#ffffff', sink: 'color-mix(in srgb,var(--panel2) 94%,#4a5868)',
      bev: '0 1px 2px rgba(30,45,70,.13)', press: 'inset 0 1px 3px rgba(30,45,70,.2)', well: '#ffffff', glow: 'color-mix(in srgb,var(--wave) 10%,var(--bg))',
      g1: '#a8713f', g2: '#4f72a0', g3: '#94607b', g4: '#3d847b',
      't-analyser': '#4f72a0', 't-audio-generator': '#7465a3', 't-video-generator': '#ad7442', 't-av-sync': '#3d847b', 't-immersive': '#94607b' },
  };

  function css() {
    return THEMES.map((t) => {
      const missing = KEYS.filter(k => !(k in t.c));
      if (missing.length) console.warn('Theme ' + t.id + ' ohne: ' + missing.join(', '));
      const vars = KEYS.concat(OPT.filter(k => k in t.c)).map(k => '--' + k + ':' + t.c[k]).join(';');
      const sel = t.id === AUTO_LIGHT ? ':root,[data-skin=' + t.id + ']' : '[data-skin=' + t.id + ']';
      const d = DEPTH[t.dark ? 'dark' : 'light'], dv = Object.keys(d).map(k => '--' + k + ':' + d[k]).join(';');
      return sel + '{color-scheme:' + (t.dark ? 'dark' : 'light') + ';' + vars + ';' + dv + '}';
    }).join('\n');
  }

  function install() {
    if (document.getElementById('theme-vars')) return;
    const st = document.createElement('style'); st.id = 'theme-vars'; st.textContent = css();
    document.head.prepend(st);
  }

  /** Resolve 'auto' against the viewer's data-theme or the system setting. */
  function resolve(pref) {
    if (pref && pref !== 'auto' && THEMES.some(t => t.id === pref)) return pref;
    const vt = document.documentElement.getAttribute('data-theme');
    if (vt === 'dark') return AUTO_DARK;
    if (vt === 'light') return AUTO_LIGHT;
    return matchMedia('(prefers-color-scheme: dark)').matches ? AUTO_DARK : AUTO_LIGHT;
  }

  function apply(pref) {
    const id = resolve(pref);
    document.documentElement.setAttribute('data-skin', id);
    return id;
  }

  AA.themes = { list: THEMES, KEYS, install, resolve, apply };
})(globalThis.AA = globalThis.AA || {});
