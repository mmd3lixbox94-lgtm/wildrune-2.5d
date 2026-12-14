// All Wildrune artwork, painted in code. Only the names in this destructuring are global.
const { makeCanvas, drawText, textWidth, drawWindow, monSprite, silhouette, personSprite, PLAYER_LOOK, drawGround, drawObject,
  drawGrassFront, drawBuilding, drawBattleBack, drawRune, OPENING, drawOpening, legendSprite, drawIntroBack, professorSprite } = (() => {

const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const cache = {};
const cached = (key, make) => cache[key] ||= make();

// ---------- painter: every pixel holds a colour ramp and a tone; shapes are masks painted in order ----------
let W, H, flip, zoom, left, ink, tone, last; // shapes are placed at (x - left) * zoom, so one drawing serves several sizes

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
// ramp tones: 0 outer outline, 1 inner line, 2 dark, 3 base, 4 light
const ramp = color => cached('ramp' + color, () => {
  const c = rgb(color);
  return [mix(c, [20, 12, 32], .86), mix(c, [34, 18, 48], .66), c.map((v, i) => Math.round(v * [.72, .62, .74][i])), c, c.map(v => Math.min(255, Math.round(v * 1.22 + 22)))];
});
const solid = color => cached('solid' + color, () => Array(5).fill(rgb(color)));

function paint(w, h, art, mirrored = false, scale = 1, offset = 0) {
  W = w; H = h; flip = mirrored; zoom = scale; left = offset; ink = Array(w * h).fill(null); tone = new Uint8Array(w * h); last = null;
  art();
  const canvas = makeCanvas(w, h), ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h);
  const empty = (x, y) => x < 0 || y < 0 || x >= w || y >= h || !ink[y * w + x];
  ink.forEach((r, i) => {
    if (!r) return;
    const x = i % w, y = i / w | 0;
    const outer = tone[i] === 1 && (empty(x - 1, y) || empty(x + 1, y) || empty(x, y - 1) || empty(x, y + 1));
    img.data.set([...r[outer ? 0 : tone[i]], 255], i * 4);
  });
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function mask(test, x0 = 0, y0 = 0, x1 = W, y1 = H) {
  const m = new Uint8Array(W * H);
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, x1); x++) if (test(x, y)) m[y * W + (flip ? W - 1 - x : x)] = 1;
  return m;
}
const el = (cx, cy, rx, ry = rx) => {
  cx = (cx - left) * zoom; cy *= zoom; rx = rx * zoom + .3; ry = ry * zoom + .3; // the .3 avoids one-pixel nubs at the poles
  return mask((x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, cx - rx, cy - ry, cx + rx + 1, cy + ry + 1);
};
const pg = (...p) => {
  p = p.map((v, i) => i % 2 ? v * zoom : (v - left) * zoom);
  const xs = p.filter((v, i) => i % 2 === 0), ys = p.filter((v, i) => i % 2);
  return mask((x, y) => {
    let inside = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
      if (p[i + 1] > y + .01 !== p[j + 1] > y + .01 && x < (p[j] - p[i]) * (y + .01 - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i] + .01) inside = !inside;
    return inside;
  }, Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1);
};
// thick smooth curve through x, y, radius triples
function cv(...p) {
  const pts = [], at = i => [(p[3 * i] - left) * zoom, p[3 * i + 1] * zoom, p[3 * i + 2] * zoom], n = p.length / 3;
  for (let i = 0; i < n - 1; i++) {
    const a = at(Math.max(i - 1, 0)), b = at(i), c = at(i + 1), d = at(Math.min(i + 2, n - 1));
    for (let t = 0; t <= 1; t += .05) pts.push(b.map((v, k) => k === 2 ? v + (c[k] - v) * t
      : .5 * (2 * v + (c[k] - a[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t + (3 * v - a[k] - 3 * c[k] + d[k]) * t ** 3)));
  }
  const edge = (k, side) => side * Math.max(...pts.map(q => side * q[k] + q[2] + 1));
  return mask((x, y) => pts.some(([a, b, r]) => (x - a) ** 2 + (y - b) ** 2 <= (r + .25) ** 2), edge(0, -1), edge(1, -1), edge(0, 1) + 1, edge(1, 1) + 1);
}
const polar = (x, y, deg, len) => [x + Math.sin(deg * Math.PI / 180) * len, y - Math.cos(deg * Math.PI / 180) * len]; // 0 = up, clockwise
// spiky shape: every third spike is shorter
const burst = (cx, cy, r, len, n, from = 0, to = 360, squash = 1) => {
  const p = [], step = (to - from) / n;
  for (let i = 0; i < n; i++) p.push(...polar(0, 0, from + step * i, r), ...polar(0, 0, from + step * (i + .5), r + len * (i % 3 === 1 ? .65 : 1)));
  p.push(...polar(0, 0, to, r));
  return pg(...p.map((v, i) => i % 2 ? cy + v * squash : cx + v));
};

function add(color, ...masks) {
  const m = last = new Uint8Array(W * H), r = ramp(color);
  for (const k of masks) k.forEach((v, i) => { if (v) m[i] = 1; });
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x];
  const near = new Uint16Array(W * H), far = new Uint16Array(W * H); // distance to the edge towards and away from the light
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) if (m[(y - 1) * W + x - 1]) near[y * W + x] = near[(y - 1) * W + x - 1] + 1;
  for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x >= 0; x--) if (m[(y + 1) * W + x + 1]) far[y * W + x] = far[(y + 1) * W + x + 1] + 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y)) continue;
    const i = y * W + x;
    ink[i] = r;
    if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) { tone[i] = 1; continue; }
    const a = near[i], b = far[i], t = a / (a + b || 1);
    tone[i] = a + b < 3 ? 3 : t < .27 ? 4 : t > .68 ? 2 : 3;
  }
}
const where = (masks, fn) => masks.forEach(m => m.forEach((v, i) => { if (v) fn(i); }));
const mark = (color, ...masks) => where(masks, i => { if (last[i] && tone[i] > 1) ink[i] = ramp(color); }); // recolour inside the last shape
// pale patch that stays bright in the shade
const belly = (color, ...masks) => { mark(color, ...masks); where(masks, i => { if (last[i] && tone[i] === 2) tone[i] = 3; }); };
const glow = () => last.forEach((v, i) => { if (v && tone[i] > 1) tone[i] = 3; }); // light sources carry no shadow
const flat = (color, ...masks) => where(masks, i => { ink[i] = solid(color); tone[i] = 3; });
const plot = (x, y, fn) => { x = flip ? W - 1 - x : x; if (x >= 0 && y >= 0 && x < W && y < H) fn(y * W + x); };
const px = (color, ...p) => { for (let i = 0; i < p.length; i += 2) plot(p[i], p[i + 1], j => { ink[j] = solid(color); tone[j] = 3; }); };
const trace = (p, fn) => {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x = (p[i] - left) * zoom, y = p[i + 1] * zoom, dx = (p[i + 2] - p[i]) * zoom, dy = (p[i + 3] - p[i + 1]) * zoom, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1;
    for (let k = 0; k <= n; k++) plot(Math.round(x + dx * k / n), Math.round(y + dy * k / n), fn);
  }
};
const seam = (...p) => trace(p, i => { if (last[i]) tone[i] = 1; }); // crease inside the last shape
const line = (color, ...p) => trace(p, i => { ink[i] = solid(color); tone[i] = 3; });
const box = (color, x, y, w, h) => flat(color, mask((a, b) => a >= x && b >= y && a < x + w && b < y + h));
const stamp = (x, y, rows, colors) => rows.forEach((row, j) => [...row].forEach((c, i) => { if (colors[c]) px(colors[c], x + i, y + j); }));
const both = art => { art(); flip = !flip; art(); flip = !flip; };
const layers = (back, ...parts) => (back ? parts.reverse() : parts).forEach(p => p());

// ---------- monster parts ----------
const FIRE = ['#f04c28', '#f8a028', '#fcf090'];
const TONGUE = [0, 0, -.3, -.04, -.44, -.28, -.36, -.56, -.24, -.4, -.12, -.7, .1, -1, .12, -.62, .28, -.78, .44, -.4, .3, -.06];
function flame(x, y, size, deg = 0) {
  const at = k => {
    const p = [];
    for (let i = 0; i < TONGUE.length; i += 2) {
      const [a, b] = polar(x, y, deg, -TONGUE[i + 1] * size * k + size * (1 - k) * .12);
      p.push(...polar(a, b, deg + 90, TONGUE[i] * size * k));
    }
    return pg(...p);
  };
  add(FIRE[0], at(1)); glow(); mark(FIRE[1], at(.72)); mark(FIRE[2], at(.42));
}
function mane(cx, cy, r, len, n, from, to) {
  add(FIRE[0], burst(cx, cy, r, len, n, from, to)); glow(); mark(FIRE[1], burst(cx, cy, r, len * .55, n, from, to)); mark(FIRE[2], burst(cx, cy, r - 1, len * .2, n, from, to));
}
// feathers, plumes or leaves spread from one point
function fan(color, x, y, from, to, n, len, r, tip, lenTo = len) {
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0, a = from + (to - from) * t, l = len + (lenTo - len) * t;
    const [mx, my] = polar(x, y, a, l * .55), [ex, ey] = polar(x, y, a, l);
    add(color, cv(x, y, r * .6, mx, my, r, ex, ey, .6));
    if (tip) mark(tip, el(ex, ey, l * .34));
  }
}
const INK = '#201828', WHITE = '#ffffff';
const cute = (x, y, iris) => stamp(x, y, ['.KK.', 'KWWK', 'KWKK', 'KKKK', 'KIIK', '.KK.'], { K: INK, W: WHITE, I: iris });
// angry eye: the brow falls towards the left; mirrored falls towards the right
const fierce = (x, y, iris, mirrored = false) => {
  const rows = ['....KK', '..KKWK', 'KKWIWK', '.KWKIK', '..KKK.'];
  stamp(x, y, mirrored ? rows.map(r => [...r].reverse().join('')) : rows, { K: INK, W: WHITE, I: iris });
};
const claws = (y, ...xs) => xs.forEach(x => px('#f8f0e0', x, y - 1, x, y - 2));

const BARK = '#a87448', SEED = '#dca868', LEAF = '#58b848', MOSS = '#389050', TIP = '#b0e058', BLOOM = '#e868a8';
const ROCK = '#b89c80', CRAG = '#8c7c90', GEM = '#48d0c8', MAW = '#583c54', LICHEN = '#80b050';
const PLUME = '#6878d8', NIGHT = '#4850a8', BOLT = '#f8d030', DOWN = '#e8ecfc', BEAK = '#f0a030';
const AQUA = '#48b8d8', GILL = '#f0688c', PALE = '#d8f4ec', DEEP = '#3868b8';
const SNOW = '#f0f4fc';
const COAT = '#f07838', SOOT = '#5c3c50', CREAM = '#fce4b0';

// Each stage is a function of `back`. Parts are listed back to front for the front view; the back view is
// mirrored and painted in reverse, so the tail ends up nearest.
const MONSTERS = {
  fire: [
    b => layers(b,
      () => { add(COAT, cv(40, 55, 3, 49, 54, 4, 53, 46, 3, 50, 40, 2)); flame(50, 41, 17, 8); },
      () => {
        add(COAT, el(35, 51, 10, 9.5));
        if (!b) belly(CREAM, el(29, 50, 6, 7)); else mark(SOOT, el(33, 46, 2, 1.5), el(38, 49, 2, 1.5), el(33, 53, 2, 1.5));
      },
      () => [28, 37].forEach(x => { add(COAT, cv(x, 52, 3, x - 1, 58, 3)); mark(SOOT, el(x - 1, 60, 5, 4)); }),
      () => {
        add(COAT, pg(14, 32, 10, 13, 25, 25), pg(28, 25, 41, 12, 40, 33));
        mark(SOOT, el(10, 13, 6), el(41, 12, 6));
        if (!b) belly(CREAM, pg(15, 29, 14, 21, 20, 26), pg(33, 26, 38, 20, 37, 29));
        add(COAT, el(26, 35, 14, 11), pg(13, 34, 8, 42, 17, 44), pg(39, 34, 46, 43, 35, 44));
        mark(SOOT, pg(22, 23, 25, 30, 27, 23), pg(28, 23, 31, 29, 33, 24));
        if (b) return;
        belly(CREAM, el(22, 41, 9, 5), pg(13, 38, 8, 42, 17, 44), pg(40, 38, 46, 43, 35, 44));
        cute(14, 32, '#d86030'); cute(27, 32, '#d86030');
        px(INK, 21, 38, 22, 38, 21, 40, 22, 40, 20, 41, 23, 41, 19, 40, 24, 40);
      }),
    b => layers(b,
      () => { add(COAT, cv(46, 44, 4, 55, 42, 4, 57, 33, 3, 54, 26, 2)); flame(54, 28, 23, 6); },
      () => [29, 50].forEach(x => { add(COAT, cv(x, 46, 4, x + 1, 58, 3)); mark(SOOT, el(x, 60, 6, 6)); }),
      () => {
        add(COAT, cv(25, 42, 8, 36, 43, 8, 46, 43, 8.5), pg(30, 37, 36, 30, 37, 37), pg(37, 37, 44, 30, 44, 38));
        mark(SOOT, el(38, 41, 2.5, 1.6), el(45, 40, 2.5, 1.6), el(42, 46, 2.5, 1.6), el(49, 45, 2, 1.6));
      },
      () => [22, 43].forEach(x => { add(COAT, cv(x, 46, 4.5, x - 1, 58, 3.5)); mark(SOOT, el(x, 60, 7, 6)); if (!b) claws(61, x - 4, x - 1, x + 2); }),
      () => {
        if (!b) add(CREAM, pg(12, 36, 30, 36, 33, 44, 27, 43, 25, 51, 20, 45, 15, 50, 14, 43, 8, 44));
        add(COAT, pg(10, 24, 4, 3, 20, 16), pg(23, 16, 37, 2, 35, 25));
        mark(SOOT, el(4, 3, 8), el(37, 2, 8));
        if (!b) belly(CREAM, pg(10, 22, 8, 12, 16, 18), pg(27, 18, 33, 11, 32, 22));
        add(COAT, el(21, 27, 13, 10.5), pg(9, 24, 4, 34, 12, 36), pg(33, 22, 43, 34, 29, 36));
        if (b) { mark(SOOT, pg(17, 16, 20, 25, 22, 16), pg(23, 16, 27, 24, 28, 17)); return; }
        belly(CREAM, el(16, 33, 8, 5), pg(9, 29, 4, 34, 12, 37), pg(34, 28, 43, 34, 29, 37));
        flame(22, 21, 12, 12);
        fierce(22, 24, '#e04028'); fierce(8, 24, '#e04028', true);
        px(INK, 14, 30, 15, 30, 16, 30); line(INK, 10, 34, 13, 33, 15, 34, 18, 33, 22, 35); px(WHITE, 19, 34, 19, 35, 12, 34);
      }),
    b => layers(b,
      () => { add(COAT, cv(50, 42, 4, 58, 38, 4, 58, 28, 3, 53, 22, 2)); flame(54, 25, 25, 8); },
      () => [31, 55].forEach(x => add(SOOT, cv(x, 46, 5, x + 1, 58, 4))),
      () => {
        add(COAT, cv(26, 41, 12, 39, 41, 10, 50, 43, 10));
        mark(SOOT, el(41, 37, 3, 2), el(48, 37, 3, 2), el(44, 43, 3, 2), el(52, 43, 3, 2), el(37, 43, 2.5, 2), el(49, 49, 3, 2));
        if (b) flame(44, 36, 13, 10);
      },
      () => [22, 47].forEach(x => { add(COAT, cv(x, 43, 7, x - 2, 58, 4.5)); mark(SOOT, el(x, 60, 10, 9)); if (!b) claws(62, x - 6, x - 3, x); }),
      () => {
        mane(25, 28, 15, 12, 13, 0, 360);
        add(COAT, pg(13, 20, 9, 2, 22, 13), pg(26, 13, 38, 2, 36, 21));
        mark(SOOT, el(9, 2, 8), el(38, 2, 8));
        add(COAT, el(23, 25, 13, 11), pg(11, 24, 6, 35, 14, 36), pg(34, 22, 42, 35, 29, 36));
        mark(SOOT, pg(18, 14, 21, 22, 23, 14), pg(24, 14, 28, 22, 30, 15));
        if (b) return;
        belly(CREAM, el(17, 32, 8, 5.5), pg(11, 28, 6, 35, 14, 37), pg(35, 27, 42, 35, 29, 37));
        fierce(23, 22, '#f8c020'); fierce(9, 22, '#f8c020', true);
        add(SOOT, el(16, 29, 2.5, 1.8)); line(INK, 10, 33, 13, 32, 16, 34, 20, 32, 25, 34); px(WHITE, 12, 33, 12, 34, 12, 35, 21, 33, 21, 34, 21, 35);
      }),
    b => layers(b,
      () => {
        add(COAT, cv(40, 42, 4, 48, 30, 4, 44, 16, 2)); flame(44, 19, 19, 4);
        add(COAT, cv(46, 46, 5, 56, 38, 4, 55, 26, 2.4)); flame(55, 29, 22, 9);
        add(COAT, cv(46, 52, 5, 57, 53, 4, 58, 45, 2.4)); flame(58, 48, 16, 10);
      },
      () => { add(SOOT, cv(38, 48, 5, 38, 58, 4.5)); add(COAT, cv(19, 42, 6, 10, 47, 5, 8, 53, 4)); mark(SOOT, el(7, 55, 7, 7)); if (!b) claws(57, 5, 8); },
      () => { add(COAT, cv(27, 38, 13, 37, 43, 11, 46, 47, 10)); mark(SOOT, pg(34, 28, 37, 43, 41, 30), pg(42, 32, 43, 46, 48, 36), pg(49, 36, 48, 48, 54, 42)); },
      () => [[27, 25], [49, 50]].forEach(([x, f]) => { add(COAT, cv(x, 45, 7.5, f, 58, 5)); mark(SOOT, el(f, 61, 12, 10)); if (!b) claws(62, f - 5, f - 1, f + 3); }),
      () => {
        mane(23, 28, 15, 13, 13, 0, 360);
        add('#f0e0c8', cv(13, 14, 2.6, 6, 10, 2.4, 4, 4, 1.6, 8, 1, .6)); add('#f0e0c8', cv(26, 13, 3, 34, 11, 2.8, 37, 5, 2, 33, 1, .6));
        add(COAT, pg(11, 18, 11, 5, 19, 13)); add(COAT, pg(22, 12, 29, 5, 30, 20)); mark(SOOT, el(29, 5, 7));
        add(COAT, el(20, 23, 11.5, 10), pg(10, 23, 5, 33, 14, 33), pg(30, 22, 38, 34, 25, 34));
        mark(SOOT, pg(14, 13, 19, 23, 24, 13));
        if (b) return;
        belly(CREAM, el(15, 30, 8, 5), pg(11, 27, 5, 33, 14, 35), pg(31, 26, 38, 34, 25, 36));
        flame(19, 18, 10);
        fierce(20, 20, '#f8e040'); fierce(7, 20, '#f8e040', true);
        add(SOOT, el(14, 26, 2.6, 1.8)); add('#802838', el(15, 31.5, 5, 2.6)); px(WHITE, 11, 30, 11, 31, 18, 30, 18, 31, 18, 32);
      }),
  ],

  water: [
    b => layers(b,
      () => { add(GILL, cv(44, 50, 3, 53, 47, 5, 59, 36, 2)); add(AQUA, cv(40, 52, 6, 51, 48, 3, 57, 38, 1)); },
      () => { add(AQUA, el(40, 53, 10, 7)); mark(DEEP, el(42, 49, 2, 1.5), el(37, 48, 1.6, 1.2), el(46, 53, 1.6, 1.3)); },
      () => [20, 33, 46].forEach(x => add(AQUA, el(x, 57, 4.5, 3.6))),
      () => {
        [[12, 36, 2, 24], [10, 41, 0, 35], [12, 46, 2, 48], [43, 36, 54, 24], [45, 41, 57, 35], [43, 46, 53, 49]].forEach(([x, y, ex, ey]) => add(GILL, cv(x, y, 2, (x + ex) / 2, (y + ey) / 2 - 1, 3, ex + (ex < 28 ? 2 : -2), ey + 1, 1.4)));
        add(AQUA, el(27.5, 43, 18, 12.5));
        mark(DEEP, el(22, 34, 2, 1.4), el(30, 33, 2.4, 1.6), el(37, 36, 1.8, 1.4));
        if (b) return;
        belly(PALE, el(25, 52, 14, 5));
        cute(13, 40, '#3060a0'); cute(34, 40, '#3060a0');
        px('#f8a0b0', 12, 47, 13, 47, 14, 47, 37, 47, 38, 47, 39, 47);
        line(INK, 20, 46, 22, 48, 25, 47, 28, 48, 31, 46);
      }),
    b => layers(b,
      () => { add(GILL, cv(44, 40, 4, 54, 33, 7, 61, 17, 1)); add(AQUA, cv(40, 42, 7, 52, 35, 4, 60, 20, 1)); },
      () => { add(AQUA, cv(30, 46, 4, 33, 54, 3.5, 29, 60, 2.5)); add(AQUA, cv(50, 46, 4, 57, 52, 3, 60, 58, 2.5)); },
      () => {
        add(GILL, burst(38, 36, 8, 7, 5, -60, 60));
        add(AQUA, cv(25, 40, 8, 36, 43, 8.5, 46, 42, 8));
        if (!b) belly(PALE, cv(22, 47, 4, 36, 51, 3, 46, 49, 3));
        mark(DEEP, el(34, 38, 2.4, 1.8), el(41, 37, 2.4, 1.8), el(47, 40, 2, 1.6));
      },
      () => { add(AQUA, cv(44, 46, 5, 46, 54, 3.5, 41, 60, 2.8)); add(AQUA, cv(22, 46, 4.5, 16, 53, 3.5, 9, 57, 2.6)); },
      () => {
        [[30, 22, 43, 8], [32, 27, 48, 19], [31, 33, 46, 30], [12, 20, 4, 5], [10, 25, 0, 14]].forEach(([x, y, ex, ey]) => add(GILL, cv(x, y, 2.4, (x + ex) / 2, (y + ey) / 2 - 2, 3.4, ex, ey, .8)));
        add(AQUA, el(21, 29, 14, 10.5));
        mark(DEEP, el(17, 21, 2.2, 1.6), el(24, 21, 2.6, 1.8), el(31, 26, 2, 1.8));
        if (b) return;
        belly(PALE, el(18, 37, 11, 5));
        fierce(22, 26, '#e0a020'); fierce(7, 26, '#e0a020', true);
        line(INK, 8, 33, 11, 35, 18, 34, 26, 35, 29, 32); px(WHITE, 13, 35, 13, 36, 22, 35, 22, 36);
      }),
    b => layers(b,
      () => { add(GILL, cv(52, 46, 5, 59, 40, 5, 61, 27, 1)); add(DEEP, cv(50, 48, 7, 57, 43, 4, 61, 29, 1)); },
      () => [33, 54].forEach(x => add(DEEP, cv(x, 48, 6, x, 58, 5))),
      () => {
        fan(GILL, 40, 34, -35, 80, 6, 29, 5.5);
        add(AQUA, el(40, 38, 18, 17));
        mark(DEEP, el(41, 23, 13, 5), el(53, 35, 3, 2.6), el(47, 37, 2.6, 2.2), el(54, 43, 2, 2));
        if (!b) belly(PALE, el(34, 55, 15, 5));
      },
      () => [21, 46].forEach(x => { add(AQUA, cv(x, 48, 7.5, x - 1, 57, 6)); if (!b) claws(62, x - 5, x - 1, x + 3); }),
      () => {
        [[33, 28, 45, 13], [36, 33, 51, 23], [36, 40, 50, 36], [11, 26, 5, 11], [8, 31, 1, 20]].forEach(([x, y, ex, ey]) => add(GILL, cv(x, y, 3, (x + ex) / 2, (y + ey) / 2 - 2, 4.4, ex, ey, 1)));
        add(AQUA, el(22, 35, 17, 12.5));
        mark(DEEP, pg(14, 21, 17, 29, 20, 20), pg(21, 20, 24, 28, 28, 21), pg(30, 23, 31, 31, 35, 26));
        if (b) return;
        belly(PALE, el(19, 44, 14, 7));
        fierce(24, 31, '#f8c830'); fierce(6, 31, '#f8c830', true);
        px(INK, 14, 37, 18, 37); line(INK, 6, 41, 9, 42, 18, 41, 28, 42, 34, 38);
        add(SNOW, cv(10, 42, 2.4, 7, 49, 2, 3, 52, .6)); add(SNOW, cv(28, 42, 2.6, 27, 50, 2.2, 22, 54, .6));
      }),
    b => layers(b,
      () => { fan(GILL, 54, 26, -50, 60, 5, 22, 4, '#fcb0c0'); add(DEEP, cv(44, 56, 7, 58, 50, 6, 60, 38, 4, 54, 26, 2.5)); },
      () => { add(DEEP, cv(14, 54, 7, 30, 57, 6, 48, 55, 7)); mark(AQUA, el(22, 52, 3, 1.6), el(33, 54, 3, 1.6), el(44, 51, 3, 1.6)); },
      () => fan(GILL, 38, 40, 35, 120, 5, 25, 4, '#fcb0c0', 20),
      () => {
        add(DEEP, cv(30, 20, 8, 36, 32, 9, 32, 44, 11, 22, 54, 8));
        if (!b) { belly(PALE, cv(22, 22, 6, 29, 33, 5, 24, 45, 7, 17, 54, 5)); [30, 35, 40, 45, 50].forEach(y => seam(18, y + 1, 26, y + 2, 32, y)); }
        else mark(AQUA, el(35, 26, 2.4), el(37, 34, 2.4), el(33, 42, 2.6), el(26, 50, 2.6));
      },
      () => fan(GILL, 20, 42, -125, -60, 4, 19, 4, '#fcb0c0'),
      () => {
        [[33, 12, 46, 1], [35, 17, 52, 8], [34, 23, 50, 18], [18, 9, 15, 0], [16, 10, 7, 1]].forEach(([x, y, ex, ey]) => { add(GILL, cv(x, y, 3, (x + ex) / 2, (y + ey) / 2 - 1, 4, ex, ey, 1)); mark('#fcb0c0', el(ex, ey, 7)); });
        add(DEEP, el(23, 17, 14, 10), el(13, 21, 10, 7));
        mark(AQUA, el(20, 9, 3, 1.6), el(27, 10, 3, 1.8), el(33, 15, 2, 2));
        if (b) return;
        belly(PALE, el(12, 27, 12, 4));
        fierce(20, 13, '#f8e040'); fierce(6, 13, '#f8e040', true);
        px(INK, 7, 20, 11, 20); line(INK, 3, 23, 8, 24, 16, 23, 26, 25, 30, 22); px(WHITE, 6, 24, 6, 25, 6, 26, 12, 24, 12, 25, 18, 24, 18, 25, 18, 26, 24, 25, 24, 26);
      }),
  ],

  leaf: [
    b => {
      add(BARK, cv(26, 56, 2.5, 24, 60, 2.5)); add(BARK, cv(38, 56, 2.5, 40, 60, 2.5));
      add(SEED, pg(32, 24, 40, 32, 45, 42, 45, 50, 40, 57, 32, 60, 24, 57, 19, 50, 19, 42, 24, 32));
      add(LEAF, burst(32, 37, 13, 5, 8, -100, 100));
      add(LEAF, cv(30, 26, 2, 22, 20, 5, 11, 20, .8)); seam(27, 23, 16, 20); add(LEAF, cv(34, 26, 2, 42, 18, 5, 53, 17, .8)); seam(37, 22, 48, 18);
      add(BLOOM, el(32, 18, 5, 7)); seam(32, 12, 30, 18, 32, 24); add(LEAF, cv(28, 24, 2, 36, 24, 2));
      if (b) return;
      cute(23, 43, '#489040'); cute(37, 43, '#489040'); px('#f08878', 21, 50, 22, 50, 41, 50, 42, 50); line(INK, 30, 49, 31, 50, 32, 50, 33, 49);
    },
    b => {
      fan(LEAF, 32, 24, -75, 75, 5, 23, 4, TIP); add(BLOOM, el(32, 13, 6, 9)); seam(32, 5, 29, 14, 32, 21); seam(34, 8, 35, 16);
      add(BARK, cv(25, 54, 4, 21, 60, 3)); add(BARK, cv(39, 54, 4, 43, 60, 3));
      both(() => { add(BARK, pg(17, 34, 5, 28, 17, 43)); add(BARK, pg(15, 44, 4, 46, 18, 52)); });
      add('#78b850', el(32, 42, 17, 15), pg(22, 30, 32, 18, 42, 30)); seam(24, 29, 20, 38, 21, 46); seam(40, 29, 44, 38, 43, 46);
      if (b) { seam(32, 22, 32, 54); add(BARK, pg(28, 36, 32, 27, 36, 36)); add(BARK, pg(27, 49, 32, 39, 37, 49)); }
      else belly('#e0e8a0', el(32, 51, 12, 7));
      both(() => add(LEAF, cv(16, 40, 2, 8, 48, 4, 5, 57, .7)));
      if (b) return;
      fierce(34, 36, '#e040a0'); fierce(22, 36, '#e040a0', true); line(INK, 24, 46, 27, 49, 32, 48, 37, 49, 40, 45); px(WHITE, 27, 47, 28, 47, 28, 48, 36, 47, 35, 47, 35, 48);
    },
    b => {
      add(BARK, cv(26, 50, 6, 24, 59, 5)); add(BARK, cv(40, 50, 6, 42, 59, 5));
      add(BARK, el(32, 39, 16, 16)); if (!b) mark(SEED, el(32, 44, 10, 10));
      both(() => { add(BARK, cv(14, 28, 7, 7, 40, 6, 9, 54, 8)); seam(8, 36, 9, 46); seam(12, 40, 12, 50); add(BLOOM, pg(1, 44, 1, 36, 6, 41)); if (!b) claws(62, 5, 9, 13); });
      both(() => fan(LEAF, 17, 26, -110, 20, 5, 17, 4.5, TIP, 15));
      add(MOSS, burst(32, 25, 11, 6, 11));
      if (b) { seam(32, 30, 31, 50); add(BLOOM, pg(28, 38, 32, 28, 36, 38)); add(BLOOM, pg(27, 50, 32, 39, 37, 50)); return; }
      add(MOSS, cv(17, 38, 1.6, 30, 48, 1.8, 47, 40, 1.6)); [22, 30, 38].forEach(x => px(BLOOM, x, 48 - Math.abs(x - 30) / 4 | 0, x, 47 - Math.abs(x - 30) / 4 | 0));
      add(BARK, el(32, 27, 11.5, 9.5)); mark(MOSS, el(32, 18, 9, 4)); fierce(34, 24, '#f8e040'); fierce(24, 24, '#f8e040', true);
      line(INK, 26, 32, 29, 31, 35, 31, 38, 32); px(WHITE, 28, 31, 28, 30, 28, 29, 36, 31, 36, 30, 36, 29);
      add(BLOOM, el(32, 13, 5, 6)); seam(32, 8, 31, 17);
    },
    b => {
      both(() => { add(BARK, cv(26, 48, 6, 18, 55, 5, 8, 60, 2.4)); add(BARK, cv(28, 50, 6, 25, 60, 3)); });
      both(() => { add(BARK, cv(24, 32, 5, 10, 34, 4, 6, 45, 4)); fan(LEAF, 6, 44, 140, 240, 4, 12, 2.6, TIP); });
      add(BARK, cv(32, 24, 11, 32, 40, 11, 32, 52, 12)); seam(23, 42, 24, 56); seam(40, 40, 39, 56); seam(28, 52, 29, 60); seam(35, 52, 34, 60);
      add(MOSS, burst(13, 22, 8, 4, 10)); add(MOSS, burst(51, 22, 8, 4, 10)); add(MOSS, burst(32, 20, 13, 4, 14));
      add(LEAF, burst(19, 13, 9, 4, 11)); add(LEAF, burst(45, 13, 9, 4, 11)); add(LEAF, burst(32, 11, 8, 4, 11));
      [[10, 20], [20, 9], [33, 7], [46, 10], [54, 20], [26, 18], [41, 19]].forEach(([x, y]) => { px(BLOOM, x - 1, y, x + 1, y, x, y - 1, x, y + 1); px('#fce870', x, y); });
      if (b) { add('#503038', el(31, 42, 4, 5.5)); add(MOSS, cv(24, 56, 1, 29, 50, 2, 39, 48, 1.6, 41, 38, 1)); return; }
      fierce(34, 32, '#f8f060'); fierce(24, 32, '#f8f060', true); add(MOSS, pg(24, 42, 40, 42, 38, 50, 35, 48, 32, 56, 29, 48, 26, 50)); line(INK, 28, 41, 36, 41);
    },
  ],

  storm: [
    b => layers(b,
      () => add(NIGHT, pg(43, 46, 56, 38, 53, 46, 57, 50, 44, 54)),
      () => { add(BEAK, el(26, 60, 4, 1.8)); add(BEAK, el(38, 60, 4, 1.8)); },
      () => {
        add(BOLT, pg(30, 34, 25, 24, 30, 25, 28, 14, 38, 26, 33, 25, 37, 34));
        add(PLUME, burst(32, 45, 14, 2.5, 16));
        if (!b) belly(DOWN, el(29, 51, 10, 8), el(24, 42, 5, 5), el(35, 42, 5, 5));
      },
      () => { add(NIGHT, cv(44, 43, 3.5, 47, 50, 3.5, 43, 55, 1)); if (b) add(NIGHT, cv(22, 43, 4, 20, 50, 4, 24, 55, 1)); },
      () => { if (!b) { cute(21, 39, '#6050b0'); cute(33, 39, '#6050b0'); add(BEAK, pg(24, 44, 33, 44, 28, 51)); } }),
    b => layers(b,
      () => { add(NIGHT, cv(44, 46, 4, 54, 50, 3, 62, 47, .6)); add(NIGHT, cv(44, 48, 4, 52, 56, 3, 60, 59, .6)); },
      () => { add(NIGHT, cv(36, 36, 4, 48, 24, 6, 57, 12, 1)); add(PLUME, cv(36, 38, 4, 50, 31, 5, 60, 22, 1)); mark(BOLT, el(60, 20, 8)); },
      () => [29, 39].forEach(x => { add(BEAK, cv(x, 52, 1.6, x, 59, 1.4)); add(BEAK, cv(x - 3, 60, 1.2, x + 2, 60, 1.2)); }),
      () => { add(PLUME, cv(24, 28, 8, 30, 40, 10.5, 42, 47, 6)); if (!b) belly(DOWN, cv(17, 34, 6, 25, 46, 7, 36, 53, 4)); },
      () => { if (!b) { add(NIGHT, cv(34, 38, 4, 42, 44, 5, 52, 46, .8)); mark(BOLT, el(52, 46, 7)); } else fan(NIGHT, 36, 36, 100, 150, 3, 20, 4, BOLT); },
      () => {
        fan(BOLT, 25, 19, 10, 80, 3, 19, 3);
        add(PLUME, el(22, 23, 11, 10));
        if (b) return;
        belly(DOWN, el(16, 29, 8, 6));
        add(BEAK, pg(13, 23, 13, 30, 2, 30)); fierce(17, 19, '#f8c020'); seam(13, 27, 6, 29);
      }),
    b => layers(b,
      () => fan(NIGHT, 40, 48, 100, 150, 4, 23, 4, BOLT),
      () => { fan(NIGHT, 38, 34, 15, 75, 5, 36, 5, BOLT, 26); fan(PLUME, 37, 35, 10, 80, 4, 23, 4.5); },
      () => { if (!b) fan(NIGHT, 20, 34, -50, -15, 3, 24, 4.5, BOLT, 32); else fan(NIGHT, 22, 34, -70, -15, 4, 24, 4.5, BOLT, 32); },
      () => { add(PLUME, cv(27, 24, 9, 30, 38, 12.5, 37, 48, 8)); if (!b) { belly(DOWN, cv(21, 30, 6, 24, 42, 8, 33, 52, 5)); seam(18, 38, 21, 41, 24, 38, 27, 41, 30, 38); seam(21, 45, 24, 48, 27, 45, 30, 48, 33, 45); } },
      () => [26, 39].forEach(x => { add(PLUME, cv(x, 48, 5, x, 54, 3.5)); add(BEAK, cv(x, 55, 2, x, 59, 1.6)); add(BEAK, cv(x - 4, 60, 1.4, x + 3, 60, 1.4)); if (!b) claws(62, x - 5, x - 1, x + 3); }),
      () => {
        fan(BOLT, 26, 18, -12, 80, 5, 18, 3.2, null, 20);
        add(PLUME, el(24, 19, 11, 9.5));
        if (b) return;
        belly(DOWN, el(18, 26, 9, 5)); add(BEAK, pg(15, 17, 16, 26, 10, 25, 6, 30, 4, 23, 8, 18)); seam(15, 23, 8, 24); fierce(18, 15, '#f84830');
      }),
    b => {
      fan(NIGHT, 32, 42, 140, 220, 5, 21, 4, BOLT);
      both(() => {
        const feathers = (color, n, scale, r, tip) => {
          for (let i = 0; i < n; i++) {
            const t = i / (n - 1), x = 26 - 13 * t, y = 38 - 21 * t, a = -142 + 124 * t, reach = Math.min(25, (x - 1) / Math.sin(-a * Math.PI / 180), a > -75 ? (y - 1) / Math.cos(a * Math.PI / 180) : 25);
            fan(color, x, y, a, 0, 1, reach * scale * (i % 2 ? .9 : 1), r, tip);
          }
        };
        feathers(NIGHT, 8, 1, 4.4, BOLT); feathers(PLUME, 6, .58, 3.6);
        add(PLUME, cv(27, 37, 5, 19, 27, 3.4, 14, 17, 1.6));
      });
      add(PLUME, el(32, 41, 11, 14));
      if (!b) { belly(DOWN, el(32, 45, 8, 11)); [38, 43, 48].forEach(y => seam(25, y, 28, y + 2, 31, y, 34, y + 2, 38, y)); }
      else mark(BOLT, pg(33, 32, 27, 43, 32, 43, 29, 54, 38, 40, 33, 40, 37, 32));
      both(() => { add(BEAK, cv(26, 53, 2.4, 25, 58, 2)); add(BEAK, cv(21, 60, 1.6, 28, 60, 1.6)); if (!b) claws(62, 20, 24, 28); });
      add('#8890b0', burst(32, 29, 12, 4, 13, 0, 360, .62));
      add(BOLT, pg(25, 14, 18, 2, 27, 8, 31, 0, 35, 8, 45, 1, 39, 14)); add(PLUME, el(32, 18, 9.5, 9));
      if (b) { mark(NIGHT, pg(28, 8, 36, 8, 32, 27)); return; }
      belly(DOWN, el(31, 25, 7, 4)); fierce(34, 14, '#f84830'); fierce(24, 14, '#f84830', true); add(BEAK, pg(28, 18, 35, 18, 34, 25, 31, 30, 28, 25)); seam(29, 23, 34, 23);
    },
  ],

  stone: [
    b => {
      add(CRAG, el(24, 59, 5, 3)); add(CRAG, el(41, 59, 5, 3));
      add(GEM, pg(38, 36, 43, 24, 48, 38)); add(GEM, pg(31, 36, 33, 22, 41, 35));
      add(ROCK, pg(26, 31, 38, 30, 47, 37, 51, 47, 47, 56, 39, 60, 24, 60, 16, 55, 13, 45, 17, 36)); seam(38, 30, 41, 36, 38, 39); seam(47, 54, 43, 51);
      if (b) { seam(24, 40, 29, 45, 26, 50); mark(LICHEN, el(28, 32, 11, 5)); return; }
      mark(LICHEN, el(24, 32, 10, 4)); cute(19, 42, '#308888'); cute(34, 42, '#308888'); line(INK, 26, 50, 28, 51, 30, 50); px('#f09880', 17, 49, 18, 49, 38, 49, 39, 49);
    },
    b => {
      add(CRAG, pg(20, 48, 30, 48, 30, 61, 16, 61)); add(CRAG, pg(35, 48, 45, 48, 49, 61, 35, 61));
      fan(GEM, 33, 22, -30, 50, 3, 18, 4);
      if (b) add(CRAG, pg(44, 32, 54, 22, 62, 27, 62, 37, 54, 42, 46, 40));
      add(ROCK, pg(23, 17, 41, 17, 48, 27, 48, 42, 42, 52, 24, 52, 17, 42, 17, 27)); seam(42, 19, 39, 26, 44, 31); seam(24, 51, 27, 46, 24, 42);
      if (b) { mark(LICHEN, el(30, 19, 10, 4)); seam(28, 28, 33, 34, 30, 42); add(CRAG, pg(2, 34, 12, 28, 19, 33, 20, 43, 12, 49, 3, 45)); return; }
      mark(LICHEN, el(28, 18, 9, 3.4)); fierce(31, 25, '#20a8a0'); fierce(19, 25, '#20a8a0', true); add(MAW, pg(23, 35, 37, 34, 36, 40, 24, 40)); px(WHITE, 25, 36, 26, 36, 29, 36, 30, 36, 33, 36, 34, 36, 27, 38, 28, 38, 31, 38, 32, 38);
      add(CRAG, pg(2, 36, 8, 28, 17, 29, 21, 37, 18, 46, 7, 47)); seam(6, 36, 18, 36); seam(10, 30, 10, 36); seam(14, 30, 14, 36);
      add(CRAG, pg(43, 38, 49, 31, 59, 32, 62, 41, 58, 50, 46, 49)); seam(46, 40, 59, 40); seam(50, 34, 50, 40); seam(55, 34, 55, 40);
    },
    b => {
      fan(GEM, 40, 34, -25, 85, 5, 32, 6, null, 22); fan('#88ece0', 38, 32, -10, 50, 3, 21, 4.5);
      add(CRAG, pg(46, 42, 58, 40, 62, 61, 46, 61));
      add(ROCK, pg(20, 22, 38, 18, 54, 28, 59, 42, 54, 54, 30, 56, 14, 48)); seam(40, 20, 44, 32, 40, 40, 46, 52); seam(58, 40, 50, 38);
      add(CRAG, pg(26, 46, 40, 44, 43, 61, 25, 61)); seam(30, 60, 31, 54); seam(37, 60, 36, 54);
      if (b) { fan(GEM, 36, 46, -60, 50, 4, 20, 4.5); return; }
      add(CRAG, pg(4, 44, 16, 40, 20, 50, 18, 61, 2, 61)); seam(7, 60, 8, 55); seam(13, 60, 13, 55);
      add(MAW, pg(3, 30, 36, 30, 34, 46, 8, 46));
      add(ROCK, pg(5, 40, 36, 38, 38, 44, 32, 51, 10, 51, 3, 46));
      [7, 14, 21, 28].forEach(x => flat(SNOW, pg(x, 42, x + 3, 34, x + 6, 42)));
      add(ROCK, pg(8, 17, 26, 13, 37, 21, 39, 33, 28, 35, 3, 35, 2, 27)); seam(26, 14, 24, 20); [5, 12, 19, 26].forEach(x => flat(WHITE, pg(x, 33, x + 6, 33, x + 3, 40)));
      fierce(19, 23, '#20c8b8'); fierce(5, 23, '#20c8b8', true);
    },
    b => {
      const ridge = () => {
        add(CRAG, pg(3, 34, 9, 15, 13, 18, 20, 4, 25, 11, 32, 0, 39, 12, 45, 5, 51, 19, 55, 14, 61, 34, ...(b ? [46, 46, 38, 40, 32, 49, 25, 41, 17, 46] : [])));
        belly(SNOW, mask((x, y) => y < 9 + [0, 2, 4, 3, 1][x % 5])); seam(32, 12, 29, 20); seam(20, 14, 17, 22); seam(46, 15, 49, 24);
      };
      const arms = () => both(() => {
        fan(GEM, 10, 26, -40, 25, 3, 13, 3.6);
        add(CRAG, pg(1, 26, 9, 19, 18, 23, 20, 34, 12, 39, 2, 36)); mark(LICHEN, el(9, 21, 10, 4)); add(ROCK, pg(3, 36, 13, 36, 16, 47, 2, 47));
        add(CRAG, pg(0, 47, 8, 43, 18, 46, 20, 57, 14, 62, 2, 61)); seam(7, 61, 7, 54); seam(13, 61, 13, 54);
      });
      if (!b) ridge();
      add(CRAG, pg(19, 48, 31, 48, 30, 62, 15, 62)); add(CRAG, pg(33, 48, 45, 48, 49, 62, 34, 62));
      if (b) arms();
      add(ROCK, pg(14, 30, 50, 30, 49, 50, 42, 56, 22, 56, 15, 50)); seam(18, 40, 22, 46, 19, 52); seam(47, 38, 42, 44, 45, 50);
      if (b) { ridge(); fan(GEM, 32, 38, -55, 55, 5, 18, 4); return; }
      add(GEM, pg(32, 43, 38, 49, 32, 56, 26, 49));
      add(ROCK, pg(22, 17, 42, 17, 46, 27, 43, 39, 37, 44, 27, 44, 21, 39, 18, 27)); seam(41, 30, 39, 37);
      fierce(33, 25, '#30f0e0'); fierce(25, 25, '#30f0e0', true); add('#9c8470', pg(18, 18, 32, 23, 46, 18, 46, 24, 32, 28, 18, 24));
      add(MAW, pg(23, 34, 41, 34, 38, 40, 26, 40)); px(WHITE, 25, 35, 26, 35, 29, 35, 30, 35, 33, 35, 34, 35, 37, 35, 38, 35, 28, 38, 31, 38, 32, 38, 35, 38);
      arms();
    },
  ],
};
const monSprite = (line, stage, back = false) => cached(`mon${line}${stage}${back}`, () => paint(64, 64, () => MONSTERS[line][stage](back), back));

const tinted = new WeakMap();
function silhouette(canvas, color) {
  if (!tinted.has(canvas)) tinted.set(canvas, {});
  return tinted.get(canvas)[color] ||= (() => {
    const c = makeCanvas(canvas.width, canvas.height), ctx = c.getContext('2d');
    ctx.drawImage(canvas, 0, 0); ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = color; ctx.fillRect(0, 0, c.width, c.height);
    return c;
  })();
}

// ---------- font: one byte per column, low bit = top row, high bit = descender row ----------
const GLYPHS = ('0000|5F|030003|147F147F14|242A7F2A12|2313086462|3649552250|03|3E41|413E|14083E0814|08083E0808|8060|080808|6060|60180601|' +
  '3E41413E|427F40|62514946|22494936|1814127F10|27454539|3E494932|01710907|36494936|2649493E|24|8064|081422|14141414|221408|02510906|3E415D551E|' +
  '7E0909097E|7F494936|3E414122|7F41413E|7F494941|7F090901|3E41497A|7F08087F|417F41|3040403F|7F081463|7F404040|7F020C027F|7F0408107F|3E4141413E|7F090906|3E4151215E|7F091966|' +
  '26494932|01017F0101|3F40403F|0F3040300F|3F4038403F|6314081463|0708700807|6151494543|7F41|01061860|417F|020102|80808080|0102|' +
  '20545478|7F444438|38444428|3844447F|38545458|087E09|18A4A47C|7F040478|7D|807D|7F102844|7F|7C04780478|7C040478|38444438|FC242418|182424FC|7C0804|' +
  '48545424|043F44|3C40407C|0C3040300C|3C4030403C|6C10106C|1CA0A07C|64544C|083641|7F|413608|04020402').split('|').map(h => h.match(/../g).map(v => parseInt(v, 16)));
const glyph = ch => GLYPHS[ch.charCodeAt(0) - 32] || GLYPHS[31];
const textWidth = str => Math.max(...str.split('\n').map(l => [...l].reduce((w, ch) => w + glyph(ch).length + 1, 0) - (l ? 1 : 0)));
function drawText(ctx, str, x, y, color = '#383840', shadow = '#c8c8c0') {
  let cx = x;
  for (const ch of str) {
    if (ch === '\n') { cx = x; y += 10; continue; }
    const g = glyph(ch);
    ctx.drawImage(cached(`glyph${ch}${color}${shadow}`, () => {
      const c = makeCanvas(g.length + 1, 9), t = c.getContext('2d');
      const dots = (fill, offsets) => { t.fillStyle = fill; g.forEach((bits, i) => { for (let j = 0; j < 8; j++) if (bits >> j & 1) offsets.forEach(([a, b]) => t.fillRect(i + a, j + b, 1, 1)); }); };
      if (shadow) dots(shadow, [[1, 0], [0, 1], [1, 1]]);
      dots(color, [[0, 0]]);
      return c;
    }), cx, y);
    cx += g.length + 1;
  }
}

function drawWindow(ctx, x, y, w, h) {
  const r = (c, a, b, i, j) => { ctx.fillStyle = c; ctx.fillRect(x + a, y + b, i, j); };
  r('#303850', 2, 0, w - 4, h); r('#303850', 0, 2, w, h - 4); r('#303850', 1, 1, w - 2, h - 2);
  r('#50a0a8', 2, 1, w - 4, h - 2); r('#50a0a8', 1, 2, w - 2, h - 4);
  r('#a8e0d8', 2, 1, w - 4, 1); r('#a8e0d8', 1, 2, 1, h - 4);
  r('#303850', 3, 3, w - 6, h - 6); r('#f8f8f0', 4, 4, w - 8, h - 8); r('#d8e0dc', 4, 4, w - 8, 1);
}

// ---------- people ----------
const PLAYER_LOOK = { hair: '#8c4a2c', shirt: '#2c9c94', pants: '#4c4468', hat: '#f0b038' };
// k outline, h hair, c hat, s skin, e eye, t shirt, p trousers, o shoe; capitals are the shaded tone
const HEAD = {
  down: ['.....kkkkkk.....', '...kkhhhhhhkk...', '..khhhhhhhhhhk..', '..khhhhhhhhhHk..', '..khhhhhhhhhHk..', '..khshhshhshHk..', '..khsssssssshk..',
    '..kssessssessk..', '..kSsessssesSk..', '...ksssssssSk...', '....kksssSkk....'],
  up: ['.....kkkkkk.....', '...kkhhhhhhkk...', '..khhhhhhhhhhk..', '..khhhhhhhhhHk..', '..khhhhhhhhhHk..', '..khhhhhhhhhHk..', '..khhhhhhhhHHk..',
    '..khhhhhhhhHHk..', '..kshhhhhhHHsk..', '...khHhHhHHHk...', '....kkHHHHkk....'],
  left: ['.....kkkkkk.....', '...kkhhhhhhkk...', '..khhhhhhhhhhk..', '..khhhhhhhhhHk..', '..khhhhhhhhhHk..', '..khshhhhhhhHk..', '..kssssshshhHk..',
    '..ksessssshHHk..', '..ksesssSshHHk..', '...ksssssSsHk...', '....kksssSkk....'],
};
const BODY = {
  down: ['...kttttttttk...', '..kttttttttTTk..', '..kstttttttTsk..', '..kskttttTTksk..', '...kkttttTTkk...'],
  up: ['...kttttttttk...', '..kttttttttTTk..', '..ksttttttTTsk..', '..kskttttTTksk..', '...kkttttTTkk...'],
  left: ['.....ktttttk....', '....ktttttTTk...', '....ktttTTTTk...', '....ktttssTTk...', '.....kttssTk....'],
};
const LEGS = {
  front: [['....kppppPPk....', '....kppkkPPk....', '....kppkkPPk....', '....kookkook....', '....kkkkkkkk....'],
    ['....kppppPPk....', '....kppkkPPk....', '....kookkPPk....', '....kkkkkook....', '........kkkk....']],
  left: [['.....kppPPPk....', '.....kppPPk.....', '.....kppPPk.....', '....kooooOk.....', '....kkkkkkk.....'],
    ['.....kppPPPk....', '....kpppkPPPk...', '...kppkk.kPPPk..', '..kook....kook..', '..kkk......kkk..'],
    ['.....kPPpppk....', '....kPPPkpppk...', '...kPPkk.kpppk..', '..kook....kook..', '..kkk......kkk..']],
};
const BRIM = { down: '..kCCCCCCCCCCk..', up: '..kccccccccCCk..', left: 'kCCCCCCcccccCk..' };
const mirrorRows = rows => rows.map(r => [...r].reverse().join(''));
function personSprite(look, dir, step) {
  return cached(`person${Object.values(look)}${dir}${step}`, () => {
    const side = dir === 'left' || dir === 'right', d = dir === 'right' ? 'left' : dir;
    const head = look.hat ? HEAD[d].map((r, i) => i < 5 ? r.replace(/h/g, 'c').replace(/H/g, 'C') : i === 5 ? BRIM[d] : r) : HEAD[d];
    const legs = side ? LEGS.left[step] : step === 2 ? mirrorRows(LEGS.front[1]) : LEGS.front[step];
    const tones = { k: '#282030', e: '#282030', s: '#fcd4ac', S: '#e8a888', o: '#685048', O: '#483430' };
    [['h', 'H', look.hair], ['t', 'T', look.shirt], ['p', 'P', look.pants], ['c', 'C', look.hat || look.hair]].forEach(([lit, dim, c]) => { tones[lit] = c; tones[dim] = hex(ramp(c)[2]); });
    return paint(16, 21, () => {
      stamp(0, 0, [...head, ...BODY[d], ...legs], tones);
      if (dir === 'up') return;
      if (look.beard) stamp(0, 9, side ? ['...hhshhh', '....hhhhH'] : ['....hhssssHH', '.....hhhhHH'], tones);
      if (look.glasses) stamp(0, 6, side ? ['...kkk', '...GeGkkkk', '...kkk'] : ['....kkk..kkk', '....GeGkkGeG', '....kkk..kkk'], { k: '#282030', e: '#282030', G: '#d8f0fc' });
    }, dir === 'right');
  });
}

// ---------- tiles ----------
const speckle = (seed, n, art) => { for (let i = 0; i < n; i++) { seed = seed * 1103515245 + 12345 & 0x7fffffff; art(seed >> 8 & 15, seed >> 16 & 15); } };
const grass = () => {
  box('#78cc58', 0, 0, 16, 16);
  [[2, 3], [10, 1], [6, 9], [13, 11], [1, 13]].forEach(([x, y]) => px('#60b84c', x, y, x + 1, y + 1, x + 2, y));
  px('#98e070', 7, 5, 12, 7, 3, 11, 14, 4, 9, 14);
};
const cosy = theme => theme === 'rest' || theme === 'home' || theme === 'hut'; // warm interiors; the lab is cool, the gym is rock
const floor = theme => {
  if (theme === 'gym') { box('#c0b098', 0, 0, 16, 16); line('#d8ccb4', 0, 15, 0, 0, 15, 0); line('#9c8c74', 0, 15, 15, 15, 15, 0); px('#ac9c80', 4, 5, 5, 6, 11, 10, 12, 10); return; }
  const [base, light, dark] = cosy(theme) ? ['#f4dcc0', '#fcecd8', '#e4c4a4'] : ['#dce4e8', '#f0f4f4', '#c4d0d8'];
  box(base, 0, 0, 16, 16); box(light, 0, 0, 8, 8); box(light, 8, 8, 8, 8); line(dark, 0, 7, 15, 7); line(dark, 0, 15, 15, 15);
};
const rock = theme => {
  const c = theme === 'cave' ? '#80708c' : '#b89470';
  const [, , dark, , light] = ramp(c).map(hex);
  box(dark, 0, 0, 16, 16); flat(c, pg(0, 3, 3, 0, 12, 0, 16, 3, 16, 10, 12, 13, 4, 13, 0, 10)); flat(light, pg(2, 4, 4, 1, 11, 1, 8, 4, 4, 6, 3, 8));
  line(dark, 12, 2, 10, 6, 13, 9); line(dark, 5, 12, 6, 9); line(hex(mix(rgb(dark), [30, 16, 48], .4)), 1, 14, 5, 15, 11, 15, 15, 13);
};
function blade(x, y) { // one tuft; x wraps so the tile repeats
  const at = (c, ...p) => { for (let i = 0; i < p.length; i += 2) px(c, x + p[i] & 15, y + p[i + 1]); };
  at('#2c7c40', 2, 4, 2, 5, 2, 6, 1, 6); at('#50b050', 0, 2, 0, 3, 0, 4, 0, 5, 1, 2, 1, 3, 1, 4, 1, 5, 2, 3, -1, 5, 0, 6); at('#a8ec78', 0, 0, 0, 1, -1, 3, -1, 4); at('#78cc58', 1, 1, 2, 2);
}
const GROUNDS = {
  ',': sway => {
    grass();
    [[3, 4, '#f05858'], [11, 3, '#f8e050'], [6, 11, '#f8f8f8'], [13, 12, '#f05858']].forEach(([x, y, c]) => { px('#409040', x, y + 2, x + 1, y + 3); px(c, x - 1 + sway, y, x + 1 + sway, y, x + sway, y - 1, x + sway, y + 1); px('#f0a030', x + sway, y); });
  },
  w: () => { box('#48a050', 0, 0, 16, 16); [0, 8].forEach(y => [1, 5, 9, 13].forEach(x => blade(x + y / 4, y))); },
  p: () => { box('#ecd4a0', 0, 0, 16, 16); speckle(7, 7, (x, y) => px('#d8b880', x, y, x + 1 & 15, y)); speckle(99, 5, (x, y) => px('#f8e8c0', x, y)); },
  '~': f => {
    box('#4898e0', 0, 0, 16, 16);
    const wave = (y, x, n, c) => { for (let i = 0; i < n; i++) px(c, x + i & 15, y); };
    wave(2, f, 6, '#98d8f8'); wave(3, f + 5, 3, '#98d8f8'); wave(3, f, 5, '#3c84d0'); wave(10, 23 - f, 6, '#98d8f8'); wave(11, 20 - f, 3, '#98d8f8'); wave(11, 23 - f, 6, '#3c84d0');
    wave(6, f + 9, 3, '#68b0ec'); wave(14, 18 - f, 3, '#68b0ec');
  },
  '#': (f, theme) => rock(theme),
  C: (f, theme) => { rock(theme); flat('#604c50', el(7.5, 8, 7, 8), pg(1, 8, 15, 8, 15, 16, 1, 16)); flat('#181020', el(7.5, 9, 5, 7), pg(3, 9, 13, 9, 13, 16, 3, 16)); },
  _: () => { box('#b8a4a0', 0, 0, 16, 16); speckle(31, 7, (x, y) => px('#a48c8c', x, y, x + 1 & 15, y)); speckle(5, 5, (x, y) => px('#ccbcb4', x, y)); },
  e: () => { GROUNDS._(); flat('#dcd0b4', pg(2, 0, 14, 0, 16, 16, 0, 16)); flat('#fcf8dc', pg(4, 5, 12, 5, 14, 16, 2, 16)); },
  W: (f, theme) => {
    if (theme === 'gym') { rock('route'); return; }
    const [c, stripe, trim] = cosy(theme) ? ['#f8ccb4', '#f0b8a0', '#b86858'] : ['#c4e0e4', '#acd0d8', '#587890'];
    box(c, 0, 0, 16, 16); [1, 5, 9, 13].forEach(x => box(stripe, x, 0, 2, 13)); box(trim, 0, 13, 16, 3); line('#ffffff', 0, 12, 15, 12);
  },
  r: (f, theme) => { floor(theme); box('#a83848', 1, 3, 14, 12); box('#d86060', 2, 4, 12, 10); box('#f0a070', 4, 6, 8, 6); box('#d86060', 5, 7, 6, 4); },
};
function drawGround(ctx, ch, x, y, tick, theme) {
  const f = ch === '~' ? (tick / 10 | 0) & 15 : ch === ',' ? (tick / 30 | 0) & 1 : 0;
  ctx.drawImage(cached(`ground${ch}${theme}${f}`, () => paint(16, 16, () => (GROUNDS[ch] || (theme === 'cave' ? GROUNDS._ : theme === 'town' || theme === 'route' ? grass : () => floor(theme)))(f, theme))), x, y);
}

// objects are 16x24: the top 8 rows rise above the tile
const OBJECTS = {
  T: () => {
    flat('#58a848', el(8, 22, 7, 1.6)); add('#a07048', pg(5, 15, 11, 15, 12, 24, 4, 24));
    add('#389850', el(7.5, 12, 7.6, 6.6)); add('#48b058', el(7.5, 6.5, 6.4, 6)); px('#b0f080', 4, 4, 5, 3, 6, 5, 3, 6); px('#287848', 3, 14, 6, 16, 10, 15, 12, 13, 10, 8, 8, 9);
  },
  o: () => { add('#b0a098', pg(5, 9, 11, 9, 15, 14, 15, 20, 12, 23, 3, 23, 0, 20, 0, 14)); seam(10, 10, 9, 14, 12, 16); seam(4, 22, 5, 19); },
  F: () => {
    [13, 18].forEach(y => { box('#685048', 0, y - 1, 16, 4); box('#f8ecd4', 0, y, 16, 1); box('#d8bc98', 0, y + 1, 16, 1); });
    [2, 10].forEach(x => { flat('#685048', pg(x - 1, 9, x + 1, 8, x + 2, 8, x + 4, 9, x + 4, 24, x - 1, 24)); box('#f8ecd4', x, 10, 3, 13); box('#d8bc98', x + 2, 10, 1, 13); });
  },
  S: () => { add('#986848', pg(6, 18, 10, 18, 10, 24, 6, 24)); add('#e0b070', pg(0, 8, 16, 8, 16, 19, 0, 19)); line('#805838', 3, 11, 12, 11); line('#805838', 3, 13, 10, 13); line('#805838', 3, 15, 12, 15); },
  s: theme => {
    box('#503838', 0, 0, 16, 24); box(cosy(theme) ? '#d09060' : '#b08860', 1, 1, 14, 22); box('#f0c890', 1, 1, 14, 2);
    [4, 11].forEach((y, r) => {
      box('#584040', 2, y, 12, 6);
      for (let i = 0; i < 6; i++) box(['#e06050', '#5890d0', '#f0d050', '#60b060', '#f0f0e8', '#a070c0'][(i * (r + 1) + r) % 6], 2 + i * 2, y + (i + r) % 3, 2, 6 - (i + r) % 3);
    });
    line('#604038', 1, 18, 14, 18); px('#f0d080', 7, 20, 8, 20);
  },
  t: theme => {
    const [top, front] = cosy(theme) ? ['#e8ac7c', '#b07050'] : ['#d8e0e8', '#90a0b0'];
    box(top, 0, 7, 16, 9); line('#ffffff', 0, 7, 15, 7); box(front, 0, 16, 16, 7); line(top, 2, 19, 13, 19); [6, 16, 23].forEach(y => line('#483848', 0, y, 15, y));
  },
};
function drawObject(ctx, ch, x, y, theme) {
  if (OBJECTS[ch]) ctx.drawImage(cached(`object${ch}${theme}`, () => paint(16, 24, () => OBJECTS[ch](theme))), x, y - 8);
}
const drawGrassFront = (ctx, x, y) => ctx.drawImage(cached('grassFront', () => paint(16, 16, () => [3, 7, 11, 15].forEach(a => blade(a, 9)))), x, y);

function drawBuilding(ctx, { roof, label }, x, y) {
  ctx.drawImage(cached(`building${roof}${label}`, () => {
    const c = paint(80, 64, () => {
      add('#f4e8d0', pg(3, 28, 77, 28, 77, 64, 3, 64)); box('#c8b098', 4, 58, 72, 5); box('#d8c4a8', 4, 35, 72, 3);
      [10, 57].forEach(a => { add('#78c0e8', pg(a, 41, a + 13, 41, a + 13, 53, a, 53)); line('#f8f8f8', a + 1, 47, a + 11, 47); line('#f8f8f8', a + 6, 42, a + 6, 51); });
      add('#805840', pg(31, 41, 49, 41, 49, 64, 31, 64)); box('#402c30', 33, 43, 14, 21); box('#b07850', 34, 44, 12, 20); box('#78c0e8', 36, 46, 8, 7); px('#f8e070', 44, 56, 44, 57);
      add(roof, pg(7, 0, 73, 0, 80, 35, 0, 35)); [9, 17, 26].forEach(r => seam(1, r, 78, r));
      for (let r = 0; r < 4; r++) for (let a = 4 + r % 2 * 5; a < 80; a += 10) seam(a, [2, 10, 18, 27][r], a, [8, 16, 25, 33][r]);
    });
    const t = c.getContext('2d'), w = textWidth(label) + 10, bx = 40 - (w >> 1);
    t.fillStyle = '#383040'; t.fillRect(bx, 10, w, 15); t.fillStyle = '#fcf4dc'; t.fillRect(bx + 1, 11, w - 2, 13);
    drawText(t, label, bx + 5, 14);
    return c;
  }), x, y);
}

function drawRune(ctx, x, y, open = false) {
  ctx.drawImage(cached('rune' + open, () => paint(14, 16, () => {
    const stone = '#7868c8';
    if (open) {
      flat('#fcf0a0', el(6.5, 7.5, 5, 5)); flat('#ffffff', el(6.5, 7.5, 3, 3));
      add(stone, pg(3, 0, 11, 0, 14, 5, 0, 5)); add(stone, pg(0, 11, 14, 11, 11, 16, 3, 16)); return;
    }
    add(stone, pg(4, 1, 10, 1, 14, 5, 14, 11, 10, 15, 4, 15, 0, 11, 0, 5));
    px('#90fce8', 6, 4, 6, 5, 6, 6, 6, 7, 6, 8, 6, 9, 6, 10, 6, 11, 5, 5, 4, 6, 7, 5, 8, 6, 5, 9, 7, 9);
  })), x - 7, y - 8);
}

function drawBattleBack(ctx, theme) {
  const kind = theme === 'cave' || theme === 'gym' ? theme : 'field';
  ctx.drawImage(cached('battle' + kind, () => paint(240, 112, () => {
    const bands = (colors, y, h) => colors.forEach((c, i) => box(c, 0, y + i * h, 240, h));
    const platform = (edge, top, light) => [[184, 74, 46, 9], [60, 110, 60, 13]].forEach(([x, y, rx, ry]) => { flat(edge, el(x, y + 2, rx, ry)); flat(top, el(x, y, rx, ry)); flat(light, el(x, y - 1, rx - 6, ry - 3)); });
    if (kind === 'field') {
      bands(['#88d0f8', '#a0dcf8', '#b8e8f8', '#d0f0f8'], 0, 13);
      flat('#f8fcfc', el(40, 14, 16, 4), el(48, 10, 9, 5), el(120, 22, 14, 3), el(114, 19, 7, 4));
      flat('#98d0d0', el(30, 60, 60, 26), el(130, 62, 70, 24), el(220, 60, 50, 30)); flat('#70c090', el(80, 66, 60, 22), el(190, 66, 70, 20));
      bands(['#90dc70', '#a4e480', '#90dc70', '#a4e480', '#90dc70', '#a4e480', '#90dc70'], 50, 9); line('#58a860', 0, 50, 239, 50);
      platform('#58a848', '#78cc58', '#b0ec88');
    } else if (kind === 'cave') {
      bands(['#403450', '#4c4060', '#5c4c70'], 0, 18);
      for (let x = 0; x < 240; x += 24) { flat('#342840', pg(x, 0, x + 22, 0, x + 12, 16 + x * 7 % 19)); flat('#6c5c80', pg(x + 2, 54, x + 14, 34 + x * 5 % 13, x + 26, 54)); }
      bands(['#8c7888', '#988490', '#8c7888', '#988490', '#8c7888', '#988490', '#8c7888'], 52, 9);
      platform('#685868', '#b09ca0', '#c8b4b0');
    } else {
      box('#806858', 0, 0, 240, 50);
      for (let y = 0; y < 5; y++) for (let x = -(y % 2) * 12; x < 240; x += 24) { box('#94796a', x + 1, y * 10 + 1, 22, 8); line('#a88c7a', x + 1, y * 10 + 1, x + 22, y * 10 + 1); }
      [28, 120, 212].forEach(x => { box('#584858', x - 9, 0, 18, 42); box('#c08038', x - 7, 0, 14, 40); flat('#f0d070', pg(x, 10, x + 6, 24, x - 6, 24), pg(x - 4, 22, x - 1, 30, x - 7, 30)); });
      bands(['#c8b498', '#d4c4a8', '#c8b498', '#d4c4a8', '#c8b498', '#d4c4a8', '#c8b498'], 49, 9); line('#584858', 0, 49, 239, 49);
      platform('#907860', '#e0d0b0', '#f0e4c8');
    }
  })), 0, 0);
}

// ---------- opening scene ----------
const OBSIDIAN = '#4c4460', SLAB = '#383048', MEMBRANE = '#8c2c38', LAVA = '#ff7a20', EMBER = '#ffe070', HORN = '#d0b8a8';
const crack = (...p) => { line(LAVA, ...p); line(EMBER, ...p.slice(0, 4)); };
// Ignarok is designed on a 240x160 sheet centred on x = 120
function wings(open) { // 0 folded .. 1 spread
  const part = (shoulder, anchor, shut, wide, lengths, r) => both(() => {
    const deg = i => shut[i] + (wide[i] - shut[i]) * open;
    const elbow = polar(...shoulder, deg(0), lengths[0]), wrist = polar(...elbow, deg(1), lengths[1]);
    const tips = [2, 3, 4, 5].map(i => polar(...wrist, deg(i), lengths[i]));
    const inward = ([x, y], k) => [wrist[0] + (x - wrist[0]) * k, wrist[1] + (y - wrist[1]) * k];
    const edge = [...tips, anchor].flatMap((b, i, all) => {
      const a = i ? all[i - 1] : b, at = t => a.map((v, k) => v + (b[k] - v) * t);
      return i ? [...inward(at(.25), .86), ...inward(at(.4), .9), ...inward(at(.5), .66), ...inward(at(.65), .88), ...inward(at(.8), .8), ...b] : b;
    });
    add(MEMBRANE, pg(...shoulder, ...elbow, ...wrist, ...edge));
    tips.forEach((tip, i) => { const n = tips[i + 1] || anchor, hole = inward([(tip[0] + n[0]) / 2, (tip[1] + n[1]) / 2], .5); line('#c04430', ...inward([(tip[0] * 2 + n[0]) / 3, (tip[1] * 2 + n[1]) / 3], .3), ...hole); });
    tips.forEach(tip => add(OBSIDIAN, cv(...wrist, r * .6, ...inward(tip, .5), r * .5, ...tip, .5)));
    add(OBSIDIAN, cv(...shoulder, r * 1.5, ...elbow, r, ...wrist, r * .8)); add(HORN, cv(...wrist, r * .6, ...polar(...wrist, deg(1) - 25, r * 3.4), .5));
  });
  part([138, 104], [138, 124], [140, 170, 182, 188, 194, 200], [92, 58, 78, 112, 142, 168], [30, 22, 25, 29, 34, 34], 3);
  part([138, 84], [146, 108], [25, 10, 160, 168, 176, 184], [50, 20, 45, 82, 118, 150], [34, 36, 34, 36, 42, 50], 4);
}
function trunk() {
  add(SLAB, cv(140, 142, 11, 176, 152, 8, 204, 140, 5, 206, 120, 1.5)); add(LAVA, pg(198, 124, 206, 106, 213, 124, 206, 120)); // tail
  both(() => add(SLAB, cv(138, 124, 17, 150, 142, 13, 146, 154, 8)));
  add(OBSIDIAN, cv(120, 66, 17, 120, 94, 27, 120, 128, 26));
  [112, 120, 129, 138].forEach((y, i) => seam(100 + i * 2, y - 4, 120, y + 2, 140 - i * 2, y - 4));
  crack(120, 118, 117, 126, 122, 133, 119, 144); crack(108, 118, 104, 126, 108, 134); crack(132, 118, 136, 126, 132, 134);
  both(() => {
    add(OBSIDIAN, cv(146, 94, 15, 163, 118, 11, 156, 146, 11)); crack(150, 88, 154, 98, 151, 106, 157, 116); crack(162, 124, 158, 132, 161, 142);
    [146, 155, 164].forEach(x => add(HORN, pg(x - 3, 148, x + 4, 148, x - 1, 159)));
    add(SLAB, pg(134, 88, 144, 74, 160, 78, 166, 92, 152, 92)); add(HORN, pg(144, 78, 156, 58, 154, 81));
  });
  flat('#601820', el(120, 98, 14)); flat(LAVA, el(120, 98, 12)); flat('#802018', el(120, 98, 10)); runeMark(LAVA);
}
const runeMark = color => { line(color, 120, 89, 120, 107); line(color, 121, 89, 121, 107); line(color, 113, 97, 120, 90, 128, 97); line(color, 114, 100, 120, 106, 127, 100); };
const crown = (x, y, turn, size) => [[-72, 22], [72, 22], [-48, 30], [48, 30], [-24, 27], [24, 27], [0, 36]].forEach(([a, l]) => { const [mx, my] = polar(x, y, turn + a * .9, l * .6 * size), [ex, ey] = polar(x, y, turn + a * .62, l * size); add(HORN, cv(x, y, 4, mx, my, 3.4, ex, ey, .6)); mark(LAVA, el(ex, ey, 8)); });
const HEADS = {
  growl: () => {
    crown(120, 44, 0, 1);
    both(() => add(SLAB, cv(132, 62, 6, 140, 72, 4.5, 128, 84, 1.2)));
    flat('#501018', pg(108, 62, 132, 62, 127, 74, 113, 74));
    add(OBSIDIAN, pg(98, 46, 106, 36, 120, 32, 134, 36, 142, 46, 138, 60, 130, 68, 120, 70, 110, 68, 102, 60));
    [110, 116, 125, 131].forEach(x => flat(WHITE, pg(x - 3, 65, x + 2, 65, x - .5, 73)));
    both(() => { flat(LAVA, pg(123, 56, 137, 47, 136, 55, 128, 59)); flat(EMBER, pg(127, 56, 135, 51, 133, 55)); flat(LAVA, pg(131, 44, 138, 41, 136, 46)); });
    crack(120, 38, 118, 44, 122, 50, 120, 58);
  },
  blast: () => {
    crown(120, 38, 0, 1);
    both(() => add(SLAB, cv(132, 54, 7, 143, 70, 5, 134, 90, 1.4)));
    add(SLAB, pg(108, 76, 132, 76, 127, 92, 113, 92)); flat('#701418', pg(106, 54, 134, 54, 131, 80, 109, 80)); flat(LAVA, el(120, 68, 10, 11)); flat(EMBER, el(120, 69, 6, 8));
    add(OBSIDIAN, pg(98, 40, 106, 30, 120, 26, 134, 30, 142, 40, 138, 53, 130, 59, 120, 56, 110, 59, 102, 53));
    [108, 114, 127, 133].forEach(x => flat(WHITE, pg(x - 3, 55, x + 2, 55, x - .5, 64)));
    both(() => { flat(EMBER, pg(123, 48, 137, 39, 136, 48, 128, 52)); flat(EMBER, pg(131, 37, 138, 33, 136, 39)); });
  },
  roar: () => { // thrown back, jaws open to the sky on the left
    add(OBSIDIAN, cv(120, 82, 19, 127, 62, 14, 122, 46, 13)); crack(122, 78, 126, 70, 121, 62, 125, 54);
    crown(126, 40, 78, .95);
    add(SLAB, cv(118, 56, 8, 102, 48, 6, 82, 38, 3, 78, 33, 1));
    flat('#701418', pg(122, 52, 84, 36, 100, 12, 124, 32)); flat(LAVA, pg(118, 46, 98, 36, 104, 24, 120, 34)); flat(EMBER, pg(117, 42, 106, 35, 109, 30, 118, 35));
    add(OBSIDIAN, pg(136, 48, 120, 42, 109, 28, 99, 17, 96, 5, 104, 2, 116, 10, 130, 20, 140, 34));
    [[98, 15], [103, 21], [109, 28]].forEach(([x, y]) => flat(WHITE, pg(x - 2, y - 3, x + 4, y + 3, x - 4, y + 5))); [[86, 38], [93, 42], [101, 46]].forEach(([x, y]) => flat(WHITE, pg(x - 3, y - 2, x + 3, y + 2, x + 2, y - 7)));
    flat(LAVA, pg(114, 20, 126, 25, 121, 28)); flat(EMBER, pg(117, 22, 124, 25, 121, 26)); flat(LAVA, pg(124, 18, 131, 23, 127, 24));
  },
};
const sheet = (key, art) => cached('ignarok' + key, () => paint(240, 160, art));
const legendSprite = () => cached('legend', () => paint(96, 80, () => { wings(1); trunk(); HEADS.growl(); }, false, .5, 24));
const flyer = flap => cached('flyer' + flap, () => silhouette(paint(72, 48, () => { wings([.35, .65, 1, .65][flap]); trunk(); HEADS.growl(); }, false, .3), '#200810'));

// mountain ranges are wider than the screen so they can slide past each other
const RANGES = [['#742030', '#98342c', 96, 46, 56], ['#4c1428', '#6c2030', 116, 40, 44], ['#280c1c', '#3c1424', 140, 20, 34]];
const range = i => cached('range' + i, () => paint(400, 160, () => {
  const [dark, lit, base, height, gap] = RANGES[i];
  for (let x = -20, k = 0; x < 420; x += gap * .62, k++) {
    const top = base - height * [.95, .45, .75, .3, 1, .55, .8][(k + i * 2) % 7], w = gap * 1.1;
    flat(dark, pg(x, top, x + w * .3, top + 14, x + w, 160, x - w, 160, x - w * .4, top + 18));
    flat(lit, pg(x, top, x + w * .3, top + 14, x + w * .75, base + 10, x + w * .3, base - 2, x + w * .22, top + 24, x + 1, top + 16));
  }
  if (i === 1) { line('#f8884c', 150, 140, 170, 134, 164, 128, 178, 124); line('#c84c30', 151, 141, 171, 135, 165, 129); } // a distant lava river
  if (i < 2) return;
  for (let x = 2; x < 400; x += 9) { const y = 132 + x * 7 % 11; flat('#180814', pg(x, y - 14, x + 6, y, x - 6, y), pg(x, y - 8, x + 7, y + 10, x - 7, y + 10)); }
  box('#180814', 0, 140, 400, 20);
  [60, 196, 330].forEach((x, k) => { flat('#34182c', pg(x - 7, 150, x - 5, 104 + k * 6, x + 2, 99 + k * 6, x + 7, 106 + k * 6, x + 8, 150)); flat('#54283c', pg(x - 7, 150, x - 5, 104 + k * 6, x - 2, 102 + k * 6, x - 3, 150)); line(LAVA, x + 1, 110 + k * 6, x + 1, 124 + k * 6); line(LAVA, x - 2, 115 + k * 6, x + 1, 111 + k * 6, x + 4, 115 + k * 6); });
}));
const bloodSky = () => cached('bloodSky', () => paint(240, 160, () => {
  const tones = ['#200c20', '#380f24', '#541426', '#741c26', '#982a26', '#c04428', '#e06830', '#f09048'];
  tones.forEach((c, i) => { box(c, 0, i * 15, 240, i < 7 ? 15 : 160); if (i) flat(c, mask((x, y) => y >= i * 15 - 4 && y < i * 15 && (x + y * 2) % 4 === 0 || y >= i * 15 - 2 && y < i * 15 && (x + y) % 2 === 0)); });
  [[14, 6], [42, 18], [70, 4], [93, 13], [140, 7], [196, 5], [226, 16], [212, 26], [26, 30]].forEach(([x, y]) => px('#e0a090', x, y));
}));
const moon = () => cached('moon', () => paint(72, 72, () => { flat('#a83c30', el(35.5, 35.5, 35)); flat('#f0b088', el(35.5, 35.5, 31)); flat('#f8d0a4', el(33, 33, 27)); flat('#e8a884', el(24, 26, 6, 5), el(44, 42, 8, 6), el(42, 20, 4, 3), el(26, 48, 4, 3)); }));
const cloud = () => cached('cloud', () => paint(120, 14, () => flat('#3c1020', el(40, 8, 38, 3), el(70, 6, 30, 4), el(95, 9, 24, 2))));
const puff = (r, tint) => cached(`puff${r},${tint}`, () => paint(r * 3 + 2, r * 3 + 2, () => flat(['#fcf0a0', '#fcc848', '#f89030', '#e85c24', '#b83420'][tint], burst(r * 1.5, r * 1.5, r, r * .45, 11))));

const OPENING = { length: 800, roars: [300, 450], fire: [610] };
const span = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const ease = v => v * v * (3 - 2 * v);
function drawOpening(ctx, t) {
  const at = (c, x, y) => ctx.drawImage(c, Math.round(x), Math.round(y));
  const veil = (color, alpha) => { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(0, 0, 240, 160); ctx.globalAlpha = 1; };
  const pan = ease(span(t, 0, 380)), [fire] = OPENING.fire;
  at(bloodSky(), 0, 0);
  at(moon(), 168 - 84 * pan, 10);
  at(cloud(), 150 - t * .12, 30); at(cloud(), 20 - t * .07, 58); at(cloud(), 250 - t * .16, 72);
  at(range(0), -40 * pan, 0);
  if (t > 130 && t < 250) { const p = span(t, 130, 250); at(flyer((t / 9 | 0) % 4), 250 - 330 * p, 34 - 26 * Math.sin(p * Math.PI)); }
  at(range(1), -80 * pan, 0);

  if (t > 250) {
    const spread = Math.round(ease(span(t, 370, 440)) * 6) / 6, beat = t > 470 && (t / 24 | 0) % 4 === 1 ? 5 / 6 : spread;
    const head = t < 445 ? 'growl' : t < 570 ? 'roar' : 'blast', growl = t > 300 && t < 345 ? t >> 2 & 1 : 0;
    const y = 12 + 140 * (1 - ease(span(t, 250, 350))) + Math.round(Math.sin(t / 22) * 1.4), x = growl;
    at(sheet('wings' + beat, () => wings(beat)), x, y); at(sheet('trunk', trunk), x, y); at(sheet(head, HEADS[head]), x, y);
    ctx.globalAlpha = t > 560 ? .5 + .5 * span(t, 560, 610) : .35 + .25 * Math.sin(t / 14); // the rune smoulders, then burns
    at(sheet('rune', () => { flat('#f8a040', el(120, 98, 12)); flat('#a83018', el(120, 98, 10)); runeMark('#fcf0a0'); }), x, y);
    ctx.globalAlpha = 1;
    if (t > 450 && t < 570) for (let i = 0; i < 4; i++) { // the roar rolls outwards
      const r = (t - 450) * 1.5 - i * 26, n = 90;
      if (r < 8 || r > 150) continue;
      ctx.globalAlpha = .5 * (1 - r / 150); ctx.fillStyle = '#f8c090';
      for (let k = 0; k < n; k++) { const [a, b] = polar(88, 24, k * 360 / n, r); ctx.fillRect(Math.round(a), Math.round(b), 2, 2); }
      ctx.globalAlpha = 1;
    }
  }
  at(range(2), -150 * pan, 0);
  for (let i = 0; i < 34; i++) { // embers drift up
    const life = (t * (.3 + i % 5 * .08) + i * 47) % 170;
    ctx.fillStyle = i % 3 ? '#f87830' : '#fcd070';
    ctx.fillRect(Math.round((i * 71 + Math.sin((t + i * 40) / 30) * 8 - 30 * pan + 240) % 240), Math.round(165 - life), i % 4 ? 1 : 2, 1);
  }

  if (t > fire) {
    const puffs = [];
    for (let i = 0; i < 130; i++) {
      const age = t - fire - i * 1.15;
      if (age > 0 && age < 100) puffs.push([age, i]);
    }
    puffs.sort((a, b) => b[0] - a[0]).forEach(([age, i]) => {
      const a = 180 + Math.sin(i * 2.4) * (30 + 120 * span(t, fire + 20, fire + 110)), [x, y] = polar(120, 82, a, age * age * .022 + age * .35), r = Math.round(3 + age * .42);
      at(puff(r, Math.min(4, age / 17 | 0)), x - r * 1.5, y - r * 1.5);
    });
    veil('#f07028', .9 * ease(span(t, fire + 70, fire + 130)));
  }
  veil('#100408', Math.max(1 - span(t, 0, 60), ease(span(t, 735, 795))));
  ctx.fillStyle = '#100408'; ctx.fillRect(0, 0, 240, 10); ctx.fillRect(0, 150, 240, 10);
}

const professorSprite = () => cached('professor', () => paint(72, 104, () => {
  const skin = '#ecb890', hair = '#443034', beard = '#6c4c48', suit = '#3c4460', rim = '#181424';
  add(hair, el(36, 22, 17, 16));
  add(skin, pg(29, 42, 43, 42, 45, 62, 27, 62));
  add(suit, pg(24, 57, 48, 57, 63, 63, 69, 76, 72, 104, 0, 104, 3, 76, 9, 63));
  add('#f0f0f8', pg(26, 54, 46, 54, 41, 80, 36, 92, 31, 80)); seam(27, 55, 36, 64, 45, 55);
  add('#8c3448', pg(33, 62, 39, 62, 41, 84, 36, 91, 31, 84)); seam(33, 67, 39, 67);
  add(suit, pg(26, 54, 29, 62, 36, 93, 24, 80, 19, 72, 23, 69, 18, 65)); add(suit, pg(46, 54, 43, 62, 36, 93, 48, 80, 53, 72, 49, 69, 54, 65));
  line(rim, 36, 93, 36, 103); px('#c8c8d8', 34, 98, 34, 99); add('#f0f0f8', pg(54, 80, 63, 78, 62, 83, 55, 84));
  add(skin, el(21, 31, 3, 4)); add(skin, el(51, 31, 3, 4));
  add(skin, el(36, 25, 14.5, 15), pg(22, 26, 50, 26, 49, 40, 43, 49, 37, 52, 35, 52, 29, 49, 23, 40));
  mark(beard, pg(21, 33, 24, 34, 27, 40, 31, 39, 36, 38, 41, 39, 45, 40, 48, 34, 51, 33, 50, 54, 22, 54)); mark(skin, el(36, 42.5, 4, 1.4));
  line('#7c3c3c', 33, 42, 36, 43, 39, 42);
  line('#c88c70', 37, 27, 38, 33, 38, 35, 35, 35);
  add(hair, pg(20, 31, 18, 18, 24, 8, 35, 4, 47, 7, 54, 17, 52, 31, 49, 25, 47, 18, 38, 17, 28, 11, 26, 18, 23, 25)); seam(28, 11, 36, 8, 46, 11); seam(30, 13, 40, 13, 49, 19);
  line(hair, 25, 23, 32, 22); line(hair, 40, 22, 47, 23);
  [25, 38].forEach(x => {
    box('#f4f8fc', x + 1, 26, 8, 6); line(hair, x + 2, 27, x + 8, 27); box('#5c3c30', x + 4, 28, 3, 3); px(INK, x + 5, 29); px(WHITE, x + 4, 28); box(skin, x + 1, 31, 8, 1);
    line('#b8dcf0', x + 7, 26, x + 9, 28);
    line(rim, x, 25, x + 9, 25, x + 9, 32, x, 32, x, 25);
  });
  line(rim, 34, 27, 38, 27); line(rim, 22, 27, 25, 27); line(rim, 47, 27, 50, 27);
  add(suit, cv(63, 100, 8, 67, 82, 7, 61, 64, 6)); add('#f0f0f8', pg(55, 60, 65, 56, 67, 61, 57, 65)); // arm raised to the glasses
  add(skin, el(58, 51, 6, 7)); add(skin, cv(56, 48, 2, 54, 41, 1.8, 49, 34, 1.4)); add(skin, cv(60, 47, 2, 60, 41, 1.8, 57, 38, 1.4)); seam(60, 50, 62, 53);
}));

const drawIntroBack = ctx => ctx.drawImage(cached('introBack', () => paint(240, 160, () => {
  box('#242438', 0, 0, 240, 160); for (let x = 0; x < 240; x += 12) line('#2c2c44', x, 0, x, 111);
  flat('#30304c', el(120, 60, 110, 70)); flat('#3c3c58', el(120, 58, 84, 56)); flat('#4c4864', el(120, 58, 58, 44)); // lamplight
  box('#1c1828', 8, 14, 66, 50); box('#70503c', 9, 15, 64, 48); box('#2c4844', 12, 18, 58, 42); // planning board
  const chalk = '#a8c8b8';
  line(chalk, 22, 26, 22, 42); line(chalk, 16, 32, 22, 26, 28, 32); line(chalk, 16, 36, 22, 42, 28, 36); line('#d89858', 30, 34, 42, 28, 54, 40, 64, 30); [[42, 28], [54, 40], [64, 30]].forEach(([x, y]) => box('#f0d080', x - 1, y - 1, 3, 3));
  line(chalk, 16, 50, 40, 50); line(chalk, 16, 54, 34, 54); box('#e8dcc0', 48, 46, 9, 11); line('#806858', 50, 49, 54, 49); line('#806858', 50, 52, 55, 52);
  box('#1c1828', 174, 10, 50, 54); box('#584858', 176, 12, 46, 50); box('#182040', 178, 14, 42, 46); flat('#f0d8b0', el(206, 28, 7)); px('#c8d0f0', 184, 20, 190, 34, 198, 18, 214, 44, 186, 48); box('#584858', 198, 14, 2, 46); box('#584858', 178, 36, 42, 2);
  box('#181424', 0, 108, 240, 52); box('#5c4038', 0, 104, 240, 8); line('#8c6450', 0, 104, 239, 104); box('#3c2830', 0, 112, 240, 48);
  add('#a04848', pg(14, 98, 40, 98, 40, 105, 14, 105)); add('#487890', pg(17, 91, 38, 91, 38, 99, 17, 99)); // books
  add('#c8a050', pg(206, 78, 226, 78, 231, 90, 201, 90)); box('#806040', 215, 90, 3, 12); add('#806040', pg(208, 101, 225, 101, 225, 106, 208, 106)); flat('#fce8a8', el(216, 90, 12, 1.4));
})), 0, 0);

return { makeCanvas, drawText, textWidth, drawWindow, monSprite, silhouette, personSprite, PLAYER_LOOK, drawGround, drawObject,
  drawGrassFront, drawBuilding, drawBattleBack, drawRune, OPENING, drawOpening, legendSprite, drawIntroBack, professorSprite };
})();
