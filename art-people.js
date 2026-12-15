// The Professor's study, painted pixel by pixel in code. (People are SpriteCook sprites in art-sprites.js.)
// Loads after art.js (uses its makeCanvas and PLAYER_LOOK) and data.js (MAPS). Only the names in this destructuring are global.
const { drawIntroBack } = (() => {

const cache = {};
const cached = (key, make) => cache[key] ||= make();

// ---------- painter: every pixel holds a ramp and a tone, so shadows can fall across finished work ----------
let W, H, ink, tone, last;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const mul = (a, b) => a.map((v, i) => Math.min(255, Math.round(v * b[i])));
// tones: 0 outer outline, 1 inner line, 2 shade, 3 base, 4 light, 5 shine. Shade drifts to violet, light to warm yellow
const ramp = h => cached('ramp' + h, () => {
  const c = rgb(h), glare = c[2] > c[0] ? [214, 230, 255] : [255, 248, 216], lum = (c[0] + c[1] + c[2]) / 765; // dark hair must not shine grey
  return [mix(c, [26, 12, 34], .84), mix(c, [42, 20, 54], .62), mix(mul(c, [.74, .66, .76]), [60, 40, 100], .08), c, mix(mul(c, [1.25, 1.2, 1.15]), glare, .13), mix(mul(c, [1.5, 1.4, 1.3]), glare, .12 + .4 * lum)];
});
const skin = h => cached('skin' + h, () => {
  const c = rgb(h);
  return [mix(c, [44, 12, 32], .84), mix(c, [104, 30, 44], .56), mul(c, [.89, .74, .7]), c, mix(c, [255, 244, 214], .45), mix(c, [255, 252, 238], .8)];
});
const flat = h => cached('flat' + h, () => Array(6).fill(rgb(h)));
const inkOf = c => Array.isArray(c) ? c : ramp(c);

function paint(w, h, art) {
  W = w; H = h; ink = Array(w * h).fill(null); tone = new Uint8Array(w * h); last = null;
  art();
  const canvas = makeCanvas(w, h), ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h);
  const open = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !ink[y * w + x];
  ink.forEach((r, i) => {
    if (!r) return;
    const x = i % w, y = i / w | 0, rim = open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1);
    img.data.set([...r[rim ? 0 : tone[i]], 255], i * 4);
  });
  ctx.putImageData(img, 0, 0);
  return canvas;
}

const mask = (test, x0 = 0, y0 = 0, x1 = W, y1 = H) => {
  const m = new Uint8Array(W * H);
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, x1); x++) if (test(x, y)) m[y * W + x] = 1;
  return m;
};
// path text uses absolute M L Q C Z; returns a list of point lists
const trail = d => cached('path' + d, () => {
  const out = [], tok = d.match(/[MLQCZ]|-?[\d.]+/g);
  let cmd, p, i = 0;
  const num = () => +tok[i++];
  while (i < tok.length) {
    if (/[A-Z]/.test(tok[i])) cmd = tok[i++];
    if (cmd === 'Z') { p.push([...p[0]]); continue; }
    if (cmd === 'M') { out.push(p = [[num(), num()]]); cmd = 'L'; continue; }
    if (cmd === 'L') { p.push([num(), num()]); continue; }
    const a = p[p.length - 1], q = [a, ...Array.from({ length: cmd === 'Q' ? 2 : 3 }, () => [num(), num()])];
    for (let k = 1; k <= 14; k++) {
      let r = q;
      while (r.length > 1) r = r.slice(1).map((b, j) => b.map((v, n) => r[j][n] + (v - r[j][n]) * k / 14));
      p.push(r[0]);
    }
  }
  return out;
});
const area = d => typeof d !== 'string' ? d : (lines => mask((x, y) => {
  let inside = false;
  for (const p of lines) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[i], [bx, by] = p[j], Y = y + .5;
    if (ay > Y !== by > Y && x + .5 < (bx - ax) * (Y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}, ...[Math.min, Math.max].flatMap(f => [0, 1].map(n => f(...lines.flat().map(p => p[n]))))))(trail(d));
const oval = (cx, cy, rx, ry = rx) => mask((x, y) => ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1, cx - rx, cy - ry, cx + rx, cy + ry);
const rect = (x, y, w, h) => mask((a, b) => a >= x && b >= y && a < x + w && b < y + h, x, y, x + w, y + h);
const join = (...m) => { m = m.map(area); return mask((x, y) => m.some(k => k[y * W + x])); };
const flipped = (d, cx = 24) => { const m = area(d); return mask((x, y) => { const a = 2 * cx - 1 - x; return a >= 0 && a < W && m[y * W + a]; }); };
const sym = (d, cx = 24) => join(d, flipped(d, cx));
// symmetrical outline from [y, half width] pairs, smoothed
const profile = (cx, ...p) => mask((x, y) => {
  const Y = y + .5, n = p.length - 1;
  if (Y < p[0][0] || Y > p[n][0]) return false;
  const i = Math.max(0, p.findIndex(q => q[0] >= Y) - 1), a = p[Math.max(0, i - 1)][1], b = p[i], c = p[i + 1], d = p[Math.min(n, i + 2)][1], t = (Y - b[0]) / (c[0] - b[0]);
  const hw = .5 * (2 * b[1] + (c[1] - a) * t + (2 * a - 5 * b[1] + 4 * c[1] - d) * t * t + (3 * b[1] - a - 3 * c[1] + d) * t ** 3);
  return Math.abs(x + .5 - cx) < hw;
});

// fill a shape: lo and hi are the offsets that leave a shaded rim at the lower right and a lit rim at the upper left
function fill(color, d, { lo = [3, 1], hi = [2, 2], edge = true } = {}) {
  const m = last = area(d), r = inkOf(color), on = (x, y) => x < 0 || y < 0 || x >= W || y >= H || m[y * W + x];
  m.forEach((v, i) => {
    if (!v) return;
    const x = i % W, y = i / W | 0;
    ink[i] = r;
    tone[i] = edge && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1)) ? 1 : lo && !on(x + lo[0], y + lo[1]) ? 2 : hi && !on(x - hi[0], y - hi[1]) ? 4 : 3;
  });
  return m;
}
const each = (d, fn) => area(d).forEach((v, i) => { if (v) fn(i); });
const to = (t, ...ds) => ds.forEach(d => each(d, i => { if (last[i] && tone[i] !== 1) tone[i] = t; })); // re-tone part of the last shape
const dye = (color, ...ds) => ds.forEach(d => each(d, i => { if (last[i]) ink[i] = inkOf(color); })); // recolour part of the last shape
const shade = (d, on) => each(d, i => { if (ink[i] && (!on || on[i]) && tone[i] > 2) tone[i] = 2; });
const drop = (m, on, dx, dy) => shade(mask((x, y) => x >= dx && y >= dy && m[(y - dy) * W + x - dx] && !m[y * W + x]), on); // m casts a shadow on `on`
const put = (x, y, color, t = 3) => { if (x >= 0 && y >= 0 && x < W && y < H) { ink[y * W + x] = inkOf(color); tone[y * W + x] = t; } };
// one pixel wide stroke without doubled corners
function stroke(d, fn) {
  for (const p of trail(d)) {
    const dots = [];
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1], n = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2) || 1;
      for (let k = 0; k <= n; k++) {
        const x = Math.floor(ax + (bx - ax) * k / n), y = Math.floor(ay + (by - ay) * k / n), z = dots[dots.length - 1], q = dots[dots.length - 2];
        if (z && z[0] === x && z[1] === y) continue;
        if (q && Math.abs(q[0] - x) === 1 && Math.abs(q[1] - y) === 1) dots.pop();
        dots.push([x, y]);
      }
    }
    dots.forEach(([x, y]) => { if (x >= 0 && y >= 0 && x < W && y < H) fn(y * W + x, x, y); });
  }
}
const seam = (t, ...ds) => ds.forEach(d => stroke(d, i => { if (last[i] && (t === 1 || tone[i] !== 1)) tone[i] = t; })); // stroke inside the last shape
const line = (color, d, t = 3) => stroke(d, (i, x, y) => put(x, y, color, t));

// his study: painted in plain daylight tones, then every pixel is relit from the desk lamp with ordered dithering
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const study = () => {
  let seed = 7, keep = 0;
  const rnd = n => (seed = seed * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff * n | 0;
  const block = (color, x, y, w, h, o) => fill(color, rect(x, y, w, h), o), bar = (color, x, y, w, h, t = 3) => { for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) put(a, b, color, t); };
  // panelled wall
  bar('#5c5470', 0, 0, 240, 112);
  for (let x = 4; x < 240; x += 9) { bar('#5c5470', x, 0, 1, 104, 2); if (x % 2) for (let y = 4; y < 78; y += 12) { put(x + 4, y + 3, '#5c5470', 4); put(x + 3, y + 4, '#5c5470', 4); put(x + 5, y + 4, '#5c5470', 4); put(x + 4, y + 5, '#5c5470', 2); } }
  bar('#70503c', 0, 82, 240, 3, 4); bar('#70503c', 0, 85, 240, 27); for (let x = 2; x < 240; x += 22) { block('#70503c', x, 88, 18, 15, { lo: [2, 2], hi: [1, 1] }); }
  // bookcases
  const SPINES = ['#a04848', '#487890', '#508058', '#b08840', '#785890', '#88604c', '#4c5c98', '#b8a888', '#98485c', '#3c7878'];
  const shelf = (x0, w) => {
    bar('#7c5438', x0, 0, w, 106); bar('#3c2838', x0 + 3, 3, w - 6, 100, 2);
    for (let y = 22; y < 106; y += 21) {
      for (let x = x0 + 4; x < x0 + w - 5;) {
        const kind = rnd(12), bw = 3 + rnd(4), bh = 12 + rnd(6), c = SPINES[rnd(SPINES.length)];
        if (x + bw > x0 + w - 4) break;
        if (kind === 0 && x + 10 < x0 + w - 4) { // a stack lying flat
          for (let j = 0; j < 3; j++) { bar(SPINES[rnd(10)], x + j % 2, y - 3 - j * 3, 9, 3); bar(SPINES[rnd(10)], x + j % 2, y - 1 - j * 3, 9, 1, 2); }
          x += 11; continue;
        }
        if (kind === 1 && x + 9 < x0 + w - 4) { // a keepsake: globe, specimen jar or carved rune stone
          if (keep++ % 3 === 0) { fill('#4888a8', oval(x + 4.5, y - 7, 4.4), { lo: [2, 1], hi: [1, 1] }); dye('#70a868', oval(x + 3, y - 8, 2, 1.6), oval(x + 6, y - 5, 1.6)); bar('#b08840', x + 4, y - 2, 1, 1); bar('#b08840', x + 2, y - 1, 5, 1); x += 11; continue; }
          if (keep % 3 === 2) { fill('#80c0a0', rect(x + 1, y - 10, 7, 10), { lo: [2, 0], hi: [1, 1] }); bar('#a07850', x + 1, y - 12, 7, 2); bar('#e8a040', x + 3, y - 6, 3, 3); put(x + 4, y - 7, '#e8a040', 4); x += 10; continue; }
          fill('#98a0a8', oval(x + 4.5, y - 5.5, 4.6, 6), { lo: [2, 1], hi: [1, 1] }); line('#58e0d0', `M${x + 4} ${y - 9} L${x + 4} ${y - 3}`, 4); line('#58e0d0', `M${x + 2} ${y - 6} L${x + 4} ${y - 8} L${x + 6} ${y - 6}`, 4);
          x += 11; continue;
        }
        if (kind === 2) { x += 3; continue; }
        bar(c, x, y - bh, bw, bh); bar(c, x, y - bh, 1, bh, 4); bar(c, x + bw - 1, y - bh, 1, bh, 1); bar(c, x, y - bh, bw, 1, 5);
        if (kind > 5) { bar('#e8c060', x + 1, y - bh + 3, bw - 2, 1); bar('#e8c060', x + 1, y - 4, bw - 2, 1); }
        if (kind > 9) bar('#f0e4c8', x + 1, y - bh + 5, bw - 2, 3);
        x += bw;
      }
      bar('#7c5438', x0 + 2, y, w - 4, 2, 4); bar('#7c5438', x0 + 2, y + 2, w - 4, 1, 1);
    }
    bar('#7c5438', x0, 0, 2, 106, 4); bar('#7c5438', x0 + 2, 3, 1, 103, 1); bar('#7c5438', x0 + w - 3, 3, 1, 103, 4); bar('#7c5438', x0 + w - 1, 0, 1, 106, 1);
  };
  shelf(0, 52); shelf(194, 46);
  // chalkboard
  fill('#8c6040', rect(57, 8, 132, 66), { lo: [2, 2], hi: [1, 1] }); fill('#3c6458', rect(60, 11, 126, 60), { lo: null, hi: null });
  for (let i = 0; i < 260; i++) put(62 + rnd(122), 13 + rnd(56), '#3c6458', 4); // smeared chalk
  const chalk = (d, c = '#c8dcd0') => line(c, d, 4);
  chalk('M70 20 L70 38 M63 27 L70 20 L77 27 M63 31 L70 38 L77 31'); chalk('M64 46 L76 46 M70 46 L70 56 M65 56 L70 51 L75 56'); chalk('M64 63 L80 63 M64 66 L74 66');
  chalk('M78 29 L86 22', '#f0c070'); chalk('M78 50 L88 54', '#f0c070');
  chalk('M167 20 Q158 22 160 31 Q163 38 170 36 Q178 33 176 25 Q173 19 167 20'); chalk('M168 22 L168 34 M163 28 L173 28 M164 24 L172 32'); chalk('M160 44 L166 40 L172 47 L179 41', '#f0c070'); chalk('M158 54 L180 54 M158 58 L174 58 M158 62 L178 62');
  [[166, 40], [172, 47], [179, 41], [160, 44]].forEach(([x, y]) => bar('#f0c070', x - 1, y - 1, 2, 2, 4));
  fill('#f0e4c8', 'M148 56 L157 55 L158 68 L149 69 Z', { lo: null, hi: null }); line('#a07858', 'M150 60 L155 59.5'); line('#a07858', 'M150 63 L155 62.5'); put(153, 56, '#e05848');
  bar('#8c6040', 57, 74, 132, 2, 2); bar('#f4f4f0', 84, 73, 5, 1, 4); bar('#f0c070', 91, 73, 4, 1, 4); bar('#8890a0', 166, 72, 9, 2);
  // desk with the quiet area for the text box
  bar('#885c40', 0, 104, 240, 5, 4); bar('#885c40', 0, 104, 240, 1, 5); bar('#885c40', 0, 109, 240, 3, 2); bar('#54384a', 0, 112, 240, 48, 2); bar('#54384a', 0, 112, 240, 1, 1);
  // lamp
  const glowing = [];
  fill('#b88838', rect(211, 88, 3, 14), { lo: [1, 0], hi: [1, 0] }); fill('#b88838', 'M203 106 Q204 101 212.5 101 Q221 101 222 106 Z', { lo: [4, 0], hi: [1, 1] });
  glowing.push(fill('#e8b050', 'M205 73 L220 73 L227 89 L198 89 Z', { lo: null, hi: null })); seam(4, 'M209 74 L206 88', 'M216 74 L219 88'); to(5, 'M208 80 L217 80 L220 88 L205 88 Z'); glowing.push(fill(flat('#fff4c8'), rect(200, 89, 25, 1), { edge: false }));
  // open book, mug and loose papers on the left
  fill('#a04848', 'M12 99 L46 99 L48 106 L10 106 Z', { lo: null, hi: null }); fill('#f0e4c8', 'M14 97 Q22 94 29 98 Q36 94 44 97 L46 104 Q36 101 29 104 Q22 101 12 104 Z', { lo: null, hi: [2, 1] }); seam(2, 'M29 98 L29 104', 'M17 99 L26 100', 'M17 101 L26 102', 'M32 100 L41 99', 'M32 102 L42 101');
  fill('#487890', rect(54, 96, 8, 10), { lo: [2, 0], hi: [1, 1] }); line('#487890', 'M62 98 L64 99 L64 102 L62 103', 2);
  // relight
  const glow = new Uint8Array(W * H); glowing.forEach(m => m.forEach((v, i) => { glow[i] |= v; }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (glow[i]) continue;
    const lamp = Math.hypot((x - 212) * .8, y - 88), back = Math.hypot((x - 120) * .62, (y - 44) * .9);
    let l = y >= 112 ? 0 : Math.max(1.1 - lamp / 40, -.15 - back / 48, -2.1);
    if (y > 103 && y < 112) l = Math.max(l, -.7);
    tone[i] = Math.max(0, Math.min(5, tone[i] + Math.floor(l + (BAYER[y % 4 * 4 + x % 4] + .5) / 16)));
  }
};
const drawIntroBack = ctx => ctx.drawImage(cached('study', () => paint(240, 160, study)), 0, 0);

return { drawIntroBack };
})();
