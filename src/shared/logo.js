/* Suite logo. Drawn from the theme's colour variables, so it matches every theme.
   The browser tab icon (favicon) is the same drawing with the colours of the current theme filled in;
   it is rebuilt whenever the theme changes. To change the logo, edit BODY (64×64 units). */
(function (AA) {
  'use strict';
  const DEFS = `<linearGradient id="LG-bz" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--panel2)"/><stop offset="1" style="stop-color:var(--bar)"/></linearGradient>
<linearGradient id="LG-gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="LG-glow" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="LG-in"><feOffset dy="1.2"/><feGaussianBlur stdDeviation="1"/><feComposite operator="out" in="SourceGraphic"/><feComponentTransfer><feFuncA type="linear" slope=".55"/></feComponentTransfer><feBlend in2="SourceGraphic"/></filter>
<clipPath id="LG-c"><rect x="8" y="8" width="48" height="48" rx="9"/></clipPath>`;
  const BARS = ['--ink2', '--warn', '--wave', '--good', '--accent', '--bad', '--focus']
    .map((c, i) => `<rect x="${(9 + i * 6.6).toFixed(1)}" y="47" width="6.7" height="9" style="fill:var(${c})"/>`).join('');
  // Oscilloscope screen: a test tone runs into a sync burst (A/V sync), measuring cursor, colour bars (video)
  const BODY = `<rect x="2" y="2" width="60" height="60" rx="14" fill="url(#LG-bz)" style="stroke:var(--line)"/>
<rect x="2.5" y="3" width="59" height="30" rx="13.5" fill="url(#LG-gl)"/>
<rect x="8" y="8" width="48" height="48" rx="9" style="fill:var(--lane)" filter="url(#LG-in)"/>
<g style="stroke:var(--grid)"><path d="M20 9v46M32 9v46M44 9v46M9 20h46M9 44h46"/></g>
<g clip-path="url(#LG-c)">${BARS}</g>
<path d="M11 29c2.6-11 5.2-11 7.8 0s5.2 11 7.8 0 5.2-11 7.8 0" fill="none" style="stroke:var(--wave)" stroke-width="2.8" stroke-linecap="round" filter="url(#LG-glow)"/>
<path d="M34.4 29h3l1.2-9 1.4 18 1.4-18 1.4 18 1.4-12 1.2 3h8" fill="none" style="stroke:var(--wave)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" filter="url(#LG-glow)"/>
<path d="M41 10v35" style="stroke:var(--accent)" stroke-width="1.6" stroke-dasharray="3 2"/>
<rect x="8" y="8" width="48" height="20" rx="9" fill="url(#LG-gl)" opacity=".7"/>`;

  let n = 0;
  /** Inline SVG for the page (uses CSS variables). Each copy gets its own ids. */
  function svg(size) {
    const id = 'LG' + (++n);
    return `<svg class="logoSvg" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><defs>${DEFS.replace(/LG-/g, id + '-')}</defs>${BODY.replace(/LG-/g, id + '-')}</svg>`;
  }

  /** Favicon: same drawing with the current theme colours written in (an <img> cannot see CSS variables). */
  function favicon() {
    const cs = getComputedStyle(document.documentElement);
    const src = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>${DEFS}</defs>${BODY}</svg>`
      .replace(/var\((--\w+)\)/g, (m, k) => cs.getPropertyValue(k).trim() || '#888');
    let link = document.querySelector('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.type = 'image/svg+xml';
    link.href = 'data:image/svg+xml,' + encodeURIComponent(src);
  }

  AA.logo = { svg, favicon };
})(globalThis.AA = globalThis.AA || {});
