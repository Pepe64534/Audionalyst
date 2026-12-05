/* Small drawings for the start page tiles. Plain SVG using the theme colours, so they follow
   the selected theme. The generators do not exist yet: their drawings are sketches of the plan. */
(function (AA) {
  'use strict';
  // Drawn at the real pixel size of the tile's picture area (1 unit = 1 px), so nothing is stretched or cut off
  // when the start page tiles grow with the window. Default size = the old fixed tile.
  const svg = (W, H, body) => `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${body}</svg>`;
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
    analyser(W, H) {
      const x0 = 86, x1 = W - 98, k = H / 132, sy0 = Math.round(84 * k), sy1 = H - 8, r = rnd(3); let spec = '';
      for (let x = x0; x < x1; x += 6) for (let y = sy0; y < sy1; y += 5) {
        const f = (y - sy0) / Math.max(1, sy1 - sy0), e = Math.max(0, 1 - f * 0.77) * (0.35 + r() * 0.65) * (0.56 + f * 0.44);
        spec += `<rect x="${x}" y="${y}" width="6" height="5" fill="${v('wave')}" opacity="${(0.15 + e * 0.85).toFixed(2)}"/>`;
      }
      const n = Math.max(1, Math.floor((H - 16) / 14)), sx = x0 + Math.round((x1 - x0) * 0.3), sw = Math.round((x1 - x0) * 0.23);
      return svg(W, H, `<rect width="${W}" height="${H}" fill="${v('lane')}"/>
        <rect width="78" height="${H}" fill="${v('panel2')}"/><rect x="${W - 90}" width="90" height="${H}" fill="${v('panel')}"/>
        <rect x="10" y="14" width="58" height="18" rx="4" fill="${v('btnActive')}"/><rect x="10" y="40" width="50" height="6" rx="2" fill="${v('line')}"/><rect x="10" y="52" width="56" height="6" rx="2" fill="${v('line')}"/><rect x="10" y="70" width="40" height="6" rx="2" fill="${v('line')}"/>
        <path d="${wavePath(x0, x1, 32 * k, 16 * k, 0, Math.round((x1 - x0) * 0.95), true)}" stroke="${v('wave')}" fill="none" stroke-width="1"/>
        <path d="${wavePath(x0, x1, 62 * k, 10 * k, 0, Math.round((x1 - x0) * 0.95), true)}" stroke="${v('wave')}" fill="none" stroke-width="1" opacity=".8"/>
        <line x1="${x0}" x2="${x1}" y1="${78 * k}" y2="${78 * k}" stroke="${v('line')}"/>${spec}
        <rect x="${sx}" y="8" width="${sw}" height="${H - 16}" fill="${v('sel')}"/><line x1="${sx}" x2="${sx}" y1="8" y2="${H - 8}" stroke="${v('cursor')}"/>
        ${Array.from({ length: n }, (_, i) => 16 + i * 14).map(y => `<rect x="${W - 78}" y="${y}" width="34" height="5" rx="2" fill="${v('line')}"/><rect x="${W - 36}" y="${y}" width="26" height="5" rx="2" fill="${v('ink2')}" opacity=".6"/>`).join('')}`);
    },
    'audio-generator'(W, H) {
      const top = H - 48, yc = top / 2 + 4, amp = Math.max(8, top * 0.3), x0 = 30, x1 = W - 30, ky = H - 26;
      const sweep = (() => { let d = ''; const n = Math.round(x1 - x0); for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, ph = 2 * Math.PI * (2 * t + 18 * t * t * t); d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (yc + Math.sin(ph) * amp).toFixed(1); } return d; })();
      const knob = (x, a) => `<circle cx="${x}" cy="${ky}" r="13" fill="${v('btn')}" stroke="${v('line')}"/><line x1="${x}" y1="${ky}" x2="${(x + Math.cos(a) * 10).toFixed(1)}" y2="${(ky + Math.sin(a) * 10).toFixed(1)}" stroke="${v('wave')}" stroke-width="2.5" stroke-linecap="round"/>`;
      return svg(W, H, `<rect width="${W}" height="${H}" fill="${v('lane')}"/>
        <line x1="${x0}" x2="${x1}" y1="${yc}" y2="${yc}" stroke="${v('zero')}" stroke-dasharray="3 3"/>
        <path d="${sweep}" stroke="${v('wave')}" fill="none" stroke-width="1.6"/>
        <rect y="${top}" width="${W}" height="48" fill="${v('panel2')}"/>
        ${knob(46, -2.4)}${knob(90, -0.9)}${knob(134, 0.4)}
        <rect x="${W - 210}" y="${ky - 8}" width="70" height="16" rx="4" fill="${v('lcd')}" stroke="${v('line')}"/><text x="${W - 175}" y="${ky + 4}" text-anchor="middle" font-family="var(--mono)" font-size="10" fill="${v('lcdInk')}">1000 Hz</text>
        <rect x="${W - 96}" y="${ky - 10}" width="70" height="20" rx="5" fill="${v('wave')}"/><path d="M${W - 66} ${ky - 5}v10l9-5z" fill="${v('onWave')}"/>`);
    },
    'video-generator'(W, H) {
      const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'], top = H - 26, bh = Math.round(top * 0.79);
      let b = bars.map((c, i) => `<rect x="${(i * W / 7).toFixed(1)}" y="0" width="${(W / 7 + 0.5).toFixed(1)}" height="${bh}" fill="${c}"/>`).join('');
      for (let i = 0; i < 16; i++) { const g = Math.round(i * 255 / 15); b += `<rect x="${(i * W / 16).toFixed(1)}" y="${bh}" width="${(W / 16 + 0.5).toFixed(1)}" height="${top - bh}" fill="rgb(${g},${g},${g})"/>`; }
      return svg(W, H, b + `<rect y="${top}" width="${W}" height="26" fill="${v('panel2')}"/>
        <rect x="12" y="${top + 7}" width="64" height="12" rx="3" fill="${v('btnActive')}"/><rect x="84" y="${top + 7}" width="44" height="12" rx="3" fill="${v('line')}"/>
        <text x="${W - 14}" y="${top + 17}" text-anchor="end" font-family="var(--mono)" font-size="10" fill="${v('ink2')}">1920×1080 · 25p</text>`);
    },
    'av-sync'(W, H) {
      const n = Math.max(3, Math.floor((W - 38) / 42)), x0 = Math.round((W - (n * 42 - 6)) / 2), mid = Math.floor(n / 2), fh = Math.max(24, Math.round(H * 0.3)), fy = Math.round(H * 0.12);
      const xc = x0 + mid * 42 + 18, by = Math.round(H * 0.76), amp = Math.min(22 * H / 132, H - by - 6);
      const frames = Array.from({ length: n }, (_, i) => `<rect x="${x0 + i * 42}" y="${fy}" width="36" height="${fh}" rx="3" fill="${i === mid ? '#ffffff' : v('panel2')}" stroke="${v('line')}"/>`).join('');
      let beep = `M${x0} ${by}`;
      for (let x = x0; x <= W - x0; x += 2) { const near = Math.abs(x - xc) < 14; beep += 'L' + x + ' ' + (by + (near ? Math.sin(x * 1.7) * amp : 0)).toFixed(1); }
      return svg(W, H, `<rect width="${W}" height="${H}" fill="${v('lane')}"/>${frames}
        <line x1="${xc}" x2="${xc}" y1="8" y2="${H - 6}" stroke="${v('cursor')}" stroke-dasharray="4 3"/>
        <path d="${beep}" stroke="${v('wave')}" fill="none" stroke-width="1.5"/>
        <text x="${xc + 7}" y="${fy + fh + 18}" font-family="var(--mono)" font-size="10" fill="${v('ink2')}">Δ 0 ms</text>`);
    },
  };

  AA.previews = { get: (id, W = 460, H = 132) => (P[id] ? P[id](Math.max(120, Math.round(W)), Math.max(60, Math.round(H))) : '') };
})(globalThis.AA = globalThis.AA || {});
