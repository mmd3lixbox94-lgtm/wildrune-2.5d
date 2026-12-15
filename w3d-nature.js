// Trees, rocks, plants, ruins and houses for the 2.5D view, and the two textures they need. Loads after w3d-mesh.js.
const NATURE = (() => {
const TAU = Math.PI * 2;
const tone = (hex, k) => [1, 3, 5].map(i => Math.min(1, (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2 * k));
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(a => a / l); };
const flip = ([a, b, c, d]) => [a, d, c, b]; // texture rows run downwards, card corners upwards

// ---- textures ----
// Leaf pictures in four cells. Near-neutral: the mesh colour tints them.
const CELL = { leaves: [0, 0], bough: [1, 0], frond: [0, 1], weeds: [1, 1] };
const cell = name => { const [a, b] = CELL[name], e = .004; return [a / 2 + e, b / 2 + e, a / 2 + .5 - e, b / 2 + .5 - e]; };
function leafAtlas() {
  const N = 512, c = makeCanvas(N * 2, N * 2), g = c.getContext('2d', { willReadFrequently: true }), rnd = seeded(5);
  const shade = (l, warm = 0) => `rgb(${l * (1 + warm) | 0},${Math.min(255, l * 1.04) | 0},${l * (.82 - warm) | 0})`;
  const leaf = (x, y, len, wide, a, color, vein) => {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = color;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(wide, -len * .45, 0, -len); g.quadraticCurveTo(-wide, -len * .45, 0, 0); g.fill();
    if (vein) { g.strokeStyle = vein; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len * .9); g.stroke(); }
    g.restore();
  };
  const within = (name, draw) => { const [a, b] = CELL[name]; g.save(); g.beginPath(); g.rect(a * N, b * N, N, N); g.clip(); g.translate(a * N, b * N); draw(); g.restore(); };
  within('leaves', () => {
    for (let i = 0; i < 330; i++) { // dark leaves behind, light ones in front
      const k = i / 330, a = rnd() * TAU, r = Math.sqrt(rnd()) * 205 * (1 - .12 * k), l = 92 + 140 * k * (.75 + rnd() * .35);
      leaf(256 + Math.cos(a) * r, 262 + Math.sin(a) * r, 44 + rnd() * 26, 15 + rnd() * 9, rnd() * TAU, shade(Math.min(245, l), rnd() * .1), i % 2 ? shade(Math.min(250, l * 1.14)) : null);
    }
  });
  within('bough', () => {
    g.lineCap = 'round';
    const twig = (x0, y0, x1, y1, dense, size) => {
      g.strokeStyle = '#6a5b48'; g.lineWidth = size * .16; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      const dx = x1 - x0, dy = y1 - y0, a = Math.atan2(dy, dx);
      for (let i = 0; i < dense; i++) {
        const t = rnd(), side = i % 2 ? 1 : -1, b = a + side * (.5 + rnd() * .6), len = size * (1.15 - t * .5) * (.7 + rnd() * .5), x = x0 + dx * t, y = y0 + dy * t;
        g.strokeStyle = shade(100 + 130 * rnd() * (.5 + i / dense * .5)); g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * len, y + Math.sin(b) * len); g.stroke();
      }
    };
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const t = i / 9, y = 490 - t * 400, len = 215 * (1 - t) ** .8 + 26; twig(256, y, 256 + s * len, y - len * .5, 62 - i * 3, 34); }
    twig(256, 510, 256, 26, 120, 38);
  });
  within('frond', () => {
    for (let i = 0; i < 30; i++) for (const s of [-1, 1]) { const t = i / 30, y = 500 - t * 470, len = Math.sin(Math.min(1, t * 1.5 + .25) * Math.PI * .5) * (1 - t) ** .75 * 215 + 10; leaf(256, y, len, 13, s * (1.15 - t * .35), shade(140 + 90 * rnd(), .04), shade(225)); }
    g.strokeStyle = '#b5b98a'; g.lineWidth = 5; g.beginPath(); g.moveTo(256, 512); g.lineTo(256, 24); g.stroke();
  });
  within('weeds', () => {
    for (let i = 0; i < 60; i++) { const x = 256 + (rnd() - .5) * 250; leaf(x, 514, 190 + rnd() * 250, 12 + rnd() * 14, (x - 256) / 380 + (rnd() - .5) * .5, shade(110 + 115 * (i / 60), .03), shade(215)); }
    for (let i = 0; i < 16; i++) { const x = 90 + rnd() * 330, y = 70 + rnd() * 200; g.strokeStyle = shade(150); g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(256 + (x - 256) * .5, 510); g.stroke(); for (let k = 0; k < 6; k++) { g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(x + Math.cos(k) * 9, y + Math.sin(k) * 9, 7, 0, TAU); g.fill(); } }
  });
  const img = g.getImageData(0, 0, N * 2, N * 2), d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 150; d[i + 1] = 156; d[i + 2] = 118; } // leaf colour under the clear parts, so edges do not darken when shrunk
  return img;
}
// Tiling noise: red broad clouds, green pebbles, blue fine grain, alpha cracks.
function noiseMap() {
  const N = 512, out = new Uint8Array(N * N * 4), hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974634777) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
  const value = (cells, seed) => {
    const grid = new Float32Array(cells * cells); for (let i = 0; i < grid.length; i++) grid[i] = hash(i % cells, i / cells | 0, seed);
    const step = cells / N, field = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      const v = y * step, b = v | 0, q = v - b, t = q * q * (3 - 2 * q), r0 = b * cells, r1 = (b + 1) % cells * cells;
      for (let x = 0; x < N; x++) { const u = x * step, a = u | 0, p = u - a, s = p * p * (3 - 2 * p), a1 = (a + 1) % cells, top = grid[r0 + a] + (grid[r0 + a1] - grid[r0 + a]) * s, low = grid[r1 + a] + (grid[r1 + a1] - grid[r1 + a]) * s; field[y * N + x] = top + (low - top) * t; }
    }
    return field;
  };
  const sum = (from, octaves, seed) => { const f = new Float32Array(N * N); let amp = .5, total = 0; for (let o = 0; o < octaves; o++) { const v = value(from << o, seed + o); for (let i = 0; i < f.length; i++) f[i] += v[i] * amp; total += amp; amp *= .5; } for (let i = 0; i < f.length; i++) f[i] /= total; return f; };
  const worley = (cells, seed) => { // [nearest, second nearest minus nearest]
    const f1 = new Float32Array(N * N), gap = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N * cells, v = y / N * cells, a = u | 0, b = v | 0; let near = 9, next = 9;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = (a + i + cells) % cells, q = (b + j + cells) % cells, dx = a + i + hash(p, q, seed) - u, dy = b + j + hash(p, q, seed + 1) - v, d = dx * dx + dy * dy; if (d < near) { next = near; near = d; } else if (d < next) next = d; }
      f1[y * N + x] = Math.sqrt(near); gap[y * N + x] = Math.sqrt(next) - Math.sqrt(near);
    }
    return [f1, gap];
  };
  const broad = sum(4, 6, 1), fine = sum(32, 4, 20), [pebble] = worley(26, 40), [, crack] = worley(9, 50);
  for (let i = 0; i < N * N; i++) { out[i * 4] = broad[i] * 255; out[i * 4 + 1] = Math.min(1, pebble[i]) * 255; out[i * 4 + 2] = fine[i] * 255; out[i * 4 + 3] = Math.min(1, crack[i] * 1.6) * 255; }
  return { size: N, data: out };
}

// ---- trees ----
function broadleaf(seed, tall = 1) {
  const m = mesh(), r = seeded(seed * 31 + 7), crown = [], lean = (r() - .5) * .2, H = 1.25 * tall, bark = { mat: MAT.BARK, color: '#6b5440' };
  m.lathe(0, 0, 0, [[.3, -.1], [.2, .12], [.145, .45], [.12, H]], { sides: 8, ...bark });
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + r(), d = .3 + r() * .14; m.rod([Math.cos(a) * .1, .04, Math.sin(a) * .1], [Math.cos(a) * d, -.04, Math.sin(a) * d], .09, .03, { sides: 5, ...bark }); }
  const mid = [lean, H + .95, 0];
  crown.push([lean, H + 1.5, 0, .72]);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + r() * .6, d = .62 + r() * .22, y = H + .45 + r() * .65, p = [lean + Math.cos(a) * d, y, Math.sin(a) * d];
    m.rod([0, H * (.7 + r() * .28), 0], [p[0] * .8, p[1] - .1, p[2] * .8], .07, .025, { sides: 5, ...bark });
    crown.push([...p, .5 + r() * .17]);
  }
  for (const [x, y, z, size] of crown) for (let i = 0; i < 34; i++) {
    const a = r() * TAU, up = r() * 1.75 - .75, s = Math.sqrt(Math.max(0, 1 - up * up)), d = norm([Math.cos(a) * s, up, Math.sin(a) * s]), k = size * (.62 + r() * .42), p = [x + d[0] * k, y + d[1] * k * .85, z + d[2] * k];
    const out = norm([p[0] - mid[0], (p[1] - mid[1]) * 1.1 + .25, p[2] - mid[2]]), n = norm(out.map((v, j) => v * .65 + d[j] * .55)), far = Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]);
    const w = .46 + r() * .2;
    m.card(p[0], p[1] - w / 2, p[2], w, w, { mat: MAT.LEAF, uv: cell('leaves'), color: tone('#76894c', .34 + Math.min(1, far / 1.35) ** 2 * .55 + (p[1] - H) * .12), n, sway: .05 + (p[1] - H) * .035, rotY: Math.atan2(d[0], d[2]) + (r() - .5) * 1.1, rotX: -d[1] * .9 + (r() - .5) * .7, rotZ: (r() - .5) * 2 });
  }
  return m;
}
function conifer(seed, height = 4.6) {
  const m = mesh(), r = seeded(seed * 17 + 3), uv = flip(cell('bough'));
  m.lathe(0, 0, 0, [[.24, -.1], [.15, .15], [.11, height * .5], [.01, height * .86]], { sides: 7, mat: MAT.BARK, color: '#5a4636' });
  for (let y = .5, row = 0; y < height - .12; y += .155 + .05 * r(), row++) {
    const t = (y - .5) / (height - .5), reach = (1.16 * (1 - t) ** .85 + .1) * (.86 + r() * .26), count = Math.round(9 - t * 4);
    for (let i = 0; i < count; i++) {
      const a = i / count * TAU + row * 2.4 + r() * .5, c = Math.cos(a), s = Math.sin(a), len = reach * (.8 + r() * .35), drop = .16 + .34 * (1 - t), w = len * .5 + .1;
      const root = [c * .03, y + .08, s * .03], tip = [c * len, y - drop * len, s * len], q = (p, e) => [p[0] - s * w * e, p[1], p[2] + c * w * e];
      m.quad(q(root, -1), q(root, 1), q(tip, 1), q(tip, -1), { mat: MAT.LEAF, uv, color: tone('#6f9256', .34 + .3 * t + .28 * r()), n: norm([c * .75, .62, s * .75]), sway: [.01, .01, .035 + y * .012, .035 + y * .012] });
    }
  }
  m.card(0, height - .42, 0, .34, .52, { mat: MAT.LEAF, uv, color: tone('#6f9256', .75), n: [0, .7, .7], sway: .09 });
  return m;
}

// ---- low plants ----
function bush(seed, berries) {
  const m = mesh(), r = seeded(seed * 13 + 1);
  for (let i = 0; i < 64; i++) {
    const a = r() * TAU, up = r(), s = Math.sqrt(1 - up * up), p = [Math.cos(a) * s * .4, .08 + up * .46, Math.sin(a) * s * .36], w = .26 + r() * .14;
    m.card(p[0], p[1] - w * .4, p[2], w, w, { mat: MAT.LEAF, uv: cell('leaves'), color: tone('#7d9a42', .3 + up * .5 + r() * .12), n: norm([p[0], p[1] + .12, p[2]]), sway: .02 + up * .03, rotY: a + r(), rotX: -up * .8 });
  }
  if (berries) for (let i = 0; i < 16; i++) { const a = r() * TAU, up = .15 + r() * .75, s = Math.sqrt(1 - up * up); m.blob(Math.cos(a) * s * .5, .1 + up * .56, Math.sin(a) * s * .46, .032, .032, .032, { detail: 1, mat: MAT.PETAL }); }
  return m;
}
function fern(seed) {
  const m = mesh(), r = seeded(seed + 60), [u0, v0, u1, v1] = cell('frond'), vm = (v0 + v1) / 2;
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * TAU + r() * .5, c = Math.cos(a), s = Math.sin(a), len = .42 + r() * .16, w = .13, up = .3 + r() * .14, k = .5 + r() * .3;
    const P = [0, .5, 1].map(t => [c * len * t, up * Math.sin(t * 2.2), s * len * t]), q = (p, e) => [p[0] - s * w * e, p[1], p[2] + c * w * e], n = norm([c * .4, 1, s * .4]);
    m.quad(q(P[0], -1), q(P[0], 1), q(P[1], 1), q(P[1], -1), { mat: MAT.LEAF, color: tone('#74953c', k), n, uv: [u0, v1, u1, vm], sway: [0, 0, .02, .02] });
    m.quad(q(P[1], -1), q(P[1], 1), q(P[2], 1), q(P[2], -1), { mat: MAT.LEAF, color: tone('#74953c', k * 1.2), n, uv: [u0, vm, u1, v0], sway: [.02, .02, .05, .05] });
  }
  return m;
}
function weeds(seed) {
  const m = mesh(), r = seeded(seed + 90);
  for (let i = 0; i < 4; i++) m.card((r() - .5) * .2, -.02, (r() - .5) * .2, .5, .42 + r() * .16, { mat: MAT.LEAF, uv: flip(cell('weeds')), color: tone('#7f8f52', .5 + r() * .2), n: norm([0, 1, .5]), sway: .07, rotY: i * Math.PI / 4 + r() * .4 });
  return m;
}
function flower(seed) { // the petals take their colour from each copy
  const m = mesh(), r = seeded(seed + 30);
  for (let k = 0; k < 3; k++) {
    const x = (r() - .5) * .22, z = (r() - .5) * .22, h = .17 + r() * .15, n = 5 + k % 2, size = .042 + r() * .016;
    m.rod([x * .7, 0, z * .7], [x, h, z], .007, .006, { sides: 3, color: '#5d7f32', sway: .02 });
    for (let i = 0; i < n; i++) { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), b = size * .62; m.quad([x, h, z], [x + c * size - s * b, h + .018, z + s * size + c * b], [x + c * size * 1.75, h + .026, z + s * size * 1.75], [x + c * size + s * b, h + .018, z + s * size - c * b], { mat: MAT.PETAL, n: norm([c * .3, 1, s * .3 + .3]), sway: .03 }); }
    m.blob(x, h + .02, z, .02, .014, .02, { detail: 1, color: '#e2a92c', sway: .03 });
  }
  return m;
}
function reeds(seed) {
  const m = mesh(), r = seeded(seed + 70);
  for (let i = 0; i < 18; i++) {
    const x = (r() - .5) * .8, z = (r() - .5) * .7, h = .7 + r() * .6, a = r() * TAU, lean = .05 + r() * .22, w = .022, c = Math.cos(a), s = Math.sin(a), tip = [x + c * lean, h, z + s * lean];
    m.quad([x - s * w, -.45, z + c * w], [x + s * w, -.45, z - c * w], [tip[0] + s * w * .2, h, tip[2] - c * w * .2], [tip[0] - s * w * .2, h, tip[2] + c * w * .2], { color: tone('#7f9645', .6 + r() * .5), n: norm([c * .3, .6, .7]), sway: [0, 0, .11, .11] });
    if (i % 4 === 0) m.cyl(tip[0], h - .08, tip[2], .03, .026, .2, { sides: 6, color: '#6a4426', sway: .11 });
  }
  return m;
}
function lily(seed) {
  const m = mesh(), r = seeded(seed + 80);
  for (let k = 0; k < 3; k++) {
    const x = (r() - .5) * .6, z = (r() - .5) * .6, R = .15 + r() * .1, turn = r() * TAU;
    for (let i = 0; i < 11; i++) { const a = turn + i / 12 * TAU, b = turn + (i + 1) / 12 * TAU; m.tri([x, .006, z], [x + Math.cos(b) * R, .014, z + Math.sin(b) * R], [x + Math.cos(a) * R, .014, z + Math.sin(a) * R], { color: tone('#5f8a3a', .7 + .3 * r()), n: [0, 1, 0] }); }
    if (k === seed % 3) for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + ring * .4, c = Math.cos(a), s = Math.sin(a), w = .03, o = .05 + (1 - ring) * .045, up = .05 + ring * .03; m.quad([x, .02, z], [x + c * o * .6 - s * w, up * .7, z + s * o * .6 + c * w], [x + c * o, up + .02, z + s * o], [x + c * o * .6 + s * w, up * .7, z + s * o * .6 - c * w], { color: ring ? '#fff0f4' : '#e9a3bd', n: norm([c * .4, 1, s * .4]) }); }
  }
  return m;
}

// ---- stone ----
const rock = (seed, detail = 3) => mesh().blob(0, .16, 0, .52, .4, .44, { seed: seed * 5 + 1, cuts: 9, rough: .14, detail, mat: MAT.ROCK, color: ['#8f8b84', '#867f78', '#989287'][seed % 3] });
function pebbles(seed) {
  const m = mesh(), r = seeded(seed + 11);
  for (let i = 0; i < 6; i++) { const s = .035 + r() * .07; m.blob((r() - .5) * .8, s * .3, (r() - .5) * .8, s * 1.3, s * .8, s, { seed: seed * 9 + i, cuts: 4, rough: .1, detail: 1, mat: MAT.ROCK, color: '#908a80', rotY: r() * TAU }); }
  return m;
}
function cliff(seed, detail = 3) { // one tile of rock wall
  const m = mesh(), r = seeded(seed * 3 + 2);
  m.blob(0, .55, 0, .86, 1.5 + r() * .35, .82, { seed: seed * 7 + 2, cuts: 12, rough: .16, detail, mat: MAT.ROCK, color: '#8a8177' });
  m.blob((r() - .5) * .7, .1, .42, .5, .6 + r() * .3, .42, { seed: seed * 7 + 3, cuts: 9, rough: .15, detail: detail - 1, mat: MAT.ROCK, color: '#80776d' });
  return m;
}
function cave() { // a dark mouth between boulders
  const m = mesh();
  for (const s of [-1, 1]) { m.blob(s * .78, .5, .05, .42, 1.2, .5, { seed: 60 + s, cuts: 9, rough: .14, detail: 3, mat: MAT.ROCK, color: '#8a8177' }); m.blob(s * .45, 1.55, .02, .5, .4, .5, { seed: 70 + s, cuts: 8, rough: .14, detail: 3, mat: MAT.ROCK, color: '#80776d' }); }
  m.quad([-.7, -.1, -.1], [.7, -.1, -.1], [.7, 1.6, -.1], [-.7, 1.6, -.1], { color: '#050508' });
  return m;
}
// Walls of separate worn blocks, so light catches every edge.
function masonry(m, r, x, y, z, w, h, d, { size = .42, ragged = 0 } = {}) {
  const rows = Math.max(1, Math.round(h / (size * .62))), rh = h / rows;
  for (let j = 0; j < rows; j++) {
    const n = Math.max(1, Math.round(w / size)), shift = j % 2 && n > 1 ? .5 : 0;
    for (let i = 0; i < n + (shift ? 1 : 0); i++) {
      const a = Math.max(0, (i - shift) / n), b = Math.min(1, (i + 1 - shift) / n), edge = Math.abs(a + b - 1);
      if (ragged && j / rows > 1 - ragged * (.25 + .9 * noise3(i * .7 + x * 3, 1, z)) * (.6 + edge * .6)) continue;
      m.box(x + ((a + b) / 2 - .5) * w, y + j * rh, z, (b - a) * w - .018, rh - .014, d * (.94 + r() * .1), { mat: MAT.ROCK, color: tone(['#a39b8b', '#968e80', '#aea694', '#8c8679'][r() * 4 | 0], .85 + r() * .2), rotY: (r() - .5) * .03, taper: .985 });
    }
  }
}
function ivy(m, r, x, y, z, w, h, n) {
  for (let i = 0; i < n; i++) { const s = .24 + r() * .2; m.card(x + (r() - .5) * w, y - r() * r() * h, z + .04 + r() * .05, s, s, { mat: MAT.LEAF, uv: cell('leaves'), color: tone('#728f3c', .5 + r() * .4), n: norm([(r() - .5) * .6, .5, 1]), rotZ: r() * TAU, sway: .015 }); }
}
const rubble = (m, r, n, w, z) => { for (let i = 0; i < n; i++) m.box((r() - .5) * w, -.07, z + r() * 1.1, .3 + r() * .28, .2 + r() * .14, .28 + r() * .16, { mat: MAT.ROCK, color: '#9b9384', rotY: r() * TAU, rotZ: (r() - .5) * .5 }); };
function arch(seed = 1) { // the tall broken gateway
  const m = mesh(), r = seeded(seed * 41);
  const gate = (x, z, span, high, thick, ragged) => {
    for (const s of [-1, 1]) {
      const px = x + s * (span / 2 + thick / 2);
      masonry(m, r, px, 0, z, thick, high, thick * .95, { size: .46 });
      m.box(px, high, z, thick * 1.22, .16, thick * 1.15, { mat: MAT.ROCK, color: '#b0a898' });
      m.box(px, 0, z, thick * 1.3, .3, thick * 1.25, { mat: MAT.ROCK, color: '#958d7e' });
    }
    const R = span / 2 + .2, n = Math.round(R * 7.5);
    for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI; m.box(x + Math.cos(a) * R, high + .16 + Math.sin(a) * R, z, .44, Math.PI * R / n * .95, thick * .86, { mat: MAT.ROCK, color: tone('#a69e8e', .85 + r() * .25), rotZ: a }); }
    masonry(m, r, x, high + .2 + R + .12, z, span + thick * 2.1, .95, thick * .8, { size: .5, ragged });
    for (const s of [-1, 1]) masonry(m, r, x + s * (span / 2 + thick * .55), high + .16, z, thick * .95, R + .12, thick * .76, { size: .4 });
  };
  gate(0, 0, 1.5, 3.6, .78, .75);
  gate(-2.3, .1, 1.15, 1.7, .55, 1.1);
  masonry(m, r, 2.1, 0, .05, 1.5, 1.5, .5, { ragged: 1.2 });
  ivy(m, r, -1.1, 3.7, .42, .7, 2.6, 46); ivy(m, r, 1.2, 2.3, .42, .7, 2, 30); ivy(m, r, -2.5, 2.7, .34, 1.8, 1, 30);
  rubble(m, r, 12, 7, .7);
  return m;
}
function wall(seed = 1, w = 4.2, h = 3.4) {
  const m = mesh(), r = seeded(seed * 23);
  masonry(m, r, 0, 0, 0, w, h, .8, { size: .62, ragged: .62 });
  ivy(m, r, -w * .3, h * .86, .42, w * .4, h * .7, 40); ivy(m, r, w * .25, h * .5, .42, w * .3, h * .5, 22);
  rubble(m, r, 7, w * 1.2, .7);
  return m;
}
function column(seed = 1) {
  const m = mesh(), r = seeded(seed * 29), h = 1.3 + r() * 1.5;
  m.box(0, 0, 0, .8, .18, .8, { mat: MAT.ROCK, color: '#9a9283' });
  for (let y = .18; y < h; y += .42) m.cyl((r() - .5) * .03, y, (r() - .5) * .03, .29, .285, .41, { sides: 14, mat: MAT.ROCK, color: tone('#aaa292', .85 + r() * .2), rotY: r() * TAU });
  return m;
}

// ---- houses ----
// Five tiles wide, four deep. The origin is the middle of the footprint; the door is in the third column of the front row.
let labels = null;
const labelRows = {};
const labelMap = () => labels ??= makeCanvas(256, 512);
function labelRow(text) {
  if (text in labelRows) return labelRows[text];
  const n = Object.keys(labelRows).length, g = labelMap().getContext('2d'), small = makeCanvas(64, 12), s = small.getContext('2d');
  s.fillStyle = '#e8d3a2'; s.fillRect(0, 0, 64, 12);
  drawText(s, text, 32 - (textWidth(text) >> 1), 2, '#3a2a2c', null);
  g.imageSmoothingEnabled = false;
  g.drawImage(small, 0, n * 48, 256, 48);
  return labelRows[text] = n;
}
function house({ roof, label: text }) {
  const m = mesh(), r = seeded(text.length * 7 + text.charCodeAt(0)), W = 4.5, D = 2.75, H = 1.75, front = 1.12, back = front - D, zc = (front + back) / 2, wood = { mat: MAT.WOOD, color: '#5e412c' };
  m.box(0, -.1, zc, W + .16, .5, D + .16, { mat: MAT.BRICK, color: '#8d867c' });
  m.box(0, .4, zc, W, H - .4, D, { mat: MAT.PLASTER, color: '#e6d7b8' });
  for (const x of [-W / 2, W / 2]) for (const z of [front, back]) m.box(x, .38, z, .17, H - .3, .17, wood);
  for (const z of [front, back]) { m.box(0, .38, z, W, .12, .1, wood); m.box(0, H - .14, z, W + .1, .15, .14, wood); }
  for (const x of [-1.02, 1.02]) m.box(x, .4, front, .12, H - .5, .09, wood);
  // roof: two slopes with a thick edge; the gable ends are plaster
  const rise = 1.42, ez = D / 2 + .42, ex = W / 2 + .34, y0 = H - .16, slope = Math.hypot(ez, rise + .16), tiles = { mat: MAT.ROOF, color: roof };
  for (const s of [1, -1]) {
    const a = [-ex * s, y0, zc + ez * s], b = [ex * s, y0, zc + ez * s], c = [ex * s, H + rise, zc], d = [-ex * s, H + rise, zc], lift = p => [p[0], p[1] + .09, p[2]];
    m.quad(lift(a), lift(b), lift(c), lift(d), { ...tiles, uv: [0, 0, ex * 2, slope] });
    m.quad(a, b, lift(b), lift(a), { mat: MAT.WOOD, color: '#4e3526' });
    m.quad(d, c, b, a, { mat: MAT.WOOD, color: '#6a4c36' });
  }
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - .01), P = [[x, H - .05, zc + D / 2], [x, H - .05, zc - D / 2], [x, H + rise - .1, zc]];
    m.tri(...(s > 0 ? P : [P[1], P[0], P[2]]), { mat: MAT.PLASTER, color: '#dccba8' });
    for (const e of [-1, 1]) m.rod([s * (ex + .02), y0 + .04, zc + ez * e], [s * (ex + .02), H + rise + .06, zc], .06, .06, { ...wood, sides: 4 });
  }
  m.rod([-ex - .05, H + rise + .1, zc], [ex + .05, H + rise + .1, zc], .085, .085, { sides: 8, ...tiles });
  // door and step
  m.box(0, -.05, front + .22, 1.15, .14, .5, { mat: MAT.BRICK, color: '#9a9388' });
  m.box(0, .08, front + .02, .86, 1.28, .12, wood); m.box(0, .09, front + .06, .66, 1.16, .07, { mat: MAT.WOOD, color: '#8a5a34' });
  m.box(0, .86, front + .1, .34, .24, .015, { mat: MAT.GLASS, color: '#86a9b8' }); m.blob(.22, .62, front + .12, .035, .035, .035, { detail: 1, mat: MAT.METAL, color: '#b89a4a' });
  // windows with shutters and flower boxes
  for (const x of [-1.6, 1.6]) {
    m.box(x, .72, front + .02, .72, .68, .08, wood); m.box(x, .77, front + .045, .58, .57, .05, { mat: MAT.GLASS, color: '#7fa3b4' });
    m.box(x, .77, front + .075, .035, .57, .02, wood); m.box(x, 1.04, front + .075, .58, .035, .02, wood);
    for (const s of [-1, 1]) m.box(x + s * .47, .74, front + .05, .21, .63, .05, { mat: MAT.WOOD, color: roof });
    m.box(x, .58, front + .13, .84, .13, .18, { mat: MAT.WOOD, color: '#7a5236' });
    for (let i = 0; i < 9; i++) {
      m.card(x - .36 + i * .09, .66, front + .13, .17, .17, { mat: MAT.LEAF, uv: cell('leaves'), color: tone('#7a9a40', .7), n: [0, .7, .7], rotY: r() });
      if (i % 2) m.blob(x - .36 + i * .09, .82, front + .18, .035, .035, .035, { detail: 1, color: ['#e2657a', '#f0c24a', '#f2ece0'][i % 3] });
    }
  }
  // hanging name board
  const v = labelRow(text) * 48 / 512, len = Math.max(.9, (textWidth(text) + 6) / 64 * 2.3), y = H - .06, z = front + .5, u = len / 2.3 / 2;
  m.box(0, y, z, len + .1, .5, .06, wood);
  m.quad([-len / 2, y + .04, z + .035], [len / 2, y + .04, z + .035], [len / 2, y + .46, z + .035], [-len / 2, y + .46, z + .035], { mat: 13, uv: [.5 - u, v + 47 / 512, .5 + u, v + 1 / 512] });
  for (const s of [-1, 1]) m.box(s * len * .4, y + .5, z - .12, .03, .16, .03, { mat: MAT.METAL, color: '#3a3f4c' });
  m.box(1.35, H + .3, zc - .25, .5, 1.75, .5, { mat: MAT.BRICK, color: '#94796a' }); m.box(1.35, H + 2.05, zc - .25, .6, .12, .6, { mat: MAT.BRICK, color: '#857a70' });
  return m;
}
return { leafAtlas, noiseMap, labelMap, broadleaf, conifer, bush, fern, weeds, flower, reeds, lily, rock, pebbles, cliff, cave, arch, wall, column, house };
})();
