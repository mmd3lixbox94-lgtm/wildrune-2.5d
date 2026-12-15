// The 2.5D view: builds a real landscape from a map's tiles and draws it, lit and shadowed, on a canvas behind the 240x160 game canvas.
// The game canvas stays on top for text, menus and move effects. One unit is one tile: x = map x, z = map y, y is up.
const W3D = (() => {
const W = 240, H = 160, TAU = Math.PI * 2, VERT = 13, CHUNK = 4, RES = 4; // RES: ground samples per tile
const clamp01 = v => Math.min(1, Math.max(0, v)), mixA = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lin = hex => [1, 3, 5].map(i => (parseInt(hex.length < 7 ? hex[(i + 1) / 2].repeat(2) : hex.slice(i, i + 2), 16) / 255) ** 2.2);
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(a => a / l); };
const hash = (x, y, s = 0) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974634777) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };

// ---- matrices, column by column ----
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
function invert(m) {
  const a = Array.from({ length: 4 }, (_, r) => [...[0, 1, 2, 3].map(c => m[c * 4 + r]), ...[0, 1, 2, 3].map(c => +(c === r))]);
  for (let i = 0; i < 4; i++) {
    let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i]; a[i] = a[i].map(v => v / d);
    for (let r = 0; r < 4; r++) if (r !== i) { const k = a[r][i]; a[r] = a[r].map((v, c) => v - k * a[i][c]); }
  }
  return new Float32Array([0, 1, 2, 3].flatMap(c => [0, 1, 2, 3].map(r => a[r][c + 4])));
}
const lookAt = (eye, fwd) => { const f = unit(fwd), s = unit([-f[2], 0, f[0]]), u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]], d = v => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]); return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, d(s), d(u), -d(f), 1]); };
const perspective = (fov, aspect, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
const apply = (m, p) => { const o = [0, 1, 2, 3].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); return [o[0] / o[3], o[1] / o[3], o[2] / o[3], o[3]]; };

// ---- how each place looks ----
const MEADOW = { grassA: '#516b31', grassB: '#84964d', dry: '#c8b45a', dirt: '#857058', rock: '#7d766c', water: '#1d5f6e', tint: [1, 1, 1], fog: [.0125, .05], moss: 1, density: 1 };
const PLACES = {
  mistmarsh: { ...MEADOW, grassA: '#3f6436', grassB: '#6c8a48', dirt: '#5d5138', water: '#27453a', tint: [.86, 1, .95], fog: [.034, .13] },
  cinderpeak: { ...MEADOW, grassA: '#6d5a2a', grassB: '#a1803c', dry: '#c48a44', dirt: '#6f4a38', rock: '#6a5048', tint: [1.1, .92, .82], fog: [.02, .06], moss: .15, density: .55 },
  cave: { ...MEADOW, rock: '#88828a', dirt: '#6a636e', water: '#1c5f7c', tint: [.95, .93, 1.07], fog: [.034, .02], moss: .25, density: 0, inside: 'cave' },
  hollow: { ...MEADOW, rock: '#85695f', dirt: '#6f5549', tint: [1.12, .93, .84], fog: [.03, .02], moss: 0, density: 0, inside: 'cave', hot: true },
  skyreach: { ...MEADOW, grassA: '#4b7a48', grassB: '#86a868', tint: [.96, .99, 1.08], fog: [.016, .03] },
};
const ROOM = { ...MEADOW, fog: [0, 0], moss: 0, density: 0, inside: 'room' };
const placeOf = theme => PLACES[theme] ?? (MAPS[theme]?.rows.some(r => r.includes('W')) ? ROOM : MEADOW);

// Sun, sky and air for an hour of the day
function daylight(hour, night, dusk, battle) {
  const t = clamp01((hour - 6) / 12), noon = 1 - Math.abs(t - .5) * 2, gold = Math.max(dusk, smooth(8.5, 6, hour) * (1 - night)), day = 1 - night;
  const sun = battle ? unit([-.6, .38 - .1 * gold, -.7]) : unit([-.8 + t * 1.45, .5 + .34 * noon - .1 * gold, .34]);
  const warm = mixA(mixA([3.4, 2.75, 1.9], [3.3, 3, 2.45], noon), t < .5 ? [3.4, 2, 1.2] : [3.5, 1.75, .8], gold), moon = [.2, .29, .5];
  return {
    night, gold, sun: night > .5 ? unit([-.45, .75, battle ? -.4 : .35]) : sun, sunC: warm.map((v, i) => v * day * day + moon[i] * night),
    skyC: mixA(mixA([.56, .72, .98], t < .5 ? [.56, .58, .82] : [.64, .52, .7], gold), [.055, .085, .19], night), groundC: mixA([.25, .25, .15], [.03, .04, .07], night),
    fogC: mixA(mixA([.56, .7, .86], t < .5 ? [.78, .62, .62] : [.84, .5, .38], gold), [.022, .038, .085], night), fogSun: mixA(mixA([1.15, .93, .62], [1.5, .72, .32], gold), [.05, .08, .16], night),
    zenith: mixA(mixA([.07, .2, .56], [.13, .16, .42], gold), [.004, .009, .032], night), horizon: mixA(mixA([.5, .69, .93], [.98, .58, .4], gold), [.024, .042, .095], night),
    cloudC: mixA(mixA([1.02, .98, .98], [1.15, .72, .58], gold), [.05, .07, .13], night),
    spriteSun: mixA(mixA([.5, .45, .37], [.58, .36, .2], gold), [.05, .07, .13], night), spriteSky: mixA(mixA([.5, .52, .57], [.46, .42, .48], gold), [.2, .25, .42], night),
  };
}

// Under a roof: daylight only falls through windows, or a crack in the rock
function shelter(light, look, battle) {
  const { night } = light, cave = look.inside === 'cave', day = 1 - night;
  if (cave) {
    const a = look.hot ? [1, .52, .34] : [.62, .78, 1], k = battle ? 1.7 : .34;
    return { ...light, sun: unit(battle ? [-.35, .8, -.45] : [-.4, .8, .35]), sunC: a.map(v => v * k), skyC: look.hot ? [.3, .17, .15] : [.17, .19, .32], groundC: look.hot ? [.26, .1, .05] : [.1, .09, .15],
      fogC: look.hot ? [.05, .014, .008] : [.012, .015, .032], fogSun: a.map(v => v * .9), spriteSun: a.map(v => v * (battle ? .34 : .12)), spriteSky: look.hot ? [.6, .5, .47] : [.47, .48, .57] };
  }
  const warm = mixA([4.6, 3.9, 2.9], [4.8, 2.6, 1.3], light.gold).map((v, i) => v * day * day + [.3, .42, .75][i] * night);
  return { ...light, sun: battle ? unit([-.35, .44, -.83]) : unit([-.42, .62, -.66]), sunC: warm, skyC: mixA([.6, .57, .55], [.2, .19, .27], night), groundC: mixA([.4, .32, .25], [.13, .09, .07], night),
    fogC: [.010, .008, .012], fogSun: warm.map(v => v * .26), spriteSun: mixA([.3, .26, .18], [.05, .06, .1], night), spriteSky: mixA([.8, .76, .72], [.5, .48, .56], night) };
}

// ---- WebGL plumbing ----
let gl, out, programs, quad, textures, models = {}, targets = null, shadow, failed = false, scale = 1, slow = 0, lastT = 0, shadowSize = 2048;
const pictures = new WeakMap();
function program({ vs, fs }, name) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s));
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
  const at = {};
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(p, i); at[u.name.replace('[0]', '')] = { type: u.type, place: gl.getUniformLocation(p, u.name) }; }
  return { p, at };
}
const SET = { 5126: 'uniform1fv', 35664: 'uniform2fv', 35665: 'uniform3fv', 35666: 'uniform4fv', 5124: 'uniform1iv', 35670: 'uniform1iv' };
function use(name, values) { // sets every uniform the program has from the given sets; textures take the next free unit
  const { p, at } = programs[name]; gl.useProgram(p);
  let n = 0;
  for (const key in at) {
    const { type, place } = at[key], v = values[key];
    if (type === gl.SAMPLER_2D || type === gl.SAMPLER_2D_SHADOW) { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(place, n++); }
    else if (v == null) throw new Error(`${name} needs ${key}`);
    else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(place, false, v);
    else gl[SET[type]](place, typeof v === 'number' || typeof v === 'boolean' ? [+v] : v);
  }
}
function texture(w, h, [inside, format, type], data = null, { filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, mips = false } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  if (data && !ArrayBuffer.isView(data)) gl.texImage2D(gl.TEXTURE_2D, 0, inside, format, type, data); else gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (mips) { gl.generateMipmap(gl.TEXTURE_2D); const a = gl.getExtension('EXT_texture_filter_anisotropic'); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
  return t;
}
const frameBuffer = (color, depth) => {
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  return f;
};
function buffer(data, usage = gl.STATIC_DRAW) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; }
const attribute = (i, size, stride, offset, divisor = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, offset * 4); gl.vertexAttribDivisor(i, divisor); };

function start(canvas) {
  out = document.createElement('canvas');
  out.id = 'world'; out.setAttribute('aria-hidden', 'true');
  out.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:-2;display:none;cursor:auto';
  gl = out.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl) throw new Error('no fast WebGL2');
  const info = gl.getExtension('WEBGL_debug_renderer_info'), card = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  if (/swiftshader|llvmpipe|basic render/i.test(card)) throw new Error('no graphics card');
  if (!gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('OES_texture_float_linear') && !gl.getExtension('OES_texture_half_float_linear')) throw new Error('no float pictures');
  document.body.prepend(out);
  out.addEventListener('webglcontextlost', () => { failed = true; hide(); });
  programs = Object.fromEntries(Object.entries(W3D_SHADERS).map(([name, code]) => [name, program(code, name)]));
  quad = gl.createVertexArray();
  const rgba = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], noise = NATURE.noiseMap();
  textures = { noise: texture(noise.size, noise.size, rgba, noise.data, { wrap: gl.REPEAT, mips: true }), leaves: texture(0, 0, rgba, NATURE.leafAtlas(), { mips: true }) };
  shadow = { tex: texture(shadowSize, shadowSize, [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT]) };
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  shadow.frame = frameBuffer(null, shadow.tex); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
}
function resize(w, h) { // all the pictures a frame passes through, rebuilt when the window or the quality changes
  if (targets?.w === w && targets.h === h) return;
  if (targets) { for (const t of targets.all) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.frame); } gl.deleteRenderbuffer(targets.color); gl.deleteRenderbuffer(targets.depth); gl.deleteFramebuffer(targets.many); gl.deleteTexture(targets.z); gl.deleteFramebuffer(targets.zFrame); }
  const hdr = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], all = [], make = (cut, kind = hdr) => { const a = Math.max(1, Math.ceil(w / cut)), b = Math.max(1, Math.ceil(h / cut)), tex = texture(a, b, kind), t = { w: a, h: b, tex, frame: frameBuffer(tex) }; all.push(t); return t; };
  const store = kind => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), kind, w, h); return r; };
  const color = store(gl.RGBA16F), depth = store(gl.DEPTH_COMPONENT24), many = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, many);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('picture buffers');
  const z = texture(w, h, [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT], null, { filter: gl.NEAREST });
  targets = { w, h, all, color, depth, many, z, zFrame: frameBuffer(null, z), scene: make(1), lit: make(1), ao: make(2), aoSoft: make(2), shafts: make(4), shaftsB: make(4), glow: [2, 4, 8, 16, 32].map(c => make(c)), up: [2, 4, 8, 16].map(c => make(c)) };
}

// ---- the shapes, made once when first needed ----
const MAKE = {
  oak0: () => NATURE.broadleaf(1), oak1: () => NATURE.broadleaf(2, 1.15), oak2: () => NATURE.broadleaf(3, .9), pine0: () => NATURE.conifer(1, 4.4), pine1: () => NATURE.conifer(2, 5.2), pine2: () => NATURE.conifer(3, 3.7),
  bush0: () => NATURE.bush(1), bush1: () => NATURE.bush(2, true), fern0: () => NATURE.fern(1), fern1: () => NATURE.fern(2), weeds0: () => NATURE.weeds(1), weeds1: () => NATURE.weeds(2), flower0: () => NATURE.flower(1), flower1: () => NATURE.flower(2),
  reeds0: () => NATURE.reeds(1), reeds1: () => NATURE.reeds(2), lily0: () => NATURE.lily(1), lily1: () => NATURE.lily(2), rock0: () => NATURE.rock(1), rock1: () => NATURE.rock(2), rock2: () => NATURE.rock(3), pebbles0: () => NATURE.pebbles(1), pebbles1: () => NATURE.pebbles(2),
  cliff0: () => NATURE.cliff(1), cliff1: () => NATURE.cliff(2), cliff2: () => NATURE.cliff(3), crag: () => NATURE.cliff(4, 2), cave: () => NATURE.cave(), arch: () => NATURE.arch(1), wall0: () => NATURE.wall(1), wall1: () => NATURE.wall(2, 3, 2.2), column0: () => NATURE.column(1), column1: () => NATURE.column(2),
  spikes0: () => ROOMS.spikes(1), spikes1: () => ROOMS.spikes(2),
  roof() { // the crack in the roof of a battle cave: a dark sheet with a ragged hole
    const m = mesh(), n = 18, at = (i, k) => { const a = -i / n * TAU, r = k ? 46 : 5.2 + hash(i % n, 4) * 2.6; return [-3.6 + Math.cos(a) * r * 1.25, 12, -11 + Math.sin(a) * r]; };
    for (let i = 0; i < n; i++) m.quad(at(i, 0), at(i, 1), at(i + 1, 1), at(i + 1, 0), { mat: MAT.SHADE });
    return m;
  },
};
function model(name) {
  if (models[name]) return models[name];
  const [kind, ...rest] = name.split(' '), more = rest.join(' '); // 'table [2,1]': a shape and what it is made with
  const data = new Float32Array((kind === 'house' ? NATURE.house(JSON.parse(more)) : kind === 'room' ? ROOMS.shell(more) : kind === 'hall' ? ROOMS.hall(more) : MAKE[kind] ? MAKE[kind]() : PROPS[kind](...more ? JSON.parse(more) : [])).data), vao = gl.createVertexArray();
  gl.bindVertexArray(vao); buffer(data);
  attribute(0, 3, VERT, 0); attribute(1, 3, VERT, 3); attribute(2, 3, VERT, 6); attribute(3, 4, VERT, 9);
  const copies = buffer(new Float32Array(8), gl.DYNAMIC_DRAW); attribute(4, 4, 8, 0, 1); attribute(5, 4, 8, 4, 1);
  let wide = 0, tall = 0; for (let i = 0; i < data.length; i += VERT) { wide = Math.max(wide, Math.hypot(data[i], data[i + 2])); tall = Math.max(tall, data[i + 1]); }
  gl.bindVertexArray(null);
  return models[name] = { vao, copies, count: data.length / VERT, wide, tall };
}

// ---- from tiles to a landscape ----
// spec: { w, h, left, right, top, bottom (borders around the map), char(x, y), place, extra(put, height) }
function buildLevel(spec) {
  const { w, h, left, right, top, bottom, char, look, rise = 0 } = spec, x0 = -left, z0 = -top, wide = w + left + right, deep = h + top + bottom, gw = wide * RES + 1, gh = deep * RES + 1;
  // bare earth, water, rock floor and tall grass, softened so edges run naturally between tiles
  const soft = 'pDC'.split(''), KIND = c => [soft.includes(c) ? 1 : 0, '~iR'.includes(c) ? 1 : 0, (look.inside ? !'~iR'.includes(c) : '#_c'.includes(c)) ? 1 : 0, c === 'w' ? 1 : 0];
  let g = new Float32Array(gw * gh * 4);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) g.set(KIND(char(Math.floor(x0 + (i + .01) / RES), Math.floor(z0 + (j + .01) / RES))), (j * gw + i) * 4);
  for (let round = 0; round < 2; round++) for (const [a, b] of [[4, 0], [0, gw * 4]]) {
    const s = new Float32Array(g.length), d = a || b, n = a ? 1 : 0;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const at = (j * gw + i) * 4, lo = n ? i > 0 : j > 0, hi = n ? i < gw - 1 : j < gh - 1; for (let k = 0; k < 4; k++) s[at + k] = (g[at + k] * 2 + g[at + k - (lo ? d : 0)] + g[at + k + (hi ? d : 0)]) / 4; }
    g = s;
  }
  const weight = (x, z, k) => { const u = Math.min(gw - 1.001, Math.max(0, (x - x0) * RES)), v = Math.min(gh - 1.001, Math.max(0, (z - z0) * RES)), i = u | 0, j = v | 0, a = u - i, b = v - j, at = (j * gw + i) * 4 + k; return (g[at] * (1 - a) + g[at + 4] * a) * (1 - b) + (g[at + gw * 4] * (1 - a) + g[at + gw * 4 + 4] * a) * b; };
  const outside = (x, z) => Math.max(0, -x - 1, x - w - 1, -z - 1);
  const raw = (x, z) => (noise3(x * .21, 3, z * .21) - .5) * .34 + (noise3(x * .8, 7, z * .8) - .5) * .07 - weight(x, z, 0) * .05 - smooth(.12, .8, weight(x, z, 1)) * .62 + smooth(0, 16, outside(x, z)) * rise * (.5 + noise3(x * .16, 5, z * .16));
  const heights = new Float32Array(gw * gh); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) heights[j * gw + i] = raw(x0 + i / RES, z0 + j / RES);
  const height = (x, z) => { const u = Math.min(gw - 1.001, Math.max(0, (x - x0) * RES)), v = Math.min(gh - 1.001, Math.max(0, (z - z0) * RES)), i = u | 0, j = v | 0, a = u - i, b = v - j, at = j * gw + i; return (heights[at] * (1 - a) + heights[at + 1] * a) * (1 - b) + (heights[at + gw] * (1 - a) + heights[at + gw + 1] * a) * b; };

  const level = { look, height, weight, w, h, area: [x0, z0, (gw) / RES, (gh) / RES], copies: {}, lamps: [], buffers: [] };
  level.ground = texture(gw, gh, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], Uint8Array.from(g, v => Math.round(v * 255)));
  { // ground mesh, two points a tile, kept in strips so far away strips can be skipped
    const S = 2, nx = wide * S, nz = deep * S, data = new Float32Array((nx + 1) * (nz + 1) * 6), index = new Uint32Array(nx * nz * 6);
    let k = 0;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i / S, z = z0 + j / S, e = .3, n = unit([height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)]); data.set([x, height(x, z), z, ...n], k); k += 6; }
    k = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; index.set([a, b, a + 1, a + 1, b, b + 1], k); k += 6; }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); level.buffers.push(buffer(data)); attribute(0, 3, 6, 0); attribute(1, 3, 6, 3);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); level.buffers.push(ib);
    gl.bindVertexArray(null); level.floor = { vao, count: index.length };
  }
  { // water: one flat square for every wet tile and its neighbours
    const p = [], y = -.2; for (let z = -top; z < h + bottom; z++) for (let x = -left; x < w + right; x++) if ([0, .5, 1].some(a => [0, .5, 1].some(b => weight(x + a, z + b, 1) > .02))) p.push(x, y, z, x, y, z + 1, x + 1, y, z, x + 1, y, z, x, y, z + 1, x + 1, y, z + 1);
    if (p.length) { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); level.buffers.push(buffer(new Float32Array(p))); attribute(0, 3, 3, 0); gl.bindVertexArray(null); level.water = { vao, count: p.length / 3 }; }
  }
  // copies of the shapes
  const put = (name, x, z, { size = 1, turn = 0, hue = .5, tall = 1, sink = 0, y, seed = hash(x * 64 | 0, z * 64 | 0, 9) } = {}) => (level.copies[name] ??= []).push(x, (y ?? height(x, z)) - sink, z, size, turn, hue, tall, seed);
  const same = (x, z, c) => char(x, z) === c;
  const plant = (x, z, r, big = 1) => { // a tree, with woods mostly of one kind in each patch
    const pine = noise3(x * .13, 2, z * .13) + r(3) * .5 > .78, name = (pine ? 'pine' : 'oak') + (r(4) * 3 | 0);
    put(name, x, z, { size: (.86 + r(5) * .4) * big, turn: r(6) * TAU, hue: r(7), tall: .92 + r(8) * .2, sink: .05 });
  };
  const tile = { // what stands on each kind of tile
    T(x, z, r) { plant(x + .5 + (r(1) - .5) * .5, z + .5 + (r(2) - .5) * .5, r); if (r(10) < .4) put('fern' + (r(11) * 2 | 0), x + r(12), z + r(13), { size: .9 + r(14) * .5, turn: r(15) * TAU, hue: r(16) }); if (r(17) < .16) put('bush0', x + r(18), z + r(19), { size: .9 + r(20) * .5, turn: r(21) * TAU, hue: r(22) }); },
    '#'(x, z, r) { const inner = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]].every(([a, b]) => '#C'.includes(char(x + a, z + b))); const d = [1, 2, 3, 4, 5, 6].find(d => char(x, z - d) !== '#' || d < 4 && (char(x - 1, z - d) !== '#' || char(x + 1, z - d) !== '#')), plain = inner || look.inside && [-1, 0, 1].every(a => char(x + a, z + 1) === '#'), tall = !look.inside ? inner ? 1.35 : 1 : d ? [.26, .32, .44, .62, .82, 1.05][d - 1] : 1.35; /* in a cave, rock in front of a floor stays low so it never hides the path */ put(plain ? 'crag' : 'cliff' + (r(1) * 3 | 0), x + .5, z + .5, { size: inner ? 1.2 : 1.05, tall: tall * (.85 + r(2) * .4), turn: r(3) * TAU }); if (!inner && !look.inside && r(4) < .3) put('bush0', x + r(5), z + 1, { size: .8, turn: r(6) * TAU, hue: r(7) }); },
    C(x, z) { put('cave', x + .5, z + .62); },
    b: (x, z, r) => put('bush' + (r(1) * 2 | 0), x + .5, z + .5, { size: 1 + r(2) * .3, turn: r(3) * TAU, hue: r(4) }),
    g(x, z, r) { for (let i = 0; i < 3; i++) put('fern' + (r(i) * 2 | 0), x + .2 + r(i + 4) * .6, z + .2 + r(i + 8) * .6, { size: .65 + r(i + 12) * .5, turn: r(i + 16) * TAU, hue: r(i + 20) }); if (r(30) < .6) put('flower0', x + r(31), z + r(32), { size: 1.2, turn: r(33) * TAU, hue: r(34) }); },
    ','(x, z, r) { const hue = r(40); for (let i = 0; i < 7; i++) put('flower' + (i & 1), x + r(i), z + r(i + 8), { size: 1 + r(i + 16) * .5, turn: r(i + 24) * TAU, hue: r(50 + i) < .7 ? hue : r(60 + i) }); },
    m(x, z, r) { put('mushrooms', x + .5, z + .5, { turn: r(1) * TAU }); if (look.inside) level.lamps.push([x + .5, .5, z + .6, 2.4, [.3, .95, .5], true]); },
    e(x, z) { level.lamps.push([x + .5, 1.3, z + .6, 5, [1.5, 1.6, 1.75], true]); },
    o: (x, z, r) => put('rock' + (r(1) * 3 | 0), x + .5, z + .5, { size: 1.05 + r(2) * .2, turn: r(3) * TAU }),
    y(x, z, r) { put('rune', x + .5, z + .5, { turn: (r(1) - .5) * .5, size: .95 + r(2) * .15 }); if (look.inside) level.lamps.push([x + .5, .8, z + .9, 2.6, [.2, .8, .85], true]); },
    c(x, z, r) { put('crystal', x + .5, z + .5, { turn: r(1) * TAU }); level.lamps.push([x + .5, .8, z + .5, 3.4, [.25, .75, 1.05], true]); },
    L(x, z) { put('lamp', x + .5, z + .5); level.lamps.push([x + .5, 1.8, z + .62, 6, [2.6, 1.55, .62], false]); },
    S: (x, z) => put('sign', x + .5, z + .5), n: (x, z) => put('bench', x + .5, z + .5), F: (x, z) => put('fence', x + .5, z + .5),
    k: (x, z, r) => put(r(1) < .5 ? 'barrels' : r(1) < .75 ? 'crate' : 'barrel', x + .5, z + .5, { turn: (r(2) - .5) * .7 }),
    l: (x, z, r) => put(same(x - 1, z, 'l') || same(x + 1, z, 'l') || r(1) < .5 ? 'log' : 'stump', x + .5, z + .5, { turn: (r(2) - .5) * .3 }),
    R: (x, z, r) => put('reeds' + (r(1) * 2 | 0), x + .5, z + .5, { turn: r(2) * TAU, y: -.2, hue: r(3) }), i: (x, z, r) => put('lily' + (r(1) * 2 | 0), x + .5, z + .5, { turn: r(2) * TAU, y: -.19 }),
  };
  for (let z = -top; z < h + bottom; z++) for (let x = -left; x < w + right; x++) {
    const c = char(x, z), r = n => hash(x, z, n + 100), inMap = x >= 0 && z >= 0 && x < w && z < h;
    if (tile[c] && (inMap || c !== 'T' || r(90) < .62)) tile[c](x, z, r);
    if ('.,wg'.includes(c)) {
      const wild = noise3(x * .3, 11, z * .3);
      if (r(70) < .22) put('weeds' + (r(71) * 2 | 0), x + r(72), z + r(73), { size: .6 + r(74) * .5, turn: r(75) * TAU, hue: r(76) });
      if (wild > .6 && r(77) < .5) put('flower' + (r(78) * 2 | 0), x + r(79), z + r(80), { size: .9 + r(81) * .5, turn: r(82) * TAU, hue: noise3(x * .2, 13, z * .2) });
      if (r(83) < .07) put('pebbles' + (r(84) * 2 | 0), x + .5, z + .5, { turn: r(85) * TAU });
      if (c === '.' && r(86) < .035) put('rock' + (r(87) * 3 | 0), x + .5, z + .12, { size: .26 + r(88) * .2, turn: r(89) * TAU });
    } else if ('p_'.includes(c) && r(70) < .3) put('pebbles' + (r(71) * 2 | 0), x + r(72), z + r(73), { size: .6, turn: r(74) * TAU });
  }
  spec.extra?.(put, level);
  for (const k in level.copies) { level.copies[k] = new Float32Array(level.copies[k]); model(k); }
  textures.labels = null; // a new house may have added its name

  // grass: blades in chunks of 4x4 tiles, in random order, so a distant chunk can draw just the first part of its blades
  const blades = [], chunks = [], per = Math.round(CHUNK * CHUNK * 175 * look.density * (spec.lush ?? 1));
  let seed = 12345; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let cz = -top; cz < h + bottom; cz += CHUNK) for (let cx = -left; cx < w + right; cx += CHUNK) {
    const from = blades.length / 8, far = Math.max(outside(cx + 2, cz + 2) - 1, 0), n = per * (far > 10 ? .2 : far > 3 ? .45 : 1);
    for (let i = 0; i < n; i++) {
      const x = cx + rnd() * CHUNK, z = cz + rnd() * CHUNK, patch = noise3(x * .55, 17, z * .55), c = char(Math.floor(x), Math.floor(z)), wild = weight(x, z, 3);
      if (weight(x, z, 0) + (noise3(x * 2.1, 19, z * 2.1) - .5) * .55 > .4 || weight(x, z, 1) > .24 || weight(x, z, 2) > .4 || 'BD'.includes(c)) continue;
      const tall = wild > .45 + (patch - .5) * .3, shade = c === 'T' ? .8 : 1;
      if (!tall && rnd() > (.34 + patch * 1.15) * shade) continue;
      blades.push(x, height(x, z) - .02, z, tall ? .56 + rnd() * .36 : (.1 + rnd() * .13 + Math.max(0, patch - .42) * .5) * (spec.grow ?? 1), rnd() * TAU, .15 + rnd() * .6, rnd(), (tall ? .028 : .019) + rnd() * .011);
    }
    const count = blades.length / 8 - from;
    if (count) chunks.push({ x: cx + CHUNK / 2, z: cz + CHUNK / 2, from, count });
  }
  level.grass = { vao: gl.createVertexArray(), chunks, total: blades.length / 8 };
  gl.bindVertexArray(level.grass.vao); level.grass.buffer = buffer(new Float32Array(blades)); level.buffers.push(level.grass.buffer); gl.bindVertexArray(null);
  return level;
}
function drop(level) { for (const b of level.buffers) gl.deleteBuffer(b); gl.deleteTexture(level.ground); for (const k of ['floor', 'water', 'grass']) if (level[k]) gl.deleteVertexArray(level[k].vao); }

const levels = new Map(); // the last few places, newest last
function levelFor(key, make) {
  let l = levels.get(key);
  if (l) levels.delete(key); else l = make();
  levels.set(key, l);
  if (levels.size > 3) { const [old, gone] = levels.entries().next().value; levels.delete(old); drop(gone); }
  return l;
}
function mapLevel(id) {
  const m = MAPS[id], w = m.rows[0].length, h = m.rows.length;
  const look = placeOf(id), under = !!look.inside;
  // beyond the edge the border goes on: woods stay woods, a road runs on for a while
  const char = (x, z) => { const a = Math.min(w - 1, Math.max(0, x)), b = Math.min(h - 1, Math.max(0, z)), c = m.rows[b][a]; return a === x && b === z ? c : c === 'p' && Math.abs(a - x) + Math.abs(b - z) < 9 ? 'p' : c === '#' || under ? '#' : 'T'; };
  if (look === ROOM) return roomLevel(id);
  return buildLevel({ w, h, left: under ? 8 : 18, right: under ? 8 : 18, top: under ? 12 : 24, bottom: under ? 4 : 8, char, look, rise: under ? 0 : 3.2, extra(put, level) {
    for (const b of m.buildings ?? []) put('house ' + JSON.stringify({ roof: b.roof, label: b.label }), b.x + 2.5, b.y + 2, { y: .02 });
    for (const f of m.features ?? []) { const s = f.type === 'fountain' ? 1.5 : 1; put(f.type, f.x + s, f.y + s, { y: .02 }); }
    for (const b of m.buildings ?? []) level.lamps.push([b.x + 2.5, 1.2, b.y + 3.7, 3.6, [1.8, 1, .4], false]);
  } });
}
// A room: the shell and its furniture, no landscape. Neighbouring table, rug and counter tiles become one piece.
function indoor(look, fill) {
  const level = { look, height: () => 0, copies: {}, lamps: [], buffers: [], area: [0, 0, 1, 1] };
  fill((name, x, z, { size = 1, turn = 0, hue = .5, tall = 1, y = 0 } = {}) => (level.copies[name] ??= []).push(x, y, z, size, turn, hue, tall, hash(x * 64 | 0, z * 64 | 0, 9)), level);
  for (const k in level.copies) { level.copies[k] = new Float32Array(level.copies[k]); model(k); }
  textures.labels = null;
  return level;
}
function roomLevel(id) {
  const { rows } = MAPS[id], w = rows[0].length, h = rows.length, style = ROOMS.styleOf(id), warm = style !== 'cool', done = new Set();
  return Object.assign(indoor(ROOM, (put, level) => {
    put('room ' + id, 0, 0);
    const lamp = (...l) => level.lamps.push(l), span = (x, z, c) => { // the whole rectangle of one letter that starts here
      let a = 1, b = 1; while (rows[z][x + a] === c) a++;
      while (c !== 'v' && rows[z + b] && [...Array(a).keys()].every(i => rows[z + b][x + i] === c)) b++;
      for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) done.add((x + i) + ',' + (z + j));
      return [a, b];
    };
    for (let z = 2; z < h; z++) for (let x = 0; x < w; x++) {
      const c = rows[z][x], n = hash(x, z, 5), X = x + .5, Z = z + .5;
      if (done.has(x + ',' + z)) continue;
      if (c === 's') put('shelf ' + JSON.stringify([n * 5 | 0, warm, id === 'shop']), X, Z);
      else if (c === 'h') { put('pot', X, Z); put(n < .4 ? 'fern0' : n < .7 ? 'fern1' : 'bush0', X, Z, { y: .3, size: n < .7 ? 1.05 : .62, turn: n * 20, hue: n }); }
      else if (c === 'd') put('bed ' + JSON.stringify([['#c25a58', '#4d7cba', '#5c9a56'][(x + z) % 3]]), X, Z);
      else if (c === 'x') { put('fireplace', X, Z); lamp(X, .55, Z + .55, 5.2, [2.3, .95, .28], 'fire'); }
      else if (c === 'q') { put('pool', X, Z); lamp(X, .75, Z + .2, 2.8, [.3, 1.05, 1.25], true); }
      else if (c === 'o') put('rock' + (n * 3 | 0), X, Z, { size: 1.05 + n * .2, turn: n * 30 });
      else if (c === 'r') { put('mat', X, Z); lamp(X, 1.4, Z + 1.2, 3.6, [.75, .72, .66], true); }
      else if ('tuv'.includes(c)) { const [a, b] = span(x, z, c); put(c === 'u' ? `rug [${a},${b}]` : c === 'v' ? `counter [${a}]` : 'table ' + JSON.stringify([a, b, warm, n * 4 | 0]), x + a / 2, c === 'v' ? Z : z + b / 2); }
    }
    if (style === 'stone') { // a gym: banners between the pillars, lanterns on them
      const color = id === 'gym' ? '#8c6d34' : '#a5382a';
      for (const k of [1, 3, 5]) put(`banner ["${color}"]`, w * k / 6, 2.04, { y: 2.3, size: .78 });
      for (const k of [1, 2]) { put('sconce', w * k / 3, 2.24, { y: 1.75, size: 1.3 }); lamp(w * k / 3, 1.8, 2.8, 5.6, [1.6, .95, .42], 'fire'); }
      for (const x of [.1, w - .1]) lamp(x, 1.8, h * .7, 5, [.9, .55, .28], true);
    } else for (let x = 4.5; x < w; x += 4) { put('sconce', x, 2.02, { y: 2.2 }); lamp(x, 2.05, 2.6, 5.4, warm ? [1.5, .92, .42] : [1.1, 1.15, 1.2], true); }
  }), { room: { w, h } });
}
// Battles under a roof: a stone hall for gyms, a cavern with a crack of light for caves
const hallLevel = id => indoor(ROOM, (put, level) => {
  const style = ROOMS.styleOf(id), fire = id === 'forgegym', R = (n, s) => hash(n, s, 78);
  put('hall ' + style, 0, 0);
  for (const x of [-7.2, -2.4, 2.4, 7.2]) put(`banner ["${fire ? '#a5382a' : style === 'stone' ? '#8c6d34' : '#4d7cba'}"]`, x, -20.75, { y: 7.7, size: 2 });
  for (const [x, z] of [[-9.6, -9.5], [9.9, -9.5], [-8.6, -15.5], [9.4, -15.5], [-1.2, -17.5]]) { put('torch', x, z, { size: 1.5 }); level.lamps.push([x, 2.5, z + .3, 9, fire ? [3.4, 1.3, .35] : [2.7, 1.45, .55], 'fire']); }
  if (style === 'stone') for (const [x, z, s] of [[-6.4, -2.2, 1.5], [-7.6, -4.4, 2.1], [8.4, -3, 1.7], [9.6, -5.2, 2.2], [-4.6, -14, 1.8], [-6.4, -13, 1.2], [1.2, -14.6, 1.4], [4.3, -.6, .5], [-3.6, 4.9, .9], [3.6, 5, .8]]) put('rock' + (R(x * 10 | 0, 1) * 3 | 0), x, z, { size: s, turn: z * 3 });
});
const cavernLevel = theme => buildLevel({ w: 0, h: 0, left: 22, right: 22, top: 32, bottom: 10, look: placeOf(theme), rise: 0,
  char: (x, z) => Math.abs(x) > 10 + hash(z, 5) * 3 || z < -18 - hash(x, 6) * 3 ? '#' : (x + 7) ** 2 / 9 + (z + 10) ** 2 / 7 < 1 && theme !== 'hollow' ? '~' : '_',
  extra(put, level) {
    const R = (n, s) => hash(n, s, 79), hot = theme === 'hollow', glow = hot ? [1.9, .6, .2] : [.3, .95, 1.35];
    put('roof', 0, 0, { y: 0 });
    for (let i = 0; i < 15; i++) put('cliff' + (i % 3), -17 + i * 2.5, -23 - R(i, 1) * 3, { size: 2.3 + R(i, 2), tall: 1.7 + R(i, 3) * .9, turn: R(i, 4) * TAU });
    for (const k of [-1, 1]) for (let i = 0; i < 6; i++) put('cliff' + (i % 3), k * (13 + R(i, 5) * 2), -20 + i * 4.4, { size: 2 + R(i, 6), tall: 1.6 + R(i, 7), turn: R(i, 8) * TAU });
    for (let i = 0; i < 22; i++) put('spikes' + (i & 1), (R(i, 9) - .5) * 26, -9 - R(i, 10) * 13, { y: 7.6 + R(i, 11) * 2.6, size: 1 + R(i, 12) * 1.5, turn: R(i, 13) * TAU });
    for (const [x, z, s] of [[-5.2, -5.5, 1.5], [-9, -4, 2.2], [.4, -15.5, 1.9], [9.2, -7, 2], [8.2, -15.5, 2.4], [-3.4, 5.1, .7]]) { if (hot) put('rune', x, z, { size: s, turn: .2 }); else put('crystal', x, z, { size: s, turn: x * 3 }); level.lamps.push([x, s * .8, z + .4, 3.4 * s, glow, true]); }
    for (const [x, z, s] of [[-4.1, 4.9, 1.2], [4.1, 5, .8], [2.3, 5.2, .9], [6.6, -1.2, 1.8], [8, -.5, 1.2], [-6.6, -1.5, 1.3], [-1.4, -8, 1.1], [3.2, -16, 1.8], [11, -11, 2.4]]) put('rock' + (R(x * 10 | 0, 14) * 3 | 0), x, z, { size: s, turn: z * 3, sink: .05 });
    if (!hot) for (let i = 0; i < 9; i++) { const x = -8 + R(i, 15) * 9, z = -6 - R(i, 16) * 11; put('mushrooms', x, z, { size: 1.2 + R(i, 17), turn: i }); }
    for (let i = 0; i < 34; i++) put('pebbles' + (i & 1), (R(i, 18) - .5) * 17, 4 - R(i, 19) * 17, { size: .7 + R(i, 20) * .9, turn: i });
  } });
// The clearing where battles happen: short flowered turf, a trodden patch, boulders, old ruins, woods and mountains.
const ARENA = { eye: [0, 2.35, 9], fov: 38 * Math.PI / 180, pitch: 8.4 * Math.PI / 180 };
function arenaLevel(theme) {
  if (placeOf(theme).inside) return placeOf(theme) === ROOM ? hallLevel(theme) : cavernLevel(theme);
  const look = placeOf(theme), char = (x, z) => {
    const dx = x - 1.6, dz = z + 1.5, path = Math.abs(x - 1 - Math.sin(z * .22) * 2.2) < 1.2 && z > -9;
    if (dx * dx / 22 + dz * dz / 14 < 1 || (x - 6) ** 2 / 19 + (z + 12) ** 2 / 12 < 1 || // one patch before us, one under the foe
      path && z > -4) return 'p';
    if (Math.abs(x) > 13 + hash(z, 5) * 5 - (z < -18 ? 3 : 0) && z > -34 || z < -24 - hash(x, 6) * 7) return 'T';
    if (hash(x, z, 3) < .09 && z < 3) return ',';
    return '.';
  };
  return buildLevel({ w: 0, h: 0, left: 28, right: 28, top: 44, bottom: 10, char, look, lush: 1.25, grow: 1.3, rise: 0, extra(put) {
    put('arch', 2.2, -20.5, { size: 1.42, turn: .14 }); put('wall0', 10.6, -7.2, { size: 1.12, turn: -.42 }); put('wall1', 13.6, -11.5, { size: 1.5, turn: -.2 }); put('column0', -3.2, -13.5, { size: 1.2 }); put('column1', 12.2, -17, { size: 1.4 });
    const R = (n, s) => hash(n, s, 77);
    for (const [x, z, s] of [[-4.1, 4.9, 1.25], [-2.5, 5.35, .75], [2.3, 5.2, .95], [4.1, 5, .8], [6.6, -1.2, 1.9], [8, -.5, 1.3], [5.1, -.7, .8], [4.3, -.1, .55], [-6.6, -1.5, 1.1], [-5.5, -2.6, .7], [-1.4, -8, 1.3], [.2, -8.6, .9], [3.9, -9, 1.1], [-8.6, -6.5, 1.5], [9.2, 2, 1.1], [2.6, -5.1, .4], [-1.8, -3.7, .45]]) put('rock' + (R(x * 10 | 0, 1) * 3 | 0), x, z, { size: s, turn: R(z * 10 | 0, 2) * TAU, sink: .05 * s });
    for (let i = 0; i < 46; i++) { const x = (R(i, 3) - .5) * 24, z = 5.6 - R(i, 4) * 16; if (char(Math.floor(x), Math.floor(z)) !== 'p') put(['weeds0', 'weeds1', 'fern0', 'fern1', 'flower0', 'flower1', 'bush0'][R(i, 5) * 6.4 | 0], x, z, { size: .8 + R(i, 6) * .7, turn: R(i, 7) * TAU, hue: R(i, 8) }); }
    for (let i = 0; i < 26; i++) put('pebbles' + (i & 1), 1.6 + (R(i, 11) - .5) * 9, -1.5 + (R(i, 12) - .5) * 7, { size: .6 + R(i, 13) * .7, turn: R(i, 14) * TAU });
    for (const [n, x, z, s] of [['oak1', -9.2, -3.4, 1.75], ['oak0', -11.5, -8, 1.9], ['pine1', -8.2, -14, 1.7], ['pine0', -5.2, -19, 1.6], ['pine2', -1.8, -21, 1.7], ['pine1', 8.3, -18.5, 1.8], ['pine0', 10.8, -15, 2], ['pine1', 14, -13, 2.1], ['oak0', 15.6, -5, 1.8], ['pine2', 6.3, -22, 1.7], ['bush0', -6.9, -5, 1.8], ['bush1', 7.8, -5.4, 1.6], ['bush0', -3.9, -11, 1.5]]) put(n, x, z, { size: s, turn: x * 3, hue: R(x * 7 | 0, 9), sink: .08 });
  } });
}

// ---- one frame ----
const CALM = { sun: 1, grey: 0, pale: 1, cloud: .5, rain: 0, snow: 0, wind: 1, fog: 1 }; // fair weather; game.js sends its own numbers
const gameBox = canvas => { const r = canvas.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, W: innerWidth, H: innerHeight }; };
let cam = null; // the camera of the last frame, for clicks and speech bubbles
function camera(canvas, info) { // info.zoom: how far away the camera stands, 1 is normal
  const zoom = info.zoom ?? 1;
  const b = gameBox(canvas), battle = info.kind === 'battle', fov = battle ? ARENA.fov : 33 * Math.PI / 180, pitch = battle ? ARENA.pitch : (33.5 + (zoom < 1 ? (zoom - 1) * 14 : (zoom - 1) * 7)) * Math.PI / 180; // close up it looks more along the ground
  let eye;
  if (battle) { const sway = info.calm ? 0 : info.time; eye = [ARENA.eye[0] + Math.sin(sway * .21) * .035 + (info.shake ?? 0) * .02 * Math.sin(sway * 90), ARENA.eye[1] + Math.sin(sway * .33) * .02, ARENA.eye[2]]; }
  else { const far = 14.6 * zoom, [x, z] = info.target; eye = [x, Math.sin(pitch) * far + .5, z + Math.cos(pitch) * far]; }
  const fwd = [0, -Math.sin(pitch), -Math.cos(pitch)], view = lookAt(eye, fwd), lens = mul(perspective(fov, W / H, .5, 160), view);
  // the game's rectangle keeps the framing; whatever else the window has shows more of the world around it
  const sx = b.w / b.W, sy = b.h / b.H, ox = (b.x + b.w / 2) / b.W * 2 - 1, oy = 1 - (b.y + b.h / 2) / b.H * 2;
  const vp = mul(new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, ox, oy, 0, 1]), lens);
  return cam = { eye, fwd, lens, vp, inv: invert(vp), lensBack: invert(lens), box: b, fov, pitch, zoom };
}
// Game coordinates (240x160) to a ray, and back
function ray(x, y) { const p = apply(cam.lensBack, [x / W * 2 - 1, 1 - y / H * 2, 1]); return unit(p.slice(0, 3).map((v, i) => v - cam.eye[i])); }
const screen = p => { const q = apply(cam.lens, p); return { x: (q[0] + 1) / 2 * W, y: (1 - q[1]) / 2 * H, far: q[3] }; };
const onPlane = (x, y, axis, value) => { const d = ray(x, y), t = (value - cam.eye[axis]) / d[axis]; return cam.eye.map((v, i) => v + d[i] * t); };
const visible = (vp, x, y, z, r) => { // a ball against the window, with some slack
  const p = [0, 1, 3].map(k => vp[k] * x + vp[4 + k] * y + vp[8 + k] * z + vp[12 + k]), w = p[2];
  if (w < -r) return false;
  const m = r * 2.6 + Math.max(w, 0); return Math.abs(p[0]) < m + r * 1.4 && Math.abs(p[1]) < m + r * 1.8;
};
function picture(source, live) { // a game canvas as a texture
  let t = pictures.get(source);
  if (t && !live) return t;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  if (!t) pictures.set(source, t = texture(0, 0, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], source));
  else { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source); }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  return t;
}
function pass(name, target, values) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.frame : null); gl.viewport(0, 0, target ? target.w : out.width, target ? target.h : out.height);
  use(name, values); gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// Grass remembers who walked through it: a field of springs around the player, pushed away and along by every passer-by and swinging back by itself.
const FIELD = 64, CELL = .25, field = { v: new Float32Array(FIELD * FIELD * 4), speed: new Float32Array(FIELD * FIELD * 2), last: new WeakMap(), t: 0, level: null, tex: null };
function trample(level, info, mid) {
  const { v, speed } = field, dt = Math.min(.05, Math.max(0, info.time - field.t)); field.t = info.time;
  if (field.level !== level) { field.level = level; v.fill(0); speed.fill(0); }
  if (dt > 0) {
    for (let i = 0; i < FIELD * FIELD; i++) { // a damped spring: back upright in about a second, with a small swing
      const a = i * 4, b = i * 2; if (!v[a + 2] && !v[a] && !v[a + 1] && !speed[b]) continue;
      for (const k of [0, 1]) { speed[b + k] += (-18 * v[a + k] - 4.6 * speed[b + k]) * dt; v[a + k] += speed[b + k] * dt; }
      v[a + 2] *= Math.exp(-1.5 * dt); if (v[a + 2] < .004) v[a + 2] = 0;
      if (Math.abs(v[a]) + Math.abs(v[a + 1]) + Math.abs(speed[b]) + Math.abs(speed[b + 1]) < .004) { v[a] = v[a + 1] = speed[b] = speed[b + 1] = 0; }
    }
    for (const p of info.sprites) {
      if (p.shadow === 0 || Math.abs(p.x - mid[0]) > 7.5 || Math.abs(p.z - mid[1]) > 7.5) continue;
      const key = p.who ?? p.canvas, was = field.last.get(key) ?? [p.x, p.z], mx = p.x - was[0], mz = p.z - was[1], go = Math.min(1, Math.hypot(mx, mz) / dt / 3), l = Math.hypot(mx, mz) || 1; field.last.set(key, [p.x, p.z]);
      const r = Math.min(1.5, p.w * (p.foot ?? .42) * 1.25 + .12), up = Math.max(0, 1 - (p.lift ?? 0) * 2), n = Math.ceil(r / CELL) + 1, ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL);
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        const dx = (ci + i + .5) * CELL - p.x, dz = (cj + j + .5) * CELL - p.z, d = Math.hypot(dx, dz), k = Math.max(0, 1 - d / r) * up; if (k <= 0) continue;
        const at = (cj + j & FIELD - 1) * FIELD + (ci + i & FIELD - 1), a = at * 4, b = at * 2, s = Math.min(1, k * 1.8), tx = (dx / (d + .05) * (1 - .45 * go) + mx / l * go * .95) * s, tz = (dz / (d + .05) * (1 - .45 * go) + mz / l * go * .95) * s;
        if (Math.hypot(tx, tz) < Math.hypot(v[a], v[a + 1]) * .6) continue;
        const e = 1 - Math.exp(-16 * dt); v[a] += (tx - v[a]) * e; v[a + 1] += (tz - v[a + 1]) * e; speed[b] = speed[b + 1] = 0; v[a + 2] = Math.max(v[a + 2], k);
      }
    }
  }
  if (!field.tex) field.tex = texture(FIELD, FIELD, [gl.RGBA16F, gl.RGBA, gl.FLOAT], v, { wrap: gl.REPEAT });
  else { gl.bindTexture(gl.TEXTURE_2D, field.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FIELD, FIELD, gl.RGBA, gl.FLOAT, v); }
}

const air = { gust: 0, t: 0, wet: 0, snow: 0 }; // what the weather has done so far
// info: { kind: 'world' | 'battle', theme, target [x, z], hour, night, dusk, time, sprites, hole, fade, fadeColor, flash, dim, shake, air (the weather in numbers), bolt (lightning, 0 to 1), zoom, quality 1 or 2 }
// sprite: { canvas, corners | x, z, w, h, lift, ground, white, fire, mirror, shadow, live }
function render(canvas, info) {
  if (!gl) start(canvas);
  const level = info.kind === 'battle' ? levelFor('arena ' + (placeOf(info.theme) === MEADOW ? '' : info.theme), () => arenaLevel(info.theme)) : levelFor(info.theme, () => mapLevel(info.theme));
  const inside = level.look.inside;
  if (level.room) { const { w, h } = level.room, [x, z] = info.target, into = (v, a, b) => a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)); const k = info.zoom ?? 1; info = { ...info, target: [into(x, 5 * k, w - 5 * k), into(z, 2 + 2.2 * k, h - 3.8 * k)] }; } // a small room is shown whole
  if (inside) info = { ...info, air: null, bolt: 0, night: inside === 'cave' ? 1 : info.night };
  const sky = { ...CALM, ...info.air }, zoom = info.kind === 'battle' ? 1 : info.zoom ?? 1, wide = Math.max(1, zoom), dt = Math.min(.1, Math.max(0, info.time - air.t));
  air.t = info.time; air.gust += info.calm ? 0 : dt * (.55 + .45 * sky.wind);
  const settle = (now, to, up, down) => now + (to - now) * (1 - Math.exp(-dt * (to > now ? up : down)));
  if (!inside) { air.wet = settle(air.wet, Math.min(1, sky.rain * 1.4), .35, .12); air.snow = settle(air.snow, sky.snow, .16, .2); }
  const wet = inside === 'cave' ? [level.look.hot ? 0 : .55, 0] : inside ? [0, 0] : [air.wet, air.snow];
  out.style.display = 'block';
  pace();
  const ratio = Math.min(devicePixelRatio, 2), full = Math.min(1, (info.quality > 1 ? 2560 : 1600) / (innerWidth * ratio)), px = Math.max(320, Math.round(innerWidth * ratio * full * scale)), py = Math.max(200, Math.round(innerHeight * ratio * full * scale));
  if (out.width !== px || out.height !== py) { out.width = px; out.height = py; }
  resize(px, py);
  const c = camera(canvas, info), open = daylight(info.hour, info.night, info.dusk, info.kind === 'battle'), look = level.look, light = inside ? shelter(open, look, info.kind === 'battle') : open, battle = info.kind === 'battle';
  if (!inside) { // clouds take the sun and grey the sky; lightning lights it up for a moment
    const { grey } = sky, dull = [.5, .57, .66].map(v => v * sky.pale * (1 - info.night * .88)), flash = info.bolt ?? 0;
    light.sunC = light.sunC.map(v => v * sky.sun);
    for (const n of ['skyC', 'fogC', 'zenith', 'horizon', 'cloudC', 'fogSun']) light[n] = mixA(light[n], dull, grey * .85).map((v, i) => v * (n === 'fogSun' && sky.sun > 1 ? 1.3 : 1) + [.75, .85, 1.1][i] * flash * (n === 'skyC' ? 1.1 : .5));
    light.spriteSun = light.spriteSun.map((v, i) => v * Math.min(1.1, .3 + sky.sun * .7) + [.5, .55, .7][i] * flash); light.spriteSky = light.spriteSky.map(v => v * (1 - grey * .16));
    light.sunC = light.sunC.map((v, i) => v + [1.6, 1.9, 2.6][i] * flash);
  }

  // the sun's own camera, moved in whole shadow pixels so shadows do not crawl
  const reach = battle ? 17 : 19 * Math.max(.72, zoom), mid = battle ? [1, 0, -4] : [info.target[0], 0, info.target[1] - 3.5], s = light.sun, side = unit([s[2], 0, -s[0]]), up = [s[1] * side[2] - s[2] * side[1], s[2] * side[0] - s[0] * side[2], s[0] * side[1] - s[1] * side[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], step = reach * 2 / shadowSize, sxm = Math.round(dot(mid, side) / step) * step, sym = Math.round(dot(mid, up) / step) * step, szm = dot(mid, s), D = 34;
  const sunVP = new Float32Array([side[0] / reach, up[0] / reach, -s[0] / D, 0, side[1] / reach, up[1] / reach, -s[1] / D, 0, side[2] / reach, up[2] / reach, -s[2] / D, 0, -sxm / reach, -sym / reach, szm / D, 1]);

  const lamps = level.lamps.map(l => ({ l, d: Math.hypot(l[0] - c.eye[0], l[2] - c.eye[2] + (battle ? 12 : 12 * zoom)) })).filter(o => o.d < 22 * wide && (o.l[5] || info.night > .02)).sort((a, b) => a.d - b.d).slice(0, 10);
  const lights = new Float32Array(48), lightC = new Float32Array(36); let lightN = 0;
  const addLight = (x, y, z, r, color, k = 1) => { if (lightN < 12) { lights.set([x, y, z, r], lightN * 4); lightC.set(color.map(v => v * k), lightN++ * 3); } }, flicker = l => l[5] === 'fire' && !info.calm ? .9 + .1 * Math.sin(info.time * 8 + l[0] * 5) * Math.sin(info.time * 13 + l[2]) : 1;
  if (inside === 'cave' && info.hole) addLight(info.hole[0], 1.9, info.hole[1] + 1.5, 8, look.hot ? [1.7, 1.1, .7] : [1.75, 1.35, .9]); // the lantern you carry
  for (const p of info.sprites) if (p.fire) addLight(p.x + (p.glowX ?? 0), p.ground + p.h * .35, p.z + .4, p.h * 1.15, [1.5, .55, .14], (.5 + .08 * Math.sin(info.time * 9 + p.x) + .5 * info.night) * p.fire);
  for (const { l } of lamps) addLight(l[0], l[1], l[2], l[3], l[4], l[5] ? (inside ? 1 + info.night * .35 : .7 + info.night) * flicker(l) : info.night * (.94 + .06 * Math.sin(info.time * 7 + l[0] * 5)));
  const blobs = new Float32Array(64), people = info.sprites.filter(p => p.shadow !== 0).slice(0, 16);
  people.forEach((p, i) => blobs.set([p.x, p.z + .04, p.w * (p.foot ?? .42), .62 * Math.max(0, 1 - (p.lift ?? 0) * .7)], i * 4));
  let hole = [0, 0, 1, -1];
  if (info.hole && inside !== 'cave') { const q = apply(c.vp, [info.hole[0], .75, info.hole[1]]), r = apply(c.vp, [info.hole[0] + 2.1, .75, info.hole[1]]); hole = [(q[0] + 1) / 2 * px, (q[1] + 1) / 2 * py, Math.abs(r[0] - q[0]) / 2 * px, q[3]]; }
  const V = {
    uVP: c.vp, uSunVP: sunVP, uEye: c.eye, uFwd: c.fwd, uSun: light.sun, uSunC: light.sunC, uSkyC: light.skyC, uGroundC: light.groundC, uFogC: light.fogC, uFogSun: light.fogSun, uTint: look.tint,
    uFog: [look.fog[0] * sky.fog * (battle ? .95 : 1 / wide), look.fog[1], (battle ? 9 : 13 * zoom) / (1 + Math.max(0, sky.fog - 2) * .14), inside ? 0 : .8 * (1 - sky.grey)], uWind: inside ? .1 : sky.wind, uGust: air.gust, uWet: wet, uTrail: null, uTrailAt: [0, 0, 1 / (FIELD * CELL), 7.8], uTime: info.calm ? 0 : info.time, uNight: info.night, uDim: 1 - (info.dim ?? 0), uExposure: .74, uShadow: shadow.tex, uNoise: textures.noise,
    uLights: lights, uLightC: lightC, uLightN: lightN, uBlobs: blobs, uBlobN: people.length, uHole: hole, uHoleIn: inside === 'room' && info.hole ? [.9, info.hole[1] + .1] : [0, 0], uLeaves: textures.leaves, uLabels: textures.labels ??= texture(0, 0, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], NATURE.labelMap(), { mips: true }), uMoss: look.moss,
    uGround: level.ground, uArea: level.area, uGrassA: lin(look.grassA), uGrassB: lin(look.grassB), uGrassDry: lin(look.dry), uDirtC: lin(look.dirt), uRockC: lin(look.rock), uWaterC: lin(look.water),
    uSpriteSun: light.spriteSun, uSpriteSky: light.spriteSky, uRim: [Math.sign(s[0]) * 1.2, -1.2], uBack: c.inv, uZenith: light.zenith, uHorizon: light.horizon, uCloudC: light.cloudC, uLand: [.85, .035, sky.cloud, info.night * (1 - sky.grey)], uCasting: false,
  };

  const at = battle ? [.5, -1] : [info.target[0], info.target[1]]; if (level.grass?.total) trample(level, info, at); V.uTrail = field.tex; V.uTrailAt[0] = at[0]; V.uTrailAt[1] = at[1];
  // which copies can be seen, or throw a shadow into what can be seen
  const shown = [];
  for (const name in level.copies) {
    const all = level.copies[name], m = model(name), keep = new Float32Array(all.length); let n = 0;
    for (let i = 0; i < all.length; i += 8) { const r = Math.max(m.wide, m.tall * .6) * all[i + 3] + .5, y = all[i + 1] + m.tall * all[i + 3] * .5; if (visible(c.vp, all[i], y, all[i + 2], r) || Math.abs(all[i] - mid[0]) < reach && Math.abs(all[i + 2] - mid[2]) < reach && m.tall > 1) { keep.set(all.subarray(i, i + 8), n); n += 8; } }
    if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, m.copies); gl.bufferData(gl.ARRAY_BUFFER, keep.subarray(0, n), gl.DYNAMIC_DRAW); shown.push([m, n / 8]); }
  }
  const solids = () => { for (const [m, n] of shown) { gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, n); } };
  const cards = casting => {
    for (const p of info.sprites) {
      const a = p.ground + (p.lift ?? 0), k = p.corners ?? [[p.x - p.w / 2, a, p.z], [p.x + p.w / 2, a, p.z], [p.x - p.w / 2, a + p.h, p.z], [p.x + p.w / 2, a + p.h, p.z]], turn = Math.atan2(s[0], s[2]);
      use('sprite', { ...V, uCasting: casting, uCorner: k.flat(), uTurn: [p.x, p.z, Math.cos(turn), Math.sin(turn)], uTex: picture(p.canvas, p.live), uLook: [p.ground - .02, p.white ?? 0, p.fire ? 1 : 0, +!!p.mirror] });
      gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };

  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.frame); gl.viewport(0, 0, shadowSize, shadowSize); gl.clear(gl.DEPTH_BUFFER_BIT);
  const cast = { ...V, uCasting: true, uShadow: null };
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.4, 3);
  use('mesh', cast); solids(); V.uShadow = null; cards(true); V.uShadow = shadow.tex;
  gl.disable(gl.POLYGON_OFFSET_FILL);

  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.many); gl.viewport(0, 0, px, py); gl.clearColor(...inside ? light.fogC : [0, 0, 0], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const deepFirst = inside === 'cave'; // rock fills the picture: find the nearest first, so only what is seen gets lit
  if (deepFirst) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 8); gl.colorMask(false, false, false, false); use('mesh', { ...cast, uSunVP: c.vp }); solids(); gl.colorMask(true, true, true, true); gl.disable(gl.POLYGON_OFFSET_FILL); } // the offset hides rounding: the same rock must never lose to itself
  gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  cards(false);
  gl.depthMask(!deepFirst); use('mesh', V); solids(); gl.depthMask(true);
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  if (level.grass) { use('grass', V); gl.bindVertexArray(level.grass.vao); gl.bindBuffer(gl.ARRAY_BUFFER, level.grass.buffer); }
  for (const k of level.grass?.chunks ?? []) {
    const d = Math.hypot(k.x - c.eye[0], k.z - c.eye[2], c.eye[1]); if (d > 46 * wide || !visible(c.vp, k.x, 0, k.z, 3)) continue;
    const n = Math.ceil(k.count * (info.quality > 1 ? 1 : .6) * Math.min(1, Math.max(.16, 1.45 - d * .036 / wide)));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, k.from * 32); gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, k.from * 32 + 16); gl.vertexAttribDivisor(1, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 7, n);
  }
  if (level.floor) { use('ground', V); gl.bindVertexArray(level.floor.vao); gl.drawElements(gl.TRIANGLES, level.floor.count, gl.UNSIGNED_INT, 0); }
  if (!inside) { gl.bindVertexArray(quad); use('sky', V); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  if (level.water) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); use('water', V); gl.bindVertexArray(level.water.vao); gl.drawArrays(gl.TRIANGLES, 0, level.water.count); gl.disable(gl.BLEND); }

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.many);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.scene.frame); gl.blitFramebuffer(0, 0, px, py, 0, 0, px, py, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.zFrame); gl.blitFramebuffer(0, 0, px, py, 0, 0, px, py, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

  gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.bindVertexArray(quad);
  const t = targets, base = { ...V, uInv: c.inv, uB: null, uC: null, uD: null }, size = o => [1 / o.w, 1 / o.h];
  pass('ao', t.ao, { ...base, uA: t.z, uPx: size(t.ao) }); pass('aoBlur', t.aoSoft, { ...base, uA: t.ao.tex, uPx: size(t.ao) });
  pass('shafts', t.shafts, { ...base, uA: t.z, uPx: size(t.shafts), uAir: [inside ? battle ? .13 : inside === 'room' ? .12 * (1 - info.night * .8) : .01 : (battle ? .05 : .016) * (1 - info.night * .6) * (1 - .75 * sky.grey), battle ? 26 : 30 * wide, inside ? 1 : 0] });
  pass('blur', t.shaftsB, { ...base, uA: t.shafts.tex, uPx: [1 / t.shafts.w, 0] }); pass('blur', t.shafts, { ...base, uA: t.shaftsB.tex, uPx: [0, 1 / t.shafts.h] });
  pass('combine', t.lit, { ...base, uA: t.scene.tex, uB: t.aoSoft.tex, uC: t.shafts.tex, uPx: size(t.lit) });
  pass('bright', t.glow[0], { ...base, uA: t.lit.tex, uPx: size(t.lit) });
  for (let i = 1; i < t.glow.length; i++) pass('shrink', t.glow[i], { ...base, uA: t.glow[i - 1].tex, uPx: size(t.glow[i - 1]) });
  for (let i = t.up.length - 1; i >= 0; i--) { const from = i === t.up.length - 1 ? t.glow[i + 1] : t.up[i + 1]; pass('grow', t.up[i], { ...base, uA: from.tex, uB: t.glow[i].tex, uPx: size(from) }); }
  const b = c.box, far = 14.6 * zoom;
  pass('final', null, { ...base, uA: t.lit.tex, uB: t.z, uC: t.up[0].tex, uPx: [1 / px, 1 / py], uFocus: battle ? [6.2, 17, .035, py / 190] : [far - 4.6 * zoom, far + 8 * zoom, .045 / zoom, py / 230], uFade: [...lin(info.fadeColor ?? '#000000').map(v => v ** (1 / 2.2)), info.fade ?? 0], uFlash: info.flash ? [...lin(info.flash.c).map(v => v ** (1 / 2.2)), info.flash.a] : [0, 0, 0, 0], uRain: [sky.rain * .55, sky.snow, sky.wind], uView: [(b.x + b.w / 2) / b.W, 1 - (b.y + b.h / 2) / b.H, Math.max(b.w, b.W * .8) / b.W, Math.max(b.h, b.H * .8) / b.H] });
  gl.depthMask(true);
}
// Too slow for a while: draw fewer pixels. Never more again in the same visit, so it does not hunt up and down.
function pace() {
  const t = performance.now(), ms = t - lastT; lastT = t;
  if (ms > 120 || document.hidden) return;
  slow += (Math.min(ms, 50) - slow) * .015; // about a second of slow frames, so one hitch does not cost sharpness
  if (slow > 24 && scale > .5) { scale *= .84; slow = 14; }
}
function hide() { if (out) out.style.display = 'none'; }

return {
  get failed() { return failed; }, get scale() { return scale; }, get frameTime() { return slow; },
  // Draws one frame. Returns false if this computer cannot, and then never tries again.
  frame(canvas, info) {
    if (failed) return false;
    try { render(canvas, info); return true; } catch (e) { console.warn('2.5D view turned off:', e.message); failed = true; hide(); return false; }
  },
  hide, screen, onPlane,
  // Where a battle picture stands: the spot on the ground below its feet, sized so it covers w x h game pixels
  stand(canvas, x, feet, w, h) { camera(canvas, { kind: 'battle', calm: true }); const p = onPlane(x, feet, 1, 0), far = screen(p).far, k = 2 * far * Math.tan(ARENA.fov / 2) / H; return { x: p[0], z: p[2], w: w * k, h: h * k, ground: 0, unit: k }; },
  // The ground height of a place already built, and everything needed to check a frame
  heightAt: (theme, x, z) => levels.get(theme)?.height(x, z) ?? 0,
  stats: () => ({ card: gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER), size: [out?.width, out?.height], scale, ms: +slow.toFixed(1), grass: [...levels.values()].map(l => l.grass?.total ?? 0), error: gl?.getError() }),
};
})();
