// Renders the extension icon variants (star = shipped). Run: node icons/src/render.js <outdir> star, then copy star-{16,32,48,128}.png into icons/.
const { chromium } = require('playwright');
const fs = require('fs');
const art = 'data:image/png;base64,' + fs.readFileSync(__dirname + '/crow-moon.png').toString('base64');
// Level 1..10 colours from model.js LEVELS (Karasu's palette)
const L = ['#b1c3d9','#b1c3d9','#22c55e','#22c55e','#a855f7','#a855f7','#f97316','#f97316','#ef4444','#f59e0b'];
const TIERS = ['#b1c3d9','#22c55e','#a855f7','#f97316','#ef4444','#f59e0b'];
const PTS = [[12,112],[29,96],[42,104],[59,86],[72,93],[88,72]];
const TIP = [112,28];
function star(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; pts.push((cx + Math.cos(a) * rr).toFixed(2) + ' ' + (cy + Math.sin(a) * rr).toFixed(2)); }
  return `<path d="M${pts.join(' L')} Z" fill="#22c5e8" stroke="#22c5e8" stroke-width="1.2" stroke-linejoin="round"/>`;
}
function starPath(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; pts.push((cx + Math.cos(a) * rr).toFixed(2) + ' ' + (cy + Math.sin(a) * rr).toFixed(2)); }
  return `M${pts.join(' L')} Z`;
}
// Ultimate star: cyan inside, glowing in the Level 10 gold
function glowStar(cx, cy, r, small) {
  const d = starPath(cx, cy, r);
  return `<path d="${d}" fill="#f59e0b" stroke="#f59e0b" stroke-width="${small ? 3 : 4}" stroke-linejoin="round" filter="url(#sg)" opacity=".3"/>`
    + `<path d="${d}" fill="#22c5e8" stroke="#f59e0b" stroke-width="${small ? 2.6 : 1.8}" stroke-linejoin="round" paint-order="stroke"/>`;
}
function svg({ v, size, small }) {
  const pts = [...PTS, TIP];
  const sw = small ? 15 : 9;
  let graph = '';
  const defs = [];
  const line = small ? [[10,116],[36,93],[52,103],[86,66]] : pts;
  const d = line.map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join(' ');
  const last = line[line.length - 1], prev = line[line.length - 2];
  const ang = Math.atan2(last[1] - prev[1], last[0] - prev[0]);
  const big = 1;
  const ah = (small ? 30 : 24) * big, aw = (small ? 27 : 22) * big;
  const tipEnd = small ? [100,46] : [104,48];
  // arrowhead triangle at end, pointing along last segment direction
  const tx = tipEnd[0], ty = tipEnd[1];
  const bx = tx - Math.cos(ang) * ah, by = ty - Math.sin(ang) * ah;
  const nx = -Math.sin(ang) * aw / 2, ny = Math.cos(ang) * aw / 2;
  const head = `M${tx} ${ty} L${bx+nx} ${by+ny} L${bx-nx} ${by-ny} Z`;
  const lineEnd = [bx + Math.cos(ang)*2, by + Math.sin(ang)*2];
  const dd = line.slice(0, -1).map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join(' ') + ` L${lineEnd.join(' ')}`;
  const s = line[0];
  const starR = small ? 15 : 11;
  const starC = v === 'star' ? [tx + Math.cos(ang) * starR * 0.62, ty + Math.sin(ang) * starR * 0.62] : (small ? [110, 20] : [111, 28]);
  const ddStar = line.slice(0, -1).map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join(' ') + ` L${starC.join(' ')}`;
  if (v === 'seg') {
    // one colour per tier, split the path into 6 equal-length pieces
    const all = [...line.slice(0, -1), lineEnd];
    let lens = [], tot = 0;
    for (let i = 1; i < all.length; i++) { const l = Math.hypot(all[i][0]-all[i-1][0], all[i][1]-all[i-1][1]); lens.push(l); tot += l; }
    const at = (t) => { let r = t * tot; for (let i = 0; i < lens.length; i++) { if (r <= lens[i]) { const k = r / lens[i]; return [all[i][0] + (all[i+1][0]-all[i][0])*k, all[i][1] + (all[i+1][1]-all[i][1])*k, i]; } r -= lens[i]; } return [...all[all.length-1], lens.length-1]; };
    const n = TIERS.length - 1; // last colour is the arrowhead
    for (let k = 0; k < n; k++) {
      const a = at(k / n), b = at((k + 1) / n);
      let p = `M${a[0]} ${a[1]}`; for (let i = a[2] + 1; i <= b[2]; i++) p += ` L${all[i][0]} ${all[i][1]}`; p += ` L${b[0]} ${b[1]}`;
      graph += `<path d="${p}" stroke="${TIERS[k]}" />`;
    }
    graph = `<g fill="none" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="${small?'butt':'round'}">${graph}</g><path d="${head}" fill="${TIERS[5]}" stroke="${TIERS[5]}" stroke-width="2" stroke-linejoin="round"/>`;
  } else {
    const span = v === 'ult' ? 0.72 : 0.92;
    // 'star': solid bands per colour with short blends; band widths follow the levels (2,2,2,2,1,1 of 10)
    const bands = [['#b1c3d9',0.18],['#22c55e',0.36],['#a855f7',0.54],['#f97316',0.69],['#ef4444',0.81],['#f59e0b',1]];
    const bw = 0.025;
    const bandStops = bands.map(([c, end], i) => { const st = i ? bands[i-1][1] + bw : 0; const en = i < bands.length - 1 ? end - bw : 1; return `<stop offset="${st}" stop-color="${c}"/><stop offset="${en}" stop-color="${c}"/>`; }).join('');
    const stops = v === 'star' ? bandStops : L.map((c, i) => `<stop offset="${(i / 9) * span}" stop-color="${c}"/>`).join('') + (v === 'ult' ? `<stop offset="0.84" stop-color="#0ea5c9"/><stop offset="1" stop-color="#22c5e8"/>` : `<stop offset="1" stop-color="${L[9]}"/>`);
    defs.push(`<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${s[0]}" y1="${s[1]}" x2="${tx}" y2="${ty}">${stops}</linearGradient>`);
    graph = v === 'ult'
      ? `<path d="${ddStar}" fill="none" stroke="url(#g)" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>${star(starC[0], starC[1], starR)}`
      : v === 'star'
      ? `<path d="${dd}" fill="none" stroke="url(#g)" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/><path d="${head}" fill="#f59e0b" stroke="#f59e0b" stroke-width="2" stroke-linejoin="round"/>${glowStar(starC[0], starC[1], starR, small)}`
      : `<path d="${dd}" fill="none" stroke="url(#g)" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/><path d="${head}" fill="url(#g)" stroke="url(#g)" stroke-width="2" stroke-linejoin="round"/>`;
  }
  const artOp = small ? 0 : (v === "seg" ? 0.46 : 0.42);
  const SA = process.env.SA ?? 'full'; // small sizes: 'full' = artwork zoomed in a bit (shipped), '' = plain moon disc, 'sil' = crow silhouette, 'zoom' = crow close-up
  const moonSmall = small && !SA ? `<circle cx="70" cy="56" r="40" fill="#cfd3de" opacity=".22"/>` : '';
  const crowSil = `<circle cx="68" cy="54" r="44" fill="#cfd3de" opacity=".34"/><path d="M24 47 L46 39 C54 30 70 29 82 35 C94 40 104 52 112 70 L96 66 C88 74 74 78 62 74 C56 66 52 58 46 53 Z" fill="#0b0c11"/><circle cx="56" cy="42" r="3.6" fill="#cfd3de"/>`;
  const smallArt = SA === 'sil' ? crowSil : SA === 'full' ? `<rect width="128" height="128" fill="#e4e7f0" opacity=".6" mask="url(#mf)"/>` : SA === 'zoom' ? `<rect width="128" height="128" fill="#e4e7f0" opacity=".62" mask="url(#mz)"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128">
  <defs>${defs.join('')}
    <radialGradient id="bg" cx="62%" cy="30%" r="80%"><stop offset="0" stop-color="#22232e"/><stop offset="1" stop-color="#0b0c11"/></radialGradient>
    <mask id="mf" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128"><image href="${art}" x="-14" y="-16" width="152" height="152" style="filter:grayscale(1)"/></mask>
    <mask id="mz" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128"><image href="${art}" x="-62" y="-14" width="200" height="200" style="filter:grayscale(1) contrast(1.4)"/></mask>
    <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128"><image href="${art}" x="${small?0:2}" y="${small?0:-2}" width="124" height="124" style="filter:grayscale(1)"/></mask>
    <filter id="sg" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="${small?1.5:3}"/></filter>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${small?0:2.2}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <clipPath id="c"><rect x="${small?0:4}" y="${small?0:4}" width="${small?128:120}" height="${small?128:120}" rx="${small?26:26}"/></clipPath>
  </defs>
  <g clip-path="url(#c)">
    <rect width="128" height="128" fill="url(#bg)"/>
    ${moonSmall}
    ${small ? smallArt : `<rect width="128" height="128" fill="#e4e7f0" opacity="${artOp}" mask="url(#m)"/>`}
    <path d="${v === 'ult' ? ddStar : dd}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="${sw+6}" stroke-linejoin="round" stroke-linecap="round"/>
    <g filter="url(#glow)">${graph}</g>
  </g></svg>`;
}
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const out = process.argv[2] || 'out';
  fs.mkdirSync(out, { recursive: true });
  for (const v of (process.argv[3] || 'grad,seg,ult').split(',')) {
    for (const [size, small] of [[512,false],[128,false],[48,false],[32,true],[16,true]]) {
      await p.setViewportSize({ width: size, height: size });
      await p.setContent(`<html><body style="margin:0;background:transparent">${svg({ v, size, small })}</body></html>`);
      await p.waitForTimeout(50);
      await p.screenshot({ path: `${out}/${v}${process.env.SA ? '-' + process.env.SA : ''}-${size}.png`, omitBackground: true });
    }
  }
  await b.close();
})();
