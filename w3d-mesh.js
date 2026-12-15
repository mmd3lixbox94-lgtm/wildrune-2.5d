// Mesh toolkit for the 2.5D view. One unit is one map tile, y is up, +z is towards the camera, the ground is y = 0.
// A vertex is 13 floats: position 3, normal 3, linear colour 3, u, v, material, sway (how far the wind moves it, in tiles).
const MAT = { PLAIN: 0, ROCK: 1, BRICK: 2, WOOD: 3, ROOF: 4, PLASTER: 5, GLASS: 6, LEAF: 7, GLOW: 8, BARK: 9, PETAL: 10, METAL: 11, WATER: 12, PLANKS: 14, TILES: 15, FLAGS: 16, PANE: 17, SHADE: 18, CLOTH: 19, PAPER: 20, FIRE: 21 }; // 13: painted signs; SHADE only throws a shadow
const { mesh, seeded, noise3 } = (() => {
const linear = new Map();
const rgb = c => {
  if (Array.isArray(c)) return c;
  if (!linear.has(c)) linear.set(c, [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2));
  return linear.get(c);
};
const seeded = seed => { let s = (seed * 7919 + 104729) % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => a + (b - a) * t;
const lattice = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 91138233) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
function noise3(x, y, z) { // smooth, 0 to 1
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), e = t => t * t * (3 - 2 * t), u = e(x - a), v = e(y - b), w = e(z - c);
  const row = (j, k) => lerp(lattice(a, b + j, c + k), lattice(a + 1, b + j, c + k), u);
  return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w);
}
// rotation order: x, then z, then y
function turner(x, y, z, { rotX = 0, rotY = 0, rotZ = 0 } = {}) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rotX), Math.sin(rotX), Math.cos(rotY), Math.sin(rotY), Math.cos(rotZ), Math.sin(rotZ)];
  const dir = ([a, b, c]) => {
    [b, c] = [b * cx - c * sx, b * sx + c * cx];
    [a, b] = [a * cz - b * sz, a * sz + b * cz];
    return [a * cy + c * sy, b, c * cy - a * sy];
  };
  return { dir, at: p => { const q = dir(p); return [q[0] + x, q[1] + y, q[2] + z]; } };
}
const balls = {};
function ball(detail) { // unit icosphere as a list of triangles
  if (balls[detail]) return balls[detail];
  if (detail > 0) return balls[detail] = ball(detail - 1).flatMap(([a, b, c]) => {
    const mid = (p, q) => unit([p[0] + q[0], p[1] + q[1], p[2] + q[2]]), ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  });
  const t = (1 + Math.sqrt(5)) / 2, p = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
  return balls[0] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map(f => f.map(i => p[i]));
}

// Every shape returns the mesh, so calls can be chained. Options everywhere: color ('#rrggbb'), mat (MAT.*), sway, rotX, rotY, rotZ (radians).
function mesh() {
  const data = [];
  const put = (p, n, c, u, v, mat, sway) => data.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], u, v, mat, sway);
  const m = {
    data,
    // Four corners, anticlockwise seen from the front. uv: [u0, v0, u1, v1] or left out for real size. n: normal, or one per corner. sway: number or one per corner.
    quad(a, b, c, d, { color = '#ffffff', mat = 0, uv, n, sway = 0 } = {}) {
      const k = rgb(color), f = n ?? unit(cross(sub(b, a), sub(d, a))), N = i => Array.isArray(f[0]) ? f[i] : f, s = i => Array.isArray(sway) ? sway[i] : sway;
      const [u0, v0, u1, v1] = uv ?? [0, 0, Math.hypot(...sub(b, a)), Math.hypot(...sub(d, a))];
      const P = [[a, u0, v0], [b, u1, v0], [c, u1, v1], [d, u0, v1]];
      for (const i of [0, 1, 2, 0, 2, 3]) put(P[i][0], N(i), k, P[i][1], P[i][2], mat, s(i));
      return m;
    },
    tri(a, b, c, { color = '#ffffff', mat = 0, n, uv = [[0, 0], [1, 0], [.5, 1]], sway = 0 } = {}) {
      const k = rgb(color), f = n ?? unit(cross(sub(b, a), sub(c, a)));
      [a, b, c].forEach((p, i) => put(p, f, k, uv[i][0], uv[i][1], mat, sway));
      return m;
    },
    // Box standing on (x, y, z): x and z are its middle, y its bottom. w along x, h up, d along z. taper: size of the top compared with the bottom.
    box(x, y, z, w, h, d, o = {}) {
      const { taper = 1 } = o, t = turner(x, y, z, o), a = w / 2, b = d / 2, A = a * taper, B = b * taper, q = (...p) => m.quad(...p.map(t.at), o);
      q([-a, 0, b], [a, 0, b], [A, h, B], [-A, h, B]); q([a, 0, -b], [-a, 0, -b], [-A, h, -B], [A, h, -B]);
      q([a, 0, b], [a, 0, -b], [A, h, -B], [A, h, B]); q([-a, 0, -b], [-a, 0, b], [-A, h, B], [-A, h, -B]);
      q([-A, h, B], [A, h, B], [A, h, -B], [-A, h, -B]); q([-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]);
      return m;
    },
    // A turned shape around the y axis standing on (x, y, z). profile: [[radius, height], ...] from the bottom up.
    lathe(x, y, z, profile, o = {}) {
      const { sides = 12, color = '#ffffff', mat = 0, sway = 0 } = o, k = rgb(color), t = turner(x, y, z, o);
      for (let i = 0; i + 1 < profile.length; i++) {
        const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], slope = unit([y1 - y0, r0 - r1, 0]);
        if (r0 === r1 && y0 === y1) continue;
        for (let s = 0; s < sides; s++) {
          const P = [[s, r0, y0], [s + 1, r0, y0], [s + 1, r1, y1], [s, r1, y1]].map(([e, r, h]) => {
            const a = -e / sides * Math.PI * 2, c = Math.cos(a), g = Math.sin(a);
            return [t.at([c * r, h, g * r]), t.dir([c * slope[0], slope[1], g * slope[0]]), e / sides * Math.max(.4, r0 + r1) * Math.PI, h];
          });
          for (const j of [0, 1, 2, 0, 2, 3]) put(P[j][0], P[j][1], k, P[j][2], P[j][3], mat, sway);
        }
      }
      return m;
    },
    // Round post or cone with closed ends: r0 bottom radius, r1 top radius, h height.
    cyl(x, y, z, r0, r1, h, o = {}) { return m.lathe(x, y, z, [[0, 0], [r0, 0], [r1, h], [0, h]], o); },
    // A branch or rail between two points.
    rod(a, b, r0, r1 = r0, o = {}) {
      const d = sub(b, a), len = Math.hypot(...d), yaw = Math.atan2(d[0], d[2]), tip = Math.acos(d[1] / len);
      return m.cyl(...a, r0, r1, len, { sides: 6, ...o, rotX: tip, rotY: yaw });
    },
    // Ellipsoid with its middle at (x, y, z). rough: how lumpy (0 to .5). cuts: flat faces broken off, for rocks. detail 1 to 4.
    blob(x, y, z, rx, ry, rz, o = {}) {
      const { color = '#ffffff', mat = 0, detail = 2, rough = 0, cuts = 0, seed = 1, sway = 0, flat = cuts ? .6 : 0 } = o;
      const k = rgb(color), t = turner(x, y, z, o), rnd = seeded(seed), planes = Array.from({ length: cuts }, () => ({ n: unit([rnd() * 2 - 1, rnd() * 1.6 - .5, rnd() * 2 - 1]), d: .62 + rnd() * .28 }));
      const shape = p => {
        let r = 1 + (rough ? (noise3(p[0] * 2 + seed * 9, p[1] * 2, p[2] * 2) - .5) * 2 * rough + (noise3(p[0] * 5 + seed, p[1] * 5, p[2] * 5) - .5) * rough * .7 : 0);
        for (const c of planes) { const a = p[0] * c.n[0] + p[1] * c.n[1] + p[2] * c.n[2]; if (a * r > c.d) r = lerp(r, c.d / a, .9); }
        return [p[0] * r * rx, p[1] * r * ry, p[2] * r * rz];
      };
      for (const f of ball(detail)) {
        const P = f.map(shape), face = unit(cross(sub(P[1], P[0]), sub(P[2], P[0])));
        P.forEach((p, i) => put(t.at(p), t.dir(unit(unit([f[i][0] / rx, f[i][1] / ry, f[i][2] / rz]).map((v, j) => lerp(v, face[j], flat)))), k, p[0] + p[2], p[1], mat, sway));
      }
      return m;
    },
    // Flat picture card. (x, y, z) is the middle of its bottom edge; it faces +z before turning. n: a normal to use for lighting.
    card(x, y, z, w, h, o = {}) {
      const t = turner(x, y, z, o), { sway = 0, n, uv = [0, 0, 1, 1] } = o;
      return m.quad(...[[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, h, 0], [-w / 2, h, 0]].map(t.at), { ...o, uv, n: n ?? t.dir([0, 0, 1]), sway: Array.isArray(sway) ? sway : [sway * .3, sway * .3, sway, sway] });
    },
    // Copies another mesh into this one.
    add(other, x = 0, y = 0, z = 0, scale = 1, rotY = 0) {
      const t = turner(x, y, z, { rotY }), s = other.data;
      for (let i = 0; i < s.length; i += 13) {
        const p = t.at([s[i] * scale, s[i + 1] * scale, s[i + 2] * scale]), n = t.dir([s[i + 3], s[i + 4], s[i + 5]]);
        data.push(...p, ...n, ...s.slice(i + 6, i + 13));
      }
      return m;
    },
  };
  return m;
}
return { mesh, seeded, noise3 };
})();
