// All Wildrune artwork, painted in code. Only the names in this destructuring are global.
const { makeCanvas, drawText, textWidth, drawWindow, silhouette, personSprite, PLAYER_LOOK, drawGround, drawObject,
  drawGrassFront, drawBuilding, drawBattleBack, drawRune, drawFeature, drawAmbient, PAINT } = (() => {

const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const cache = {};
const cached = (key, make) => cache[key] ||= make();

// ---------- painter: every pixel holds a colour ramp and a tone; shapes are masks painted in order ----------
let padX = 0, padY = 0, W, H, flip, zoom, left, ink, tone, last, sculpt; // shapes are placed at (x - left) * zoom, so one drawing serves several sizes

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
// ramp tones: 0 outer outline, 1 inner line, 2 dark, 3 base, 4 light, and for sculpted monsters 5 highlight
const ramp = color => cached('ramp' + color, () => {
  const c = rgb(color);
  return [mix(c, [20, 12, 32], .86), mix(c, [34, 18, 48], .66), c.map((v, i) => Math.round(v * [.72, .62, .74][i])), c, c.map(v => Math.min(255, Math.round(v * 1.22 + 22))),
    mix(c.map(v => Math.min(255, Math.round(v * 1.22 + 22))), [255, 250, 225], .42)];
});
// Runekin ramp: near-black outlines, shadows that turn purple, warm highlights; 6 is the deepest shade
const rich = color => cached('rich' + color, () => {
  const c = rgb(color), dark = [13, 8, 24];
  return [dark, dark, mix(c.map(v => v * .74), [70, 22, 78], .2), c, mix(c, [255, 214, 170], .24), mix(c, [255, 246, 224], .62), mix(c.map(v => v * .5), [52, 20, 62], .4)];
});
const solid = color => cached('solid' + color, () => Array(7).fill(rgb(color)));

const SHADOW = Array(5).fill([24, 24, 64, 84]); // see-through ink for shadows under people
function paint(w, h, art, mirrored = false, scale = 1, offset = 0, round = false, inX = 0, inY = 0) {
  padX = inX; padY = inY;
  sculpt = round; W = w; H = h; flip = mirrored; zoom = scale; left = offset; ink = Array(w * h).fill(null); tone = new Uint8Array(w * h); last = null;
  art();
  const canvas = makeCanvas(w, h), ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h);
  const empty = (x, y) => x < 0 || y < 0 || x >= w || y >= h || !ink[y * w + x] || ink[y * w + x] === SHADOW;
  ink.forEach((r, i) => {
    if (!r) return;
    const x = i % w, y = i / w | 0;
    const outer = tone[i] === 1 && (empty(x - 1, y) || empty(x + 1, y) || empty(x, y - 1) || empty(x, y + 1));
    img.data.set([...r[outer ? 0 : tone[i]], 255].slice(0, 4), i * 4);
  });
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// Game Boy Color look: black, white and two colours per sprite, with checkered pixels where a shade falls between them
function gbc(canvas, colors, dither = 14) {
  const ctx = canvas.getContext('2d'), img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data, pal = ['#181020', ...colors, '#f8f8f0'].map(rgb);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 255) continue;
    const k = (i / 4 % canvas.width + (i / 4 / canvas.width | 0)) % 2 ? dither : -dither;
    const off = q => (q[0] - d[i] - k) ** 2 * .3 + (q[1] - d[i + 1] - k) ** 2 * .5 + (q[2] - d[i + 2] - k) ** 2 * .2
      + (q[0] - q[1] - d[i] + d[i + 1]) ** 2 * .25; // the last part keeps a shaded green green
    d.set(pal.reduce((a, b) => off(b) < off(a) ? b : a), i);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
// a person's two colours: skin, and their most colourful garment or hair made bright enough not to turn black
const personColors = look => {
  const vivid = h => { const c = rgb(h); return Math.max(...c) - Math.min(...c); }, c = rgb([look.shirt, look.hat, look.hair].filter(Boolean).sort((a, b) => vivid(b) - vivid(a))[0]);
  const top = Math.max(...c), low = Math.min(...c), span = top - low || 1;
  return ['#f8b888', hex(c.map(v => Math.round(40 + (v - low) / span * (Math.max(top, 200) - 40))))];
};

function mask(test, x0 = -padX, y0 = -padY, x1 = W, y1 = H) {
  const m = new Uint8Array(W * H);
  for (let y = Math.max(-padY, Math.floor(y0)); y < Math.min(H - padY, y1); y++) for (let x = Math.max(-padX, Math.floor(x0)); x < Math.min(W - padX, x1); x++) if (test(x, y)) m[(y + padY) * W + (flip ? W - 1 - x - padX : x + padX)] = 1;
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

// Rounded light for monsters: the distance to the edge becomes a dome, lit from the upper left.
function relief(m) {
  const d = new Float32Array(W * H), get = (a, x, y) => x < 0 || y < 0 || x >= W || y >= H ? 0 : a[y * W + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) d[y * W + x] = Math.min(get(d, x - 1, y) + 1, get(d, x, y - 1) + 1, get(d, x - 1, y - 1) + 1.4, get(d, x + 1, y - 1) + 1.4);
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) if (m[y * W + x]) d[y * W + x] = Math.min(d[y * W + x], get(d, x + 1, y) + 1, get(d, x, y + 1) + 1, get(d, x + 1, y + 1) + 1.4, get(d, x - 1, y + 1) + 1.4);
  const R = d.reduce((a, b) => Math.max(a, b), 1);
  let h = d.map(v => Math.sqrt(R * R - (R - v) ** 2));
  for (let pass = 0; pass < 3; pass++) h = h.map((v, i) => {
    if (!m[i]) return 0;
    const x = i % W, y = i / W | 0; let sum = 0;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) sum += get(h, x + a, y + b);
    return sum / 9;
  });
  return i => {
    const x = i % W, y = i / W | 0, dx = get(h, x + 1, y) - get(h, x - 1, y), dy = get(h, x, y + 1) - get(h, x, y - 1);
    const light = (dx * .5 + dy * .75 + 1.1) / Math.hypot(dx, dy, 2);
    const fleck = Math.sin((flip ? W - 1 - x : x) * 12.9898 + y * 78.233) * 43758.5453 % 1;
    const rough = R < 4 ? light : light + blotch(flip ? W - 1 - x : x, y) * .5, t = rough > 1.24 ? 5 : rough > 1.06 ? 4 : rough > .46 ? 3 : rough > .06 ? 2 : 6;
    return R < 4 || Math.abs(fleck) < .955 ? t : fleck > 0 ? (t === 6 ? 2 : Math.min(5, t + 1)) : t === 2 || t === 6 ? 6 : t - 1; // a few specks of grit
  };
}
// blotches a few pixels wide, so shades break up like rough skin instead of smooth bands
const skin = (x, y) => Math.abs(Math.sin(x * 127.1 + y * 311.7) * 43758.5453 % 1);
const blotch = (x, y) => { const a = Math.floor(x / 3), b = Math.floor(y / 2.5), u = x / 3 - a, v = y / 2.5 - b; return (skin(a, b) * (1 - u) + skin(a + 1, b) * u) * (1 - v) + (skin(a, b + 1) * (1 - u) + skin(a + 1, b + 1) * u) * v - .5; };
const DARKER = [0, 1, 6, 2, 3, 4, 6];
function add(color, ...masks) {
  const m = last = new Uint8Array(W * H), r = (sculpt ? rich : ramp)(color);
  for (const k of masks) k.forEach((v, i) => { if (v) m[i] = 1; });
  // each part drops a soft shadow on the parts beneath it
  if (sculpt) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, s = flip ? -1 : 1, hit = (a, b) => y >= b && x - a >= 0 && x - a < W && m[(y - b) * W + x - a];
    if (!m[i] && ink[i] && tone[i] > 1 && (hit(s, 2) || hit(0, 2) || hit(2 * s, 1))) tone[i] = DARKER[tone[i]];
  }
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x];
  const lit = sculpt && relief(m);
  const near = new Uint16Array(W * H), far = new Uint16Array(W * H); // distance to the edge towards and away from the light
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) if (m[(y - 1) * W + x - 1]) near[y * W + x] = near[(y - 1) * W + x - 1] + 1;
  for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x >= 0; x--) if (m[(y + 1) * W + x + 1]) far[y * W + x] = far[(y + 1) * W + x + 1] + 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y)) continue;
    const i = y * W + x;
    ink[i] = r;
    if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) { tone[i] = 1; continue; }
    if (lit) { tone[i] = lit(i); continue; }
    const a = near[i], b = far[i], t = a / (a + b || 1);
    tone[i] = a + b < 3 ? 3 : t < .27 ? 4 : t > .68 ? 2 : 3;
  }
}
const where = (masks, fn) => masks.forEach(m => m.forEach((v, i) => { if (v) fn(i); }));
const mark = (color, ...masks) => where(masks, i => { if (last[i] && tone[i] > 1) ink[i] = (sculpt ? rich : ramp)(color); }); // recolour inside the last shape
// pale patch that stays bright in the shade
const belly = (color, ...masks) => { mark(color, ...masks); where(masks, i => { if (last[i] && (tone[i] === 2 || tone[i] === 6)) tone[i] = tone[i] === 2 ? 3 : 2; }); };
const glow = () => last.forEach((v, i) => { if (v && tone[i] > 1) tone[i] = 3; }); // light sources carry no shadow
const flat = (color, ...masks) => where(masks, i => { ink[i] = solid(color); tone[i] = 3; });
const plot = (x, y, fn) => { x += padX; y += padY; x = flip ? W - 1 - x : x; if (x >= 0 && y >= 0 && x < W && y < H) fn(y * W + x); };
const px = (color, ...p) => { for (let i = 0; i < p.length; i += 2) plot(p[i], p[i + 1], j => { ink[j] = solid(color); tone[j] = 3; }); };
const trace = (p, fn) => {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x = (p[i] - left) * zoom, y = p[i + 1] * zoom, dx = (p[i + 2] - p[i]) * zoom, dy = (p[i + 3] - p[i + 1]) * zoom, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1;
    for (let k = 0; k <= n; k++) plot(Math.round(x + dx * k / n), Math.round(y + dy * k / n), fn);
  }
};
const seam = (...p) => trace(p, i => { if (last[i]) tone[i] = sculpt ? 6 : 1; }); // crease inside the last shape
const line = (color, ...p) => trace(p, i => { ink[i] = solid(color); tone[i] = 3; });
const box = (color, x, y, w, h) => flat(color, mask((a, b) => a >= x && b >= y && a < x + w && b < y + h));
const stamp = (x, y, rows, colors) => rows.forEach((row, j) => [...row].forEach((c, i) => { if (colors[c]) px(colors[c], x + i, y + j); }));
const both = art => { art(); flip = !flip; art(); flip = !flip; };
const layers = (back, ...parts) => (back ? parts.reverse() : parts).forEach(p => p());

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
function drawText(ctx, str, x, y, color = '#26283c', shadow = '#cfc8b6') {
  let cx = x;
  for (const ch of str) {
    if (ch === '\n') { cx = x; y += 10; continue; }
    const g = glyph(ch);
    ctx.drawImage(cached(`glyph${ch}${color}${shadow}`, () => {
      const c = makeCanvas(g.length + 1, 9), t = c.getContext('2d');
      const dots = (fill, offsets) => { t.fillStyle = fill; g.forEach((bits, i) => { for (let j = 0; j < 8; j++) if (bits >> j & 1) offsets.forEach(([a, b]) => t.fillRect(i + a, j + b, 1, 1)); }); };
      if (shadow) dots(shadow, [[1, 1]]); // one soft shadow keeps the letters crisp
      dots(color, [[0, 0]]);
      return c;
    }), cx, y);
    cx += g.length + 1;
  }
}

// Navy outline, a gold frame lit on the top and left, cream paper. Each side column is one colour from top to bottom: fx.js finds windows by them.
function drawWindow(ctx, x, y, w, h) {
  const r = (c, a, b, i, j) => { ctx.fillStyle = c; ctx.fillRect(x + a, y + b, i, j); };
  r('#1e2238', 2, 0, w - 4, h); r('#1e2238', 0, 2, w, h - 4); r('#1e2238', 1, 1, w - 2, h - 2);
  r('#d0a050', 2, 1, w - 4, h - 2); r('#d0a050', 1, 2, w - 2, h - 4);
  r('#f6dc98', 2, 1, w - 4, 1); r('#f6dc98', 1, 2, 1, h - 4);
  r('#9c6c34', 2, h - 2, w - 4, 1); r('#9c6c34', w - 2, 2, 1, h - 4);
  r('#3a3050', 3, 3, w - 6, h - 6); r('#fbf7ec', 4, 4, w - 8, h - 8);
  r('#ebe4d2', 4, 4, w - 8, 1); r('#f3eddd', 4, h - 5, w - 8, 1);
  for (const [a, b] of [[4, 4], [w - 5, 4], [4, h - 5], [w - 5, h - 5]]) r('#cdbf9f', a, b, 1, 1); // soft inner corners
}

// ---------- people ----------
const PLAYER_LOOK = { hair: '#8c4a2c', shirt: '#2c9c94', pants: '#4c4468', hat: '#f0b038' };
// k outline; i/h/H hair lit, base, shade; s/S skin; e eye, E iris, b blush; u/t/T shirt; l collar; B belt; d/p/P trousers; o/O shoes; q/c/C hat
const HEAD = {
  down: ['.....kkkkkk.....', '...kkiihhhhkk...', '..kiihhhhhhhHk..', '.kihhhhhhhhhHHk.', '.khhhhhhhhhhhHk.', '.khhhhshhhshhHk.', '.khsshssssshsHk.',
    '.kHsessssssesHk.', '..ksEsssssEsSk..', '..ksbsssssbsSk..', '...kksssssSkk...'],
  up: ['.....kkkkkk.....', '...kkiihhhhkk...', '..kiihhhhhhhHk..', '.kihhhhhhhhhHHk.', '.kihhhhhhhhhHHk.', '.khhhhhhhhhhHHk.', '.khhhhhhhhhhHHk.',
    '.kshhhhhhhhHHsk.', '..khhhhhhhHHHk..', '..khHhhHhhHHHk..', '...kkHHkHHHkk...'],
  left: ['.....kkkkkk.....', '...kkiihhhhkk...', '..kiihhhhhhhHk..', '.kihhhhhhhhhHHk.', '.khhhhhhhhhhhHk.', '.khhshhshhhhhHk.', '..kssssshshhHHk.',
    '..ksessssSshHHk.', '..ksEsssssshHHk.', '..ksbssssssHHk..', '...kkssssSkkk...'],
};
const BODY = {
  down: ['...kuttlltttTk..', '..ktutttttttTTk.', '..kstkttttttkSk.', '..kskBBBBBBBkSk.', '...kkttttttTkk..'],
  up: ['...kuutttttTTk..', '..ktuttttttTTTk.', '..kstkttttttkSk.', '..kskBBBBBBBkSk.', '...kkttttttTkk..'],
  left: ['....kuutttTk....', '....kuttttTTk...', '....kttktTkTk...', '....kttkssTTk...', '.....kBBBBBk....'],
};
const LEGS = {
  front: [['....kdppPPPk....', '....kdpkkPPk....', '....kppkkPPk....', '....kookkoOk....', '....kkkkkkkk....'],
    ['....kdppPPPk....', '....kdpkkPPk....', '....kookkPPk....', '.....kk.koOk....', '........kkkk....']],
  left: [['.....kdppPPk....', '.....kdpPPk.....', '.....kdpPPk.....', '....kooooOk.....', '....kkkkkkk.....'],
    ['.....kdppPPk....', '....kdppkPPPk...', '...kdpkk.kPPPk..', '..kook....kOOk..', '..kkk......kkk..'],
    ['.....kPPpppk....', '....kPPPkdppk...', '...kPPkk.kdppk..', '..kOOk....kook..', '..kkk......kkk..']],
};
const CAP = { down: ['.....kkkkkk.....', '...kkqqcccckk...', '..kcqqccccccCk..', '.kcqqccccccccCk.', '.kccccccccccCCk.', '.kCCCCCCCCCCCCk.'],
  up: ['.....kkkkkk.....', '...kkqqcccckk...', '..kcqqccccccCk..', '.kcqqccccccccCk.', '.kccccccccccCCk.', '.kccccccccccCCk.'],
  left: ['.....kkkkkk.....', '...kkqqcccckk...', '..kcqqccccccCk..', '.kcqqccccccccCk.', 'kkccccccccccCCk.', 'kCCCCCCCccccCCk.'] };
const LONG = { down: ['.kh..........Hk.', '.kh..........Hk.', '.kh..........Hk.', '.khhk......kHHk.', '..kk........kk..'], up: ['.khhhhhhhhhHHHk.', '.khhhhhhhhhHHHk.', '.khhhhhhhhhHHHk.', '..khhHhhHhHHHk..', '...kkkkkkkkkk...'],
  left: ['.........hhHHHk.', '.........hhHHHk.', '.........hHHHHk.', '.........khHHk..', '..........kkk...'] };
const mirrorRows = rows => rows.map(r => [...r].reverse().join(''));
function personSprite(look, dir, step) {
  return cached(`person${Object.entries(look)}${dir}${step}`, () => {
    const side = dir === 'left' || dir === 'right', d = dir === 'right' ? 'left' : dir;
    const head = look.hat ? [...CAP[d], ...HEAD[d].slice(6)] : HEAD[d];
    const legs = side ? LEGS.left[step] : step === 2 ? mirrorRows(LEGS.front[1]) : LEGS.front[step];
    const tones = { k: '#2a1e30', e: '#22182c', E: '#3c5494', w: '#ffffff', b: '#f2a094', s: '#f8d0a8', S: '#dca080', o: '#6c4a3c', O: '#3e2a2a', B: '#4a3428',
      l: hex(mix(rgb(look.shirt), [255, 250, 236], .65)) };
    [['i', 'h', 'H', look.hair], ['u', 't', 'T', look.shirt], ['d', 'p', 'P', look.pants], ['q', 'c', 'C', look.hat || look.hair]].forEach(([lit, base, dark, c]) => { const r = ramp(c).map(hex); tones[lit] = r[4]; tones[base] = c; tones[dark] = r[2]; });
    return paint(16, 21, () => {
      where([el(7.5, 18.4, 6, 1.8)], i => { ink[i] = SHADOW; tone[i] = 3; });
      stamp(0, 0, [...head, ...BODY[d], ...legs], tones);
      if (look.long) stamp(0, 8, LONG[d], tones);
      if (dir === 'up') return;
      if (look.glasses) stamp(0, 11, side ? ['.....wrw', '.....wrw', '.....kr'] : ['.....wwrrww', '......wrrw', '......krrk', '......krrk'], { ...tones, r: '#d04858' }); // the Professor's shirt and tie
      if (look.beard) stamp(0, 9, side ? ['...hhshhh', '....hhhhH'] : ['...hssssssssH', '....hhhhhhHH'], tones);
      if (look.glasses) stamp(0, 7, side ? ['..GeGkkkk', '..kkk'] : ['...kGeGkkGeGk', '....kkk..kkk'], { ...tones, G: '#c8e8f8' });
    }, dir === 'right');
  });
}

// ---------- tiles ----------
// Ground is painted pixel by pixel from the tile, its eight neighbours and its position, then cached.
const hash = (x, y) => { let h = x * 374761393 + y * 668265263 | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 1; };
const noise = (x, y) => { // smooth, repeats every 128px
  const i = x >> 4, j = y >> 4, u = ease((x & 15) / 16), v = ease((y & 15) / 16), at = (a, b) => hash((i + a & 7) + 40, (j + b & 7) + 90) % 1000 / 1000;
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
};
const ease = v => v * v * (3 - 2 * v);
const WOBBLE = [0, 0, .3, .9, 1.6, 2.2, 2.2, 1.6, .8, .5, .9, 1.4, 1.4, .9, .4, 0]; // repeats every 16px, so it lines up between tiles
const KIN = { p: 'pDC', '#': '#C', C: '#C', B: 'BD', D: 'BD', '~': '~iR', i: '~iR', R: '~iR' }; // tiles that join without an edge
const TALL = 'BD#CWst'; // tiles that throw a shadow on the ground beside them
const dim = (...masks) => where(masks, i => { if (ink[i]) ink[i] = solid(hex(mix(ink[i][tone[i]], [24, 24, 80], .27))); }); // cast shadow
const each = fn => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = fn(x, y); if (c) px(c, x, y); } };
const blade = (x, y, lean = 0) => {
  px('#2c7c48', x + 2, y + 4, x + 2, y + 5, x + 2, y + 6, x + 1, y + 6, x - 1, y + 6, x, y + 6); px('#4cb050', x + lean, y + 2, x, y + 3, x, y + 4, x, y + 5, x + 1 + lean, y + 2, x + 1, y + 3, x + 1, y + 4, x + 1, y + 5, x + 2, y + 3, x - 1, y + 5);
  px('#b4f080', x + lean, y, x + lean, y + 1, x - 1, y + 3, x - 1, y + 4); px('#7cd45c', x + 1 + lean, y + 1, x + 2 + lean, y + 2);
};
const flower = (x, y, c, sway = 0) => { px('#3c9444', x, y + 2, x + 1, y + 3); px(c, x - 1 + sway, y, x + 1 + sway, y, x + sway, y - 1, x + sway, y + 1); px('#f8b030', x + sway, y); };

function grass(t) {
  each((x, y) => { const n = noise(t.x * 16 + x, t.y * 16 + y) + (x + y & 1) * .03; return n > .63 ? '#72c654' : n < .3 ? '#86d45e' : '#7ccc58'; });
  for (let i = t.h % 4; i < 5; i++) {
    const r = hash(t.h & 1023, i), x = r % 13 + 1, y = (r >> 8) % 12 + 2;
    px('#54ac48', x - 1, y - 1, x, y, x + 1, y - 1); if (i % 2) px('#a4e878', x + 1, y - 2);
  }
  const k = t.h % 23, x = 4 + t.h % 8, y = 5 + (t.h >> 5) % 6;
  if (k === 3) { px('#58a850', x, y + 2, x + 1, y + 2, x + 2, y + 2, x + 3, y + 2); px('#b8b0a8', x, y + 1, x + 1, y, x + 1, y + 1, x + 2, y + 1); px('#e8e4d8', x + 1, y); }
  if (k === 7) [[0, 0], [4, 2], [1, 5]].forEach(([a, b]) => px('#48a048', x + a, y + b, x + a - 1, y + b + 1, x + a + 1, y + b + 1, x + a, y + b + 2));
  if (k === 11) flower(x, y, ['#f8f8f8', '#f8e068', '#f0a0c0'][t.h % 3]);
  if (k === 15) blade(x, y);
}
function caveFloor(t) {
  each((x, y) => { const n = noise(t.x * 16 + x, t.y * 16 + y) + (x + y & 1) * .03; return n > .62 ? '#b09e9c' : n < .3 ? '#c0b0a8' : '#b8a6a2'; });
  for (let i = t.h % 4; i < 4; i++) { const r = hash(t.h & 1023, i), x = r % 13 + 1, y = (r >> 8) % 13 + 1; px('#98848c', x, y + 1, x + 1, y + 1); px('#d4c6bc', x, y); }
  if (t.h % 17 === 5) { px('#8c7884', 5, 9, 6, 9, 7, 9, 8, 9, 9, 8); px('#cfc0ba', 6, 7, 7, 7, 5, 8, 6, 8, 7, 8, 8, 8); }
}
const cosy = theme => theme === 'rest' || theme === 'home' || theme === 'hut' || theme === 'shop'; // warm interiors; the lab is cool, the gym is stone
function floor(t) {
  const [base, light, dark] = t.theme === 'gym' ? ['#b4a48c', '#c4b49c', '#98886f'] : cosy(t.theme) ? ['#e0ac78', '#ecbc88', '#c48c5c'] : ['#dce4e8', '#ecf2f4', '#c0ccd6'];
  if (cosy(t.theme)) each((x, y) => y % 4 === 3 ? dark : x === (t.h + (y >> 2) * 7 & 15) ? dark : (hash(y >> 2, t.h & 63) & 3) === 0 ? light : y % 4 === 0 ? light : base); // boards
  else each((x, y) => x === 15 || y === 15 ? dark : x === 0 || y === 0 ? light : (t.x + t.y) % 2 ? base : light);
  if (t.theme === 'gym' && t.h % 5 === 0) px(dark, 4, 5, 5, 6, 6, 6, 7, 7, 11, 11, 12, 10);
}
const ground = t => (t.theme === 'cave' ? caveFloor : t.theme === 'town' || t.theme === 'route' ? grass : floor)(t);

const TERRAIN = {
  '.': () => {}, _: () => {},
  ',': t => { [[4, 4], [11, 3], [6, 11], [12, 12]].forEach(([x, y], i) => flower(x + (t.h >> i & 1), y, ['#f06060', '#f8e058', '#f8f8f8', '#f090b8', '#a088e8'][(t.h >> 4 + i) % 5], t.f)); },
  p: t => {
    const seed = t.h & 255;
    each((x, y) => {
      const d = t.edge(x, y) - WOBBLE[x + y & 15];
      if (d < 1) return;
      const n = noise(t.x * 16 + x + 64, t.y * 16 + y);
      return d < 2 ? '#4c9c48' : d < 3 ? '#c8a468' : n > .64 ? '#e6cc94' : n < .3 ? '#f0dab0' : '#ecd4a0';
    });
    for (let i = 0; i < 4; i++) { const r = hash(seed, i), x = r % 14 + 1, y = (r >> 8) % 14 + 1; if (t.edge(x, y) > 5) { px('#d0b078', x, y + 1, x + 1, y + 1); px('#f8ecc8', x, y); } }
    for (let i = 0; i < 16; i += 3) for (const [x, y] of [[i, 0], [0, i], [i, 15], [15, i]]) if (t.edge(x, y) < 2 && hash(seed, i + x * 3 + y) % 3 === 0) { px('#54ac48', x, y, x + 1, y + 1); px('#a4e878', x, y - 1); } // tufts over the edge
  },
  '~': t => {
    const cave = t.theme === 'cave', swell = [0, .4, .8, 1, .8, .4, 0, -.2][t.f >> 1];
    each((x, y) => {
      const d = t.edge(x, y) - WOBBLE[x + y & 15] * .8;
      if (d < 1) return;
      if (d < 2) return cave ? '#8c7884' : '#4c9c48';
      if (d < 3.6) return cave ? '#746070' : d < 2.8 ? '#f0d8a4' : '#c8a468';
      if (d < 4.7 + swell) return '#e8f8fc';
      return d < 6.6 + swell ? '#70c4f0' : d < 10 ? '#50a4e8' : '#4498e0';
    });
    for (let i = 0; i < 3; i++) { // ripples drift and fade in and out
      const r = hash(t.h & 15, i), y = 2 + i * 5 + r % 3, x = (r >> 4) % 16, phase = t.f + (r >> 9) & 15, n = phase < 8 ? phase : 15 - phase;
      for (let k = 0; k < Math.min(n, 5); k++) { const a = x + k + (t.f >> 2); if (a < 16 && t.edge(a, y) > 8) px('#a4dcf8', a, y); if (a + 2 < 16 && t.edge(a + 2, y + 1) > 8) px('#3888d4', a + 2, y + 1); }
    }
  },
  w: t => {
    each((x, y) => { const d = t.edge(x, y) - WOBBLE[x + y & 15]; return d > 2 ? '#3c9450' : 0; });
    for (let y = -6; y < 18; y += 4) for (let x = -2; x < 18; x += 4) { // tufts sit on a shared lattice, so they cross tile borders
      const a = x + (y >> 2 & 1) * 2 + (hash(x + 16 & 15, y + 32 & 15) & 1), [m, n] = [a + 1, y + 5];
      if (t.edge(m, n) > 1.5 + hash(x + 16 & 15, y + 48 & 15) % 4) blade(a, y, t.f);
    }
  },
  '#': t => {
    const [rim, top, mass, deep, faceA, faceB, foot] = t.theme === 'cave' ? ['#c0accc', '#80708f', '#4c4060', '#40354f', '#70607f', '#5c4e6c', '#3c3048'] : ['#f4d8a8', '#c8a078', '#a07c60', '#8c6a54', '#b08860', '#94704f', '#604438'];
    const wall = !t.same(0, 1); // the tile in front is open ground, so this one shows its face
    each((x, y) => {
      const d = t.edge(x, y) - WOBBLE[x + y & 15] * .6, side = t.edge(x, y, true) - WOBBLE[y & 15] * .6;
      if (side < 1 || !wall && d < 1) return;
      if (side < 2 || !wall && d < 2) return foot;
      const lip = 4 + WOBBLE[x + t.x * 5 & 15];
      if (wall && y > lip) { // vertical face: strata and cracks
        const n = hash((x >> 1) + (y > 10 ? 3 : 0), t.h & 7) % 5;
        return y > 14 ? foot : y < lip + 1.1 ? foot : side < 3.4 ? faceA : n < 2 ? faceB : n === 4 && y < 11 ? top : faceA;
      }
      const h = wall ? Math.min(side, Math.abs(y - lip) + 2) : d;
      if (h < 3.4) return rim;
      if (h < 5.5) return top;
      const n = noise(t.x * 16 + x + 32, t.y * 16 + y + 32);
      return h < 8 ? mass : n > .6 ? mass : deep;
    });
    if (!wall && t.h % 3 === 0 && t.edge(8, 8) > 7) { const x = 3 + t.h % 6, y = 4 + (t.h >> 4) % 6; line(mass, x, y, x + 3, y + 2, x + 2, y + 5); line(foot, x + 1, y, x + 4, y + 2, x + 3, y + 5); }
  },
  C: t => {
    TERRAIN['#'](t);
    flat('#604850', el(7.5, 9, 7, 8), pg(1, 8, 15, 8, 15, 16, 1, 16)); flat('#34283c', el(7.5, 10, 5.6, 7.4), pg(2, 10, 14, 10, 14, 16, 2, 16)); flat('#140e1c', el(7.5, 10.6, 4.4, 6), pg(4, 10, 12, 10, 12, 16, 4, 16));
  },
  e: () => { flat('#d8ccb8', pg(2, 0, 14, 0, 16, 16, 0, 16)); flat('#ece4c8', pg(3, 3, 13, 3, 15, 16, 1, 16)); flat('#fcf8dc', pg(5, 7, 11, 7, 13, 16, 3, 16)); },
  W: t => {
    const base = !t.same(0, 1);
    if (t.theme === 'gym') {
      each((x, y) => { const row = y >> 3, a = x + row * 8 + (t.x & 1) * 16 & 15; return y % 8 === 7 || a === 15 ? '#5c4840' : y % 8 === 0 || a === 0 ? '#b89878' : (hash(t.x, t.y * 2 + row) & 3) === 0 ? '#94785f' : '#a08468'; });
      if (base) { box('#5c4840', 0, 12, 16, 4); line('#c8a888', 0, 12, 15, 12); }
      return;
    }
    const [c, stripe, trim, shadow] = cosy(t.theme) ? ['#f8dcc0', '#f4d0b0', '#b87050', '#8c4c3c'] : ['#cce4e8', '#bcd8e0', '#6888a0', '#48607c'];
    each((x, y) => (x & 7) < 3 ? stripe : c);
    if (base) { box(trim, 0, 10, 16, 6); line('#ffffff', 0, 9, 15, 9); line(shadow, 0, 15, 15, 15); line(stripe, 0, 12, 15, 12); } else { box(trim, 0, 0, 16, 2); line(shadow, 0, 2, 15, 2); }
    if (base && cosy(t.theme) && t.x % 4 === 2) { // a window with a view of the sky
      box('#6c4834', 3, 0, 10, 9); box('#a8d8f0', 4, 1, 8, 7); box('#d8f0fc', 4, 1, 8, 2); line('#6c4834', 7, 1, 7, 7); line('#6c4834', 4, 4, 11, 4); line('#fff8e8', 3, 8, 12, 8);
    }
  },
  u: t => { // rug, with a border where it ends
    const end = (dx, dy) => !t.same(dx, dy);
    each((x, y) => (y < 2 && end(0, -1)) || (y > 13 && end(0, 1)) || (x < 2 && end(-1, 0)) || (x > 13 && end(1, 0)) ? '#6c2c3c' : (x + y & 7) < 2 || (x - y & 7) < 1 ? '#d86070' : '#b04858');
  },
  r: () => { add('#b84450', pg(0, 2, 16, 2, 16, 15, 0, 15)); flat('#f0b078', pg(3, 5, 13, 5, 13, 12, 3, 12)); flat('#d86868', pg(4, 6, 12, 6, 12, 11, 4, 11)); },
};
TERRAIN.i = TERRAIN.R = TERRAIN['~'];
const FEATURE_SIZE = { fountain: 3, well: 2 };
// a fountain or well stands on whatever lies to its left
const tileAtMap = (theme, x, y) => {
  const ch = MAPS[theme]?.rows[y]?.[x], feature = ch === 'B' && MAPS[theme].features?.find(a => x >= a.x && y >= a.y && x < a.x + FEATURE_SIZE[a.type] && y < a.y + FEATURE_SIZE[a.type]);
  return feature ? MAPS[theme].rows[feature.y + 1][feature.x - 1] ?? '.' : ch;
};
// wind rolls over the map in slow waves: -1, 0 or 1 pixel
const wind = (x, y, tick) => Math.round(Math.sin(tick / 34 - x * .55 - y * .3) * .95);
const GROUND_SHADOW = { T: [8, 12, 8, 4], o: [8.5, 13, 7.5, 3], S: [9, 14, 5, 1.6], F: [8, 15, 20, 2], b: [8.5, 13.5, 7.5, 2.6], L: [9, 14, 5, 1.8], n: [8, 14, 12, 2], k: [9, 13.5, 8, 2.6], l: [8, 13.5, 9, 2.4], y: [9.5, 13.5, 7, 2.6], c: [8.5, 13.5, 7, 2.4], m: [8, 14, 5, 1.4], g: [8, 14, 6, 1.6] };
function drawGround(ctx, ch, px0, py0, tick, theme) {
  const x = px0 / 16, y = py0 / 16;
  if (ch === 'B') ch = tileAtMap(theme, x, y) ?? ch;
  const at = (a, b) => tileAtMap(theme, x + a, y + b) ?? ch, kin = KIN[ch] || ch, h = hash(x, y);
  let mask8 = 0, cast = 0;
  [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].forEach(([a, b], i) => { if (kin.includes(at(a, b))) mask8 |= 1 << i; });
  if (!TALL.includes(ch)) [[0, -1], [-1, 0], [-1, -1]].forEach(([a, b], i) => { if (TALL.includes(at(a, b))) cast |= 1 << i; });
  const wet = '~iR'.includes(ch), f = wet ? (tick / 9 | 0) & 15 : ch === ',' || ch === 'w' ? wind(x, y, tick) : 0;
  // inside a patch of water or tall grass the position does not show, so those tiles can share pictures
  const [kx, ky] = (wet || ch === 'w') && mask8 === 255 ? [0, 0] : [x & 7, y & 7], kh = wet || ch === 'w' ? h % 5 : h % 97;
  ctx.drawImage(cached(`ground${wet ? '~' : ch}${theme}${kx},${ky},${kh},${mask8},${cast},${f}`, () => paint(16, 16, () => {
    const same = (a, b) => mask8 >> [[0, 1, 2], [3, 8, 4], [5, 6, 7]][b + 1][a + 1] & 1;
    const t = { x: kx, y: ky, h: hash(kh, 5), f, theme: look(theme), same, edge: (u, v, sidesOnly) => { // distance to the nearest different neighbour, with rounded corners
      const west = same(-1, 0) ? 99 : u + 1, east = same(1, 0) ? 99 : 16 - u, north = same(0, -1) || sidesOnly ? 99 : v + 1, south = same(0, 1) || sidesOnly ? 99 : 16 - v;
      const a = Math.min(west, east), b = Math.min(north, south), R = 12;
      let d = a < R && b < R ? R - Math.hypot(R - a, R - b) : Math.min(a, b);
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (!same(i, j) && same(i, 0) && same(0, j) && !sidesOnly) d = Math.min(d, Math.hypot(i < 0 ? u + 1 : 16 - u, j < 0 ? v + 1 : 16 - v));
      return d;
    } };
    ground(t);
    TERRAIN[ch]?.(t);
    if (GROUND_SHADOW[ch]) dim(el(...GROUND_SHADOW[ch]));
    if (cast) dim(mask((a, b) => cast & 1 && b < 4 || cast & 2 && a < 4 && (cast & 4 || b > 3 - a)));
  })), px0, py0);
}

// objects may rise 8px above the tile; trees also lean a few pixels over their neighbours
const GREENS = [['#2c8450', '#48ac58', '#84d868'], ['#2c8058', '#40a060', '#74cc74'], ['#3c8c48', '#5cb850', '#a0e068']];
function tree(v) {
  const [dark, mid, light] = GREENS[v % 3], s = v % 4, w = [0, 1, -1, 0][s];
  add('#94684c', pg(9, 16, 14, 16, 14, 22, 16, 24, 7, 24, 9, 22)); seam(11, 18, 11, 22);
  add(dark, el(11.5, 12, 8.6 + w, 6.6), el(6.5 - w, 12.5, 5.4, 5), el(17 + w, 12, 5.2, 5.2), el(11 + s % 2, 6.5, 6.8, 6.2));
  const leaves = [[7, 5, 3.4, 2.4], [13, 4, 3.8, 2.6], [4.5, 10.5, 3.2, 2.4], [10.5, 9, 4, 2.6], [17, 9.5, 3.4, 2.4], [8, 14, 3.4, 2], [14.5, 13.5, 3.2, 2]];
  leaves.forEach(([x, y, rx, ry], i) => { const a = x + (i * 5 + s) % 3 - 1 + w * (x < 11 ? -.5 : .5); mark(hex(mix(rgb(dark), [16, 24, 64], .28)), el(a + .6, y + 1.4, rx, ry)); mark(mid, el(a, y, rx, ry)); if (i < 5) { mark(light, el(a - .6, y - .8, rx * .6, ry * .5)); } });
  glow();
}
const leafy = ([dark, mid, light], leaves) => {
  leaves.forEach(([x, y, r]) => { mark(hex(mix(rgb(dark), [16, 24, 64], .28)), el(x + .5, y + 1.3, r, r * .7)); mark(mid, el(x, y, r, r * .7)); mark(light, el(x - .5, y - .7, r * .55, r * .35)); });
  glow();
};
const OBJECTS = {
  b: t => {
    add(GREENS[t.h % 3][0], el(8, 16.5, 5.6, 6), el(4.2, 18.8, 3.8, 4), el(11.8, 18.8, 3.8, 4)); leafy(GREENS[t.h % 3], [[7, 13, 3.2], [11, 15.5, 3], [4, 17.5, 2.8], [8, 18, 3.2], [12, 20, 2.4], [5, 21, 2.2]]);
    const dots = [[4, 16], [9, 13], [12, 17], [7, 19], [11, 21], [3, 20]], c = [null, ['#e84858', '#ffb0a8'], ['#f8a8d0', '#fff0f8'], ['#5868d0', '#b0c0ff'], ['#f8f4e8', '#f8d860']][t.h % 5];
    if (c) dots.forEach(([x, y]) => { px(c[0], x, y, x + 1, y, x, y + 1, x + 1, y + 1); px(c[1], x, y); });
  },
  L: t => {
    const iron = '#505878'; add(iron, pg(7, 8, 10, 8, 10, 21, 12, 24, 5, 24, 7, 21)); line('#8890b0', 8, 9, 8, 20);
    add(iron, pg(8, 0, 13, 3, 13, 9, 11, 11, 6, 11, 4, 9, 4, 3)); box('#fcd870', 6, 4, 6, 5); box('#fffce0', 7, 4, 3, 4); line(iron, 9, 4, 9, 8); px('#8890b0', 8, 1, 7, 2);
    if (t.h % 3 === 0) { line(iron, 10, 12, 14, 12); add('#58a850', el(13, 15, 2.4, 2)); px('#f07090', 12, 14, 14, 15); px('#f8d860', 13, 15); }
  },
  n: t => {
    const x = t.w ? 0 : 1, w = 16 - x - (t.e ? 0 : 1), [wood, lit] = [['#b87848', '#e0a870'], ['#a88058', '#d8b488']][t.h % 2];
    [2, 12].forEach(a => box('#404860', a, 20, 2, 4));
    [[10, 2], [13, 2]].forEach(([y, h]) => { box('#583c3c', x, y - 1, w, h + 2); box(wood, x, y, w, h); line(lit, x, y, x + w - 1, y); });
    box('#583c3c', x, 16, w, 5); box(wood, x, 17, w, 3); line(lit, x, 17, x + w - 1, 17); line('#8c5840', x, 19, x + w - 1, 19);
    if (!t.w) box('#404860', 0, 12, 2, 9); if (!t.e) box('#404860', 14, 12, 2, 9);
  },
  k: t => {
    const barrel = (x, y) => { add('#b47848', pg(x + 1, y, x + 9, y, x + 10, y + 4, x + 10, y + 8, x + 9, y + 12, x + 1, y + 12, x, y + 8, x, y + 4)); [x + 3, x + 6].forEach(a => seam(a, y + 1, a, y + 11)); [y + 3, y + 8].forEach(b => line('#707890', x + 1, b, x + 8, b)); line('#dca870', x + 2, y + 1, x + 7, y + 1); };
    const crate = (x, y, w) => { add('#c89058', pg(x, y, x + w, y, x + w, y + w, x, y + w)); line('#8c5c40', x + 1, y + 1, x + w - 2, y + w - 2); line('#8c5c40', x + w - 2, y + 1, x + 1, y + w - 2); line('#ecc088', x + 1, y + 1, x + w - 2, y + 1); line('#ecc088', x + 1, y + 1, x + 1, y + w - 2); line('#a06c48', x + 1, y + w - 2, x + w - 2, y + w - 2); };
    [() => { barrel(0, 10); barrel(7, 12); }, () => { crate(1, 10, 14);}, () => { crate(1, 12, 12); crate(4, 2, 10); }, () => { crate(0, 13, 11); barrel(6, 8); }][t.h % 4]();
  },
  l: t => {
    const bark = '#94684c', moss = '#78b050';
    if (!t.w && !t.e && t.h % 2) { // stump
      add(bark, pg(3, 13, 13, 13, 13, 20, 16, 24, 0, 24, 3, 20)); seam(5, 17, 5, 22); seam(10, 18, 11, 22); add('#e0b480', el(8, 13, 5.4, 2.8)); line('#b07c54', 6, 13, 9, 12); line('#b07c54', 9, 14, 11, 13); mark(moss, el(4, 12, 2.6)); px(moss, 4, 18, 4, 19, 3, 17); return;
    }
    const x = t.w ? -4 : 1, e = t.e ? 20 : 15; // long logs join their neighbours
    add(bark, pg(x, 14, x + 2, 12, e - 1, 12, e, 14, e, 21, e - 1, 23, x + 2, 23, x, 21)); mark(moss, mask((a, b) => b < 15 + WOBBLE[a + t.h & 15]));
    const run = (to, from) => { for (let y = 12; y < 23; y++) { ink[y * 16 + to] = ink[y * 16 + from]; tone[y * 16 + to] = tone[y * 16 + from]; } };
    if (t.w) run(0, 1); if (t.e) run(15, 14);
    seam(5, 18, 9, 18); seam(8, 20, 13, 20);
    if (!t.w) { add('#e0b480', el(3, 17.5, 2.6, 5)); line('#b07c54', 3, 15, 3, 19); }
    if (t.h % 3 === 0) { px('#e86050', 11, 11, 12, 11, 10, 12, 11, 12, 12, 12, 13, 12); px('#fff0e0', 11, 13, 12, 13, 11, 11); }
  },
  y: t => {
    if (t.theme === 'cave') { const s = t.h % 3; add('#8c7c98', pg(8 - s, 1 + s * 2, 12, 14, 15, 23, 1, 23, 4, 13)); seam(9, 10, 10, 16, 8, 21); seam(5, 17, 6, 21); if (s) add('#8c7c98', pg(13, 14, 16, 24, 10, 24)); return; }
    add('#a8a4ac', [pg(4, 3, 11, 1, 14, 8, 15, 23, 1, 23, 2, 9), pg(2, 8, 8, 4, 13, 6, 14, 23, 1, 23), pg(5, 1, 12, 4, 13, 23, 3, 23, 2, 12)][t.h % 3]);
    seam(10, 18, 12, 14); mark('#84b058', mask((a, b) => b < 7 + WOBBLE[a * 2 & 15]), el(4, 22, 4, 2.4));
    if (t.h % 2) line('#60707c', 7, 10, 7, 17, 5, 15, 7, 12, 9, 14); else seam(6, 12, 8, 15);
  },
  c: t => {
    const [c, lit] = [['#48d0c8', '#c8fff4'], ['#a078f0', '#e8d8ff'], ['#58a0f8', '#d8f0ff']][t.h % 3];
    add('#685c78', pg(1, 20, 5, 18, 12, 18, 15, 21, 13, 24, 3, 24));
    add(c, pg(0, 12, 3, 9, 7, 14, 7, 21, 3, 21)); add(c, pg(13, 7, 16, 11, 14, 21, 9, 21, 9, 12)); add(c, pg(8, 0, 13, 6, 11, 22, 5, 22, 4, 6));
    line(lit, 7, 4, 6, 8, 7, 15); px(lit, 3, 12, 13, 10, 13, 11, 3, 13);
  },
  i: t => {
    const pad = (x, y, r) => { flat('#2c7850', el(x, y + 1, r, r * .6)); flat('#50b058', el(x, y, r, r * .6)); flat('#88d868', el(x - 1, y - .6, r * .55, r * .25)); line('#2c7850', x, y, x + r - 1, y - 1); };
    pad(7, 16, 5.6); if (t.h % 2) pad(13, 21, 2.4);
    if (t.h % 3 === 0) { px('#f090c0', 5, 14, 9, 14, 6, 13, 8, 13, 7, 15); px('#ffd8ec', 7, 12, 7, 13, 6, 14, 8, 14); px('#f8d860', 7, 14); }
  },
  R: t => {
    flat('#c8ecfc', el(8, 22, 7, 1.4)); flat('#70c4f0', el(8, 22, 5, .8));
    [[3, 9], [6, 4], [9, 7], [12, 3], [14, 11]].forEach(([x, y], i) => { const lean = (t.h >> i) % 3 - 1; line('#34804c', x + 1, 22, x + 1 + lean, y + 2); line('#68b858', x, 22, x + lean, y); if ((i + t.h) % 2) { box('#6c4438', x + lean, y, 2, 5); px('#a87050', x + lean, y, x + lean, y + 1); } });
  },
  m: t => {
    const cave = t.theme === 'cave', [cap, spot] = cave ? [['#48c8d0', '#d0fff8'], ['#9080f0', '#e8e0ff']][t.h % 2] : [['#e05848', '#fff0e0'], ['#d89850', '#f8dca8'], ['#c878b8', '#fce0f4']][t.h % 3];
    const one = (x, y, r) => { box('#5c4450', x - 1, y, 4, 5); box(cave ? '#c0e8e8' : '#f8ecd8', x, y, 2, 4); add(cap, el(x + .5, y - .5, r, r * .7)); px(spot, x, y - 2, x + 2, y - 1, x - 1, y - 1); };
    one(4, 18, 2.8); one(10, 16, 3.6); if (t.h % 2) one(7, 20, 2.4);
  },
  g: t => {
    const c = ['#3c9850', '#48a44c', '#348c58'][t.h % 3];
    [[-6, 14], [-3, 11], [0, 10], [4, 11], [6, 15]].forEach(([dx, y], i) => { line(hex(ramp(c)[2]), 9, 23, 9 + dx * .7, (y + 23) / 2 + 1, 9 + dx, y + 2); line(i % 2 ? '#8cdc68' : c, 8, 23, 8 + dx * .7, (y + 23) / 2, 8 + dx, y); for (let k = 0; k < 3; k++) px('#8cdc68', Math.round(8 + dx * (.4 + k * .2)) - 1, Math.round(23 - (23 - y) * (.45 + k * .2))); });
    const p = ['#f8f0f8', '#f8d850', '#b090f0', '#f08090'][t.h % 4]; if (t.h % 3) { flower(3, 15, p); flower(13, 17, p); }
  },
  o: () => { add('#b0a4a0', pg(5, 9, 11, 9, 15, 14, 15, 20, 12, 23, 3, 23, 0, 20, 0, 14)); seam(10, 10, 9, 14, 12, 16); seam(4, 22, 5, 19); mark('#88a868', el(5, 10, 4, 1.6)); },
  F: t => {
    const rail = (x, w) => [12, 17].forEach(y => { box('#6c4c44', x, y - 1, w, 4); box('#fcf4e0', x, y, w, 1); box('#dcc0a0', x, y + 1, w, 1); });
    rail(t.w ? 0 : 3, (t.e ? 16 : 13) - (t.w ? 0 : 3));
    [3, 11].forEach(x => { flat('#6c4c44', pg(x - 1, 9, x + 1, 7, x + 2, 7, x + 4, 9, x + 4, 24, x - 1, 24)); box('#fcf4e0', x, 9, 2, 14); box('#dcc0a0', x + 2, 10, 1, 13); px('#fcf4e0', x + 1, 8); });
  },
  S: () => { add('#94644c', pg(6, 17, 10, 17, 10, 24, 6, 24)); add('#dca868', pg(0, 7, 16, 7, 16, 19, 0, 19)); line('#f4d098', 2, 8, 13, 8); [11, 13, 15].forEach((y, i) => line('#805038', 3, y, 12 - i % 2 * 3, y)); px('#805038', 1, 8, 14, 8, 1, 17, 14, 17); },
  s: t => {
    add(cosy(t.theme) ? '#c08050' : '#a88060', pg(0, 0, 16, 0, 16, 24, 0, 24)); line('#f0cc98', 1, 1, 14, 1);
    [4, 11].forEach((y, r) => {
      box('#4c343c', 2, y, 12, 6);
      for (let i = 0; i < 6; i++) { const k = hash(t.h & 63, i + r * 6), top = y + k % 3, c = ['#d86058', '#5888c8', '#e8c858', '#60a868', '#e8e4d8', '#9870b8'][(k >> 4) % 6]; box(c, 2 + i * 2, top, 2, y + 6 - top); line(hex(ramp(c)[2]), 3 + i * 2, top, 3 + i * 2, y + 5); }
    });
    seam(1, 18, 14, 18); seam(7, 18, 7, 22); px('#f0d080', 6, 20, 9, 20);
  },
  t: t => {
    const [top, front] = cosy(t.theme) ? ['#e8b888', '#b07850'] : ['#e0e8f0', '#8ca0b4'], [x, w] = [t.w ? 0 : 1, 16 - (t.w ? 0 : 1) - (t.e ? 0 : 1)];
    box('#483848', 0, 6, 16, 18); box(top, x, 7, w, 9); line('#ffffff', x, 7, x + w - 1, 7); box(front, x, 17, w, 6); line(top, x, 17, x + w - 1, 17); line('#604850', x + 3, 19, x + w - 4, 19);
    if (t.h % 4 === 1) { box('#f8f8f0', 5, 9, 6, 5); line('#98a0b0', 6, 10, 9, 10); line('#98a0b0', 6, 12, 8, 12); } // papers
    if (t.h % 4 === 2) { add('#58a860', el(8, 5, 4.4, 3.6)); add('#c86850', pg(5, 8, 12, 8, 11, 13, 6, 13)); } // pot plant
  },
};
Object.assign(OBJECTS, {
  d: t => { // bed
    const [c, dark] = [['#d86868', '#a84848'], ['#5888c8', '#3c64a0'], ['#68a860', '#48844a']][t.h % 3];
    box('#5c3c2c', 1, 3, 14, 20); box('#9c6c48', 2, 4, 12, 5); line('#c89068', 2, 4, 13, 4);
    box('#f4f0e8', 2, 9, 12, 13); box('#ffffff', 4, 10, 8, 3); line('#d8d0c0', 4, 13, 11, 13);
    box(c, 2, 14, 12, 8); line('#ffffff', 2, 14, 13, 14); line(dark, 2, 21, 13, 21); line(dark, 7, 15, 7, 20);
  },
  h: () => { // house plant
    box('#7c4430', 5, 16, 6, 7); box('#b86848', 4, 15, 8, 2); line('#d88868', 5, 15, 10, 15);
    add('#3c8048', el(8, 10, 6, 5)); add('#58a858', el(6, 8, 3.4, 3)); add('#58a858', el(10.5, 9, 3, 2.6)); mark('#8cd078', el(6, 7, 1.4, 1));
  },
  x: () => { // fireplace
    box('#8c5040', 0, 2, 16, 21); [6, 10, 14, 18].forEach((y, i) => line('#6c3c30', 0, y, 15, y)); box('#5c3c30', 0, 1, 16, 3); line('#9c6c50', 0, 1, 15, 1);
    box('#281820', 3, 9, 10, 13); add('#f08030', pg(4, 22, 6, 14, 8, 17, 10, 12, 12, 22)); add('#f8d058', pg(6, 22, 8, 16, 10, 22)); box('#4c3830', 3, 21, 10, 2);
  },
  v: t => { // kitchen counter with a pot
    box('#483848', 0, 6, 16, 18); box('#e8e0d0', 0, 7, 16, 9); line('#ffffff', 0, 7, 15, 7); box('#c8a070', 0, 17, 16, 6); line('#e8e0d0', 0, 17, 15, 17); px('#6c4834', 4, 20, 11, 20);
    if (t.h % 2) { box('#404048', 3, 10, 10, 5); box('#7088a0', 4, 6, 8, 6); line('#a8c0d8', 4, 6, 11, 6); } else { add('#e8e8f0', el(8, 11, 4, 2)); add('#d86858', el(7, 10, 1.4, 1)); add('#68a860', el(9.5, 10.5, 1.4, 1)); }
  },
  q: () => { // healing pool
    add('#8c8494', el(8, 15, 8, 6.5)); add('#b0a8b8', el(8, 14, 7.4, 5.6)); add('#3a90b0', el(8, 15, 6, 4.2)); add('#5cc8e0', el(8, 14.5, 4.6, 3)); mark('#d8f8ff', el(6, 13.6, 1.6, .8));
  },
});
const SWAY = { T: 13, b: 15, g: 19, R: 18 }; // rows of the 24 that lean with the wind
const halo = r => cached('halo' + r, () => paint(r * 2 + 1, r * 2 + 1, () => flat('#b0fff0', el(r, r, r))));
function drawObject(ctx, ch, x, y, theme, tick = 0) {
  if (ch !== 'T' && !OBJECTS[ch]) return;
  const tx = x / 16, ty = y / 16, h = hash(tx, ty), v = h % 12, t = { theme: look(theme), h: h % 41, w: tileAtMap(theme, tx - 1, ty) === ch, e: tileAtMap(theme, tx + 1, ty) === ch };
  const c = ch === 'T' ? cached('tree' + v, () => paint(24, 24, () => tree(v), v > 7)) : cached(`object${ch}${theme}${t.h}${t.w}${t.e}`, () => paint(16, 24, () => OBJECTS[ch](t)));
  if (ch === 'T') x += (h >> 4) % 3 - 5;
  if (ch === 'c' || ch === 'q' || ch === 'm' && look(theme) === 'cave') { // breathing glow
    ctx.globalAlpha = .13 + .07 * Math.sin(tick / 40 + h % 7);
    (ch === 'm' ? [9, 6] : [13, 9]).forEach(r => ctx.drawImage(halo(r), x + 8 - r, y + (ch === 'm' ? 9 : ch === 'q' ? 7 : 5) - r));
    ctx.globalAlpha = 1;
  }
  const lean = SWAY[ch] ? wind(tx, ty, tick) : 0, bob = ch === 'i' && Math.sin(tick / 45 + h % 9) > .4 ? 1 : 0;
  if (!lean) { ctx.drawImage(c, x, y - 8 + bob); return; }
  ctx.drawImage(c, 0, 0, c.width, SWAY[ch], x + lean, y - 8, c.width, SWAY[ch]);
  ctx.drawImage(c, 0, SWAY[ch], c.width, 24 - SWAY[ch], x, y - 8 + SWAY[ch], c.width, 24 - SWAY[ch]);
}
const drawGrassFront = (ctx, x, y) => ctx.drawImage(cached('grassFront', () => paint(16, 16, () => [1, 5, 9, 13].forEach(a => blade(a, 9)))), x, y);

function drawBuilding(ctx, { roof, label }, x, y) {
  ctx.drawImage(cached(`building${roof}${label}`, () => {
    const [, edge, dark, , light] = ramp(roof).map(hex), c = paint(80, 64, () => {
      add('#f8ecd8', pg(4, 28, 76, 28, 76, 64, 4, 64)); glow(); dim(mask((a, b) => a > 4 && a < 75 && b > 27 && b < 38), mask((a, b) => a > 69 && a < 75 && b > 37));
      box('#8c7c80', 5, 58, 70, 5); for (let a = 5; a < 75; a += 7) { box('#a89898', a, 58, 6, 2); box('#988888', a + 3, 61, 4, 2); } // stone footing
      [4, 73].forEach(a => { box('#9c6848', a, 34, 3, 29); line('#c89068', a, 34, a, 62); }); line('#9c6848', 7, 56, 72, 56);
      [11, 57].forEach(a => { // windows with shutters and a flower box
        box('#5c4048', a - 3, 40, 18, 12); box(roof, a - 2, 41, 3, 10); box(roof, a + 11, 41, 3, 10); box('#f8f4e8', a + 1, 41, 10, 10); box('#68b4e0', a + 2, 42, 8, 8); flat('#b0e0f8', pg(a + 2, 42, a + 8, 42, a + 2, 48)); line('#f8f4e8', a + 6, 42, a + 6, 49); line('#f8f4e8', a + 2, 46, a + 9, 46);
        box('#845040', a - 1, 52, 14, 3); for (let k = 0; k < 12; k += 2) px(['#58a850', '#f07080', '#f8d860'][k / 2 % 3], a + k, 51, a + k + 1, 52);
      });
      add('#8c5840', pg(31, 40, 49, 40, 49, 64, 31, 64)); box('#4c3038', 33, 42, 14, 22); box('#b87c50', 34, 43, 12, 21); [38, 42].forEach(a => line('#986040', a, 52, a, 62)); box('#f8e8b0', 36, 45, 8, 6); line('#b87c50', 40, 45, 40, 50); px('#f8e070', 44, 56, 44, 57);
      add('#a89088', pg(60, 0, 69, 0, 69, 14, 60, 14)); box('#584850', 62, 1, 6, 2); // chimney
      add(roof, pg(9, 3, 71, 3, 74, 6, 80, 33, 80, 37, 0, 37, 0, 33, 6, 6));
      const body = last;
      for (let b = 4; b < 36; b++) for (let a = 1; a < 79; a++) { // scalloped shingles
        if (!body[b * 80 + a] || tone[b * 80 + a] === 1) continue;
        const row = (b - 4) / 6 | 0, v = (b - 4) % 6, u = (a + row % 2 * 4) % 8, shade = b + a * .22 > 41;
        px(v === 5 && u > 1 && u < 6 || v === 4 && (u === 1 || u === 6) || v < 4 && (u === 0 || u === 7) && v > 1 ? edge : v === 0 || v === 1 && u > 1 && u < 4 ? shade ? roof : light : shade ? dark : roof, a, b);
      }
      box(light, 9, 4, 62, 2); line('#ffffff', 11, 4, 40, 4); box(dark, 1, 34, 78, 2); line(light, 1, 33, 78, 33);
      const w = textWidth(label) + 14, bx = 40 - (w >> 1); // hanging sign
      add('#a87048', pg(bx, 12, bx + w, 12, bx + w, 28, bx, 28)); box('#fcf0d0', bx + 2, 14, w - 4, 12); line('#e0c898', bx + 2, 25, bx + w - 3, 25);
    });
    drawText(c.getContext('2d'), label, 40 - (textWidth(label) >> 1), 16, '#483040', '#d8c090');
    return c;
  }), x, y);
}

const shadow = (...masks) => where(masks, i => { if (!ink[i]) { ink[i] = SHADOW; tone[i] = 3; } });
const FEATURES = { // painted with 12 spare rows above the tiles
  fountain: f => {
    const stone = '#b4b0bc', rim = '#d4d0d8', [deep, mid, pale, foam] = ['#4090dc', '#60b0ec', '#98dcf8', '#f0fcff'];
    add(stone, el(23.5, 42, 23, 15.5)); [[4, 48, 6, 54], [13, 52, 14, 58], [24, 53, 24, 59], [34, 52, 33, 58], [43, 48, 41, 54]].forEach(p => seam(...p));
    add(rim, el(23.5, 38, 23, 14)); flat('#7c7890', el(23.5, 38, 19, 10.6)); flat(deep, el(23.5, 39.4, 18.4, 9.4)); flat(mid, el(23.5, 40.5, 14, 6.4)); flat(deep, el(23.5, 41, 8, 3.6));
    const ring = (x, y, r) => { for (let a = 0; a < 360; a += 14) { const [u, v] = polar(0, 0, a, r); px(pale, Math.round(x + u), Math.round(y + v * .5)); } };
    [[12, 40], [35, 40], [23, 46]].forEach(([x, y], i) => { const r = (f + i * 3 & 7) * .7 + 1; ring(x, y, r); px(foam, x, y, x + 1, y, x - 1, y + (f & 1)); });
    add(stone, pg(20, 20, 28, 20, 29, 34, 33, 40, 15, 40, 19, 34)); seam(19, 34, 28, 34); line(foam, 14, 41, 33, 41);
    add(rim, pg(9, 17, 39, 17, 34, 23, 28, 26, 20, 26, 14, 23)); flat(mid, el(23.5, 17, 13, 2.6)); line(pale, 15, 17, 32, 17);
    add(stone, pg(21, 8, 27, 8, 28, 17, 20, 17)); // spout
    for (let i = 0; i < 24; i++) { // falling streams: two from the jet, three from the bowl
      const k = (i + f / 4) % 6 / 6, c = i % 3 ? pale : foam, go = (x, y, vx, up, fall) => px(c, Math.round(x + vx * k), Math.round(y - up * k + fall * k * k));
      const lane = i / 6 | 0;
      if (lane === 0) { go(23, 7, -11, 16, 25); go(24, 7, 11, 16, 25); } else if (lane === 1) { go(11, 21, -1, 0, 19); go(36, 21, 1, 0, 19); go(10, 21, -1, -3, 16); go(37, 21, 1, -3, 16); } else if (lane === 2) go(23, 26, 0, 0, 19); else go(24, 26, 0, -4, 15);
    }
    line(foam, 23, 2 + (f & 1), 23, 7); line(pale, 24, 3 - (f & 1), 24, 7);
  },
  well: () => {
    const stone = '#a8a4b0';
    add(stone, el(15.5, 35, 14, 8.4), pg(2, 26, 30, 26, 30, 35, 2, 35)); [31, 36].forEach(y => seam(2, y - 2, 8, y + 1, 16, y + 2, 24, y + 1, 29, y - 2)); [[8, 28, 8, 32], [17, 29, 17, 33], [25, 28, 25, 32], [5, 34, 5, 37], [13, 34, 13, 38], [21, 34, 21, 38]].forEach(p => seam(...p)); mark('#84b058', el(5, 39, 5, 3), el(26, 28, 3, 2));
    add('#c8c4cc', el(15.5, 26, 14, 6.6)); flat('#2c2440', el(15.5, 26, 10, 4)); flat('#3870b0', el(15.5, 27.4, 7, 2)); px('#a4dcf8', 12, 27, 13, 27, 18, 28);
    [4, 25].forEach(x => add('#946448', pg(x, 8, x + 4, 8, x + 4, 28, x, 28))); line('#e8d8b0', 15, 12, 15, 21); line('#6c4c44', 7, 14, 24, 14); line('#c08858', 7, 13, 24, 13);
    add('#b07848', pg(11, 19, 21, 19, 19, 26, 13, 26)); line('#707890', 12, 21, 18, 21);
    add('#c86050', pg(16, 0, 32, 10, 32, 14, 0, 14, 0, 10)); line('#f0a088', 2, 10, 15, 1); [[4, 11, 28, 11], [8, 7, 24, 7]].forEach(p => seam(...p)); [[6, 11, 6, 13], [12, 7, 12, 11], [19, 7, 19, 11], [16, 11, 16, 13], [25, 11, 25, 13]].forEach(p => seam(...p));
  },
};
function drawFeature(ctx, { type }, x, y, tick) {
  const f = type === 'fountain' ? (tick / 5 | 0) % 24 : 0, w = FEATURE_SIZE[type] * 16;
  ctx.drawImage(cached(`${type}${f}`, () => paint(w + 4, w + 12, () => { FEATURES[type](f); shadow(el(w / 2 + 3, w + 1 - w / 4, w / 2 - 1, w / 4 + 2)); })), x, y - 12);
}

// ---------- life drawn over the world: everything is a pure function of tick and camera ----------
const wrap = (v, size) => (v % size + size) % size;
const cloudShadow = i => cached('cloudShadow' + i, () => paint(150, 80, () => flat('#182050', ...[[el(50, 44, 42, 20), el(88, 34, 38, 24), el(108, 50, 36, 18)], [el(60, 36, 50, 18), el(84, 52, 44, 16)], [el(72, 40, 34, 26), el(40, 48, 32, 16), el(112, 44, 30, 14)]][i])));
const dot = (r, color) => cached(`dot${r}${color}`, () => paint(r * 2 + 1, r * 2 + 1, () => flat(color, el(r, r, r - .2))));
function drawAmbient(ctx, theme, tick, camX, camY) {
  const fx = MAPS[theme]?.fx;
  const at = (c, x, y, alpha = 1) => { ctx.globalAlpha = alpha; ctx.drawImage(c, Math.round(x), Math.round(y)); ctx.globalAlpha = 1; };
  const speck = (color, x, y, w = 1, h = 1, alpha = 1) => { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); ctx.globalAlpha = 1; };
  // fn(x, y, seed) for one resident per world cell near the screen, in screen space
  const residents = (size, fn) => { for (let j = Math.floor(camY / size) - 1; j * size < camY + 160 + size; j++) for (let i = Math.floor(camX / size) - 1; i * size < camX + 240 + size; i++) { const h = hash(i + 500, j + 900); fn(i * size + h % size - camX, j * size + (h >> 9) % size - camY, h); } };
  if (fx === 'fog') { for (let i = 0; i < 8; i++) speck('#eef4f0', 0, wrap(i * 27 + tick * .05, 200) - 30, 240, 14 + i % 3 * 8, .12); return; }
  if (fx === 'ash') {
    for (let i = 0; i < 18; i++) speck('#c8c0c0', wrap(i * 53 + Math.sin(tick / 50 + i) * 8 - camX, 240), wrap(i * 41 + tick * (.2 + i % 3 * .06) - camY, 160), 1, 1, .5);
    for (let i = 0; i < 6; i++) speck('#ffa040', wrap(i * 89 + Math.sin(tick / 30 + i) * 5 - camX, 240), wrap(i * 67 - tick * (.3 + i % 2 * .15) - camY, 160), 1, 1, .8);
    return;
  }
  if (fx === 'wind') { for (let i = 0; i < 9; i++) speck('#ffffff', wrap(i * 71 + tick * (2.2 + i % 3 * .6) - camX, 300) - 30, wrap(i * 43 - camY * .3, 160), 8 + i % 4 * 4, 1, .35); return; }
  if (look(theme) === 'cave') {
    for (let i = 0; i < 16; i++) speck('#e8d8e8', wrap(i * 61 + Math.sin(tick / 90 + i) * 14 - camX, 240), wrap(i * 37 - tick * (.05 + i % 4 * .02) - camY, 160), 1, 1, .2 + .2 * Math.sin(tick / 50 + i * 2));
    residents(96, (x, y, h) => { // a drop falls, then a ring spreads
      if (!'_~'.includes(tileAtMap(theme, Math.floor((x + camX) / 16), Math.floor((y + camY) / 16)) ?? '#')) return;
      const t = (tick + h % 260) % 260;
      if (t < 26) speck('#b8e8f8', x, y - 60 + t * t * .089, 1, 3, .7);
      else if (t < 50) { const r = (t - 26) / 4; [-1, 1].forEach(k => { speck('#c8ecf8', x + k * r, y, 1, 1, .6 - r * .09); speck('#c8ecf8', x + k * r * .6, y - r * .35, 1, 1, .6 - r * .09); speck('#c8ecf8', x + k * r * .6, y + r * .35, 1, 1, .6 - r * .09); }); }
    });
    return;
  }
  if (theme !== 'town' && theme !== 'route') return;
  for (let i = 0; i < 3; i++) at(cloudShadow(i), wrap(i * 170 + tick * .14 - camX, 510) - 150, wrap(i * 115 + tick * .03 - camY, 330) - 80, .1);
  for (const { x, y } of MAPS[theme].buildings ?? []) for (let i = 0; i < 5; i++) { // chimney smoke
    const age = (tick + i * 36) % 180 / 180, r = 1 + (age * 4 | 0);
    if (Math.abs(x * 16 + 64 - camX - 120) < 160) at(dot(r, '#f0f0f8'), x * 16 + 64 - camX - r + age * 13 + Math.sin(age * 7 + i) * 2, y * 16 - 3 - camY - r - age * 26, .42 * (1 - age));
  }
  residents(112, (x, y, h) => { // butterflies wander round a home spot
    const s = tick / 60 + h % 50, a = Math.round(x + Math.sin(s * .7) * 22 + Math.sin(s * 1.9) * 6), b = Math.round(y + Math.cos(s * .53) * 14 + Math.sin(s * 3.1) * 4);
    const c = ['#fcfcf0', '#f8d858', '#f0a0d0', '#90c8f8'][h % 4], open = tick / 7 + h & 1;
    speck('#403048', a, b, 1, 2); if (open) { speck(c, a - 2, b - 1, 2, 2); speck(c, a + 1, b - 1, 2, 2); } else { speck(c, a - 1, b - 1, 1, 2); speck(c, a + 1, b - 1, 1, 2); }
  });
  for (let i = 0; i < 12; i++) speck('#fcfcd8', wrap(i * 83 + tick * .16 + Math.sin(tick / 40 + i) * 6 - camX, 240), wrap(i * 47 + Math.sin(tick / 70 + i * 2) * 9 - tick * .05 - camY, 160), 1, 1, .35 + .3 * Math.sin(tick / 35 + i * 3)); // pollen
  for (let i = 0; i < 5; i++) { // leaves tumble down
    const x = wrap(i * 97 + tick * .32 + Math.sin(tick / 28 + i * 2) * 9 - camX, 260) - 10, y = wrap(i * 71 + tick * (.22 + i * .03) - camY, 180) - 10, turn = (tick / 12 + i | 0) % 3;
    speck(i % 2 ? '#58b850' : '#e0b048', x, y, turn === 1 ? 1 : 2, turn === 2 ? 1 : 2);
  }
  const trip = tick % 1100; // a small flock crosses now and then
  if (trip < 330) for (let i = 0; i < 4; i++) {
    const x = trip * 1 - 30 - i * 11, y = 34 + hash(tick / 1100 | 0, 3) % 60 + Math.abs(i - 1) * 7 - trip * .06 + Math.sin(trip / 20 + i) * 2, up = (trip / 8 + i | 0) % 3;
    speck('#182050', x + 8, y + 30, 5, 1, .18); speck('#484868', x, y, 3, 1); speck('#f8f8fc', x - 2, y - (up === 0 ? 2 : up === 1 ? 0 : -1), 2, 1); speck('#f8f8fc', x + 3, y - (up === 0 ? 2 : up === 1 ? 0 : -1), 2, 1); if (up === 0) { speck('#d8dcec', x - 1, y - 1, 1, 1); speck('#d8dcec', x + 3, y - 1, 1, 1); } speck('#f0a838', x + 3, y, 1, 1);
  }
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
  const kind = look(theme) === 'cave' || look(theme) === 'gym' ? look(theme) : 'field';
  ctx.drawImage(cached('battle' + kind + (MAPS[theme]?.tint ?? ''), () => paint(240, 112, () => {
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

// PAINT usage: const art = PAINT.cached('my key', () => PAINT.paint(w, h, () => { add('#f07838', el(20, 20, 9, 7), cv(20, 20, 4, 30, 30, 2)); mark('#fce4b0', el(18, 22, 4)); }));
// Masks: el(cx, cy, rx, ry) ellipse, pg(x, y, ...) polygon, cv(x, y, r, ...) thick curve, burst spiky star, mask(test). add(color, ...masks) paints their union, shaded and outlined.
// Then on that shape: mark/belly recolour, seam creases, glow removes shade. flat, box, line, px, stamp(x, y, rows, colors) paint plain pixels; both(fn) repeats fn mirrored; paint's 5th and 6th arguments are scale and x offset.
const PAINT = { paint, cached, mask, el, pg, cv, polar, burst, add, mark, belly, glow, flat, box, line, px, stamp, seam, both, ramp, hex, mix, rgb, gbc, personColors };

return { makeCanvas, drawText, textWidth, drawWindow, silhouette, personSprite, PLAYER_LOOK, drawGround, drawObject,
  drawGrassFront, drawBuilding, drawBattleBack, drawRune, drawFeature, drawAmbient, PAINT };
})();
