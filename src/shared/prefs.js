/* Preferences shared by every tool of the suite (theme and language). Stored once in this browser. */
(function (AA) {
  'use strict';
  const KEY = 'audionalyst-prefs-v1';
  const DEFAULTS = { theme: 'auto', lang: 'auto' };
  let data = Object.assign({}, DEFAULTS);
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) Object.assign(data, JSON.parse(raw));
    else { // take over the theme chosen in the first analyser version
      const old = JSON.parse(localStorage.getItem('audio-analyser-settings-v1') || '{}');
      if (old.skin) data.theme = old.skin;
    }
  } catch (e) { }
  function get(k) { return data[k]; }
  function set(k, v) { data[k] = v; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { } }
  AA.prefs = { get, set };
})(globalThis.AA = globalThis.AA || {});
