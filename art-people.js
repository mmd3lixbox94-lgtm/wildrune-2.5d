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

// ---------- faces ----------
let S, HAIR, IRIS, talk, shut; // skin ramp, hair ramp, iris colour and the expression being painted
const LASH = '#2c1828';
const legend = c => ({
  k: flat(LASH), w: flat('#fffaf2'), v: flat('#c4c4dc'), h: flat('#ffffff'), p: flat('#241420'), i: [IRIS, 2], j: [IRIS, 4], I: [IRIS, 1],
  b: [HAIR, 1], B: [HAIR, 2], H: [HAIR, 3], d: flat('#58182c'), t: flat('#fff6e8'), T: flat('#d8c8d0'), g: flat('#d86c70'), r: flat('#c8584c'), R: flat('#8c3038'),
  q: flat('#e88078'), c: flat('#f4a488'), O: flat('#f8c030'), x: flat('#40344c'), X: flat('#f4fcff'), z: flat('#94603c'), K: flat('#7c4038'),
})[c];
// rows of letters centred on the face: digits are skin tones
function stamp(rows, y, dx = 0, cx = 24) {
  rows.forEach((row, j) => [...row].forEach((c, i) => {
    const x = Math.floor(cx - row.length / 2) + i + dx;
    if (c >= '0' && c <= '5') put(x, y + j, S, +c);
    else if (c !== '.') { const l = legend(c); Array.isArray(l[1]) ? put(x, y + j, l) : put(x, y + j, l[0], l[1]); }
  }));
}
function eyes(y, rows, dx = 0, cx = 24) {
  if (shut) { // closed lids: one curved lash line per eye
    const n = rows.length, at = i => rows.some(r => r[i] && 'kwvhpijI'.includes(r[i]));
    rows = rows.map((r, j) => [...r].map((c, i) => !at(i) ? c : j === n - (at(i - 1) && at(i + 1) ? 2 : 3) ? 'k' : 'kwvhpijI'.includes(c) ? (j ? '3' : '2') : c).join(''));
  }
  stamp(rows, y, dx, cx);
}
const stubble = (y, full, on) => each(on, i => { const x = i % W, b = i / W | 0; if (b >= y && (x + b) % 2 && tone[i] > 2 && (b > full || Math.abs(x - 23.5) > 5.5)) tone[i] = 2; });
const mouth = (y, rest, open, dx = 0, cx = 24) => stamp(talk ? open : rest, y, dx, cx);
const ears = (y, hw, ry = 3, cx = 24) => [-1, 1].forEach(s => { fill(S, oval(cx + s * hw, y, 2, ry), { hi: [1, 1], lo: null }); put(s < 0 ? cx - hw : cx + hw - 1, y | 0, S, 2); });
function neck(hw, chin, cx = 24) {
  fill(S, rect(cx - hw, chin - 5, hw * 2, 20), { hi: null });
  to(2, rect(0, 0, W, chin + 2));
}
// shoulders: half width, collar height, half width of the neck opening
const torso = (color, hw, y = 38, open = 6, slope = 3) => fill(color, sym(`M24 ${y} L${24 - open} ${y} Q${25 - hw} ${y + slope} ${24 - hw} 50 L24 50 Z`), { lo: [5, 0], hi: [2, 3] });

// Each entry paints one person back to front. k is the look from data.js, so portraits and map sprites share colours.
const PEOPLE = {
  player(k) {
    S = skin('#fcd0a4'); HAIR = ramp(k.hair); IRIS = ramp('#b0642c');
    fill(k.hair, 'M12 16 L8 20 L11 21 L7 27 L12 26 L10 32 L17 30 L31 30 L38 32 L36 26 L41 27 L37 21 L40 20 L36 16 Z');
    neck(4, 34); torso(k.shirt, 17, 37, 5);
    fill('#f0f0ec', 'M18 37 L24 46 L30 37 Z', { hi: null }); fill(S, 'M20 35 L24 41 L28 35 Z', { hi: null, lo: null }); to(2, rect(0, 0, 48, 38));
    fill(k.shirt, 'M19 33 L12 38 L17 43 L22 49 L24 46 L19 39 Z', { lo: null }); fill(k.shirt, 'M29 33 L36 38 L31 43 L26 49 L24 46 L29 39 Z', { hi: null });
    ears(24, 11.5);
    const f = fill(S, profile(24, [8, 9], [20, 10.8], [26, 10], [30, 7], [34, 2.4]));
    stamp(['bb..........bb', '.bbb......bbb.'], 17);
    eyes(19, ['.kkkk......kkkk.', 'kkIIkk....kkIIkk', 'wIhpIw....wIhpIw', 'wIppiw....wIppiw', '.ijji......ijji.', '..kk........kk..']);
    stamp(['42', '.1'], 27); stamp(['cc............cc'], 27);
    mouth(30, ['R......R', '.RRRRRR.', '...22...'], ['.RRRRRR.', '.RttttR.', '..RggR..', '...RR...']);
    const fr = fill(k.hair, 'M13 12 L12 25 L15 21 L16 24 L18 18 L21 21 L24 17 L26 21 L29 18 L32 23 L33 20 L36 25 L35 12 Z', { lo: null });
    to(5, 'M16 17 L18 17 L17 20 Z', 'M22 17 L24 17 L22 19 Z'); drop(fr, f, 1, 1);
    fill(k.hat, 'M11 16 C9 -2 39 -2 37 16 Q24 11 11 16 Z', { lo: [5, 2], hi: [3, 3] }); seam(2, 'M19 2 Q14 7 14 14', 'M29 2 Q34 7 34 14'); to(5, oval(17, 6, 1.4, 2));
    fill('#f8f0e0', oval(24, 7.5, 3.6), { lo: null, hi: null }); line('#2c9c94', 'M23.5 5 L23.5 10', 2); line('#2c9c94', 'M21.5 7 L23.5 5 L25.5 7', 2);
    fill('#d88828', 'M9 17 Q13 11 24 11 Q35 11 39 17 Q40 20 36 19 Q30 16 24 16 Q18 16 12 19 Q8 20 9 17 Z', { lo: [3, 0], hi: [1, 2] });
  },
  prof(k) {
    S = skin('#f0bc94'); HAIR = ramp(k.hair); IRIS = ramp('#806048');
    neck(4.5, 36); torso(k.shirt, 20, 39, 6, 2);
    fill('#f0f0f8', 'M18 37 L24 50 L30 37 Z', { hi: null }); fill('#a87838', 'M22 43 L26 43 L27 50 L21 50 Z', { lo: [2, 0], hi: [1, 1] });
    fill('#f0f0f8', 'M18 35 L16 39 L21 45 L24 42 Z', { lo: null }); fill('#f0f0f8', 'M30 35 L32 39 L27 45 L24 42 Z', { hi: null });
    fill(k.shirt, 'M16 36 L11 40 L13 44 L17 44 L22 51 L22 50 L18 42 Z', { lo: null }); fill(k.shirt, 'M32 36 L37 40 L35 44 L31 44 L26 51 L26 50 L30 42 Z', { hi: null });
    ears(23, 10.8, 3);
    const f = fill(S, profile(24, [7, 8.6], [18, 10], [25, 9.8], [31, 8], [36, 4], [37, 3]));
    dye(HAIR, sym('M24 28.5 L20 28.5 L17 30 L14.6 25 L13 22 L12 38 L24 38 Z')); seam(1, 'M16 29 L18 34', 'M31 29 L30 34'); to(4, 'M15 27 L16 27 L18 33 L17 33 Z');
    stamp(['bbbb......bbbb', '...b......b...'], 17);
    eyes(20, ['..kkkkk....kkkkk..', '..wIhpw....wIhpw..', '..vIppv....vIppv..', '..22222....22222..']);
    stamp(['.xxxxxxx..xxxxxxx.', 'xx.....xxxx.....xx', '.x....Xx..x....Xx.', '.x.....x..x.....x.', '.xX....x..xX....x.', '.xxxxxxx..xxxxxxx.'], 19);
    stamp(['.4..', '.432', '.431', '.11.'], 23);
    mouth(31, ['11111KK.', '1KKKK111', '.13331..'], ['.KKKKKK.', '.KttttK.', '..KKKK..']);
    const fr = fill(k.hair, 'M13 25 L11 16 Q11 6 20 3 Q36 -1 37 14 L35 25 L34 19 L32 13 Q24 14 18 8 Q16 12 15 18 Z', { lo: [4, 1] });
    seam(2, 'M18 7 Q24 12 33 12', 'M21 6 Q27 10 35 11', 'M25 4 Q32 6 36 12'); to(5, 'M22 4 Q28 3 31 5 L29 6 Q25 5 22 6 Z'); to(4, 'M13 12 L15 9 L15 13 L13 18 Z'); drop(fr, f, 1, 1);
  },
  kid(k) {
    S = skin('#fcd4ac'); HAIR = ramp(k.hair); IRIS = ramp('#488048');
    fill(k.hair, 'M11 14 L8 20 L11 21 L9 27 L14 29 L34 29 L39 27 L37 21 L40 20 L37 14 Z');
    neck(3.5, 37); torso(k.shirt, 13, 40, 5);
    dye('#f8f4e8', rect(0, 43, 48, 2), rect(0, 47, 48, 1)); fill(k.shirt, 'M18 39 Q24 45 30 39 L31 41 Q24 48 17 41 Z', { lo: null, hi: null });
    ears(27, 12.5);
    const f = fill(S, profile(24, [8, 9], [20, 11.6], [27, 12], [32, 9], [37, 3]));
    stamp(['..bb........bb..', 'bb............bb'], 18);
    eyes(20, ['..kkkk....kkkk..', '.kkIIkk..kkIIkk.', '.wIhhIw..wIhhIw.', '.wIhpIw..wIhpIw.', '.wIppiw..wIppiw.', '.vijjiv..vijjiv.', '...kk......kk...']);
    stamp(['.1'], 29); stamp(['2.2..........2.2', '.2............2.'], 28);
    mouth(31, ['kRRRRRRRRk', '.RttkkttR.', '..RggggR..', '...RRRR...'], ['.RRRRRRRR.', '.RttkkttR.', '.RddddddR.', '..RggggR..', '...RRRR...']);
    stamp(['wwqqww', 'vvqqvv'], 26); 
    const fr = fill(k.hair, 'M11 24 L8 19 L11 18 L8 12 L12 12 L12 6 L17 7 L19 1 L24 5 L30 1 L30 6 L37 6 L35 10 L40 14 L37 17 L39 22 L36 24 L34 18 L32 21 L29 15 L26 20 L23 15 L20 20 L17 16 L14 21 Z');
    seam(2, 'M20 4 Q18 9 20 15', 'M26 6 Q25 10 26 15', 'M31 6 Q32 11 33 16', 'M14 9 Q13 13 14 18'); to(5, 'M15 11 L18 7 L18 11 L16 13 Z', 'M22 7 L24 8 L22 12 Z'); drop(fr, f, 1, 1);
  },
  gran(k) {
    S = skin('#f4c8a8'); HAIR = ramp('#a8a0b8'); IRIS = ramp('#606078');
    fill(k.hair, oval(24, 6, 6.5, 5.5)); seam(2, 'M19 7 Q24 3 29 7', 'M20 10 Q24 6 28 9');
    fill(k.hair, 'M12 24 Q7 8 24 8 Q41 8 36 24 Q37 34 33 37 L15 37 Q11 34 12 24 Z');
    neck(4, 34); torso('#685078', 16, 38, 6);
    fill('#f0e8f0', 'M19 36 L24 43 L29 36 L31 40 L25 46 L23 46 L17 40 Z', { hi: null });
    fill(k.shirt, 'M16 37 Q8 39 5 50 L22 50 L23 46 Z'); seam(2, 'M14 41 Q10 45 10 50', 'M18 42 Q15 46 16 50');
    fill(k.shirt, 'M32 37 Q40 39 43 50 L26 50 L25 46 Z'); seam(1, 'M34 41 Q38 45 38 50', 'M30 42 Q33 46 32 50');
    fill('#f0c048', oval(24, 45, 2.6)); put(23, 44, '#50b8b0', 5);
    ears(24, 10.5);
    const f = fill(S, profile(24, [10, 8], [19, 10], [26, 10.6], [31, 8], [35, 3.4]));
    stamp(['.BBB........BBB.'], 15);
    eyes(20, ['................', '...kk......kk...', '..kkkk....kkkk..', '.kk..kk..kk..kk.', '................']);
    stamp(['..zzzz....zzzz..', '.zX...z..zX...z.', 'zX.....zz......z', 'z......zz......z', 'z......zz......z', '.z....z..z....z.', '..zzzz....zzzz..'], 18);
    stamp(['4332', '.11.'], 26); stamp(['cc............cc', 'cc............cc'], 26); stamp(['2..........2', '.2........2.'], 28);
    mouth(30, ['1......1', '.KKKKKK.', '..2222..'], ['1KKKKKK1', '.KttttK.', '..KKKK..']);
    const fr = fill(k.hair, 'M12 26 Q8 8 24 8 Q40 8 36 26 L34 19 Q31 13 25 12 Q18 13 14 20 Z'); seam(2, 'M24 9 Q17 11 14 18', 'M27 9 Q32 12 34 18', 'M21 9 Q15 10 12 17'); drop(fr, f, 1, 1);
    [31, 35, 39, 43].forEach((y, i) => { fill(k.hair, oval(12 + i * .5, y, 3.4 - i * .25, 2.8), { lo: [2, 1], hi: [1, 1] }); seam(2, `M10 ${y - 1} L13 ${y + 1}`); }); fill('#e05878', rect(12, 45, 4, 2), { lo: null, hi: null });
  },
  gardener(k) {
    S = skin('#f0bc90'); HAIR = ramp(k.hair); IRIS = ramp('#587838');
    fill(k.hair, 'M11 15 Q8 27 13 33 L17 35 L31 35 L35 33 Q40 27 37 15 Z');
    neck(5, 34); torso(k.shirt, 19, 38, 6, 2);
    fill('#f0e8d0', 'M18 36 L24 42 L30 36 L32 41 L25 44 L23 44 L16 41 Z', { hi: null });
    fill(k.pants, 'M10 40 L14 39 L17 50 L12 50 Z'); fill(k.pants, 'M38 40 L34 39 L31 50 L36 50 Z');
    const f = fill(S, profile(24, [10, 10], [20, 11.2], [27, 12], [32, 9], [36, 3.6]));
    stamp(['...bb......bb...', '.bbb........bbb.'], 19);
    eyes(22, ['.kkkk......kkkk.', 'kkIIkk....kkIIkk', '.wIpjv....wIpjv.', '..kkk......kkk..']);
    stamp(['.43..', '24332', '.211.'], 25); stamp(['cccc..........cccc', '.cc............cc.'], 27);
    mouth(31, ['.KKKKK..', '2.222.2.'], ['..KKKK..', '.KddddK.', '..KggK..', '..2222..']);
    const fr = fill(k.hair, 'M12 14 L11 30 Q14 27 14 21 Q17 19 22 16 L28 17 Q33 18 34 21 Q34 27 37 30 L36 14 Z', { lo: null }); drop(fr, f, 1, 1);
    fill(k.hat, 'M13 15 Q12 2 24 2 Q36 2 35 15 Z', { lo: [5, 1] }); seam(2, 'M18 3 Q16 8 17 13', 'M24 2 L24 13', 'M30 3 Q32 8 31 13');
    fill('#c85848', 'M12 11 Q24 8 36 11 L36 15 Q24 12 12 15 Z', { lo: [6, 0], hi: null });
    fill(k.hat, 'M2 18 Q8 12 24 12 Q40 12 46 18 Q44 21 36 19 Q24 16 12 19 Q4 21 2 18 Z', { lo: [5, 0], hi: [2, 1] }); seam(2, 'M8 17 L12 15', 'M18 14 L20 13', 'M28 13 L31 15', 'M36 15 L40 17');
    drop(last, f, 0, 2); stamp(['.ww.ww.', 'wwwwwwv', '.wOOwv.', 'wwOOwwv', '.vwwvv.', '..v.v..'], 8, 9);
  },
  fisher(k) {
    S = skin('#e4a878'); HAIR = ramp(k.hair); IRIS = ramp('#486878');
    fill(k.hair, 'M13 14 L12 28 L16 30 L32 30 L36 28 L35 14 Z');
    neck(4, 36); torso(k.shirt, 17, 39, 5);
    fill(k.shirt, 'M19 36 L14 40 L20 45 L24 43 Z', { lo: null }); fill(k.shirt, 'M29 36 L34 40 L28 45 L24 43 Z', { hi: null });
    fill('#a89060', 'M12 40 L17 43 L20 50 L7 50 Q8 43 12 40 Z'); fill('#a89060', 'M36 40 L31 43 L28 50 L41 50 Q40 43 36 40 Z'); seam(1, 'M33 46 L39 46', 'M10 46 L16 46');
    ears(25, 10.5, 3.4);
    const f = fill(S, profile(24, [9, 8], [19, 9.8], [26, 9.6], [32, 7.4], [37, 3.6]));
    stubble(29, 33, f);
    stamp(['.bbbb......bbbb.'], 19);
    eyes(22, ['.2222......2222.', 'kkkkkk....kkkkkk', '.wIIv......wIIv.', '..22........22..']);
    stamp(['.4.', '.4.', '432', '431', '.11'].map(r => r + '.'), 24);
    mouth(32, ['.KKKKK1.', '..222...'], ['..KKKK..', '..KddK..', '...22...']);
    line(flat('#b8b048'), 'M20 32 L12 35'); fill('#c8b040', oval(10, 35.5, 2.6, 1.6), { lo: [1, 1], hi: [1, 1] });
    fill(k.hat, 'M14 15 L15 6 Q24 1 33 6 L34 15 Z', { lo: [5, 0] }); seam(2, 'M16 11 Q24 8 33 11');
    fill(k.hat, 'M8 20 L13 12 Q24 8 35 12 L40 20 Q37 22 33 19 Q24 15 15 19 Q11 22 8 20 Z', { lo: [4, 0] }); seam(2, 'M11 18 Q24 11 37 18'); drop(last, f, 0, 2);
    line('#e04838', 'M28 8 L31 10'); line('#f8f4e8', 'M30 7 L33 9'); put(31, 11, '#e0e0f0', 5); put(31, 12, '#8888a0');
  },
  guard(k) {
    S = skin('#f0bc94'); HAIR = ramp(k.hair); IRIS = ramp('#485888');
    fill(k.hair, 'M13 12 L12 24 L16 26 L32 26 L36 24 L35 12 Z');
    neck(6.5, 35); torso(k.shirt, 21, 38, 8, 1);
    fill('#f0f0f4', 'M17 36 L24 41 L31 36 L33 41 L26 45 L22 45 L15 41 Z', { hi: null }); fill('#283050', 'M22 40 L26 40 L27 43 L28 50 L20 50 L21 43 Z');
    fill('#e8b840', 'M4 43 L12 39 L15 41 L6 46 Z', { lo: null }); fill('#e8b840', 'M44 43 L36 39 L33 41 L42 46 Z', { hi: null });
    ears(24, 11, 3);
    const f = fill(S, profile(24, [10, 10], [20, 10.6], [27, 10.6], [32, 8.8], [35, 6], [36, 5]));
    stamp(['bbbbb....bbbbb', '..bbbb..bbbb..'], 20);
    eyes(22, ['.kkkkk....kkkkk.', '..wIpv....wIpv..', '..222......222..']);
    stamp(['.43.', '.432', '1431', '.11.'], 24);
    mouth(31, ['.KKKKKK.', '........', '..2222..', '...1....'], ['.KKKKKK.', '.KttttK.', '.KKKKKK.', '...1....']);
    fill(k.hat, 'M8 9 Q11 2 24 2 Q37 2 40 9 L35 15 L13 15 Z', { lo: [6, 2], hi: [3, 2] }); seam(2, 'M12 8 Q24 4 36 8');
    fill('#283050', 'M12 12 Q24 9 36 12 L36 19 L12 19 Z', { hi: null });
    fill('#302c40', 'M11 17 Q24 12 37 17 Q35 21 31 20 Q24 18 17 20 Q13 21 11 17 Z', { lo: null, hi: null }); line('#8890b0', 'M15 17 Q18 15.6 22 15.4'); drop(last, f, 0, 2);
    fill('#f0c848', 'M21 6 L24 4 L27 6 L27 10 L24 13 L21 10 Z', { lo: [2, 1], hi: [1, 1] }); put(23, 8, '#4860a0'); put(24, 8, '#4860a0');
  },
  pim(k) {
    S = skin('#fccca0'); HAIR = ramp(k.hair); IRIS = ramp('#7c5030');
    fill(k.hair, 'M13 12 L12 25 L36 25 L35 12 Z');
    neck(3.5, 36); torso(k.shirt, 14, 39, 5);
    fill('#f0c848', 'M17 36 Q24 41 31 36 L34 40 Q30 44 26 44 L29 50 L24 47 L19 50 L22 44 Q18 44 14 40 Z'); fill('#a86840', rect(22, 42, 4, 3), { lo: null, hi: null });
    ears(25, 12, 4);
    const f = fill(S, profile(24, [9, 9], [20, 10.4], [26, 10], [31, 7], [36, 2.6]));
    stamp(['.bbb......bbb.', 'b............b'], 18);
    eyes(20, ['.kkkk......kkkk.', 'kkIIkk....kkIIkk', 'wIhpIw....wIhpIw', 'wIppiw....wIppiw', 'vijjiv....vijjiv', '..kk........kk..']);
    stamp(['.4..', '432.', '.1..'], 25);
    mouth(29, ['.RRRRRRR.', 'RttttttR.', '.RddddR..', '..RggR...', '...RR....'].map(r => r + '.'), ['..RRRRR..', '.RttttR..', '.RddddR..', '.RggggR..', '..RRRR...'].map(r => r + '.'));
    const fr = fill(k.hair, 'M12 12 L12 25 L14 24 L15 18 L33 18 L34 24 L36 25 L36 12 Z'); seam(2, 'M18 14 L18 18', 'M22 14 L22 18', 'M27 14 L27 18', 'M31 14 L31 18'); drop(fr, f, 0, 1);
    fill(k.hat, 'M11 14 Q2 12 8 6 Q16 0 29 3 Q38 6 37 14 Q24 9 11 14 Z', { lo: [4, 2], hi: [2, 2] }); seam(2, 'M10 11 Q18 6 30 7'); to(5, oval(13, 6, 2.4, 1.2));
    fill('#883038', 'M11 13 Q24 8 37 13 L37 16 Q24 11 11 16 Z', { lo: null, hi: null }); fill('#f0c848', oval(29, 8, 2.6, 3), { lo: [1, 1], hi: [1, 1] });
  },
  moss(k) {
    S = skin('#ecb088'); HAIR = ramp(k.hair); IRIS = ramp('#4c7c90');
    fill(k.hair, 'M12 12 L10 30 L16 33 L32 33 L38 30 L36 12 Z');
    torso(k.shirt, 21, 38, 8, 2); fill(k.shirt, 'M15 36 Q24 42 33 36 L34 42 Q24 48 14 42 Z'); seam(2, 'M18 39 L18 45', 'M22 41 L22 46', 'M27 41 L27 46', 'M31 39 L31 44');
    ears(24, 11.5, 3);
    const f = fill(S, profile(24, [10, 10], [20, 11], [27, 11.5], [33, 9]));
    stamp(['..bbbb....bbbb..', '.bbHbb....bbHbb.', 'bb............bb'], 18);
    eyes(21, ['..kkkk..........', '.kwIpvk...kkkkk.', '..kkkk...kk..2..', '..22.......222..']);
    stamp(['..43..', '.4433.', '4c4cc2', 'cccccR', '.RRRR.'], 23); stamp(['ccc............ccc'], 26);
    fill(k.hair, sym('M24 30 L17 29 Q13 28 12 22 L10 26 Q8 36 14 41 L17 45 L19 43 L22 47 L24 45 Z'), { lo: [5, 1], hi: [2, 1] });
    seam(2, 'M13 30 Q14 37 18 41', 'M17 33 Q18 39 21 43', 'M24 37 L24 43', 'M31 33 Q30 39 27 43', 'M35 30 Q34 37 30 41'); seam(4, 'M15 32 Q16 37 19 40', 'M20 36 L21 40');
    if (talk) { fill(flat('#58182c'), oval(24, 33.5, 4, 2.4), { edge: false }); stamp(['gggg'], 34); } else line(flat('#58182c'), 'M21 32.5 L27 32.5');
    fill(k.hair, sym('M24 28 Q18 27 12 32 Q14 35 18 33 Q22 33 24 31 Z'), { lo: [4, 1], hi: [1, 2] });
    fill(k.hat, 'M10 15 Q7 5 22 4 Q38 3 39 14 Q34 12 24 12 Q15 12 10 15 Z', { lo: [5, 1], hi: [3, 2] }); seam(2, 'M18 5 Q14 8 14 12', 'M29 4 Q33 7 33 11', 'M24 4 L24 11');
    fill(k.hat, 'M8 18 Q10 11 24 11 Q38 11 40 17 Q32 15 24 15 Q14 15 8 18 Z', { lo: [4, 0], hi: [1, 1] }); drop(last, f, 0, 2);
  },
  lia(k) {
    S = skin('#fcd4b0'); HAIR = ramp(k.hair); IRIS = ramp('#48a060');
    fill(k.hair, 'M12 14 Q9 26 12 32 L36 32 Q39 26 36 14 Z');
    neck(3.5, 34); torso(k.shirt, 15, 38, 6);
    fill('#f8f4f0', 'M18 36 L24 41 L30 36 L32 40 L26 43 L24 41 L22 43 L16 40 Z', { hi: null }); fill('#58985c', 'M18 43 L30 43 L32 50 L16 50 Z');
    ears(24, 11);
    const f = fill(S, profile(24, [8, 8.5], [19, 10.4], [26, 10.2], [31, 7], [35, 2.4]));
    stamp(['.bbb........bbb.', 'b..............b'], 17);
    eyes(19, ['..kkkk....kkkk..', 'kkkIIkk..kkIIkkk', '.wIhpIw..wIhpIw.', '.wIppiw..wIppiw.', '..ijji....ijji..', '...kk......kk...']);
    stamp(['42', '.1'], 26); stamp(['ccc..........ccc', '.cc..........cc.'], 25);
    mouth(28, ['.RRRRRRRR.', '.RttttttR.', '..RggggR..', '...rrrr...'], ['..RRRRRR..', '..RttttR..', '..RddddR..', '..RggggR..', '...rrrr...']);
    const fr = fill(k.hair, 'M25 5 Q9 5 11 26 L14 24 Q15 17 22 11 Q27 16 33 18 L34 24 L37 26 Q39 5 25 5 Z', { lo: [4, 1] });
    seam(2, 'M23 6 Q15 9 13 20', 'M25 7 Q31 10 35 18', 'M28 7 Q34 10 36 16'); to(5, 'M14 12 Q17 8 20 8 L19 10 Q16 11 14 15 Z', 'M28 9 L31 11 L32 13 L29 11 Z'); drop(fr, f, 1, 1);
    for (const [x, d] of [[11, -1], [37, 1]]) {
      [31, 35, 39, 43].forEach((y, i) => { fill(k.hair, oval(x + d * i * .4, y, 3.4 - i * .2, 2.8), { lo: [2, 1], hi: [1, 1] }); seam(2, `M${x - d * 2} ${y - 1} L${x + d} ${y + 1}`); });
      fill('#68b860', rect(x + d - 2, 45, 4, 2), { lo: null, hi: null });
    }
    for (const a of [0, 72, 144, 216, 288]) fill('#f06890', oval(33.5 + Math.sin(a * .01745) * 2.9, 10.5 - Math.cos(a * .01745) * 2.9, 2.1), { lo: [1, 1], hi: [1, 1] });
    fill('#f8d850', oval(33.5, 10.5, 1.6), { edge: false, lo: null });
  },
  camper(k) {
    S = skin('#f8c498'); HAIR = ramp(k.hair); IRIS = ramp('#508898');
    const curl = r => ([x, y]) => fill(k.hair, oval(x, y, r), { lo: [3, 2], hi: [2, 2] });
    [[12, 13], [10, 19], [9, 25], [12, 31], [17, 8], [24, 6], [31, 8], [36, 13], [38, 19], [39, 25], [36, 31]].forEach(curl(5.6));
    neck(3.5, 35); torso(k.shirt, 16, 39, 6);
    fill(k.shirt, 'M16 35 Q24 43 32 35 L36 40 Q30 48 24 48 Q18 48 12 40 Z'); fill(S, 'M19 35 Q24 42 29 35 Z', { hi: null, lo: null }); to(2, rect(0, 0, 48, 50)); line('#f8f0e0', 'M20 43 L20 49'); line('#f8f0e0', 'M27 43 L27 48', 2);
    const f = fill(S, profile(24, [8, 9], [19, 10.6], [27, 11.8], [32, 8.6], [35, 3.4]));
    stamp(['bb..........bb', '.bbbb....bbbb.'], 18);
    eyes(20, ['.kkkkk....kkkkk.', '.kkIIkk..kkIIkk.', '.wIhpIw..wIhpIw.', '.vippiv..vippiv.', '..kjjk....kjjk..']);
    stamp(['42', '.1'], 26); stamp(['cccc..........cccc', 'cccc..........cccc'], 27); stamp(['2.2........2.2'], 26);
    mouth(30, ['..RRRR..', '.R....R.', '..2222..'], ['..RRRR..', '.RttttR.', '.RddddR.', '.RR..RR.']);
    [[17, 8], [24, 6], [31, 8]].forEach(curl(5)); [[14, 14], [34, 14], [18, 14], [29, 14], [23, 13]].forEach(curl(3.6));
    fill('#48a8a0', 'M11 12 Q24 4 37 12 L37 15 Q24 7 11 15 Z', { lo: [6, 0], hi: [3, 3] }); drop(last, f, 0, 5);
  },
  ivo(k) {
    S = skin('#e8b48c'); HAIR = ramp(k.hair); IRIS = ramp('#688858');
    fill(k.hair, 'M13 14 Q11 26 12 38 L17 41 L31 41 L36 38 Q37 26 35 14 Z'); seam(2, 'M14 26 L15 38', 'M34 26 L33 38');
    neck(4.5, 36); torso(k.shirt, 20, 39, 6, 2);
    fill(k.shirt, 'M16 33 L12 39 L17 46 L23 50 L24 44 L19 39 Z', { lo: null }); fill(k.shirt, 'M32 33 L36 39 L31 46 L25 50 L24 44 L29 39 Z', { hi: null }); fill('#d8b058', oval(24, 45, 2.4), { lo: [1, 1], hi: [1, 1] });
    const f = fill(S, profile(24, [10, 9], [20, 10], [27, 9], [32, 6], [37, 2.6]));
    stamp(['bbbb......bbbb', '..bbb....bbb..'], 19);
    eyes(21, ['kkkk........kkkk', '.kkkkk....kkkkk.', '.wIpjw....wIpjw.', '..222......222..']);
    stamp(['.4..', '.432', '.431', '.11.'], 24); line(S, 'M28 25 L31 30', 1); put(29, 28, S, 4); put(27, 26, S, 4);
    mouth(31, ['.KKKKKK.', '..222...'], ['.KKKKKK.', '..KttK..', '..22....']);
    const fr = fill(k.hair, 'M13 14 L12 31 L14 34 L16 24 L19 18 L29 18 L32 24 L34 34 L36 31 L35 14 Z'); to(4, 'M14 20 L16 20 L14 28 Z'); drop(fr, f, 1, 1);
    fill(k.hat, 'M13 14 L16 3 Q20 1 24 4 Q28 1 32 3 L35 14 Z', { lo: [5, 1] }); seam(1, 'M24 4 L24 8'); seam(2, 'M20 4 L19 10', 'M28 4 L30 10');
    fill('#584030', 'M13 11 Q24 9 35 11 L35 15 L13 15 Z', { lo: [6, 0], hi: null }); put(24, 12, '#e8c060'); put(23, 12, '#e8c060', 5);
    fill(k.hat, 'M2 16 Q10 12 24 12 Q38 12 46 16 Q44 20 36 18 Q24 16 12 18 Q4 20 2 16 Z', { lo: [6, 0], hi: [2, 1] }); drop(last, f, 0, 2);
  },
  hiker(k) {
    S = skin('#f0b890'); HAIR = ramp(k.hair); IRIS = ramp('#806040');
    fill(k.hair, 'M12 14 L9 26 L12 30 L36 30 L39 26 L36 14 Z');
    torso(k.shirt, 20, 38, 8, 2); fill('#e0d0a0', 'M14 36 Q24 42 34 36 L36 41 Q24 49 12 41 Z'); seam(2, 'M18 39 L17 44', 'M24 41 L24 46', 'M30 39 L31 44');
    fill('#507850', 'M8 41 L13 40 L15 50 L9 50 Z'); fill('#507850', 'M40 41 L35 40 L33 50 L39 50 Z');
    const f = fill(S, profile(24, [10, 10], [20, 11], [28, 11.4], [34, 8], [37, 4]));
    stamp(['...bbb....bbb...', '.bbb........bbb.'], 18);
    eyes(20, ['..kkkk....kkkk..', '.kwwwwk..kwwwwk.', '.wwIpww..wwIpww.', '.wwIIww..wwIIww.', '..vwwv....vwwv..', '..1221....1221..']);
    stamp(['.43.', '4332', '.11.'], 25); stamp(['.222......222.'], 26);
    fill(k.hair, sym('M24 31 L19 29 L15 29 L13 22 L11 25 L10 33 L13 33 L13 38 L16 37 L18 41 L21 39 L24 42 Z'), { lo: [4, 1], hi: [1, 2] }); seam(2, 'M14 30 L16 36', 'M18 33 L19 38', 'M24 37 L24 41', 'M30 33 L29 38', 'M34 30 L32 36');
    mouth(31, ['dd..dd..', '..dd..dd', '........'], ['.dddddd.', 'dddddddd', '..gggg..', '........']);
    const fr = fill(k.hair, 'M12 14 L12 25 L15 20 L18 19 L20 17 L22 20 L24 16 L35 16 L36 25 L37 14 Z'); drop(fr, f, 1, 1);
    fill('#f0e0c8', oval(24, 3.5, 4, 3.6)); fill(k.hat, 'M12 14 Q11 4 24 4 Q37 4 36 14 Z', { lo: [5, 2] }); dye('#f0e0c8', rect(0, 8, 48, 1)); for (let x = 14; x < 34; x += 4) { put(x, 10, '#f0e0c8', x > 29 ? 2 : 3); put(x + 1, 9, '#f0e0c8', x > 29 ? 2 : 3); }
    fill(k.hat, 'M11 13 Q24 9 37 13 L37 18 Q24 14 11 18 Z', { lo: [5, 0], hi: [2, 0] }); for (let x = 13; x < 37; x += 3) seam(2, `M${x} 10 L${x} 18`); drop(last, f, 0, 1);
  },
  dorn(k) {
    S = skin('#dca078'); HAIR = ramp(k.hair); IRIS = ramp('#584838');
    fill(k.hair, 'M11 12 L10 27 L14 29 L34 29 L38 27 L37 12 Z');
    neck(8, 36); torso(k.shirt, 23, 37, 9, 1); fill('#605850', 'M14 36 L24 42 L34 36 L30 50 L18 50 Z', { hi: null }); fill(S, 'M17 35 Q24 41 31 35 Z', { lo: null, hi: null }); to(2, rect(0, 0, 48, 50));
    fill(k.shirt, 'M15 34 L8 38 L15 44 L18 50 L20 50 L16 40 Z', { lo: null }); fill(k.shirt, 'M33 34 L40 38 L33 44 L30 50 L28 50 L32 40 Z', { hi: null });
    ears(24, 12.5, 3.4);
    const f = fill(S, profile(24, [10, 11], [20, 11.8], [28, 12.2], [33, 10], [37, 6], [38, 5]));
    stamp(['bbbbb....bbbbb', 'bbbbbb..bbbbbb', '...bbb..bbb...'], 19);
    eyes(22, ['.kkkkk....kkkkk.', '..wpIv....wIpv..', '..1111....1111..']);
    stamp(['.443..', '.4332.', '443322', '2433.1', '.1111.'], 23);
    shade(join(oval(15, 29, 2.6, 2), oval(33, 22, 1.6, 2.6)), f); line(S, 'M13 28 L16 30', 1);
    fill(k.hair, sym('M24 29 Q19 27 15 31 Q11 33 9 29 Q8 36 14 37 Q21 37 24 32 Z'), { lo: [4, 1], hi: [1, 2] }); seam(2, 'M24 29 L24 32', 'M20 31 Q16 34 12 34', 'M28 31 Q32 34 36 34'); seam(4, 'M19 30 Q15 32 12 33');
    mouth(34, ['.KKKK.', '......', '.2222.'], ['dddddd', '.dggd.', '..11..']);
    fill(k.hat, 'M11 16 C9 -2 39 -2 37 16 Z', { lo: [6, 2], hi: [3, 3] }); seam(2, 'M20 2 Q18 8 18 14', 'M28 2 Q30 8 30 14'); to(5, oval(15, 7, 1.4, 2.6));
    fill(k.hat, 'M8 17 Q10 13 24 13 Q38 13 40 17 Q41 20 36 19 L12 19 Q7 20 8 17 Z', { lo: [4, 0], hi: [1, 1] }); drop(last, f, 0, 2);
    fill('#686478', oval(24, 9, 4.6)); fill('#fff4b8', oval(24, 9, 3), { edge: false, lo: [2, 2] });
  },
  quill(k) {
    S = skin('#f8d0ac'); HAIR = ramp(k.hair); IRIS = ramp('#7090b0');
    fill(k.hair, 'M14 12 L11 24 L13 25 L10 32 L14 32 L13 38 L18 36 L30 36 L35 38 L34 32 L38 32 L35 25 L37 24 L34 12 Z');
    neck(3, 37); torso(k.shirt, 14, 41, 5, 4); fill(k.shirt, 'M17 37 Q24 41 31 37 L33 44 L24 48 L15 44 Z'); fill('#e8d8b0', 'M23 40 L25 40 L25 50 L23 50 Z', { lo: null, hi: null });
    
    const f = fill(S, profile(24, [9, 8], [19, 9], [27, 8.6], [33, 6], [38, 2.4]));
    stamp(['..bbb......bbb..', '.b............b.'], 16);
    eyes(20, ['..wwww....wwww..', '.wwppww..wwppww.', '.wwppww..wwppww.', '..wIIw....wIIw..', '................']);
    stamp(['..xxxx....xxxx..', '.xX...x..xX...x.', 'xX.....xxX.....x', 'x......xx......x', 'x......xx......x', '.x....x..x....x.', '..xxxx....xxxx..'], 18);
    stamp(['.4..', '.43.', '.432', '.431', '..1.'], 24);
    mouth(32, ['.KK.', 'KddK', '.KK.'], ['.KKKK.', 'KddddK', 'KddddK', '.KKKK.']);
    const fr = fill(k.hair, 'M14 12 L12 27 L15 30 L16 20 L19 17 L22 19 L24 16 L28 18 L31 17 L32 22 L33 30 L36 27 L34 12 Z'); to(5, 'M14 17 L16 17 L14 22 Z'); drop(fr, f, 1, 1);
    line('#605870', 'M14 16 L15 31 L22 38', 3); line('#605870', 'M33 16 L32 31 L26 38', 2);
    fill(k.hat, 'M12 16 Q10 2 24 2 Q38 2 36 16 Q24 12 12 16 Z', { lo: [5, 2], hi: [3, 3] }); seam(1, 'M17 5 L19 10', 'M31 5 L29 10'); to(5, oval(16, 8, 1.2, 2));
    fill('#8868b8', 'M11 14 Q24 9 37 14 L37 17 Q24 12 11 17 Z', { lo: [6, 0], hi: null }); fill('#504c60', rect(20, 5, 8, 7)); fill('#fff4b8', oval(24, 8.5, 2.4), { edge: false, lo: [2, 2] });
  },
  oz(k) {
    S = skin('#d89c70'); HAIR = ramp(k.hair); IRIS = ramp('#707838');
    neck(8, 35); fill(S, sym('M24 37 L16 37 Q4 39 2 50 L24 50 Z'), { lo: [5, 0], hi: [2, 3] });
    fill(k.shirt, sym('M24 46 Q18 44 16 37 L11 38 Q13 44 12 50 L24 50 Z'), { lo: [4, 0] }); seam(2, 'M22 48 L18 50'); line('#e8c860', 'M18 37 Q20 43 24 44 Q28 43 30 37', 3); put(23, 45, '#e8c860', 5); put(24, 45, '#e8c860', 3);
    ears(24, 11.5, 3.4); put(13, 27, '#f8d860', 5);
    const f = fill(S, profile(24, [9, 10], [19, 10.2], [26, 11], [32, 10], [37, 5.6], [38, 4.6]));
    stubble(28, 60, f);
    stamp(['..........bbbb..', '.bb......bb..bb.', '.bbbbb...b......', '...bbb..........'], 17);
    eyes(21, ['..........kkkk..', '.kkkkk...kwIpwk.', '..wIpk....wIpv..', '...22......22...']);
    stamp(['.43...', '.432..', '44332.', '.1.1..'], 24);
    mouth(30, ['KKKKKKKKKK', '.KttttOtK.', '..KKKKKK..'], ['KKKKKKKKKK', '.KttttOtK.', '.KddddddK.', '..KKKKKK..']);
    fill(k.hair, 'M20 35 Q24 33 28 35 L27 40 L24 42 L21 40 Z', { lo: [2, 1], hi: [1, 1] });
    fill(k.hat, 'M12 18 Q9 3 24 3 Q39 3 36 18 Q24 12 12 18 Z', { lo: [5, 2], hi: [3, 3] }); seam(2, 'M15 10 Q22 4 31 7', 'M13 14 Q20 7 34 12'); drop(last, f, 0, 2);
    fill(k.hat, 'M33 14 L38 14 L43 18 L41 21 L38 19 L40 27 L36 24 Z', { lo: [2, 1] });
    line('#403840', 'M12 14 Q24 8 36 14', 3); [18.5, 29.5].forEach(x => { fill('#786c60', oval(x, 11, 5, 4)); fill('#78c8c0', oval(x, 11, 3.2, 2.4), { edge: false, lo: [2, 1], hi: [1, 1] }); put(x - 2 | 0, 10, '#ffffff'); });
  },
  sable(k) {
    S = skin('#f8dcc8'); HAIR = ramp(k.hair); IRIS = ramp('#8060c8');
    fill(k.hair, 'M13 10 Q8 20 10 30 L12 36 L17 34 L31 33 L35 34 L38 28 Q40 18 35 10 Z', { lo: [4, 0] });
    neck(3.5, 35); torso(k.shirt, 17, 39, 7);
    fill(k.shirt, 'M16 31 L13 38 L19 46 L23 50 L24 45 L19 38 Z', { lo: null, hi: [1, 1] }); fill(k.shirt, 'M32 31 L35 38 L29 46 L25 50 L24 45 L29 38 Z', { hi: null }); line('#d0d0e0', 'M24 44 L24 50'); line('#8050b0', 'M17 33 L15 38 L19 43', 4);
    ears(24, 10.5, 2.8); put(34, 27, '#e8e8f8', 5); put(34, 28, '#e8e8f8', 3);
    const f = fill(S, profile(24, [8, 9], [19, 10.2], [26, 9.2], [31, 5.6], [36, 1.8]));
    stamp(['bbb.......bbbb', '..bbb...bbb...'], 18);
    eyes(21, ['kkkk........kkkk', '.kkkkk....kkkkk.', '.wIpjw....wIpjw.', '..jjv......vjj..']);
    stamp(['.4', '42', '.1'], 25);
    mouth(31, ['....RRR.', '.RRRR...', '...22...'], ['.RRRRRR.', '..tttR..', '..RRR...']);
    const fr = fill(k.hair, 'M28 4 Q12 2 10 18 Q9 26 12 32 L15 29 L17 32 L22 22 L28 12 Q32 14 33 20 L34 27 L37 25 Q40 8 28 4 Z', { lo: [3, 1] });
    seam(2, 'M27 6 Q17 10 14 28', 'M26 9 Q20 15 17 28', 'M30 7 Q35 11 36 20'); to(4, 'M12 17 Q13 9 21 6 L23 8 Q16 11 14 18 Z'); seam(5, 'M14 13 Q16 9 21 7'); seam(4, 'M31 8 Q34 10 35 14'); drop(fr, f, 1, 1);
  },
  keeper(k) {
    S = skin('#fcd8bc'); HAIR = ramp(k.hair); IRIS = ramp('#b05078');
    fill(k.hair, 'M12 12 Q7 24 9 38 Q12 44 16 42 L32 42 Q38 42 39 34 Q40 22 36 12 Z'); seam(2, 'M11 28 Q10 36 13 41');
    neck(3.5, 34); torso(k.shirt, 15, 38, 5); fill('#f8f0f0', 'M19 36 L24 40 L29 36 L29 41 L24 43 L19 41 Z', { hi: null });
    fill(k.pants, 'M16 43 L32 43 L34 50 L14 50 Z'); fill(k.pants, 'M13 38 L16 38 L18 44 L15 45 Z', { lo: null }); fill(k.pants, 'M35 38 L32 38 L30 44 L33 45 Z', { hi: null });
    const f = fill(S, profile(24, [8, 8.5], [19, 10.4], [26, 10.4], [31, 7.4], [35, 2.6]));
    stamp(['..bbb......bbb..', '.b............b.'], 18);
    eyes(20, ['..kkkk....kkkk..', 'kkkIIkk..kkIIkkk', '.wIhpIw..wIhpIw.', '.wIppiw..wIppiw.', '..ijji....ijji..', '...22......22...']);
    stamp(['42', '.1'], 26); stamp(['ccc............ccc', '.cc............cc.'], 26);
    mouth(30, ['.R....R.', '..RRRR..', '...qq...'], ['..RRRR..', '..RggR..', '...RR...']);
    const fr = fill(k.hair, 'M22 4 Q8 5 10 25 Q10 29 13 31 Q15 25 15 19 Q17 20 20 19 L21 17 Q22 19 25 18 L26 15 Q28 18 33 18 Q33 25 35 31 Q38 29 38 25 Q40 5 22 4 Z', { lo: [4, 1] });
    seam(2, 'M22 5 Q16 10 16 18', 'M24 5 Q22 10 21 16', 'M26 5 Q28 10 27 15', 'M29 6 Q34 10 35 22'); to(5, 'M12 13 Q15 8 19 8 L18 11 Q15 12 12 16 Z', 'M23 8 L26 9 L26 11 L23 10 Z'); drop(fr, f, 1, 1);
    stamp(['..O..', '.OwO.', 'OwOOO', '.OOO.', '..O..'], 10, 9);
    [33, 37, 41].forEach((y, i) => { fill(k.hair, oval(36 - i * .6, y, 3.3 - i * .3, 2.8), { lo: [2, 1], hi: [1, 1] }); seam(2, `M34 ${y - 1} L37 ${y + 1}`); }); fill('#f8d048', rect(33, 43, 4, 2), { lo: null, hi: null }); fill(k.hair, 'M33 45 L37 45 L36 50 L34 50 Z');
  },
  mom(k) {
    S = skin('#f8ccac'); HAIR = ramp(k.hair); IRIS = ramp('#906038');
    fill(k.hair, 'M12 12 Q7 22 11 30 Q9 35 14 37 L32 36 Q40 33 37 26 Q40 18 36 12 Z');
    neck(4, 35); torso(k.pants, 17, 38, 7); fill(k.shirt, 'M17 37 L24 46 L31 37 L30 50 L18 50 Z', { hi: null }); fill(S, 'M19 36 L24 43 L29 36 Z', { lo: null, hi: null }); to(2, rect(0, 0, 48, 39)); line('#f0d070', 'M19 38 Q24 44 28 38', 4);
    fill(k.pants, 'M18 36 L13 39 L18 45 L20 50 L22 50 L18 41 Z', { lo: null });
    const f = fill(S, profile(24, [8, 8.5], [19, 10], [26, 9.8], [31, 7], [36, 2.6]));
    stamp(['...bb......bb...', '.bbb........bbb.'], 17);
    eyes(20, ['..kkkk....kkkk..', '.kkIIkk..kkIIkk.', '.wIhpIw..wIhpIw.', '..ippi....ippi..', '...22......22...']);
    stamp(['.4', '42', '.1'], 25); stamp(['cc............cc'], 27); put(19, 30, '#7c4038');
    mouth(30, ['2.......2.', '.R.....R..', '..RRRRR...', '...qqq....'], ['..RRRR..', '.RttttR.', '..RggR..', '...qq...']);
    const fr = fill(k.hair, 'M18 5 Q7 10 10 24 Q10 30 13 33 Q16 27 16 21 Q25 19 28 12 Q32 14 33 21 Q33 27 36 31 Q40 24 38 16 Q35 2 18 5 Z', { lo: [4, 1] });
    seam(2, 'M27 5 Q24 13 14 18', 'M28 6 Q27 13 19 18', 'M30 7 Q34 12 35 25', 'M22 5 Q15 9 12 20'); to(5, 'M13 12 Q16 8 20 7 L20 9 Q16 11 13 15 Z'); drop(fr, f, 1, 1);
    fill(k.hair, 'M33 31 Q41 30 40 37 Q39 41 41 44 Q39 50 34 48 Q36 44 33 41 Q30 37 33 31 Z', { lo: [3, 0] }); seam(2, 'M36 33 Q37 38 36 41 Q38 45 37 48'); fill(flat('#e87890'), rect(34, 32, 5, 2), { edge: false });
  },
  marlow(k) {
    S = skin('#e8b898'); HAIR = ramp(k.hair); IRIS = ramp('#5890a8');
    fill(k.hair, 'M14 14 L9 13 L11 17 L5 18 L9 21 L4 25 L9 26 L6 31 L12 31 L12 36 L36 36 L36 31 L42 31 L39 26 L44 25 L39 21 L43 18 L37 17 L39 13 L34 14 Z');
    torso(k.shirt, 17, 38, 7); seam(2, 'M12 42 L14 50', 'M36 42 L34 50');
    ears(24, 11, 4);
    fill(S, profile(24, [4, 5], [7, 8.6], [13, 10.4], [20, 10], [26, 9], [33, 7])); to(5, oval(19, 8, 2.6, 1.4)); seam(2, 'M18 13 Q24 11 29 13', 'M17 16 Q24 14 30 16');
    stamp(['.222......222.', '11..........11'], 21);
    eyes(20, ['..kkkk....kkkk..', '.kwwwwk..kwwwwk.', '.kwjpwk..kwjpwk.', '..1111....1111..', '...22......22...']);
    stamp(['....HHH..HHH....', '.HHHHHH..HHHHHH.', 'HHHBBB....BBBHHH', 'H..............H'], 17);
    stamp(['.44.', '.43.', '.432', '4432', '4332', '1111', '.21.'], 21); stamp(['22..........22'], 26);
    fill(k.hair, sym('M24 31 L18 29 L14 24 L12 23 L12 32 L10 35 L13 38 L12 42 L16 43 L17 48 L20 46 L22 50 L24 50 Z'), { lo: [5, 1], hi: [2, 1] });
    seam(2, 'M14 30 Q15 37 18 43', 'M18 34 Q19 41 21 47', 'M24 37 L24 48', 'M30 34 Q29 41 27 47', 'M34 30 Q33 37 30 43'); seam(5, 'M16 33 Q17 38 19 42');
    if (talk) fill(flat('#58182c'), oval(24, 33.5, 3.4, 2.6), { edge: false }); else line(flat('#7c4038'), 'M21 32.5 L27 32.5');
    fill(k.hair, sym('M24 28 Q17 28 13 36 Q16 37 19 33 Q22 32 24 31 Z'), { lo: [4, 1], hi: [1, 2] });
  },
  tess(k) {
    S = skin('#f0b484'); HAIR = ramp(k.hair); IRIS = ramp('#38988c');
    fill(k.hair, 'M29 7 Q36 0 42 5 Q47 12 44 22 Q46 30 42 38 Q40 33 38 35 Q39 28 37 22 Q37 12 31 12 Z', { lo: [3, 1] }); seam(2, 'M35 5 Q42 9 40 22 Q42 28 41 34', 'M33 7 Q38 11 38 20');
    fill(k.hair, 'M13 12 L12 25 L15 27 L33 27 L36 25 L35 12 Z');
    neck(4.5, 35); fill(S, sym('M24 38 L18 38 Q8 39 6 50 L24 50 Z'), { lo: [5, 0], hi: [2, 3] }); seam(2, 'M18 42 L22 43', 'M30 42 L26 43');
    fill(k.shirt, sym('M24 45 Q18 44 17 38 L13 39 Q15 45 13 50 L24 50 Z'), { lo: [4, 0] });
    fill('#e8a848', 'M29 37 L36 39 L20 51 L10 51 Z', { lo: [0, 2], hi: [0, 2] }); for (let x = 12; x < 38; x += 3) seam(1, `M${x} ${52 - (x - 12) * .62} L${x - 1} ${47 - (x - 12) * .62}`);
    ears(25, 10.8, 3);
    const f = fill(S, profile(24, [8, 9], [19, 10.2], [26, 10], [31, 7.4], [35, 4], [36, 3]));
    stamp(['bb..........bb', '.bbbb....bbbb.'], 17);
    eyes(20, ['.kkkk......kkkk.', 'kkIIkk....kkIIkk', '.wIhpw....wIhpw.', '.wIpjw....wIpjw.', '..222......222..']);
    stamp(['.4', '42', '.1'], 25); stamp(['2.2..........2.2', '.2............2.'], 26); stamp(['55..', '555.', '.55.'], 28, -6);
    mouth(30, ['R.......', 'RRRRRRRR', '.RttttR.', '..RRRR..'], ['RRRRRRRR', '.RttttR.', '.RggggR.', '..RRRR..']);
    const fr = fill(k.hair, 'M12 24 Q9 5 25 5 Q39 6 36 24 L34 18 L31 20 L29 14 L26 19 L22 13 L19 19 L17 16 L14 22 Z'); seam(2, 'M27 6 Q22 8 22 13', 'M30 7 Q31 10 30 14', 'M20 6 Q15 10 15 17'); to(5, 'M14 12 Q16 8 20 7 L19 10 Q16 11 15 14 Z'); drop(fr, f, 1, 1);
    fill('#50b0a8', 'M11 15 Q24 6 37 15 L37 18 Q24 9 11 18 Z', { lo: [6, 0], hi: [3, 3] });
  },
  brann(k) {
    S = skin('#d8a07c'); HAIR = ramp(k.hair); IRIS = ramp('#b87830');
    fill(k.hair, 'M11 8 L5 12 L8 14 L3 20 L7 21 L3 28 L8 28 L6 34 L42 34 L40 28 L45 28 L41 21 L45 20 L40 14 L43 12 L37 8 Z');
    fill(S, 'M10 30 L38 30 L44 50 L4 50 Z', { hi: null }); to(2, rect(0, 0, 48, 50));
    fill(k.shirt, 'M-2 37 L10 36 Q17 40 19 50 L-2 50 Z', { hi: [1, 2] }); fill(k.shirt, 'M50 37 L38 36 Q31 40 29 50 L50 50 Z', { hi: null });
    fill('#e0c8a0', 'M-2 34 L3 35 L5 32 L9 35 L12 34 L14 38 L17 38 L17 42 L20 44 L19 50 L15 48 L13 44 L9 43 L7 40 L3 41 L-2 40 Z', { lo: [1, 2], hi: [1, 1] }); fill('#e0c8a0', 'M50 34 L45 35 L43 32 L39 35 L36 34 L34 38 L31 38 L31 42 L28 44 L29 50 L33 48 L35 44 L39 43 L41 40 L45 41 L50 40 Z', { lo: [3, 1], hi: null });
    const f = fill(S, profile(24, [3, 9], [12, 12], [20, 12.4], [28, 13], [34, 10], [37, 7]), { lo: [4, 1] });
    seam(2, 'M18 11 L30 11');
    stamp(['bb..............bb', 'bbbbbb......bbbbbb', '.bHHbbbb..bbbbHHb.', '.....bbb..bbb.....'], 15);
    eyes(18, ['kkkk..........kkkk', '.kkkkkk....kkkkkk.', '..wIpjw....wIpjw..', '...wIjv....wIjv...', '..111111..111111..']);
    stamp(['..43..', '..43..', '.4432.', '444332', '143321', '.1111.'], 19); line(S, 'M30 11 L32 14', 1); line(S, 'M33 21 L34 25', 1); put(31, 13, S, 4); put(32, 23, S, 4);
    fill(k.hair, sym('M24 28 L18 27 L14 25 L12 17 L9 15 L8 26 L10 33 L13 34 L14 39 L18 39 L20 44 L24 43 Z'), { lo: [4, 1], hi: [2, 1] });
    seam(2, 'M11 22 Q12 30 16 36', 'M16 30 Q17 35 20 40', 'M24 36 L24 42', 'M32 30 Q31 35 28 40', 'M37 22 Q36 30 32 36'); seam(5, 'M10 20 Q11 28 14 32', 'M18 34 L20 38');
    mouth(30, ['KKKKKKKKKK', '..222222..'], ['.KKKKKKKK.', '.KttttttK.', '.KddddddK.', '..KKKKKK..']);
    fill(k.hair, sym('M24 27 Q18 25 14 29 Q12 33 16 32 Q21 31 24 30 Z'), { lo: [4, 1], hi: [1, 1] });
    const fr = fill(k.hair, 'M10 17 Q5 3 16 1 Q22 -2 30 1 Q43 2 38 17 L35 10 L31 8 L29 4 L25 8 L21 4 L18 9 L13 10 Z'); seam(2, 'M21 1 Q16 4 12 11', 'M27 1 Q33 4 36 11', 'M17 2 Q11 6 10 13'); to(5, 'M11 6 Q13 3 17 3 L14 6 L11 9 Z'); drop(fr, f, 1, 1);
    fill('#584438', 'M18 43 L24 46 L30 43 L31 50 L17 50 Z', { hi: null }); fill('#50c8b8', 'M24 42 L28 45 L24 49 L20 45 Z', { lo: [1, 1], hi: [1, 1] });
  },
};

const looks = () => cached('looks', () => ({ player: PLAYER_LOOK, ...Object.fromEntries(Object.values(MAPS).flatMap(m => m.npcs.map(n => [n.id, n.look]))) }));
const portrait = (id, talking = false, blink = false) => !Object.hasOwn(PEOPLE, id) || !looks()[id] ? null
  : cached(`face ${id} ${!!talking} ${!!blink}`, () => paint(48, 48, () => { talk = talking; shut = blink; PEOPLE[id](looks()[id]); }));

// ---------- the opening scene ----------
// thick limb through [x, y, radius] points
const limb = (...p) => mask((x, y) => p.some(([ax, ay, ar], i) => {
  if (!i) return false;
  const [bx, by, br] = p[i - 1], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x + .5 - ax) * dx + (y + .5 - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x + .5 - ax - dx * t, y + .5 - ay - dy * t) <= ar + (br - ar) * t;
}));
const professorSprite = (talking = false, blink = false) => cached(`professor ${!!talking} ${!!blink}`, () => paint(72, 104, () => {
  const k = looks().prof, suit = '#343e62', cx = 33;
  talk = talking; shut = blink; S = skin('#f0bc94'); HAIR = ramp('#3c2c2c'); IRIS = ramp('#8c6440');
  fill(k.hair, 'M18 22 L17 34 L21 38 L45 38 L49 34 L49 22 Z');
  fill(S, 'M26 42 L40 42 L41 58 L33 68 L25 58 Z', { hi: null }); to(2, rect(0, 0, 72, 56)); to(3, 'M26 52 L29 54 L30 62 L26 58 Z');
  // jacket, shirt, tie
  fill(suit, 'M25 55 Q10 59 4 67 Q0 76 0 106 L70 106 Q71 76 64 67 Q56 59 41 55 Z', { lo: [7, 0], hi: [3, 3] });
  seam(1, 'M10 78 Q13 90 12 104'); seam(2, 'M6 72 Q10 84 8 100', 'M18 92 Q24 96 29 97', 'M16 99 Q22 102 30 102'); to(4, 'M12 80 L14 80 L15 92 L14 100 L13 100 Z');
  fill('#f4f2f8', 'M23 55 L33 94 L43 55 Z', { lo: [4, 0], hi: null }); seam(2, 'M29 72 L31 82', 'M38 70 L36 80');
  fill('#b07c38', 'M30 64 L36 64 L38 84 L33 93 L28 84 Z', { lo: [2, 0], hi: [1, 1] }); for (let y = 68; y < 92; y += 5) { seam(2, `M27 ${y + 4} L38 ${y - 2}`); seam(5, `M27 ${y + 5} L32 ${y + 2}`); }
  fill('#b07c38', 'M29 60 L37 60 L36 66 L30 66 Z', { lo: [2, 1], hi: [1, 1] });
  fill('#f4f2f8', 'M25 52 L21 56 L27 67 L33 61 Z', { lo: null }); fill('#f4f2f8', 'M41 52 L45 56 L39 67 L33 61 Z', { lo: [2, 0], hi: null });
  fill(suit, 'M23 53 L15 59 L12 69 L18 71 L15 75 L32 98 L33 93 L24 72 Z', { lo: [2, 1], hi: [1, 2] }); fill(suit, 'M43 53 L51 59 L54 69 L48 71 L51 75 L34 98 L33 93 L42 72 Z', { lo: [3, 1], hi: null });
  seam(1, 'M33 94 L33 104'); fill(flat('#14141f'), rect(30, 98, 2, 2), { edge: false });
  fill('#f4f2f8', 'M46 84 L49 80 L51 83 L54 80 L55 85 L46 87 Z', { lo: [2, 1], hi: null });
  // head
  fill(S, oval(18.5, 31, 3, 5), { lo: null, hi: [1, 1] }); line(S, 'M18 29 L19 33', 2);
  fill(S, oval(47.5, 31, 3, 5), { lo: null, hi: null }); to(2, rect(0, 0, 72, 104));
  const f = fill(S, profile(cx, [8, 10], [18, 13.4], [28, 14.2], [36, 13.2], [43, 9.4], [49, 5], [51, 4]), { lo: [4, 1], hi: [3, 3] });
  to(3, oval(29, 17, 8, 5)); to(4, 'M22 16 Q25 12 31 12 L30 15 Q25 16 23 21 Z');
  dye(HAIR, sym('M33 38.5 L29 38 L25 40 L22.5 37 L21 31 L18 29 L18 54 L33 54 Z', cx)); dye(S, sym('M33 41 L30 41 L29 43 L31 45.2 L33 45.2 Z', cx));
  to(3, 'M27 38 L39 38 L41 49 L26 49 Z'); to(2, 'M38 38 L48 30 L48 50 L36 52 Z'); to(4, 'M21 33 L23 37 L24 42 L22 40 Z', 'M28 47 L33 48 L32 50 L29 49 Z'); seam(2, 'M25 41 L27 47', 'M30 47 L30 50', 'M35 47 L35 50'); seam(1, 'M40 41 L39 46');
  stamp(['..............bbbbbb....', '....bbbbb....bbbbbbbbb..', '.bbbbbbbbb...bbb....bbb.', 'bbb....bbb..............'], 20, 0, cx);
  stamp(['..22.', '.432.', '.432.', '.432.', '.4332', '.4332', '44332', '43331', '24222', '.1.11'], 27, 0, cx); stamp(['2........2', '.2......2.'], 36, 0, cx);
  eyes(26, ['......................', '..222222......222222..', '.kkkkkkkk....kkkkkkkk.', '..kIhpIk......kIhpIk..', '..wIppiw......wIppiw..', '...2112........2112...', '......................'], 0, cx);
  mouth(40, ['.......KK.', '.....KKK..', '.KKKKK....', '..24432...', '...222....'], ['.......K..', '.KKKKKKK..', '.KttttttK.', '..KddddK..', '...KggK...'], 0, cx);
  stampGlasses(cx);
  // swept hair with a side part
  const fr = fill(k.hair, 'M18 33 Q15 22 18 14 Q21 5 33 4 Q35 1 41 3 Q50 5 50 17 Q50 27 48 33 L46 25 L45 18 Q37 19 30 15 Q26 13 25 10 Q23 14 22 20 L20 26 Z', { lo: [5, 1], hi: [3, 2] });
  seam(2, 'M25 9 Q31 15 44 16', 'M27 7 Q35 13 47 14', 'M31 5 Q39 9 48 11', 'M37 3 Q44 5 48 9', 'M22 10 Q19 16 19 25'); seam(4, 'M28 8 Q34 12 42 12.5', 'M33 6 Q38 8 43 9'); to(5, 'M29 7 Q35 6 40 8 L41 10 Q35 9 31 9 Z'); to(4, 'M19 15 L21 12 L21 18 L19 23 Z');
  drop(fr, f, 1, 2);
  // raised arm, cuff and the hand at his glasses
  const arm = fill(suit, limb([67, 103, 9], [64, 84, 8], [58, 64, 6]), { lo: [5, 0], hi: [2, 1] }); seam(2, 'M57 86 Q62 88 69 85', 'M58 80 Q63 83 70 79', 'M59 92 L66 95'); seam(1, 'M56 96 Q62 93 70 94'); to(4, 'M55 70 L57 70 L60 84 L58 84 Z');
  drop(arm, null, -2, 1);
  fill('#f4f2f8', 'M51 60 L62 56 L64 61 L53 65 Z', { lo: [3, 0], hi: null }); put(60, 60, '#f0c860', 5);
  fill(S, 'M52 59 Q48 52 51 45 Q55 41 61 44 Q65 50 61 57 Z', { lo: [4, 1], hi: [1, 2] });
  fill(S, limb([52, 51, 2.3], [48.6, 44, 2], [47.4, 37.5, 1.6]), { lo: [2, 0], hi: [1, 1] }); // thumb
  fill(S, limb([62, 49, 2.4], [64, 42, 2.2], [60, 39, 2]), { lo: [2, 1], hi: [1, 1] }); fill(S, limb([60, 47, 2.5], [61.5, 39, 2.3], [57, 35.5, 2]), { lo: [2, 1], hi: [1, 1] }); // curled fingers
  fill(S, limb([56, 46, 2.7], [56, 37, 2.4], [49, 28.5, 1.8]), { lo: [2, 1], hi: [1, 1] }); put(49, 28, S, 5); put(50, 28, S, 5); // index finger on the frame
  seam(2, 'M54 37 L57 36'); last = area('M51 45 L62 45 L62 57 L52 58 Z'); seam(2, 'M55 49 L54 54', 'M59 49 L59 53');
}));
function stampGlasses(cx) {
  const frame = flat('#1c1828'), lit = flat('#6c6c88');
  for (const x of [cx - 13, cx + 2]) {
    [[0, 0, 11, 1], [0, 8, 11, 1], [0, 1, 1, 7], [10, 1, 1, 7]].forEach(([a, b, w, h]) => fill(frame, rect(x + a, 25 + b, w, h), { edge: false }));
    fill(lit, rect(x + 1, 25, 5, 1), { edge: false });
    put(x + 9, 26, '#f8fcff'); put(x + 8, 26, '#f8fcff'); put(x + 9, 27, '#f8fcff'); put(x + 1, 31, '#f8fcff'); put(x + 1, 32, '#f8fcff'); put(x + 2, 32, flat('#c8e4f4'));
  }
  fill(frame, rect(cx - 2, 26, 4, 2), { edge: false }); line(frame, `M${cx - 16} 27 L${cx - 13} 27`); line(frame, `M${cx + 13} 27 L${cx + 16} 27`);
}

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

return { professorSprite, drawIntroBack, portrait };
})();
