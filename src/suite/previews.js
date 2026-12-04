/* Small drawings for the start page tiles. Plain SVG using the theme colours, so they follow
   the selected theme. The generators do not exist yet: their drawings are sketches of the plan. */
(function (AA) {
  'use strict';
  const W = 460, H = 132; // matches a tile on a wide screen; narrower tiles crop the sides
  const svg = (body) => `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`;
  const v = (k) => `var(--${k})`;
  // deterministic pseudo random noise
  const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  function wavePath(x0, x1, yc, amp, f, n, noise) {
    const r = rnd(7); let d = '';
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n;
      const env = noise ? (0.55 + 0.45 * Math.sin(i / n * Math.PI * 3)) * (0.4 + r() * 0.6) : 1;
      const y = yc + (noise ? (r() * 2 - 1) * amp * env : Math.sin(i / n * f * 2 * Math.PI) * amp);
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    return d;
  }

  const P = {
    analyser() {
      const r = rnd(3); let spec = '';
      for (let x = 86; x < 362; x += 6) for (let y = 84; y < 124; y += 5) {
        const e = Math.max(0, 1 - (y - 84) / 52) * (0.35 + r() * 0.65) * (1 - (124 - y) / 90);
        spec += `<rect x="${x}" y="${y}" width="6" height="5" fill="${v('wave')}" opacity="${(0.15 + e * 0.85).toFixed(2)}"/>`;
      }
      return svg(`<rect width="${W}" height="${H}" fill="${v('lane')}"/>
        <rect width="78" height="${H}" fill="${v('panel2')}"/><rect x="370" width="90" height="${H}" fill="${v('panel')}"/>
        <rect x="10" y="14" width="58" height="18" rx="4" fill="${v('btnActive')}"/><rect x="10" y="40" width="50" height="6" rx="2" fill="${v('line')}"/><rect x="10" y="52" width="56" height="6" rx="2" fill="${v('line')}"/><rect x="10" y="70" width="44" height="6" rx="2" fill="${v('line')}"/>
        <path d="${wavePath(86, 362, 32, 16, 0, 260, true)}" stroke="${v('wave')}" fill="none" stroke-width="1"/>
        <path d="${wavePath(86, 362, 62, 10, 0, 260, true)}" stroke="${v('wave')}" fill="none" stroke-width="1" opacity=".8"/>
        <line x1="86" x2="362" y1="78" y2="78" stroke="${v('line')}"/>${spec}
        <rect x="170" y="8" width="64" height="116" fill="${v('sel')}"/><line x1="170" x2="170" y1="8" y2="124" stroke="${v('cursor')}"/>
        ${[16, 30, 44, 58, 72, 86, 100].map(y => `<rect x="382" y="${y}" width="34" height="5" rx="2" fill="${v('line')}"/><rect x="424" y="${y}" width="26" height="5" rx="2" fill="${v('ink2')}" opacity=".6"/>`).join('')}`);
    },
    'audio-generator'() {
      const sweep = (() => { let d = ''; for (let i = 0; i <= 400; i++) { const t = i / 400, x = 30 + 400 * t, ph = 2 * Math.PI * (2 * t + 18 * t * t * t); d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (46 + Math.sin(ph) * 24).toFixed(1); } return d; })();
      const knob = (x, a) => `<circle cx="${x}" cy="106" r="13" fill="${v('btn')}" stroke="${v('line')}"/><line x1="${x}" y1="106" x2="${(x + Math.cos(a) * 10).toFixed(1)}" y2="${(106 + Math.sin(a) * 10).toFixed(1)}" stroke="${v('wave')}" stroke-width="2.5" stroke-linecap="round"/>`;
      return svg(`<rect width="${W}" height="${H}" fill="${v('lane')}"/>
        <line x1="30" x2="430" y1="46" y2="46" stroke="${v('zero')}" stroke-dasharray="3 3"/>
        <path d="${sweep}" stroke="${v('wave')}" fill="none" stroke-width="1.6"/>
        <rect y="84" width="${W}" height="48" fill="${v('panel2')}"/>
        ${knob(46, -2.4)}${knob(90, -0.9)}${knob(134, 0.4)}
        <rect x="250" y="98" width="70" height="16" rx="4" fill="${v('lcd')}" stroke="${v('line')}"/><text x="285" y="110" text-anchor="middle" font-family="var(--mono)" font-size="10" fill="${v('lcdInk')}">1000 Hz</text>
        <rect x="364" y="96" width="70" height="20" rx="5" fill="${v('wave')}"/><path d="M394 101v10l9-5z" fill="${v('onWave')}"/>`);
    },
    'video-generator'() {
      const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
      let b = bars.map((c, i) => `<rect x="${(i * W / 7).toFixed(1)}" y="0" width="${(W / 7 + 0.5).toFixed(1)}" height="84" fill="${c}"/>`).join('');
      for (let i = 0; i < 16; i++) { const g = Math.round(i * 255 / 15); b += `<rect x="${(i * W / 16).toFixed(1)}" y="84" width="${(W / 16 + 0.5).toFixed(1)}" height="22" fill="rgb(${g},${g},${g})"/>`; }
      return svg(b + `<rect y="106" width="${W}" height="26" fill="${v('panel2')}"/>
        <rect x="12" y="113" width="64" height="12" rx="3" fill="${v('btnActive')}"/><rect x="84" y="113" width="44" height="12" rx="3" fill="${v('line')}"/>
        <text x="446" y="123" text-anchor="end" font-family="var(--mono)" font-size="10" fill="${v('ink2')}">1920×1080 · 25p</text>`);
    },
    'av-sync'() {
      const frames = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<rect x="${22 + i * 42}" y="16" width="36" height="40" rx="3" fill="${i === 5 ? '#ffffff' : v('panel2')}" stroke="${v('line')}"/>`).join('');
      let beep = 'M22 100';
      for (let x = 22; x <= 436; x += 2) { const near = Math.abs(x - 250) < 14; beep += 'L' + x + ' ' + (100 + (near ? Math.sin(x * 1.7) * 22 : 0)); }
      return svg(`<rect width="${W}" height="${H}" fill="${v('lane')}"/>${frames}
        <line x1="250" x2="250" y1="8" y2="126" stroke="${v('cursor')}" stroke-dasharray="4 3"/>
        <path d="${beep}" stroke="${v('wave')}" fill="none" stroke-width="1.5"/>
        <text x="257" y="74" font-family="var(--mono)" font-size="10" fill="${v('ink2')}">Δ 0 ms</text>`);
    },
  };

  AA.previews = { get: (id) => (P[id] ? P[id]() : '') };
})(globalThis.AA = globalThis.AA || {});
