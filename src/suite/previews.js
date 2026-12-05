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
    analyser(W, Hfull) {
      // toolbar as in the real analyser (Open button, transport, time display), the views below it
      const TB = 18, H = Hfull - TB;
      const bar = `<rect width="${W}" height="${TB}" fill="${v('bar')}"/><line x1="0" x2="${W}" y1="${TB - 0.5}" y2="${TB - 0.5}" stroke="${v('line')}"/>
        <rect x="6" y="3" width="34" height="12" rx="3" fill="${v('wave')}"/><rect x="12" y="7.5" width="22" height="3" rx="1.5" fill="${v('onWave')}"/>
        <path d="M50 5.5v7l6-3.5z M62 5.5h6v7h-6z" fill="${v('ink2')}"/>
        <rect x="76" y="3" width="64" height="12" rx="3" fill="${v('lcd')}" stroke="${v('line')}"/><text x="108" y="12" text-anchor="middle" font-family="var(--mono)" font-size="8" fill="${v('lcdInk')}">0:00:00.000</text>
        ${[0, 1, 2, 3].map(i => `<rect x="${W - 98 + i * 23}" y="5" width="18" height="8" rx="2" fill="${v('btn')}" stroke="${v('line')}"/>`).join('')}`;
      return svg(W, Hfull, bar + `<g transform="translate(0 ${TB})">` + analyserBody(W, H) + '</g>');
    },
    'audio-generator'(W, H) {
      const L = genFrame(W, H, 'audio');
      const { x0, x1, y0, y1 } = L.c, lanes = 2, lh = (y1 - y0 - 14) / lanes; let body = '';
      for (let k = 0; k < lanes; k++) {
        const yc = y0 + 10 + lh * (k + 0.5), amp = lh * 0.32, a = x0 + 16, b = x1 - 8, n = Math.round(b - a), cyc = Math.max(5, Math.round((b - a) / 20));
        let d = ''; for (let i = 0; i <= n; i++) { const t = i / n, fade = Math.min(1, t * 9); d += (i ? 'L' : 'M') + (a + i).toFixed(1) + ' ' + (yc - Math.sin(t * cyc * 2 * Math.PI) * amp * fade).toFixed(1); }
        body += `<text x="${x0 + 5}" y="${(yc + 3).toFixed(1)}" font-family="var(--mono)" font-size="8" fill="${pic('Ink')}">${k ? 'R' : 'L'}</text>
          <line x1="${a}" x2="${b}" y1="${yc.toFixed(1)}" y2="${yc.toFixed(1)}" stroke="${v('zero')}" stroke-dasharray="2 3"/><path d="${d}" stroke="${v('wave')}" fill="none" stroke-width="1.3"/>`;
      }
      return svg(W, H, L.bg + body + L.fg);
    },
    'video-generator'(W, H) {
      const L = genFrame(W, H, 'video');
      const { x0, x1, y0, y1 } = L.c, pw = x1 - x0 - 12, ph = Math.min(pw * 9 / 16, (y1 - y0) * 0.56), px = x0 + 6, py = y0 + 6;
      const bars = ['#bfbfbf', '#bfbf00', '#00bfbf', '#00bf00', '#bf00bf', '#bf0000', '#0000bf', '#101010']; bars[0] = '#ebebeb';
      let b = bars.map((c, i) => `<rect x="${(px + i * pw / 8).toFixed(1)}" y="${py}" width="${(pw / 8 + 0.4).toFixed(1)}" height="${ph.toFixed(1)}" fill="${c}"/>`).join('');
      const rows = Math.max(0, Math.floor((y1 - (py + ph) - 10) / 9)), ty = py + ph + 9;
      for (let i = 0; i < Math.min(rows, 8); i++) { const y = ty + i * 9;
        b += `<rect x="${px}" y="${y}" width="6" height="6" fill="${bars[i]}" stroke="${v('line')}" stroke-width=".5"/><rect x="${px + 10}" y="${y + 1.5}" width="${(pw * 0.22).toFixed(1)}" height="3" rx="1.5" fill="${pic('Ink')}" opacity=".45"/>` +
          [0.55, 0.7, 0.85].map(f => `<rect x="${(px + pw * f).toFixed(1)}" y="${y + 1.5}" width="${(pw * 0.09).toFixed(1)}" height="3" rx="1.5" fill="${pic('Ink')}" opacity=".6"/>`).join(''); }
      return svg(W, H, L.bg + b + L.fg);
    },
    'av-sync'(W, H) {
      const L = genFrame(W, H, 'av');
      const { x0, x1, y0, y1 } = L.c, pw = x1 - x0 - 12, px = x0 + 6, n = Math.max(5, Math.min(12, Math.floor(pw / 14))), fw = pw / n, fh = Math.min((y1 - y0) * 0.42, fw * 2.4);
      const mid = Math.floor(n / 2), fy = y0 + 14, ay = fy + fh + 14 + (y1 - fy - fh - 14) / 2, xc = px + mid * fw + fw / 2, amp = Math.min(14, (y1 - fy - fh - 14) / 2 - 4);
      let b = '';
      for (let i = 0; i < n; i++) b += `<rect x="${(px + i * fw + 1).toFixed(1)}" y="${fy}" width="${(fw - 2).toFixed(1)}" height="${fh.toFixed(1)}" fill="${i === mid ? '#f2f2f2' : '#000'}" stroke="${v('line')}" stroke-width=".5"/>`;
      let d = `M${px} ${ay.toFixed(1)}`; for (let x = px; x <= px + pw; x += 0.7) { const on = x >= xc - fw / 2 && x <= xc + fw / 2; d += 'L' + x.toFixed(1) + ' ' + (ay + (on ? Math.sin((x - xc) * 2.2) * amp : 0)).toFixed(1); }
      b += `<line x1="${px}" x2="${px + pw}" y1="${ay.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="${v('zero')}"/><path d="${d}" stroke="${v('wave')}" fill="none" stroke-width="1.1"/>
        <line x1="${(xc - fw / 2).toFixed(1)}" x2="${(xc - fw / 2).toFixed(1)}" y1="${fy - 4}" y2="${y1 - 4}" stroke="${v('cursor')}" stroke-dasharray="3 2"/>`;
      return svg(W, H, L.bg + b + L.fg);
    },
    immersive(W, H) {
      // material list with download buttons on the left, check report on the right
      const rw = Math.round(Math.min(170, Math.max(90, W * 0.3))), lx = 8, lw = W - rw - 24, top = 8;
      let b = `<rect width="${W}" height="${H}" fill="${v('bg')}"/><rect x="${lx}" y="${top}" width="${lw}" height="${H - 16}" rx="5" fill="${v('panel')}" stroke="${v('line')}"/>
        <rect x="${lx + 8}" y="${top + 8}" width="${lw - 16}" height="16" rx="3" fill="${set()}"/><rect x="${lx + 14}" y="${top + 14}" width="${(lw * 0.5).toFixed(0)}" height="4" rx="2" fill="${v('ink2')}" opacity=".6"/>
        <rect x="${lx + 8}" y="${top + 30}" width="64" height="12" rx="3" fill="${v('wave')}"/><rect x="${lx + 14}" y="${top + 34.5}" width="44" height="3" rx="1.5" fill="${v('onWave')}"/>
        <rect x="${lx + 8}" y="${top + 50}" width="${(lw * 0.42).toFixed(0)}" height="5" rx="2" fill="${v('ink')}" opacity=".75"/><rect x="${(lx + 14 + lw * 0.42).toFixed(0)}" y="${top + 49}" width="18" height="7" rx="3.5" fill="${v('good')}"/>`;
      const rows = Math.max(1, Math.min(6, Math.floor((H - top - 72) / 14)));
      for (let i = 0; i < rows; i++) { const y = top + 64 + i * 14;
        b += `<rect x="${lx + 8}" y="${y + 3}" width="${(lw * 0.3).toFixed(0)}" height="4" rx="2" fill="${v('wave')}" opacity=".85"/><rect x="${(lx + 14 + lw * 0.32).toFixed(0)}" y="${y + 3}" width="${(lw * 0.22).toFixed(0)}" height="4" rx="2" fill="${v('ink2')}" opacity=".5"/>
          <rect x="${lx + lw - 62}" y="${y}" width="54" height="10" rx="3" fill="${v('btn')}" stroke="${v('line')}"/><rect x="${lx + lw - 56}" y="${y + 3.5}" width="42" height="3" rx="1.5" fill="${v('ink')}" opacity=".6"/>`; }
      return svg(W, H, b + report(W - rw - 8, top, rw, H - 16, rows + 2));
    },
  };
  function analyserBody(W, H) {
      const x0 = 86, x1 = W - 98, k = H / 132, sy0 = Math.round(84 * k), sy1 = H - 8, r = rnd(3); let spec = '';
      for (let x = x0; x < x1; x += 6) for (let y = sy0; y < sy1; y += 5) {
        const f = (y - sy0) / Math.max(1, sy1 - sy0), e = Math.max(0, 1 - f * 0.77) * (0.35 + r() * 0.65) * (0.56 + f * 0.44);
        spec += `<rect x="${x}" y="${y}" width="6" height="5" fill="${v('wave')}" opacity="${(0.15 + e * 0.85).toFixed(2)}"/>`;
      }
      const n = Math.max(1, Math.floor((H - 16) / 14)), sx = x0 + Math.round((x1 - x0) * 0.3), sw = Math.round((x1 - x0) * 0.23);
      return (`<rect width="${W}" height="${H}" fill="${v('lane')}"/>
        <rect width="78" height="${H}" fill="${v('panel2')}"/><rect x="${W - 90}" width="90" height="${H}" fill="${v('panel')}"/>
        <rect x="10" y="14" width="58" height="18" rx="4" fill="${v('btnActive')}"/><rect x="10" y="40" width="50" height="6" rx="2" fill="${v('line')}"/><rect x="10" y="52" width="56" height="6" rx="2" fill="${v('line')}"/><rect x="10" y="70" width="40" height="6" rx="2" fill="${v('line')}"/>
        <path d="${wavePath(x0, x1, 32 * k, 16 * k, 0, Math.round((x1 - x0) * 0.95), true)}" stroke="${v('wave')}" fill="none" stroke-width="1"/>
        <path d="${wavePath(x0, x1, 62 * k, 10 * k, 0, Math.round((x1 - x0) * 0.95), true)}" stroke="${v('wave')}" fill="none" stroke-width="1" opacity=".8"/>
        <line x1="${x0}" x2="${x1}" y1="${78 * k}" y2="${78 * k}" stroke="${v('line')}"/>${spec}
        <rect x="${sx}" y="8" width="${sw}" height="${H - 16}" fill="${v('sel')}"/><line x1="${sx}" x2="${sx}" y1="8" y2="${H - 8}" stroke="${v('cursor')}"/>
        ${Array.from({ length: n }, (_, i) => 16 + i * 14).map(y => `<rect x="${W - 78}" y="${y}" width="34" height="5" rx="2" fill="${v('line')}"/><rect x="${W - 36}" y="${y}" width="26" height="5" rx="2" fill="${v('ink2')}" opacity=".6"/>`).join('')}`);
  }
  // colours of the generator settings box and picture box (optional theme keys)
  const set = () => 'var(--genSet,var(--panel2))', pic = k => (k === 'Ink' ? 'var(--genPicInk,var(--ink2))' : 'var(--genPic,var(--panel))');
  // report panel: button on top, check rows with ✓ marks
  function report(x, y, w, h, nRows) {
    let r = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${v('panel')}" stroke="${v('line')}"/>
      <rect x="${x + 8}" y="${y + 8}" width="${Math.min(96, w - 16)}" height="14" rx="3" fill="${v('wave')}"/><rect x="${x + 16}" y="${y + 13.5}" width="${Math.min(70, w - 32)}" height="3" rx="1.5" fill="${v('onWave')}"/>
      <rect x="${x + 8}" y="${y + 30}" width="${w - 16}" height="12" rx="3" fill="${v('good')}" opacity=".16"/><rect x="${x + 14}" y="${y + 34.5}" width="${(w * 0.45).toFixed(0)}" height="3" rx="1.5" fill="${v('good')}"/>`;
    const n = Math.max(0, Math.min(nRows, Math.floor((h - 52) / 11)));
    for (let i = 0; i < n; i++) { const yy = y + 52 + i * 11, ok = i !== n - 2 || n < 4;
      r += `<circle cx="${x + 12}" cy="${yy}" r="3" fill="${v(ok ? 'good' : 'warn')}"/><path d="M${x + 10.6} ${yy}l1 1 2-2" stroke="${v('panel')}" stroke-width="1" fill="none"/>
        <rect x="${x + 19}" y="${yy - 1.5}" width="${((w - 30) * (0.35 + 0.25 * ((i * 7) % 3) / 2)).toFixed(0)}" height="3" rx="1.5" fill="${v('ink2')}" opacity=".7"/>
        <rect x="${(x + w - 8 - (w - 30) * 0.28).toFixed(0)}" y="${yy - 1.5}" width="${((w - 30) * 0.28).toFixed(0)}" height="3" rx="1.5" fill="${v('ink')}" opacity=".45"/>`; }
    return r;
  }
  // generator layout as in the real tools: settings on the left, picture in the middle, report on the right
  function genFrame(W, H, kind) {
    const fw = Math.round(Math.min(150, Math.max(70, W * 0.24))), rw = Math.round(Math.min(160, Math.max(80, W * 0.27))), cx0 = fw, cx1 = W - rw;
    let bg = `<rect width="${W}" height="${H}" fill="${v('bg')}"/><rect width="${fw}" height="${H}" fill="${set()}"/><rect x="${cx0}" width="${cx1 - cx0}" height="${H}" fill="${pic()}"/>
      <line x1="${cx0}" x2="${cx0}" y1="0" y2="${H}" stroke="${v('line')}"/>`;
    const rowsN = Math.max(1, Math.floor((H - 12) / 22)), half = (fw - 24) / 2;
    for (let i = 0; i < rowsN; i++) { const y = 8 + i * 22, two = i > 0 && i < rowsN - 1;
      for (let k = 0; k < (two ? 2 : 1); k++) { const x = 8 + k * (half + 8), w = two ? half : fw - 16;
        bg += `<rect x="${x}" y="${y}" width="${(w * 0.6).toFixed(1)}" height="3" rx="1.5" fill="${v('ink2')}" opacity=".7"/><rect x="${x}" y="${y + 6}" width="${w.toFixed(1)}" height="10" rx="2.5" fill="${v('btn')}" stroke="${v('line')}"/>`; } }
    const fg = report(cx1 + 6, 6, rw - 12, H - 12, 8);
    return { bg, fg: `<rect x="${cx1}" width="${rw}" height="${H}" fill="${v('bg')}"/>` + fg, c: { x0: cx0, x1: cx1, y0: 0, y1: H } };
  }

  AA.previews = { get: (id, W = 460, H = 132) => (P[id] ? P[id](Math.max(120, Math.round(W)), Math.max(60, Math.round(H))) : '') };
})(globalThis.AA = globalThis.AA || {});
