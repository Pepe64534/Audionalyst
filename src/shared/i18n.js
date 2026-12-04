/* Languages for the whole suite: German source strings, English dictionary in lang-en.js.
   t('Text mit {n} Platzhalter', {n: 5}) translates now. L(...) creates a lazy text that is translated
   when shown, so data parsed earlier follows a later language switch. */
(function (AA) {
  'use strict';
  const LANGS = { de: 'Deutsch', en: 'English' };
  const DICT = { de: null, en: AA.i18nEN || {} };
  let lang = 'de', pref = 'auto';

  function resolve(p) {
    if (p && LANGS[p]) return p;
    const nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    return /^de\b/i.test(nav) ? 'de' : 'en';
  }

  function locale() { return lang === 'de' ? 'de-DE' : 'en-US'; }

  function fmtVar(v) {
    if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString(locale()) : v.toLocaleString(locale(), { maximumFractionDigits: 3 });
    if (v && typeof v === 'object' && v.__t) return T(v);
    return v == null ? '' : String(v);
  }

  function t(s, vars) {
    const d = DICT[lang];
    let out = d && d[s] != null ? d[s] : s;
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? fmtVar(vars[k]) : m));
    return out;
  }
  /** Lazy translatable text. */
  function L(s, vars) { return { __t: s, v: vars }; }
  /** Show anything: lazy texts are translated, plain strings (file data) are left alone. */
  function T(x) { return x && typeof x === 'object' && x.__t ? t(x.__t, x.v) : x == null ? '' : String(x); }

  /** Translate static markup: data-t (text), data-t-title, data-t-aria, data-t-ph (placeholder). */
  function apply(root) {
    root = root || document;
    root.querySelectorAll('[data-t]').forEach((el) => { if (!el.dataset.tsrc) el.dataset.tsrc = el.textContent.trim(); el.textContent = t(el.dataset.tsrc); });
    root.querySelectorAll('[data-t-title]').forEach((el) => { el.title = t(el.dataset.tTitle); });
    root.querySelectorAll('[data-t-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.tAria)); });
    document.documentElement.lang = lang;
  }

  function set(p) { pref = p || 'auto'; lang = resolve(pref); return lang; }

  AA.i18n = { LANGS, set, t, L, T, apply, locale, get lang() { return lang; }, get pref() { return pref; } };
  AA.t = t; AA.L = L; AA.T = T;
})(globalThis.AA = globalThis.AA || {});
