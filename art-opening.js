// The opening film and Ignarok. He is a small 3D model, rasterised here at pixel size, lit every frame and then
// reduced to short colour ramps with ordered dithering, so wings, jaw and firelight can all move freely.
const { OPENING, drawOpening, legendSprite } = (() => {

const W = 240, H = 160, N = W * H, PI = Math.PI;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = v => v * v * (3 - 2 * v);
const swell = (t, a, b, c, d) => ease(span(t, a, b)) * (1 - ease(span(t, c, d))); // up from a to b, down from c to d
const hash = (a, b = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
};
const rgb = s => (255 << 24 | parseInt(s.slice(4, 6), 16) << 16 | parseInt(s.slice(2, 4), 16) << 8 | parseInt(s.slice(0, 2), 16)) >>> 0;
const pal = s => Uint32Array.from(s.split(' '), rgb);
const store = {};
const once = (key, make) => store[key] ||= make();

const DITHER = Float32Array.from({ length: 64 }, (_, i) => { // 8x8 ordered dither, -0.5 .. 0.5
  let v = 0;
  for (let b = 0; b < 3; b++) v = v << 2 | ((i >> b ^ i >> 3 + b) & 1) << 1 | i >> 3 + b & 1;
  return v / 64 - .49;
});
const dith = (x, y) => DITHER[(y & 7) << 3 | x & 7];

// ---------- textures, each 256x256 and seamless ----------
const cloudy = () => once('cloudy', () => {
  const out = new Float32Array(65536);
  for (let o = 0, amp = .5; o < 5; o++, amp *= .5) {
    const p = 4 << o, grid = Float32Array.from({ length: p * p }, (_, i) => hash(i, o + 77));
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const fx = x * p / 256, fy = y * p / 256, ix = fx | 0, iy = fy | 0, sx = ease(fx - ix), sy = ease(fy - iy), jx = (ix + 1) % p, jy = (iy + 1) % p * p;
      out[y << 8 | x] += amp * lerp(lerp(grid[iy * p + ix], grid[iy * p + jx], sx), lerp(grid[jy + ix], grid[jy + jx], sx), sy);
    }
  }
  return out.map(v => clamp((v - .485) * 1.7 + .5));
});
const noise = (x, y) => { // smooth lookup
  const t = cloudy(), ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const a = (iy & 255) << 8, b = (iy + 1 & 255) << 8, l = ix & 255, r = ix + 1 & 255;
  return lerp(lerp(t[a | l], t[a | r], fx), lerp(t[b | l], t[b | r], fx), fy);
};
// obsidian: broken into shards. gap = distance to the nearest edge, tx and ty = how each shard is tilted
const shards = () => once('shards', () => {
  const n = 9, c = 256 / n, gap = new Float32Array(65536), tx = new Float32Array(65536), ty = new Float32Array(65536);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    let d1 = 1e9, d2 = 1e9, id = 0;
    const gx = x / c | 0, gy = y / c | 0;
    for (let j = gy - 1; j <= gy + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
      const k = (i + n) % n + (j + n) % n * n, d = Math.hypot((i + .1 + .8 * hash(k, 1)) * c - x, (j + .1 + .8 * hash(k, 2)) * c - y);
      if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) d2 = d;
    }
    const o = y << 8 | x;
    gap[o] = (d2 - d1) / c; tx[o] = hash(id, 3) - .5; ty[o] = hash(id, 4) - .5;
  }
  return { gap, tx, ty };
});
// wing skin: 64 steps along the fingers by 64 a panel. 0 is a hole, otherwise brightness
const PANELS = 32;
const skin = () => once('skin', () => {
  const w = 64 * PANELS, s = new Float32Array(w * 64);
  for (let p = 0; p < PANELS; p++) {
    const cuts = [0, 1, 2].map(i => [.2 + .6 * hash(p, i), .05 + .07 * hash(p, i + 5), .12 + .42 * hash(p, i + 9) ** 2]);
    const holes = [0, 1, 2].map(i => [.22 + .56 * hash(p, i + 20), .45 + .4 * hash(p, i + 25), .03 + .07 * hash(p, i + 30), .04 + .09 * hash(p, i + 35)]).slice(0, 1 + p % 3);
    for (let i = 0; i < 64; i++) for (let k = 0; k < 64; k++) {
      const b = i / 63, a = k / 63, wob = (noise(i * 3 + p * 70, k * 3) - .5) * .16;
      let edge = 1 - .09 * noise(i * 9 + p * 40, p * 31) - .05 * hash(i >> 1, p);
      for (const [c, r, d] of cuts) edge = Math.min(edge, 1 - d * Math.max(0, 1 - Math.abs(b + wob * .5 - c) / r));
      let v = (.62 + (noise(i * 2 + p * 50, k * 2) - .5) * .7) * (.45 + .65 * Math.sin(PI * b));
      const mid = b + wob - .5, vein = Math.min(Math.abs(mid), Math.abs(mid - (a - .35) * .5) + (a < .35), Math.abs(mid + (a - .5) * .55) + (a < .5));
      if (vein < .03) v *= .5;
      for (const [x, y, rx, ry] of holes) { const d = Math.hypot((b + wob * .4 - x) / rx, (a + wob * .6 - y) / ry); if (d < 1) v = -1; else if (d < 1.5) v *= .45; }
      if (a > edge - .05) v *= .5;
      s[k * w + p * 64 + i] = a > edge || v < 0 ? 0 : clamp(v, .04);
    }
  }
  return s;
});

// ---------- 3D: matrices are three rows then a shift; x right, y up, z towards us ----------
const put = (M, x, y, z) => [M[0] * x + M[1] * y + M[2] * z + M[9], M[3] * x + M[4] * y + M[5] * z + M[10], M[6] * x + M[7] * y + M[8] * z + M[11]];
const mul = (A, B) => {
  const r = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]);
  return [...r, ...put(A, B[9], B[10], B[11])];
};
const move = (x, y, z) => [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z];
const turn = (a, make) => make(Math.cos(a), Math.sin(a));
const spinX = a => turn(a, (c, s) => [1, 0, 0, 0, c, -s, 0, s, c, 0, 0, 0]); // plus = nose down
const spinY = a => turn(a, (c, s) => [c, 0, s, 0, 1, 0, -s, 0, c, 0, 0, 0]); // plus = towards the right
const spinZ = a => turn(a, (c, s) => [c, -s, 0, s, c, 0, 0, 0, 1, 0, 0, 0]);
const chain = (...m) => m.reduce(mul);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const eye = { x: 120, y: 80, s: 33, p: .07 }; // camera: screen centre, pixels a unit, perspective
const project = q => { const k = eye.s / (1 - q[2] * eye.p); return [eye.x + q[0] * k, eye.y - q[1] * k, q[2] * eye.s]; };

const SHARD = 1, HORN = 2, SKIN = 3, MAW = 4, TOOTH = 5, TONGUE = 6, EYE = 7, BELLY = 8, PIT = 9;
const FACET = [0, .8, .35, .25, .4, .5, .2, 0, .7, 1]; // how flat each material's faces look

// a mesh is vertices (x y z, normal, u v) and triangles (three vertices and a material)
let mesh;
const model = build => { const old = mesh, m = mesh = { v: [], t: [] }; build(); mesh = old; return m; };
const vert = (p, n, u, v) => mesh.v.push([p[0], p[1], p[2], n[0], n[1], n[2], u, v]) - 1;
const face = (a, b, c, m) => mesh.t.push(a, b, c, m);

// smooth path through points of any dimension
function smooth(pts, steps) {
  const r = [], n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[Math.max(i - 1, 0)], b = pts[i], c = pts[i + 1], d = pts[Math.min(i + 2, n - 1)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      r.push(b.map((v, j) => .5 * (2 * v + (c[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t * t + (3 * v - a[j] - 3 * c[j] + d[j]) * t ** 3)));
    }
  }
  r.push(pts[n - 1]);
  return r;
}
// a limb: each point is x y z, side radius, front radius. `front` is the direction of the front radius
function tube(pts, sides, mat, { uv = 1, front = [0, 0, 1], belly = 0, part = false } = {}) {
  let F = front, len = 0, before;
  const wrap = part ? 1 : Math.max(1, Math.round(pts[pts.length >> 1][3] * 6 * uv));
  pts.forEach((p, i) => {
    const T = unit(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])), A = unit(cross(T, F)), B = cross(A, T);
    F = B;
    if (i) len += Math.hypot(...sub(p, pts[i - 1]));
    const thin = part ? .002 : .5 / eye.s, rx = Math.max(p[3], thin), rz = Math.max(p[4] ?? p[3], thin), ring = [];
    for (let k = 0; k <= sides; k++) { // starts and ends at the middle of the front
      const a = (k / sides + .25) * 2 * PI, c = Math.cos(a), s = Math.sin(a);
      ring.push(vert([0, 1, 2].map(j => p[j] + A[j] * c * rx + B[j] * s * rz), unit([0, 1, 2].map(j => A[j] * c / rx + B[j] * s / rz)), part ? i / (pts.length - 1) : len * uv, k / sides * wrap));
    }
    if (i) for (let k = 0; k < sides; k++) {
      const mid = (k + .5) / sides, m = belly && Math.min(mid, 1 - mid) < belly ? BELLY : mat;
      face(before[k], before[k + 1], ring[k], m); face(before[k + 1], ring[k + 1], ring[k], m);
    }
    before = ring;
  });
}
const spike = (a, b, r, mat = HORN, sides = 5) => tube([[...a, r], [...a.map((v, i) => lerp(v, b[i], .55)), r * .62], [...b, .001]], sides, mat, { part: true, front: Math.abs(b[2] - a[2]) > Math.abs(b[1] - a[1]) ? [0, 1, 0] : [0, 0, 1] });
const fang = (a, b, r) => tube([[...a, r], [lerp(a[0], b[0], .5), lerp(a[1], b[1], .5), lerp(a[2], b[2], .5) + r * .9, r * .68], [...b, .001]], 5, TOOTH, { part: true });
const lump = (x, y, z, rx, ry, rz) => tube([-.98, -.75, -.3, .3, .75, .98].map(k => [x, y + ry * k, z, rx * Math.sqrt(1 - k * k), rz * Math.sqrt(1 - k * k)]), 8, SHARD);
const pair = build => { build(1); build(-1); };

// ---------- head, facing +z, about 1.2 long ----------
// a z, then half an outline from the top middle, over the side, to the bottom middle
const SKULL = [
  [-.5, [0, .17], [.1, .16], [.17, .1], [.19, 0], [.15, -.1], [.08, -.14], [0, -.15]],
  [-.28, [0, .27], [.13, .26], [.25, .15], [.29, .01], [.23, -.1], [.1, -.12], [0, -.12]],
  [-.06, [0, .29], [.15, .3], [.25, .17], [.3, .03], [.23, -.1], [.1, -.08], [0, -.08]],
  [.1, [0, .25], [.14, .27], [.19, .15], [.25, .03], [.21, -.09], [.1, -.05], [0, -.05]],
  [.24, [0, .18], [.07, .19], [.12, .11], [.18, .01], [.175, -.08], [.08, -.04], [0, -.04]],
  [.42, [0, .13], [.05, .14], [.11, .08], [.15, 0], [.145, -.1], [.07, -.05], [0, -.05]],
  [.58, [0, .14], [.06, .15], [.12, .09], [.135, 0], [.125, -.1], [.06, -.06], [0, -.06]],
  [.7, [0, .1], [.05, .1], [.085, .05], [.1, -.02], [.09, -.13], [.04, -.1], [0, -.1]],
  [.77, [0, .01], [.02, .01], [.04, -.02], [.05, -.06], [.035, -.17], [.015, -.15], [0, -.15]],
  [.79, ...Array(7).fill([0, -.07])]];
const JAW = [
  [-.24, [0, -.12], [.1, -.12], [.18, -.08], [.22, -.16], [.14, -.25], [0, -.25]],
  [-.02, [0, -.15], [.11, -.14], [.18, -.1], [.22, -.19], [.14, -.31], [0, -.3]],
  [.2, [0, -.16], [.08, -.14], [.14, -.09], [.165, -.17], [.1, -.27], [0, -.28]],
  [.42, [0, -.15], [.07, -.13], [.12, -.1], [.135, -.16], [.08, -.23], [0, -.25]],
  [.58, [0, -.14], [.05, -.13], [.09, -.1], [.11, -.15], [.07, -.24], [0, -.27]],
  [.67, [0, -.14], [.02, -.13], [.05, -.11], [.06, -.15], [.03, -.22], [0, -.23]],
  [.69, ...Array(6).fill([0, -.17])]];
function loft(sections, inner) { // inner(i): is strip i the inside of the mouth?
  pair(side => {
    const rows = sections.map(([z, ...pts]) => {
      let v = 0;
      return pts.map(([x, y], i) => {
        if (i) v += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = i && i < pts.length - 1 ? unit([a[1] - b[1], b[0] - a[0], 0]) : [0, i ? -1 : 1, 0];
        return { p: [x * side, y, z], n: [n[0] * side, n[1], 0], u: z * 1.25 + 1, v: v * 1.25 + (side > 0 ? .5 : 0) };
      });
    });
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j].length; i++) {
      const m = inner(i) ? MAW : SHARD, q = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]].map(a => vert(a.p, inner(i) ? [0, sections === JAW ? 1 : -1, 0] : a.n, a.u, a.v));
      face(q[0], q[1], q[2], m); face(q[1], q[3], q[2], m);
    }
  });
}
const along = (sections, i, z) => { // a point on outline i at depth z
  let k = 0;
  while (k < sections.length - 2 && sections[k + 1][0] < z) k++;
  const a = sections[k], b = sections[k + 1], t = (z - a[0]) / (b[0] - a[0]);
  return [lerp(a[i + 1][0], b[i + 1][0], t), lerp(a[i + 1][1], b[i + 1][1], t)];
};
const plate = (corners, n, m) => { const q = corners.map((p, i) => vert(p, n, i & 1 ? 1 : -1, i & 2 ? 1 : -1)); face(q[0], q[1], q[2], m); face(q[1], q[3], q[2], m); };
const FOUR = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const skull = () => once('skull', () => model(() => {
  loft(SKULL, i => i >= 4);
  pair(s => {
    const ridge = (...p) => tube(smooth(p.map(([x, ...q]) => [x * s, ...q]), 2), 5, SHARD, { front: [0, 1, 0] });
    const curve = (r, ...p) => tube(smooth(p.map(([x, y, z], i) => [x * s, y, z, r * (1 - i / (p.length - 1)) + .004]), 3), 6, HORN, { part: true, front: [0, 1, 0] });
    ridge([.07, .155, .36, .02], [.15, .2, .22, .045], [.235, .245, .06, .055], [.27, .3, -.16, .05]); // heavy brow
    ridge([.19, 0, .3, .012], [.255, .035, .14, .035], [.3, .03, -.06, .05], [.3, .05, -.28, .03]); // cheekbone
    curve(.085, [.15, .25, -.16], [.25, .46, -.36], [.37, .7, -.46], [.4, .98, -.36]);
    curve(.06, [.25, .16, -.22], [.42, .28, -.48], [.6, .46, -.6], [.68, .66, -.56]);
    curve(.05, [.28, .02, -.24], [.45, 0, -.46], [.62, .08, -.6], [.7, .2, -.62]);
    curve(.04, [.23, -.1, -.22], [.36, -.17, -.42], [.46, -.18, -.58]);
    [[.64, .1], [.55, .16], [.46, .07], [.38, .12], [.3, .07], [.22, .09], [.15, .06]].forEach(([z, l]) => { const [x, y] = along(SKULL, 4, z); fang([x * s * .97, y + .025, z], [x * s * 1.03, y - l * 1.1, z - .02], .016 + l * .11); });
    plate(FOUR.map(([a, b]) => [(.132 - a * .016 - b * .012) * s, .075 + b * .024, .6 + a * .035]), [s, .2, .4], PIT); // nostril
    plate(FOUR.map(([a, b]) => [(.224 - a * .042 - b * .012) * s, .145 + b * .062 - a * .012, .135 + a * .085]), [s * .8, .1, .5], EYE);
  });
  spike([0, .26, -.1], [0, .68, -.34], .07); spike([0, .22, .12], [0, .38, .02], .045); spike([0, .15, .32], [0, .25, .25], .03); spike([0, .13, .52], [0, .22, .48], .026);
}));
const jaw = () => once('jaw', () => model(() => {
  loft(JAW, i => i < 2);
  pair(s => {
    [[.58, .12], [.49, .06], [.41, .1], [.33, .06], [.25, .08], [.17, .05]].forEach(([z, l]) => { const [x, y] = along(JAW, 2, z); fang([x * s * .9, y - .025, z], [x * s * .95, y + l * 1.1, z - .015], .015 + l * .1); });
    spike([.19 * s, -.2, .02], [.3 * s, -.3, -.12], .03); spike([.14 * s, -.24, .22], [.21 * s, -.34, .12], .024);
  });
  spike([0, -.24, .56], [0, -.4, .55], .035); spike([0, -.26, .34], [0, -.37, .3], .026);
  tube(smooth([[0, -.15, -.1, .08, .03], [0, -.115, .12, .075, .03], [0, -.09, .32, .06, .025], [0, -.05, .48, .035, .018], [0, .02, .56, .006, .006]], 3), 6, TONGUE, { front: [0, 1, 0] });
}));
const HINGE = [0, -.09, -.16];

// ---------- body ----------
const rad = d => d * PI / 180;
const REST = { open: 1, beat: 0, lift: .5, pitch: 0, turn: 0, jaw: 0, sway: 0, breath: 0, flying: false };
// where the neck and head go, shared by the picture and by the fire that leaves the mouth
function neckOf(q) {
  const y = q.lift, end = [q.turn * .22, lerp(1.28, 1.72, y), lerp(.62, -.02, y)];
  const path = smooth([[0, .52 + q.breath * .02, .06, .42, .38], [q.turn * -.02, .93, lerp(.1, -.12, y), .32, .33], [q.turn * .08, lerp(1.22, 1.35, y), lerp(.24, -.16, y), .25, .27], [...end, .22, .23]], 4);
  return { path, head: chain(move(...end), spinY(q.turn), spinX(q.pitch), GROW, move(0, .03, .36)) };
}
const GROW = [1.3, 0, 0, 0, 1.3, 0, 0, 0, 1.3, 0, 0, 0]; // the head is drawn large so his face reads at any size
const jawOf = (head, open) => chain(head, move(...HINGE), spinX(open), move(...HINGE.map(v => -v)));

function wing(s, o) {
  const bend = (i, lag) => rad(lerp(o.shut[i], o.wide[i], o.open) + Math.sin(o.beat - lag) * o.swing * o.open);
  const step = (p, a, l, z) => [p[0] + Math.cos(a) * l * s, p[1] + Math.sin(a) * l, p[2] + z];
  const S = [o.at[0] * s, o.at[1], o.at[2]], E = step(S, bend(0, 0), o.len[0], -.12), K = step(E, bend(1, .5), o.len[1], .16 - .2 * Math.cos(o.beat - .6) * o.open);
  const D = [o.down[0] * s, o.down[1], o.down[2]], r = o.r, puff = Math.cos(o.beat - 1.3) * .3 * o.open;
  const ribs = [2, 3, 4, 5, 6].map(i => {
    const a = bend(i, 1 + i * .06), l = o.len[i], A = step(K, a + .16, l * .5, .05 - puff * .3), B = step(K, a - .07, l, -.12 - puff);
    return t => [0, 1, 2].map(j => K[j] * (1 - t) ** 2 + 2 * A[j] * t * (1 - t) + B[j] * t * t);
  });
  const arm = t => { const k = t * 2; return k < 1 ? K.map((v, j) => lerp(v, E[j], k)) : E.map((v, j) => lerp(v, D[j], k - 1)); };
  const sheet = (f, g, id, dip) => { // skin between two bones
    const A = 7, B = 5, P = [];
    for (let i = 0; i <= A; i++) for (let k = 0; k <= B; k++) {
      const b = k / B, hang = Math.sin(PI * b), a = i / A * (1 - dip * hang), p = f(a), q = g(a);
      P.push([lerp(p[0], q[0], b), lerp(p[1], q[1], b), lerp(p[2], q[2], b) - hang * (i / A) * .13 * (1 + puff * 3)]);
    }
    const at = (i, k) => P[clamp(i, 0, A) * (B + 1) + clamp(k, 0, B)], ids = P.map((p, n) => {
      const i = n / (B + 1) | 0, k = n % (B + 1);
      let m = unit(cross(sub(at(i + 1, k), at(i - 1, k)), sub(at(i, k + 1), at(i, k - 1))));
      if (m[2] < 0) m = m.map(v => -v);
      return vert(p, m, i / A, id + k / B * .999);
    });
    for (let i = 0; i < A; i++) for (let k = 0; k < B; k++) { const n = i * (B + 1) + k; face(ids[n], ids[n + 1], ids[n + B + 1], SKIN); face(ids[n + 1], ids[n + B + 2], ids[n + B + 1], SKIN); }
  };
  ribs.forEach((f, i) => sheet(f, ribs[i + 1] || arm, o.id + i, i < 4 ? .22 : .3));
  const t = [S, E, D].map((p, i) => vert(p, [0, 0, 1], [.1, .1, .6][i], o.id + [.3, .7, .5][i]));
  face(t[0], t[1], t[2], SKIN);
  ribs.forEach(f => tube([0, .33, .66, 1.03].map(k => [...f(k), r * (.55 - .42 * k)]), 5, SHARD, { uv: .7 }));
  const part = (a, b, k) => a.map((v, j) => lerp(v, b[j], k));
  tube(smooth([[...S, r * 1.7], [...part(S, E, .5), r * 1.25], [...E, r * 1.15]], 2), 6, SHARD); tube(smooth([[...E, r * 1.2], [...part(E, K, .4), r], [...K, r * .95]], 2), 6, SHARD);
  spike(K, step(K, bend(1, .5) + .7, r * 5, .12), r * .7); spike(E, step(E, bend(0, 0) + .9, r * 3, -.1), r * .6);
}

function body(q) {
  const { path } = neckOf(q), b = q.breath * .02, sw = q.sway, fly = q.flying;
  tube(smooth([[0, -1.2, -.28, .16, .16], [0, -.9, -.14, .36, .32], [0, -.45, 0, .44, .38], [0, 0, .08, .64 + b, .5 + b], [0, .34, .06, .6 + b, .46 + b], [0, .64, .02, .38, .34]], 2), 12, SHARD, { belly: .12 });
  tube(path, 12, SHARD, { belly: .12 });
  path.forEach((p, i) => { if (i > 1 && i % 2 === 0) spike([p[0], p[1], p[2] - p[4] * .7], [p[0], p[1] + .16, p[2] - p[4] - .26], .06); });
  const tail = smooth([[0, -1.1, -.25, .24], [.1 + sw * .1, -1.6, -.55, .17], [.5 + sw * .2, -2, -.62, .12], [1.05 + sw * .3, -2.05, -.4, .085], [1.55 + sw * .35, -1.7, -.2, .05], [1.75 + sw * .5, -1.2, -.15, .03]]
    .map((p, i) => fly ? [sw * i * .06, -1.1 - i * .5, -.25, p[3]] : p), 3);
  tube(tail, 7, SHARD);
  tail.forEach((p, i) => { if (i > 1 && i < 14 && i % 2) spike(p, [p[0] + .1, p[1] + .14, p[2] - .14], p[3] * .5); });
  const tip = tail[tail.length - 1];
  [[0, .34], [-.2, .16], [.2, .2]].forEach(([x, y]) => spike(tip, [tip[0] + x, tip[1] + (fly ? -y : y), tip[2]], .06));
  pair(s => {
    const limb = (pts, n) => tube(smooth(pts.map(([x, ...p]) => [x * s, ...p]), 2), n, SHARD);
    lump(.6 * s, .28, .02, .32, .32, .31); lump(.28 * s, .12, .32, .3, .22, .2); // shoulder and chest muscle
    spike([.64 * s, .5, -.02], [.92 * s, .98, -.16], .12); spike([.82 * s, .36, -.02], [1.18 * s, .62, -.1], .09); spike([.46 * s, .54, -.06], [.58 * s, .94, -.22], .08);
    const leg = fly ? [[.26, -.9, -.12, .26, .27], [.4, -1.35, -.1, .17, .17], [.34, -1.75, -.3, .1, .1], [.36, -1.95, -.3, .09, .09]] : [[.26, -.85, -.1, .27, .28], [.55, -1.15, .22, .2, .2], [.48, -1.55, 0, .11, .11], [.52, -1.78, .12, .1, .1]];
    limb(leg, 8);
    const [fx, fy, fz] = leg[3], reach = .06 * Math.sin(q.beat - 1);
    [-.14, 0, .14].forEach(k => spike([(fx + k * .5) * s, fy + .02, fz + .04], [(fx + k * 1.3) * s, fy - .18, fz + .3], .055));
    const arm = [[.66, .2, .12, .23], [.94, -.14, .18, .18], [.94, -.45 + reach, .44, .15], [.82, -.6 + reach, .62, .11]], [ax, ay, az] = arm[3];
    limb(arm, 7);
    spike([.98 * s, -.16, .1], [1.2 * s, -.1, -.1], .08);
    [-.13, -.03, .08].forEach(k => tube(smooth([[(ax + k * .6) * s, ay, az, .06], [(ax + k * 1.6) * s, ay - .12, az + .16, .046], [(ax + k * 1.5 - .05) * s, ay - .32, az + .14, .004]], 2), 5, HORN, { part: true }));
    wing(s, { id: s > 0 ? 0 : 6, at: [.36, .34, -.22], down: [.3, -.5, -.25], open: q.open, beat: q.beat, swing: 17, r: .085, len: [.8, 1, 1.35, 1.75, 1.9, 1.8, 1.5], shut: [72, 78, -70, -78, -84, -88, -92], wide: [44, 40, 52, 18, -14, -44, -74] });
    wing(s, { id: s > 0 ? 12 : 18, at: [.3, -.25, -.28], down: [.2, -.95, -.28], open: q.open, beat: q.beat - .9, swing: 13, r: .06, len: [.6, .7, .85, 1.15, 1.25, 1.2, 1], shut: [40, 60, -70, -78, -84, -88, -92], wide: [2, 6, 22, -8, -34, -58, -82] });
  });
}

// ---------- rasteriser: fills material, depth, normal and texture place for every pixel ----------
let GW = W, GH = H;
const [gz, nx, ny, nz, gu, gv] = Array.from({ length: 6 }, () => new Float32Array(N)), gm = new Uint8Array(N);
function drawMesh(M, m) {
  const V = m.v.map(a => [...project(put(M, a[0], a[1], a[2])), M[0] * a[3] + M[1] * a[4] + M[2] * a[5], M[3] * a[3] + M[4] * a[4] + M[5] * a[5], M[6] * a[3] + M[7] * a[4] + M[8] * a[5], a[6], a[7]]), T = m.t;
  for (let i = 0; i < T.length; i += 4) triangle(V[T[i]], V[T[i + 1]], V[T[i + 2]], T[i + 3]);
}
function triangle(a, b, c, mat) {
  const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - .5)), x1 = Math.min(GW - 1, Math.floor(Math.max(a[0], b[0], c[0]) - .5));
  const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - .5)), y1 = Math.min(GH - 1, Math.floor(Math.max(a[1], b[1], c[1]) - .5));
  if (x0 > x1 || y0 > y1) return;
  const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2], area = ax * by - ay * bx;
  if (Math.abs(area) < 1e-4) return;
  let fx = az * by - ay * bz, fy = az * bx - ax * bz, fz = -area, l = Math.sqrt(fx * fx + fy * fy + fz * fz); // the face's own normal, turned to agree with its corners
  if (fx * (a[3] + b[3] + c[3]) + fy * (a[4] + b[4] + c[4]) + fz * (a[5] + b[5] + c[5]) < 0) l = -l;
  const k = FACET[mat], j = 1 - k, tex = mat === SKIN && skin();
  fx *= k / l; fy *= k / l; fz *= k / l;
  for (let y = y0; y <= y1; y++) for (let x = x0, o = y * GW + x0; x <= x1; x++, o++) {
    const px = x + .5 - a[0], py = y + .5 - a[1], v = (px * by - py * bx) / area, w = (ax * py - ay * px) / area, u = 1 - v - w;
    if (u < 0 || v < 0 || w < 0) continue;
    const z = u * a[2] + v * b[2] + w * c[2];
    if (gm[o] && z <= gz[o]) continue;
    let tu = u * a[6] + v * b[6] + w * c[6];
    const tv = u * a[7] + v * b[7] + w * c[7];
    if (tex) { tu = tex[(tu * 63 | 0) * 64 * PANELS + (tv * 64 | 0)]; if (!tu) continue; } // torn away
    else if (mat === EYE && tv * tv > (1 - tu * tu) * (tv > 0 ? .34 - tu * .34 : .7)) continue; // almond, with the brow pressing down
    else if (mat === PIT && tu * tu + tv * tv > 1) continue;
    gm[o] = mat; gz[o] = z; gu[o] = tu; gv[o] = tv;
    nx[o] = j * (u * a[3] + v * b[3] + w * c[3]) + fx; ny[o] = j * (u * a[4] + v * b[4] + w * c[4]) + fy; nz[o] = j * (u * a[5] + v * b[5] + w * c[5]) + fz;
  }
}

// ---------- light and colour ----------
const COLD = [0, pal('08060f 141024 251e3e 3c325e 5c5088 8c84b8 ccc8ec'), pal('140d14 2e2028 544044 82685e b4987c dcc8a4 fcf0d4'), pal('12060f 280a18 4a0f20 741a26 a0302c cc5434 f08c50'), pal('180408 380a10 641420 94283a bc4850 d87070'), pal('281c20 64504c a08c7c d4c4a8 f4ecd4 ffffff'), pal('200610 4c0c1c 80182c b43444 e0606c f8a0a0'), 0, pal('0a0710 1c1428 342640 503c58 786078 ac94a0 dccccc')];
const WARM = [0, pal('0c0609 280c10 541614 8c2c18 cc5820 f49838 ffe08c'), pal('1a0a0a 44180e 803410 bc601c ec9c38 ffd878 fff8d8'), pal('14060c 3c0a12 741614 b03018 e8601c ffa038 ffe488'), pal('200408 5c0c08 a02408 e05010 fc9828 ffe478'), pal('301410 804018 d08038 fcc868 fff0b8 ffffff'), pal('280808 701410 b83018 ec6428 ffb050 fff0a0')];
WARM[BELLY] = WARM[SHARD];
const LAVA = pal('3c0c10 8c1c10 d84414 f88428 ffd05c fff8d0');
const pick = (ramp, v, d) => ramp[clamp(v * ramp.length + d * .85 | 0, 0, ramp.length - 1)];

/* A light set: amb, key [x,y,z,power], rim [x,y,power], fire [x,y,z,power], under, back (light through the wings),
   lava (cracks), maw (glow in the throat), rune, eyes, or fill: one flat colour for a silhouette */
function shade(L, t, target, detail) {
  if (L.fill) { for (let o = 0; o < GW * GH; o++) if (gm[o]) target[o] = L.fill; return; }
  const s = shards(), [kx, ky, kz, kp] = L.key, [rx, ry, rp] = L.rim, [fx, fy, fz, fp] = L.fire, hz = kz + 1, hl = Math.hypot(kx, ky, hz), gap = detail ? 9 : 3.5, tilt = detail ? .75 : .45;
  for (let y = 0, o = 0; y < GH; y++) for (let x = 0; x < GW; x++, o++) {
    const m = gm[o];
    if (!m) continue;
    const d = dith(x, y) * (detail ? 1 : .6), z = gz[o], u = gu[o], v = gv[o];
    let a = nx[o], b = ny[o], c = nz[o], add = 0, dim = 1;
    if (m === EYE) {
      const slit = Math.abs(u * 1.6 + .16 + v * .12);
      target[o] = L.eyes < .04 ? COLD[SHARD][1] : slit < .17 && detail ? LAVA[0] : pick(LAVA, (1.25 - Math.hypot(u * 1.2 + .1, v * .9) * .75) * L.eyes, d);
      continue;
    }
    if (m === PIT) { target[o] = pick(LAVA, L.maw * .55 - .1, d); continue; }
    if (m === SHARD || m === BELLY) {
      let hole;
      if (m === SHARD) {
        const k = (v * 256 & 255) << 8 | u * 256 & 255, g = s.gap[k];
        a += s.tx[k] * tilt; b += s.ty[k] * tilt;
        if (detail) { if (g < .05) dim = .45; else if (g < .11) add = .06; }
        hole = g < (detail ? .06 : .12) && noise(u * 150 + 9, v * 150) > (detail ? .58 : .66);
      } else { // plates that overlap like armour
        const f = u * 7 % 1;
        hole = f < .16; b += (f - .5) * .9;
        if (f > .86) add = .12;
      }
      if (hole) {
        const heat = L.lava * (.62 + .38 * Math.sin(t * .07 + u * 9 + v * 4));
        if (heat > .1) { target[o] = pick(LAVA, heat * .78, d); continue; }
        dim = .4;
      }
    } else if (m === HORN) { dim = .4 + u * .75; if (detail && u * 15 % 1 < .28) dim *= .68; }
    const l = Math.sqrt(a * a + b * b + c * c) || 1, edge = 1 - Math.abs(c /= l);
    a /= l; b /= l;
    let cold = L.amb + kp * Math.max(0, a * kx + b * ky + c * kz) + add + rp * Math.max(0, a * rx + b * ry) * edge * edge;
    let hot = fp * Math.max(0, .15 + .85 * (a * fx + b * fy + c * fz)) + L.under * Math.max(0, -b) * .8;
    if (m === SKIN) { cold = cold * .5 * (.4 + u) + L.back * u; hot *= .55 + .6 * u; }
    else cold += Math.max(0, (a * kx + b * ky + c * hz) / hl) ** 22 * (m === SHARD ? .5 : .2) * kp;
    if (m === MAW || m === TONGUE) { cold *= .8; hot += L.maw * (m === MAW ? .75 : .6) * (.6 + .4 * c); }
    if (m === TOOTH) cold = (cold * 1.1 + .2) * (.45 + u * .75);
    // light catches edges that face the moon, and nearer parts cast a dark line on what is behind them
    const lf = x ? o - 1 : o, rt = x < GW - 1 ? o + 1 : o, tp = y ? o - GW : o, bt = y < GH - 1 ? o + GW : o;
    const near = n => gm[n] && gz[n] - z > gap, far = n => !gm[n] || z - gz[n] > gap * 2;
    if (near(lf) || near(rt) || near(tp) || near(bt)) dim *= .4;
    else if (m !== SKIN && (far(rx < 0 ? lf : rt) || far(tp))) cold += rp * .3;
    cold *= dim; hot *= dim;
    target[o] = hot > cold * 1.1 + d * .12 ? pick(WARM[m], hot + cold * .35, d) : pick(COLD[m], cold + hot * .5, d);
  }
}

// the chest rune: fine burning lines that sit on the chest
const RUNE = [[0, .3, 0, -.3], [-.2, .06, 0, .24], [0, .24, .2, .06], [-.2, -.06, 0, -.24], [0, -.24, .2, -.06]];
function rune(M, power, target) {
  const dot = (x, y, near) => {
    const p = project(put(M, x, y + .08, .6 - x * x * .6)), X = Math.floor(p[0]), Y = Math.floor(p[1]);
    if (X >= 0 && Y >= 0 && X < GW && Y < GH && (!gm[Y * GW + X] || gz[Y * GW + X] < p[2] + eye.s * .16)) target[Y * GW + X] = pick(LAVA, power * near, dith(X, Y) * .5);
  };
  const n = Math.ceil(eye.s * 2.4);
  for (let i = 0; i < n; i++) dot(Math.cos(i / n * 2 * PI) * .3, Math.sin(i / n * 2 * PI) * .33, .62);
  for (const [a, b, c, e] of RUNE) for (let i = 0; i <= n / 4; i++) dot(lerp(a, c, i * 4 / n), lerp(b, e, i * 4 / n), .95);
}

// Paints Ignarok: M places him and q poses him. Returns where his eyes, mouth and chest are on screen.
function ignarok(M, pose, L, t, target, detail = false) {
  const q = { ...REST, ...pose }, hd = mul(M, neckOf(q).head), still = move(0, 0, 0);
  gm.fill(0);
  drawMesh(M, model(() => body(q)));
  drawMesh(hd, skull()); drawMesh(jawOf(hd, q.jaw), jaw());
  drawMesh(hd, model(() => pair(s => { // cheek skin stretched between the jaws
    const ids = [-.16, -.04, .06, .14].flatMap((z, i) => [vert([.215 * s, -.07, z], [s, 0, .3], .3, 25 + i * .33), vert(put(jawOf(still, q.jaw), .17 * s, -.12, z), [s, 0, .3], .75, 25 + i * .33)]);
    for (let i = 0; i < 6; i += 2) { face(ids[i], ids[i + 1], ids[i + 2], SKIN); face(ids[i + 1], ids[i + 3], ids[i + 2], SKIN); }
  })));
  shade(L, t, target, detail);
  if (!L.fill) rune(M, L.rune, target);
  const at = (m, ...p) => project(put(m, ...p));
  return { eyes: [1, -1].map(s => at(hd, .235 * s, .145, .14)), mouth: at(hd, 0, -.16, .6), chest: at(M, 0, .08, .6), nose: at(hd, .12, .08, .68) };
}

// ---------- scenery. A layer holds two lights for every pixel: dusk (0 = see-through) and fire ----------
const SKY = pal('0e0818 1a0c22 2c0f2a 44122e 60172e 80202c a03028 c0462a dc6630 f08c44 f8b468');
const MOON = pal('7c2c34 a84838 cc6c48 e89460 f8b880 fcd8a0 fff0c8');
const RAMPS = {
  cloud: [pal('1c0c22 300f28 4c142c 701e2c 98322c c45634 ec8c50'), pal('240c1c 501420 881e1c c43c1c f07828 fcb850 ffe89c')],
  far: [pal('2a1028 3c142c 541a30 702630 903830 b45438 d87c4c'), pal('2c0e1c 5c181c 94301c cc5820 f08830 fcc060 fff0b0')],
  mid: [pal('12081a 1e0d22 301228 48182c 682630 943c34 c86444'), pal('180810 40101a 7c1e18 bc401a ec7428 fcb04c ffe898')],
  near: [pal('05030a 0c0712 160c1c 241226 3a1a2e 5c2a38'), pal('0c0408 2c0c12 641a14 a83c1a e87c2c fcc460')],
};
const layer = (w, name, make) => once(name, () => { const l = { w, dusk: new Uint8Array(w * H), fire: new Uint8Array(w * H), ramps: RAMPS[name] }; make(l, (x, y, a, b = 0) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < w && y >= 0 && y < H) { l.dusk[y * w + x] = clamp(a * 255, 1, 255); l.fire[y * w + x] = clamp(b * 255, 0, 255); } }); return l; });

// mountains: a height field seen from the side, with ridges, gullies, snow and haze. peaks are x, height, half width, depth
const range = (name, w, base, peaks, { rough, seed, haze, snow, source }) => layer(w, name, (l, set) => {
  const D = 90, S = w + 2, G = new Float32Array(S * (D + 2));
  for (let d = 0; d < D + 2; d++) for (let x = 0; x < S; x++) {
    let top = 0;
    const bx = x + (noise(x * .9 + seed, d * .9) - .5) * 26, bd = d + (noise(x * .9, d * .9 + seed) - .5) * 26;
    for (const [px, h, r, pd] of peaks) { const f = 1 - Math.hypot((bx - px) / r, (bd - pd) / (r * .8)); if (f > 0) top = Math.max(top, h * (f * .72 + f * f * .28)); }
    const ridge = (f, s) => 1 - Math.abs(noise(x * f + s, d * f * 1.2 + s) * 2 - 1);
    G[d * S + x] = top * (1 + rough * (ridge(1.7, seed) - .6)) + (2 + top * .1) * ridge(5, seed + 60) + (1 + top * .035) * ridge(13, seed + 9);
  }
  for (let x = 0; x < w; x++) for (let d = 0, floor = H; d < D; d++) {
    const o = d * S + x, g = G[o], y = Math.round(base - g - d * .12);
    if (y >= floor) continue;
    const ax = G[o + (x ? -1 : 0)] - G[o + 1], ad = G[o + S] - g, n = Math.sqrt(ax * ax / 4 + 1 + ad * ad) * 1.05;
    const right = (ax / 2 * .8 + .42 + ad * .3) / n, low = clamp((y - base + 62) / 62), dx = source - x, far = Math.hypot(dx, 90), hot = Math.max(0, (ax / 2 * dx / far + 55 / far + ad * .45) / n) * 1.25 / (1 + (dx / 130) ** 2);
    let a = .1 + .95 * Math.max(0, right);
    if (g > snow * (.8 + .4 * noise(x * 3, d * 3))) a += .3;
    a = lerp(a, haze, low * low * .8);
    for (let k = y; k < floor; k++) set(x, k, a, hot * (1 - low * .35) + .04);
    floor = y;
  }
});
const SOURCE = { far: 154, mid: 190, near: 290 }; // where Ignarok hangs in each layer once the pan has ended
const far = () => range('far', 290, 118, [[22, 46, 60, 50], [66, 64, 52, 40], [104, 40, 44, 60], [146, 48, 60, 60], [196, 72, 58, 45], [240, 50, 50, 50], [280, 66, 56, 40]], { rough: .5, seed: 11, haze: .62, snow: 46, source: SOURCE.far });
const mid = () => range('mid', 330, 127, [[14, 52, 60, 40], [58, 34, 40, 30], [94, 60, 56, 45], [130, 40, 46, 40], [160, 27, 44, 30], [222, 30, 46, 35], [256, 52, 50, 45], [300, 78, 62, 40], [330, 56, 40, 30]], { rough: .6, seed: 140, haze: .42, snow: 50, source: SOURCE.mid });

const clouds = () => layer(480, 'cloud', (l, set) => {
  const thick = (x, y) => noise(x * .8, y * 2.6 + 30) * .75 + noise(x * 2.4 + 70, y * 5) * .35 - .6 - Math.abs(y - 60) * .0016 - .1 * noise(x * .5, 200) + .05 * Math.sin(y * .22);
  for (let y = 12; y < 112; y++) for (let x = 0; x < 480; x++) {
    const v = thick(x * 256 / 240, y);
    if (v > .02 + dith(x, y) * .03) set(x, y, .2 + (v - thick(x * 256 / 240 + 1, y - 3)) * 2.6 + (y / 110) * .28, .25 + (v - thick(x * 256 / 240, y + 3)) * 3);
  }
});

const NEAR = 440, lights = [], runes = []; // window lights and standing stones are noted while the near layer is drawn
const near = () => layer(NEAR, 'near', (l, set) => {
  const hill = x => 143 - 5 * noise(x * .9, 3) - 4 * noise(x * 3, 90) + (x > 250 && x < 345 ? 6 * Math.sin((x - 250) / 95 * PI) : 0) - 9 * Math.exp(-(((x - 96) / 46) ** 2));
  for (let x = 0; x < NEAR; x++) for (let h = hill(x), y = Math.ceil(h); y < H; y++) set(x, y, y - h < 1.5 ? .42 : .3 - (y - h) * .02 + noise(x * 5, y * 9) * .12, y - h < 3 ? .7 - (y - h) * .12 : .2 * noise(x * 4, y * 8));
  const pine = (x, y, h) => {
    for (let k = 0; k < h; k++) {
      const tier = Math.max(3, h / 5), r = (k % tier / tier * .55 + .45) * (k / h) * h * .3 + .4;
      for (let i = -Math.ceil(r); i <= r; i++) if (Math.abs(i) <= r - hash(x + i, k) * .9) { const s = i / (r + .5); set(x + i, y - h + k, .1 + (s > .45 ? .3 : .08 * hash(i, k + x)), (x < SOURCE.near ? s : -s) > .2 ? .55 : .08); }
    }
    set(x, y, .1); set(x, y + 1, .1);
  };
  const house = (x, w, h, roof, tower) => {
    const y = Math.round(hill(x + w / 2)) + 2;
    for (let j = -h - roof; j < 2; j++) for (let i = 0; i < w; i++) {
      const top = -h - roof * (1 - Math.abs(i - (w - 1) / 2) / (w / 2 + .5));
      if (j >= top) set(x + i, y + j, j < -h ? (i > w / 2 ? .55 : .3) : i > w * .6 ? .34 : .2, j < -h ? .6 : .3 + .2 * (i / w));
    }
    for (let i = 1; i < w - 1; i += 3) for (let j = -h + 1; j < -1; j += 3) if (hash(x + i, j) > .3 || tower) lights.push([x + i, y + j, hash(i, x)]);
    if (hash(x, 5) > .5) { set(x + w - 2, y - h - roof, .3); set(x + w - 2, y - h - roof + 1, .3); }
  };
  for (let x = 2; x < NEAR; x += 4) { const town = x > 48 && x < 146, gapped = x > 246 && x < 350; if (!town && !gapped && hash(x, 7) > .25) pine(x, Math.round(hill(x)) + 2, 10 + hash(x, 9) * 12 | 0); }
  [[54, 7, 4, 4], [62, 9, 5, 4], [72, 7, 6, 4], [80, 8, 4, 4], [87, 6, 14, 9, 1], [94, 10, 6, 5], [105, 7, 4, 4], [113, 9, 6, 4], [123, 7, 4, 3], [131, 8, 5, 4]].forEach(h => house(...h));
  for (let x = 46; x < 150; x += 7) if (hash(x, 3) > .45) pine(x, Math.round(hill(x)) + 6, 7 + hash(x, 4) * 5 | 0);
  [[178, 34, 9], [250, 26, 7], [352, 40, 11]].forEach(([x, h, w], n) => { // old rune stones
    const y = Math.round(hill(x)) + 4;
    for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      const lean = Math.round(k * (n - 1) * -.07), cut = k < 4 && (n & 1 ? i : w - 1 - i) < (4 - k) * 1.6;
      if (!cut && !((i === 0 || i === w - 1) && hash(k, i + x) > .72)) set(x + i + lean, y - h + k, (i > w * .62 ? .62 : i > w * .3 ? .34 : .2) + (hash(k * 3 + i, x) - .5) * .12, (x < SOURCE.near ? i > w * .55 : i < w * .4) ? .75 : .22);
    }
    const cx = x + (w >> 1) + (n === 2 ? -1 : 0), cy = y - h * .58 | 0, R = w * .32 | 0;
    for (let k = -R * 2; k <= R * 2; k++) runes.push([cx, cy + k, n]);
    for (let k = 1; k <= R; k++) runes.push([cx - k, cy - R * 2 + k + (n === 1 ? R : 0), n], [cx + k, cy - R * 2 + k + (n === 1 ? R : 0), n]);
    if (n === 2) for (let k = 1; k <= R; k++) runes.push([cx - k, cy + R - k + 2, n], [cx + k, cy + R - k + 2, n]);
  });
  for (let x = 0; x < NEAR; x += 5) if (hash(x, 31) > .35 && (x < 40 || x > 150 && x < 262 || x > 340)) pine(x, 158 + hash(x, 32) * 8 | 0, 15 + hash(x, 33) * 13 | 0);
});
const village = () => once('village', () => Array.from({ length: 26 }, (_, i) => [116 + i * 2.1 + hash(i, 2) * 3 | 0, 122 + hash(i, 3) * 4 | 0, hash(i, 4)])); // lights on the far shore

function drawLayer(l, shift, dim, glow, ink = out) {
  const [cold, warm] = l.ramps, cn = cold.length, wn = warm.length, base = ((Math.round(shift) % l.w) + l.w) % l.w;
  for (let x = 0; x < W; x++) {
    const lx = (x + base) % l.w, k = dim[x] / 255 * cn, f = glow / 255 * wn;
    for (let y = 0; y < H; y++) {
      const p = y * l.w + lx, a = l.dusk[p];
      if (!a) continue;
      const d = dith(lx, y) * .9, c = a * k, h = l.fire[p] * f;
      ink[y * W + x] = h > c * .8 ? warm[clamp(h + c * .25 + d | 0, 0, wn - 1)] : cold[clamp(c + h * .4 + d | 0, 0, cn - 1)];
    }
  }
}
const moonFace = R => once('moon' + R, () => {
  const D = R * 2 + 1, f = new Float32Array(D * D).fill(-1);
  const craters = Array.from({ length: 26 }, (_, i) => [(hash(i, 1) - .5) * 1.7, (hash(i, 2) - .5) * 1.7, .04 + .15 * hash(i, 3) ** 3]);
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    const u = (x - R) / (R + .3), v = (y - R) / (R + .3), r = Math.hypot(u, v);
    if (r > 1) continue;
    let a = .97 - .42 * r ** 5 - .12 * (u * -.5 + v * .6) - Math.max(0, noise(u * 42 + 90, v * 42 + 20) - .5) * 1.05;
    for (const [cx, cy, cr] of craters) { const d = Math.hypot(u - cx, v - cy) / cr; if (d < 1) a -= .13 - .1 * ((u - cx) * .7 - (v - cy) * .7) / cr; else if (d < 1.25) a += .08; }
    f[y * D + x] = clamp(a, .12, 1);
  }
  return f;
});
function drawSky(mx, my, R, light, glow, gx, gy, horizon = 112) { // light 0..1, glow = firelight centred on gx, gy
  const f = moonFace(R), D = R * 2 + 1, n = SKY.length, streak = once('streak', () => Float32Array.from({ length: N }, (_, i) => (noise(i % W * .7, (i / W | 0) * 4) - .5) * .2));
  mx = Math.round(mx); my = Math.round(my);
  for (let y = 0, o = 0; y < H; y++) {
    const g = Math.min(1, y / horizon) ** 1.5 * .86;
    for (let x = 0; x < W; x++, o++) {
      const dx = x - mx, dy = y - my, r2 = dx * dx + dy * dy, d = dith(x, y);
      if (r2 <= R * R) { const a = f[(dy + R) * D + dx + R]; if (a > 0) { out[o] = pick(MOON, a * light * .99, d); continue; } }
      let v = g + streak[o] + .34 / (1 + (r2 / (R * R) - 1) * 1.6);
      v = v * light + (glow ? glow * .75 / (1 + ((x - gx) ** 2 + (y - gy) ** 2) / 5200) : 0);
      out[o] = SKY[clamp(v * n + d * .95 | 0, 0, n - 1)];
    }
  }
  for (let i = 0; i < 40; i++) { const x = hash(i, 50) * W | 0, y = hash(i, 51) * 46 | 0; if (Math.hypot(x - mx, y - my) > R + 8) out[y * W + x] = SKY[3 + (hash(i, 52) * 5 | 0)]; }
}
function lake(top, t, dim) { // the picture above the shore, upside down and rippling
  for (let y = top; y < H; y++) for (let x = 0, k = y - top; x < W; x++) {
    const wave = Math.sin(y * 1.9 + t * .06) * (1 + k * .16) + Math.sin(x * .09 + y * .7 - t * .045) * 1.4;
    const c = out[Math.max(0, top - 2 - Math.round(k * 2.6)) * W + clamp(Math.round(x + wave), 0, W - 1)], s = Math.sin(x * .23 + y * 2.7 + t * .05) > .93 ? 1.1 : .62 * dim + .08;
    out[y * W + x] = (255 << 24 | Math.min(255, (c >> 16 & 255) * s + 10) << 16 | Math.min(255, (c >> 8 & 255) * s) << 8 | Math.min(255, (c & 255) * s)) >>> 0;
  }
}

// ---------- fire: puffs add heat, rising noise tears it into tongues, and heat becomes colour ----------
const FLAME = pal('2c0a14 5c1018 981c18 d03c18 f06c20 fc9c30 fccc58 fff0a0 fffce0');
const heat = new Float32Array(N);
let heated = false;
function puff(x, y, r, h) {
  heated = true;
  const x0 = Math.max(0, Math.ceil(x - r)), x1 = Math.min(W - 1, x + r | 0), y0 = Math.max(0, Math.ceil(y - r)), y1 = Math.min(H - 1, y + r | 0), k = 1 / (r * r);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const f = 1 - ((i - x) ** 2 + (j - y) ** 2) * k; if (f > 0) heat[j * W + i] += h * f * f; }
}
function drawHeat(t, flood = 0, burn = 0) { // flood fills the screen, burn eats it away again
  if (!heated && !flood) return;
  const tex = cloudy(), n = FLAME.length;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    let h = heat[o];
    if (!flood && h < .06) continue;
    const a = tex[(y * 1.3 + t * 2.6 & 255) << 8 | x * 1.6 + Math.sin(y * .07 + t * .05) * 6 & 255], b = tex[(y * 2.4 + t * 4.3 & 255) << 8 | x * 3.1 + 80 & 255], tear = a * .7 + b * .3;
    h = Math.min(h, 1.5);
    if (flood) h = Math.max(h * (1 - burn), flood * (1.75 - burn * 1.9) - Math.hypot(x - 120, (y - 70) * 1.2) * .0045 * (1 - burn) - (1 - flood) * .4);
    const v = h * .82 - tear * (.62 + burn * .3) + (h > 1 ? .12 : 0);
    if (v > .03) out[o] = FLAME[clamp(v * 1.02 * n + dith(x, y) * .9 | 0, 0, flood > .5 ? 7 : n - 1)];
  }
  heat.fill(0); heated = false;
}
function halo(cx, cy, r, col, power) { // soft light in dithered steps
  if (power <= 0) return;
  const cr = col & 255, cg = col >> 8 & 255, cb = col >> 16 & 255;
  for (let y = Math.max(0, cy - r | 0); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, cx - r | 0); x <= Math.min(W - 1, cx + r); x++) {
    const f = 1 - Math.hypot(x - cx, y - cy) / r;
    if (f <= 0) continue;
    const k = Math.floor(f * f * power * 8 + dith(x, y) + .5) / 8, o = y * W + x, c = out[o];
    if (k > 0) out[o] = (255 << 24 | Math.min(255, (c >> 16 & 255) + cb * k) << 16 | Math.min(255, (c >> 8 & 255) + cg * k) << 8 | Math.min(255, (c & 255) + cr * k)) >>> 0;
  }
}
function shock(cx, cy, r, wide, power, flat = 1) { // a ring of squeezed air: it bends the picture and lights up at the crest
  if (power <= .02) return;
  copy.set(out);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const dx = x - cx, dy = (y - cy) / flat, d = Math.sqrt(dx * dx + dy * dy), k = (d - r) / wide;
    if (k < -1 || k > 1 || d < 1) continue;
    const push = Math.sin((k + 1) * PI) * wide * .9 * power, sx = clamp(Math.round(x - dx / d * push), 0, W - 1), sy = clamp(Math.round(y - dy / d * push * flat), 0, H - 1);
    const c = copy[sy * W + sx], lit = Math.floor((1 - Math.abs(k - .25) * 2.6) * power * 5 + dith(x, y)) / 7;
    out[o] = lit <= 0 ? c : (255 << 24 | lerp(c >> 16 & 255, 170, lit) << 16 | lerp(c >> 8 & 255, 214, lit) << 8 | lerp(c & 255, 255, lit)) >>> 0;
  }
}
const out = new Uint32Array(N), copy = new Uint32Array(N), EMBER = pal('5c1418 b83418 f07820 fcb840 fff0a0');
function embers(t, count, shift, big, speed) {
  for (let i = 0; i < count; i++) {
    const life = 90 + hash(i, 60) * 130, age = (t * speed * (.7 + hash(i, 61) * .7) + hash(i, 62) * life) % life, k = age / life;
    const x = Math.round((hash(i, 63) * 260 + Math.sin(t * .03 + i) * (4 + 8 * k) + age * .35 - shift * (.6 + hash(i, 64)) + 5200) % 260 - 10), y = Math.round(166 - age * (.8 + hash(i, 65) * .5));
    const c = EMBER[clamp(4.6 * Math.sin(PI * Math.min(1, k * 1.1 + .1)) * (.75 + .25 * Math.sin(t * .2 + i * 2)) | 0, 0, 4)], s = big && i % 3 === 0 ? 2 : 1;
    for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) if (x + a >= 0 && x + a < W && y + b >= 0 && y + b < H) out[(y + b) * W + x + a] = c;
  }
}
function finish(ctx, level) { // fade, black bars, show
  if (level < 1) {
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
      const k = clamp(Math.floor(level * 20 + dith(x, y) + .5) / 20), c = out[o];
      out[o] = (255 << 24 | (c >> 16 & 255) * k << 16 | (c >> 8 & 255) * k << 8 | (c & 255) * k) >>> 0;
    }
  }
  out.fill(0xff080204, 0, W * 9); out.fill(0xff080204, W * (H - 9));
  const c = once('screen', () => makeCanvas(W, H)), g = c.getContext('2d'), img = once('pixels', () => g.createImageData(W, H));
  new Uint32Array(img.data.buffer).set(out);
  g.putImageData(img, 0, 0);
  ctx.drawImage(c, 0, 0);
}

// ---------- the film ----------
const RISE = 225, CLOSE = 420, WIDE = 612, BREATH = 640, FLOOD = 704, OUT = 744;
const OPENING = { length: 800, roars: [350, 535], fire: [BREATH] };
const full = new Float32Array(W).fill(1);
// Ignarok in the two wide shots. Everything here depends on t alone, so the fire can ask where his mouth was.
function wide(t) {
  const beat = (t - 300) * .085, late = t >= WIDE;
  if (late) {
    const down = ease(span(t, 692, 716)), up = ease(span(t, 622, 646)) * (1 - down);
    return { cam: { x: 120, y: 112 + down * 4, s: 33 + down * 5, p: .07 }, at: chain(move(0, .12 * Math.cos(beat), 0), spinY(.42 * (1 - down))),
      pose: { beat, open: 1, lift: lerp(.45, .9, up) - down * .3, pitch: .25 - 1.35 * up + down * .05, turn: .1, jaw: .1 + .72 * ease(span(t, 628, 645)), sway: Math.sin(t * .05), breath: 2 * ease(span(t, 614, 636)) * (1 - ease(span(t, 640, 690))) } };
  }
  const up = ease(span(t, RISE, 345)), cry = swell(t, 342, 356, 386, 404);
  return { cam: { x: 120, y: 94, s: lerp(29, 33, span(t, RISE, CLOSE)), p: .07 }, at: move(0, -5.3 * (1 - up) + .13 * Math.cos(beat) * up, 0),
    pose: { beat, open: ease(span(t, 292, 342)), lift: .3 + .35 * cry, pitch: .3 - .85 * cry, turn: .35 * cry, jaw: .05 + .62 * cry, sway: Math.sin(t * .05), breath: Math.sin(t * .06) + cry } };
}
const mouthAt = t => once('mouth' + t, () => {
  const { cam, at, pose } = wide(t), h = mul(at, neckOf({ ...REST, ...pose }).head);
  return { p: put(h, 0, -.13, .55), d: unit([h[2] - h[1] * .12, h[5] - h[4] * .12, h[8] - h[7] * .12]), cam };
});
function breathe(t) {
  for (let i = Math.max(0, (t - BREATH - 52) * 3), end = (Math.min(t, OUT) - BREATH) * 3; i < end; i++) {
    const born = BREATH + i / 3, age = t - born, { p, d, cam } = mouthAt(Math.floor(born)), life = 34 + hash(i, 70) * 18;
    if (age > life) continue;
    const k = age / life, run = 5.6 * (1 - Math.exp(-age * .045)), cone = .12 + .5 * k, j = [0, 1, 2].map(n => (hash(i, 71 + n) - .5) * 2 * cone * run * .42);
    const q = [p[0] + d[0] * run + j[0], p[1] + d[1] * run + j[1] + k * k * .9, p[2] + d[2] * run + j[2]], z = 1 / Math.max(.3, 1 - q[2] * cam.p);
    puff(cam.x + q[0] * cam.s * z, cam.y - q[1] * cam.s * z, Math.max(2.5, (.12 + k * .95 * (.6 + hash(i, 75) * .8)) * cam.s * z), (1 - k ** 2.2) * (.95 - .35 * k) * ease(span(t, BREATH, BREATH + 6)));
  }
}

function landscape(t) {
  const pan = ease(span(t, -60, 218)), late = t >= WIDE, go = t > RISE - 5;
  const gulp = swell(t, 120, 160, 200, 238), sx = 290 - (t - 130) * 4.2, glow = late ? ease(span(t, BREATH, BREATH + 34)) * (.95 + .05 * Math.sin(t * .5)) * (1 - ease(span(t, FLOOD + 24, OUT))) : 0;
  const dim = gulp ? once('dim', () => new Float32Array(W)).map((_, x) => 1 - gulp * (.22 + .5 * Math.exp(-(((x - sx) / 70) ** 2)))) : full, dusk = late ? full.map(() => .86 - .3 * glow) : dim;
  const mx = lerp(206, 120, pan), mouth = late ? mouthAt(t) : null, gx = late ? mouth.cam.x + mouth.p[0] * 33 : 120, gy = late ? mouth.cam.y - mouth.p[1] * 33 - 25 : 40;
  drawSky(mx, 56, 43, late ? .86 : 1 - gulp * .2, glow, gx, gy);
  drawLayer(far(), 34 * pan, dusk, glow * .8);
  if (t > 128 && t < 232) { // the shadow: Ignarok passes between us and the moon
    const p = span(t, 130, 230);
    Object.assign(eye, { x: lerp(330, -110, p), y: 62 - 14 * Math.sin(p * PI), s: 30, p: .07 });
    ignarok(chain(spinZ(.12), spinY(-.95), spinX(1.05)), { open: 1, beat: t * .07, flying: true, lift: 0, pitch: -.75, jaw: .05, sway: Math.sin(t * .06) }, { fill: rgb('12060f') }, t, out);
  }
  drawLayer(clouds(), 60 * pan + t * .16, dusk, glow);
  let spots = null;
  if (go) {
    const w = wide(t), wake = ease(span(t, 300, 345));
    Object.assign(eye, w.cam);
    spots = ignarok(w.at, w.pose, { amb: .1, key: [.5, .55, .67, late ? .44 : .42], rim: [.55, .8, .8], fire: late ? unit([gx - 120, 60, 55]).concat(glow * .95) : [0, 0, 1, 0], under: .28 + glow * .2, back: .42 + glow * .25,
      lava: .35 + .5 * wake + glow * .3, maw: late ? ease(span(t, 618, 640)) * 1.3 : .3 + .5 * wake, rune: .45 + .5 * wake, eyes: .55 + .45 * wake }, t, out);
    const pulse = .8 + .2 * Math.sin(t * .09);
    halo(spots.chest[0], spots.chest[1], 22, rgb('d84c14'), .35 * wake * pulse);
  }
  drawLayer(mid(), 70 * pan, dusk, glow);
  const lamp = (x, y, w, dark) => { if (x >= 0 && x < W && w > .04 + dark) out[y * W + x] = EMBER[w > .8 ? 4 : w > .3 ? 3 : 2]; };
  for (const [x, y, w] of village()) lamp(x - Math.round(70 * pan), y, (w + .35 + .2 * Math.sin(t * .07 + w * 60)) * .8, 0);
  if (spots && t < WIDE) for (let i = 0; i < 2; i++) { const cry = swell(t, 350, 354, 388, 412), r = (t - 350) * 3.1 - i * 34; if (cry && r > 4) shock(spots.mouth[0], spots.mouth[1], r, 7, .75 * cry * (1 - r / 220), .8); }
  if (late && t > BREATH) { breathe(t); drawHeat(t); halo(gx, gy + 12, 120, rgb('b83c10'), .42 * glow); }
  lake(127, t, late ? 1 : dim[120]);
  const shift = Math.round(170 * pan);
  drawLayer(near(), shift, dusk, glow);
  for (const [x, y, w] of lights) lamp(x - shift, y, .4 + w * .5 + .12 * Math.sin(t * .11 + w * 90), 0);
  for (const [x, y, n] of runes) if (x >= shift && x < shift + W) out[(y | 0) * W + x - shift] = pick(LAVA, .34 + .18 * Math.sin(t * .06 + n * 2) + .3 * ease(span(t, 240, 320)), 0);
  embers(t, late ? 70 : 38, 150 * pan, false, late ? 1.5 : 1);
}

function closeUp(t) {
  const wake = ease(span(t, 438, 468)), growl = swell(t, 466, 480, 506, 520), gasp = swell(t, 508, 524, 528, 538), roar = ease(span(t, 528, 545)), end = ease(span(t, 596, 612));
  const shake = growl * .6 + roar * (1 - end) * 1.6, jx = Math.round(Math.sin(t * 2.1) * shake), jy = Math.round(Math.sin(t * 2.7 + 1) * shake);
  const slide = (t - CLOSE) * .09;
  drawSky(168 - slide, 64, 66, .62 + .25 * wake, .0, 0, 0, 170);
  drawLayer(clouds(), 190 + t * .7, full.map(() => .5 + .25 * wake), roar * .25);
  const pose = { open: .92, beat: t * .07, lift: .35 + .3 * roar - .12 * gasp, pitch: .16 - .06 * wake + .2 * gasp - .78 * roar + .03 * growl * Math.sin(t * .9), turn: .1, jaw: .03 + growl * (.13 + .025 * Math.sin(t * 1.3)) + .05 * gasp + roar * (.82 + .03 * Math.sin(t * 1.1)), breath: gasp };
  const at = chain(spinY(.98), spinZ(0)), aim = put(mul(at, neckOf({ ...REST, ...pose }).head), 0, .04, .08);
  Object.assign(eye, { x: lerp(112, 104, roar) + jx + slide * .6, y: lerp(84, 92, roar) + jy, s: 98 + slide * .5 + roar * 6, p: .07 });
  const fierce = Math.max(growl * .7, roar), spots = ignarok(mul(move(-aim[0], -aim[1], -aim[2]), at), pose,
    { amb: .03 + .05 * wake, key: [.3, .62, .72, .1 + .32 * wake + .1 * roar], rim: [.75, .66, 1.1], fire: [.5, -.5, .7, .12 * growl + .3 * roar], under: .12 + .22 * wake, back: .4, lava: .12 + .62 * wake + .3 * fierce, maw: .12 + .75 * fierce + .25 * gasp, rune: .8, eyes: wake * (.85 + .15 * Math.sin(t * .2)) + .3 * wake }, t, out, true);
  const [ex, ey] = spots.eyes[0];
  halo(ex, ey, 34, rgb('f06818'), wake * (.55 + .12 * Math.sin(t * .17)));
  for (let i = 0; i < 16; i++) { // fire trails from the eye
    const k = ((t + i * 2.5) % 40) / 40;
    if (t - k * 40 > 446) puff(ex - 4 - k * 26 + Math.sin(i * 5 + t * .1) * 2, ey - 3 - k * 15, 5.5 * (1 - k) + 2, .85 * (1 - k) * wake);
  }
  const [nx0, ny0] = spots.nose, [mx, my] = spots.mouth;
  for (let i = 0; i < 18; i++) { // hot breath from the nostril while he growls
    const k = ((t + i * 2) % 36) / 36, at0 = swell(t - k * 36, 464, 476, 506, 514);
    if (at0) puff(nx0 + k * 34, ny0 - k * 22 + Math.sin(i * 3 + t * .1) * 4 * k, 3 + k * 9, .72 * (1 - k) * at0);
  }
  if (roar) for (let i = 0; i < 22; i++) { const k = ((t * 1.4 + i * 1.7) % 37) / 37, a = -.95 + (hash(i, 80) - .5) * .9; if (t - k * 26 > 538) puff(mx - 14 + Math.cos(a) * k * 90, my + 4 + Math.sin(a) * k * 90, 4 * (1 - k) + 1.5, .62 * (1 - k)); }
  drawHeat(t);
  halo(mx - 10, my + 4, 52, rgb('d84810'), .5 * roar + .18 * growl);
  if (t > 538) for (let i = 0; i < 4; i++) { const r = (t - 538 - i * 15) * 4.4; if (r > 5 && r < 260) shock(mx, my, r, 10, (1 - r / 280) * .95 * (1 - end * .6), .92); }
  embers(t, 46, t * .5, true, 1.3 + roar);
}

function drawOpening(ctx, t) {
  GW = W; GH = H;
  const flood = ease(span(t, FLOOD, OUT - 6)), burn = ease(span(t, OUT, 792));
  if (t >= CLOSE && t < WIDE) closeUp(t);
  else if (t < OUT) landscape(t);
  else out.fill(0xff080204);
  if (flood) drawHeat(t, flood, burn);
  finish(ctx, t < CLOSE ? ease(span(t, 0, 55)) * (1 - .9 * ease(span(t, CLOSE - 9, CLOSE))) : t < WIDE ? ease(span(t, CLOSE - 2, CLOSE + 14)) : 1 - ease(span(t, 770, 796)));
}

// Ignarok alone, for the Professor's story
const legendSprite = () => once('legend', () => {
  GW = 96; GH = 80;
  const pix = new Uint32Array(GW * GH), c = makeCanvas(GW, GH), g = c.getContext('2d'), img = g.createImageData(GW, GH);
  Object.assign(eye, { x: 47, y: 43, s: 17, p: .07 });
  ignarok(spinY(.3), { beat: 1.5, lift: .5, pitch: .1, turn: .25, jaw: .55, sway: .3 }, { amb: .13, key: [-.35, .6, .72, .6], rim: [.6, .75, .7], fire: [0, -.4, .9, .08], under: .2, back: .55, lava: .9, maw: 1, rune: 1, eyes: 1.1 }, 0, pix);
  const line = rgb('0c0612'), solid = i => pix[i] && pix[i] !== line;
  for (let y = 0, o = 0; y < GH; y++) for (let x = 0; x < GW; x++, o++) if (!pix[o] && (x && solid(o - 1) || x < GW - 1 && solid(o + 1) || solid(o - GW) || solid(o + GW))) pix[o] = line;
  new Uint32Array(img.data.buffer).set(pix);
  g.putImageData(img, 0, 0);
  return PAINT.gbc(c, ['#f89038', '#a82848']);
});

return { OPENING, drawOpening, legendSprite };
})();
