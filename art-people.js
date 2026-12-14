// Character art: the Professor, his study and every dialogue portrait, painted pixel by pixel in code.
// Loads after art.js (uses its makeCanvas and PLAYER_LOOK) and data.js (MAPS). Only the names in this destructuring are global.
const { professorSprite, drawIntroBack, portrait } = (() => {

const cache = {};
const cached = (key, make) => cache[key] ||= make();

// ---------- painter: every pixel holds a ramp and a tone, so shadows can fall across finished work ----------
let W, H, ink, tone, last;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const mul = (a, b) => a.map((v, i) => Math.min(255, Math.round(v * b[i])));
// tones: 0 outer outline, 1 inner line, 2 shade, 3 base, 4 light, 5 shine. Shade drifts to violet, light to warm yellow
const ramp = h => cached('ramp' + h, () => {
  const c = rgb(h);
  return [mix(c, [26, 12, 34], .84), mix(c, [42, 20, 54], .62), mix(mul(c, [.74, .66, .76]), [60, 40, 100], .08), c, mix(c, [255, 246, 208], .28), mix(c, [255, 252, 232], .62)];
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

const mask = test => { const m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) if (test(i % W, i / W | 0)) m[i] = 1; return m; };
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
}))(trail(d));
const oval = (cx, cy, rx, ry = rx) => mask((x, y) => ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1);
const rect = (x, y, w, h) => mask((a, b) => a >= x && b >= y && a < x + w && b < y + h);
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
const seam = (t, ...ds) => ds.forEach(d => stroke(d, i => { if (last[i]) tone[i] = t; })); // stroke inside the last shape
const line = (color, d, t = 3) => stroke(d, (i, x, y) => put(x, y, color, t));

// ---------- faces ----------
let S, HAIR, IRIS, talk, shut; // skin ramp, hair ramp, iris colour and the expression being painted
const LASH = '#2c1828';
const legend = c => ({
  k: flat(LASH), w: flat('#fffaf2'), v: flat('#c4c4dc'), h: flat('#ffffff'), p: flat('#241420'), i: [IRIS, 2], j: [IRIS, 4], I: [IRIS, 1],
  b: [HAIR, 1], B: [HAIR, 2], H: [HAIR, 3], d: flat('#58182c'), t: flat('#fff6e8'), T: flat('#d8c8d0'), g: flat('#d86c70'), r: flat('#c8584c'), R: flat('#8c3038'),
  q: flat('#e88078'), c: flat('#f49c84'), K: flat('#7c4038'),
})[c];
// rows of letters centred on the face: digits are skin tones
function stamp(rows, y, dx = 0, cx = 24) {
  rows.forEach((row, j) => [...row].forEach((c, i) => {
    const x = cx - row.length / 2 + i + dx;
    if (c >= '0' && c <= '5') put(x, y + j, S, +c);
    else if (c !== '.') { const l = legend(c); Array.isArray(l[1]) ? put(x, y + j, l) : put(x, y + j, l[0], l[1]); }
  }));
}
function eyes(y, rows, dx = 0, cx = 24) {
  if (shut) {
    const n = rows.length, filled = i => rows.some(r => 'kwvhpijI'.includes(r[i]) && r[i]);
    rows = rows.map((r, j) => [...r].map((c, i) => !filled(i) ? c : j === n - 2 ? 'k' : 'kwvhpijI'.includes(c) ? (j === 0 ? '2' : '3') : c).join(''));
  }
  stamp(rows, y, dx, cx);
}
const mouth = (y, rest, open, dx = 0, cx = 24) => stamp(talk ? open : rest, y, dx, cx);
const ears = (y, hw, ry = 3, cx = 24) => [-1, 1].forEach(s => { fill(S, oval(cx + s * hw, y, 2, ry), { hi: [1, 1], lo: null }); put(s < 0 ? cx - hw : cx + hw - 1, y | 0, S, 2); });
function neck(hw, chin, cx = 24) {
  fill(S, rect(cx - hw, chin - 5, hw * 2, 20), { hi: null });
  to(2, rect(0, 0, W, chin + 2));
}
// shoulders: half width, collar height, half width of the neck opening
const torso = (color, hw, y = 38, open = 6, slope = 3) => fill(color, sym(`M24 ${y} L${24 - open} ${y} Q${25 - hw} ${y + slope} ${24 - hw} 50 L24 50 Z`), { lo: [5, 0], hi: [2, 3] });

const PEOPLE = {
  player(k) {
    S = skin('#fcd0a4'); HAIR = ramp(k.hair); IRIS = ramp('#a85c28');
    fill(k.hair, 'M12 17 L8 21 L11 22 L8 27 L12 26 L11 31 L17 30 L31 30 L37 31 L36 26 L40 27 L37 22 L40 21 L36 17 Z');
    neck(4, 34);
    torso('#f0f0ec', 10, 38);
    torso(k.shirt, 17, 37, 5);
    fill('#f0f0ec', 'M18 37 L24 45 L30 37 Z', { hi: null }); fill(S, 'M20 35 L24 40 L28 35 Z', { hi: null, lo: null }); to(2, rect(0, 0, 48, 37));
    fill(k.shirt, 'M19 34 L13 38 L18 43 L22 48 L24 45 L19 39 Z', { lo: null }); fill(k.shirt, 'M29 34 L35 38 L30 43 L26 48 L24 45 L29 39 Z', { hi: null });
    ears(23, 11.5);
    const f = fill(S, profile(24, [8, 9], [20, 10.8], [26, 10], [30, 7], [34, 2.4]));
    stamp(['bbb........bbb.', '...bb....bb...b'.slice(0, 15) + '.'], 17);
    eyes(19, ['.kkkk......kkkk.', 'kkiikk....kkiikk', 'kwhiik....kwhiik', '.whpiw....whpiw.'.slice(0, 16), '.wjjiw....wjjiw.'.slice(0, 16), '..kkk......kkk..']);
    stamp(['42', '21'], 26); stamp(['cc............cc'], 26);
    mouth(29, ['.R....R.', '..RRRR..', '...22...'], ['.RRRRRR.', '.RttttR.', '..RggR..', '...RR...']);
    const fr = fill(k.hair, 'M13 12 L12 24 L15 20 L16 24 L19 17 L21 20 L24 16 L27 20 L29 17 L32 23 L33 20 L36 24 L35 12 Z', { lo: null });
    drop(fr, f, 1, 1);
    fill(k.hat, 'M11 17 C9 -1 39 -1 37 17 Q24 12 11 17 Z', { lo: [5, 2], hi: [3, 3] }); seam(1, 'M24 3.5 L24 4'); seam(2, 'M18 4 Q15 8 15 14', 'M30 4 Q33 8 33 14');
    fill('#f8f0e0', oval(24, 9, 3.6), { lo: null, hi: null }); line('#2c9c94', 'M23.5 7 L23.5 11', 2); line('#2c9c94', 'M22 8.5 L24 7 L26 8.5', 2);
    fill(k.hat, 'M7 19 Q10 12 24 12 Q38 12 41 19 Q33 15 24 15 Q15 15 7 19 Z', { lo: null, hi: null }); to(2, rect(0, 15, 48, 8));
  },
};

const looks = () => cached('looks', () => ({ player: PLAYER_LOOK, ...Object.fromEntries(Object.values(MAPS).flatMap(m => m.npcs.map(n => [n.id, n.look]))) }));
const portrait = (id, talking = false, blink = false) => !Object.hasOwn(PEOPLE, id) || !looks()[id] ? null
  : cached(`face ${id} ${!!talking} ${!!blink}`, () => paint(48, 48, () => { talk = talking; shut = blink; PEOPLE[id](looks()[id]); }));

const professorSprite = (talking = false, blink = false) => cached(`professor ${!!talking} ${!!blink}`, () => paint(72, 104, () => {}));
const drawIntroBack = ctx => ctx.drawImage(cached('study', () => paint(240, 160, () => fill('#302838', rect(0, 0, 240, 160)))), 0, 0);

return { professorSprite, drawIntroBack, portrait };
})();
