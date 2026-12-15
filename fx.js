// Light and colour over the finished 240x160 frame, in WebGL. Text windows are found by their frame and left exactly as drawn.
const FX = (() => {
const W = 240, H = 160, LIGHTS = 24, MAX_SCALE = 4; // above 4x the browser scales our canvas up, still pixelated: same crisp pixels, far fewer to compute
const SHAPE = { tint: 3, amb: 3, tone: 4, glow: 4, more: 3 };
// tint: grade; amb: ambient light; tone: saturation, contrast, vignette, sun shafts;
// glow: bloom of whites, fire, cool crystals, and its strength; more: battle depth, heat shimmer, strength of info.lights
const PLAIN = [1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const LOOKS = {
  outdoor: [1.07, 1, .9, 1, 1, 1, 1.04, .16, .32, .42, .6, .5, 0, .9, 0, 0, .3],
  indoor: [1.05, 1.01, .95, 1, 1, 1, 1.06, .08, .28, 0, .1, .4, 0, .7, 0, 0, .6],
  cave: [.97, .98, 1.05, .56, .6, .78, 1.1, .1, .34, 0, .5, 1, .9, 1.1, 0, 0, 1.5],
  battle: [1.04, 1, .96, 1, 1, 1, 1.04, .16, .26, 0, .15, 1.6, 0, 1.3, 1, 0, .6],
  caveBattle: [.97, .98, 1.08, .8, .84, 1, 1.1, .14, .36, 0, .15, 1.6, 1, 1.2, 1, 0, .8],
  cinematic: [1.05, 1, .95, 1, 1, 1, 1.1, .2, .5, 0, .5, 2, 0, 3.2, 0, 1, .8],
  menu: [1, 1, 1, 1, 1, 1, 1, 0, .06, 0, 0, 0, 0, 0, 0, 0, 0],
};

const COMMON = `precision highp float;
const vec2 FRAME = vec2(${W}., ${H}.);
vec4 at(sampler2D s, vec2 p) { return texture2D(s, p / FRAME); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;
const SHADERS = {
  // red: the inner left edge of a window is here, green: the inner right edge. Matching relative to the second pixel survives fades to black.
  edges: `uniform sampler2D src; uniform vec3 leftEdge[4], rightEdge[4];
float edge(vec3 want[4], vec2 p) {
  float dim = at(src, p + vec2(1, 0)).g / want[1].g;
  if (dim < .12) return 0.;
  for (int i = 0; i < 4; i++) if (any(greaterThan(abs(at(src, p + vec2(i, 0)).rgb - want[i] * dim), vec3(.016)))) return 0.;
  return 1.;
}
void main() { vec2 p = gl_FragCoord.xy; gl_FragColor = vec4(edge(leftEdge, p - vec2(3, 0)), edge(rightEdge, p), 0, 1); }`,
  // nearest edge to the left (red) and to the right (green) within 16px: 1 = a left edge, .5 = a right edge
  near: `uniform sampler2D edges;
float kind(vec4 e) { return e.r > .5 ? 1. : e.g * .5; }
void main() {
  vec2 p = gl_FragCoord.xy, found = vec2(0);
  for (int i = 0; i < 16; i++) {
    if (found.x == 0.) found.x = kind(at(edges, p - vec2(i, 0)));
    if (found.y == 0.) found.y = kind(at(edges, p + vec2(i, 0)));
  }
  gl_FragColor = vec4(found, 0, 1);
}`,
  // the same over the whole row: inside a window if it opens on the left or closes on the right
  inside: `uniform sampler2D near;
void main() {
  vec2 p = gl_FragCoord.xy, found = vec2(0);
  for (int i = 0; i < 15; i++) {
    float d = float(i) * 16.;
    if (found.x == 0. && p.x > d) found.x = at(near, p - vec2(d, 0)).r;
    if (found.y == 0. && p.x + d < FRAME.x) found.y = at(near, p + vec2(d, 0)).g;
  }
  gl_FragColor = vec4(found.x > .75 || abs(found.y - .5) < .25 ? 1. : 0.);
}`,
  // red: window with its frame, green: glint on water
  mask: `uniform sampler2D src, inside;
float water(vec2 p) { vec3 c = at(src, p).rgb; vec2 k = c.rg / max(c.b, .01); return c.b > .5 && k.x < .375 && k.y > .61 && k.y < .735 ? 1. : 0.; }
float crest(vec2 p) { vec3 c = at(src, p).rgb; return distance(c / max(c.b, .01), vec3(.661, .887, 1)) < .03 && c.b > .6 ? 1. : 0.; }
float ripple(vec2 p) { return crest(p) * water(p - vec2(0, 2)) * water(p + vec2(0, 2)); }
float peak(vec2 p) { return ripple(p) * crest(p - vec2(2, 0)) * crest(p + vec2(2, 0)); } // the middle of a ripple at its widest
void main() {
  vec2 p = gl_FragCoord.xy;
  float ui = 0.;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) ui = max(ui, at(inside, p + vec2(x, y) * 3.).r);
  float glint = max(ripple(p) * .45, peak(p));
  glint = max(glint, max(peak(p + vec2(0, 1)), peak(p - vec2(0, 1))) * .6);
  gl_FragColor = vec4(ui, glint, 0, 1);
}`,
  // what glows: whites, fire and crystals; alpha keeps the amount of fire for the heat shimmer
  bright: `uniform sampler2D src, mask; uniform vec4 glow;
vec4 light(vec2 p) {
  vec3 c = at(src, p).rgb; vec2 m = at(mask, p).rg;
  float lo = min(c.r, min(c.g, c.b)), hi = max(c.r, max(c.g, c.b));
  if (m.r > .5 || hi - lo < .004) return vec4(0); // pure greys are the hit and evolution blinks: glow would turn those into flashes
  float white = smoothstep(.76, .95, lo) * glow.x;
  float fire = smoothstep(.78, .95, c.r) * smoothstep(.56, .78, 1. - c.b / hi) * step(c.b, c.g);
  float cool = smoothstep(.6, .9, c.b) * smoothstep(.25, .5, 1. - lo / hi) * step(c.r, c.b) * glow.z;
  return vec4(c * (white + fire * glow.y + cool) + vec3(1, .97, .85) * m.g * glow.x * 1.5, fire);
}
void main() {
  vec2 p = gl_FragCoord.xy * 2.;
  gl_FragColor = (light(p + vec2(-.5, -.5)) + light(p + vec2(.5, -.5)) + light(p + vec2(-.5, .5)) + light(p + vec2(.5, .5))) * .25;
}`,
  blur: `uniform sampler2D from; uniform vec2 size, dir;
void main() {
  vec2 p = gl_FragCoord.xy / size;
  gl_FragColor = texture2D(from, p) * .227 + (texture2D(from, p + dir * 1.385) + texture2D(from, p - dir * 1.385)) * .316 + (texture2D(from, p + dir * 3.231) + texture2D(from, p - dir * 3.231)) * .0703;
}`,
  // smooth light, stored at half strength so it can also brighten
  lit: `uniform vec3 amb, more; uniform vec4 tone, spots[${LIGHTS}]; uniform vec3 colors[${LIGHTS}]; uniform float time;
void main() {
  vec2 p = gl_FragCoord.xy * 2., v = p / FRAME - .5;
  vec3 l = amb;
  vec2 d = p - vec2(-50, -110);
  float a = atan(d.y, d.x), far = length(d);
  float ray = .5 + .25 * sin(a * 31. + time * .13) + .25 * sin(a * 53. - time * .09 + 1.7);
  l += vec3(1, .86, .56) * smoothstep(.5, .95, ray) * (1. - smoothstep(130., 350., far)) * tone.w;
  l += mix(vec3(-.04, 0, .06), vec3(.05, .01, -.06), smoothstep(20., 112., p.y)) * more.x;
  l += vec3(.12, .1, .06) * more.x * (exp(-dot((p - vec2(184, 60)) / vec2(50, 40), (p - vec2(184, 60)) / vec2(50, 40))) + exp(-dot((p - vec2(60, 92)) / vec2(58, 40), (p - vec2(60, 92)) / vec2(58, 40))));
  vec3 pools = vec3(0);
  for (int i = 0; i < ${LIGHTS}; i++) {
    float k = max(0., 1. - length(p - spots[i].xy) / spots[i].z);
    float beat = 1. + .05 * sin(time * 2.3 + spots[i].w) + .03 * sin(time * 5.1 + spots[i].w * 2.);
    pools += colors[i] * colors[i] * k * k * (3. - 2. * k) * beat;
  }
  l += pools * more.z / (1. + pools * .7); // a cluster of lights must not burn out
  l *= 1. - tone.z * smoothstep(.1, .62, dot(v, v) * 1.5);
  gl_FragColor = vec4(l * .5 + (hash(p) - .5) / 255., 1);
}`,
  final: `uniform sampler2D src, mask, soft, wide, lit; uniform vec2 size; uniform vec3 tint, more; uniform vec4 tone, glow; uniform float time;
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size * FRAME;
  float ui = at(mask, p).r;
  vec4 halo = at(soft, p) * .55 + at(wide, p) * .9;
  vec2 q = p;
  if (more.y > 0. && ui < .5) { // heat shimmer, never pulling in pixels of a window
    q.x += sin(p.y * .7 + time * 5.) * sin(p.y * .23 - time * 3.1) * min(halo.a * 2., 1.) * more.y;
    if (at(mask, q).r > .5) q = p;
  }
  vec3 c = at(src, q).rgb, o = c;
  if (ui < .5) {
    float y = dot(o, vec3(.3, .59, .11));
    o = max(vec3(0), mix(vec3(y), o, tone.x)) * tint;
    o = mix(o, o * o * (3. - 2. * o), tone.y);
    vec3 l = at(lit, p).rgb * 2.;
    o *= l;
    o = mix(o, l * .72, clamp(dot(l - 1., vec3(.4)), 0., .3) * smoothstep(.1, .5, y)); // strong light washes colour out instead of turning it neon
    o += at(mask, p).g * glow.x * vec3(.5, .42, .3);
    vec3 h = halo.rgb * glow.w;
    float m = min(1., max(o.r, max(o.g, o.b)));
    o += h / (1. + h) * (1. - .85 * m) * (.4 + .6 * smoothstep(0., .35, m)); // bright art keeps its detail and dark outlines stay dark
    o += (hash(gl_FragCoord.xy) - .5) / 255.;
  }
  gl_FragColor = vec4(o, 1);
}`,
};

let out, gl, programs, targets, src, broken = false, ready = false, now = null;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const hide = () => { if (out) out.style.display = 'none'; };

function texture(w, h, filter) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return t;
}
function program(code) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 spot; void main() { gl_Position = vec4(spot, 0, 1); }'], [gl.FRAGMENT_SHADER, COMMON + code]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'spot');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader');
  const at = {};
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
    const { name, type, size } = gl.getActiveUniform(p, i);
    at[name.replace('[0]', '')] = { type, size, place: gl.getUniformLocation(p, name) };
  }
  return { p, at };
}

// The four pixels of a window's left and right frame, read from the real one so a redesign still works.
function windowEdges() {
  const c = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }), t = c.getContext('2d');
  drawWindow(t, 0, 0, 40, 40);
  return [0, 36].map(x => Array.from(t.getImageData(x, 20, 4, 1).data).filter((v, i) => i % 4 < 3).map(v => v / 255));
}

function build() {
  programs = {}; targets = {};
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.DITHER);
  for (const name in SHADERS) programs[name] = program(SHADERS[name]);
  src = texture(W, H, gl.NEAREST);
  for (const [name, cut, filter] of [['edges', 1, gl.NEAREST], ['near', 1, gl.NEAREST], ['inside', 1, gl.NEAREST], ['mask', 1, gl.NEAREST],
    ['bright', 2, gl.LINEAR], ['half', 2, gl.LINEAR], ['soft', 2, gl.LINEAR], ['quarter', 4, gl.LINEAR], ['wide', 4, gl.LINEAR], ['lit', 2, gl.LINEAR]]) {
    const w = W / cut, h = H / cut, tex = texture(w, h, filter), buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    targets[name] = { w, h, tex, buffer };
  }
  ready = true;
}

function start(canvas) {
  out = document.createElement('canvas');
  out.setAttribute('aria-hidden', 'true');
  out.style.cssText = 'position:absolute;left:0;top:0;margin:0;pointer-events:none;image-rendering:pixelated;display:none';
  // software rendering would cost more than the effects are worth, so it counts as no WebGL
  gl = out.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  const named = gl?.getParameter(gl.RENDERER) === 'WebKit WebGL' && gl.getExtension('WEBGL_debug_renderer_info');
  if (!gl || /swiftshader|llvmpipe|basic render/i.test(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) throw new Error('no fast WebGL');
  out.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; hide(); });
  out.addEventListener('webglcontextrestored', () => { try { build(); } catch { broken = true; } });
  canvas.after(out);
  build();
}

const SET = { 5126: 'uniform1fv', 35664: 'uniform2fv', 35665: 'uniform3fv', 35666: 'uniform4fv' };
function pass(name, to, values) {
  const { p, at } = programs[name], t = targets[to];
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.buffer : null);
  gl.viewport(0, 0, t ? t.w : out.width, t ? t.h : out.height);
  gl.useProgram(p);
  let unit = 0;
  for (const key in at) {
    const { type, place } = at[key];
    if (type === gl.SAMPLER_2D) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, key === 'src' ? src : targets[key === 'from' ? values.from : key].tex);
      gl.uniform1i(place, unit++);
    } else gl[SET[type]](place, values[key]);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

const rgb = color => /^#[\da-f]{6}/i.test(color) ? [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255) : [1, .85, .6];
function lookOf({ scene, theme }) {
  const map = MAPS[theme];
  if (scene === 'battle') return map?.dark ? 'caveBattle' : 'battle';
  if (scene !== 'world') return LOOKS[scene] ? scene : 'menu';
  return map?.dark ? 'cave' : map?.rows.some(r => r.includes('W')) ? 'indoor' : 'outdoor';
}

// Lays our canvas exactly over the game's, whatever the page around it looks like. Returns false if there is nothing to cover.
function fit(canvas) {
  const a = canvas.getBoundingClientRect(), s = out.style;
  if (!a.width || !a.height) return false;
  s.display = 'block';
  if (s.width !== a.width + 'px') s.width = a.width + 'px';
  if (s.height !== a.height + 'px') s.height = a.height + 'px';
  const b = out.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
  if (Math.abs(dx) > .01) s.left = parseFloat(s.left) + dx + 'px';
  if (Math.abs(dy) > .01) s.top = parseFloat(s.top) + dy + 'px';
  let w = Math.round(a.width * devicePixelRatio), h = Math.round(a.height * devicePixelRatio);
  if (w > W * MAX_SCALE) { w = W * MAX_SCALE; h = H * MAX_SCALE; }
  if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
  return true;
}

// The sun shafts show for about 40 s every 2 minutes and fade in and out, so they feel like the sun coming out from the clouds.
const sunUp = tick => { const s = tick % 7200 / 7200, ease = t => Math.min(1, Math.max(0, t)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, t))); return ease(s / .06) * (1 - ease((s - .28) / .06)); };
let edges;
function render(canvas, info) {
  if (!out) { edges = windowEdges(); start(canvas); }
  if (!ready || gl.isContextLost()) return hide();
  if (!fit(canvas)) return hide();
  const k = [0, .6, 1][FX.level], look = LOOKS[lookOf(info)], goal = PLAIN.map((v, i) => v + (look[i] - v) * k);
  now = now ? now.map((v, i) => v + (goal[i] - v) * .2) : goal; // ease, so opening a menu does not snap the colours
  const values = { time: [still.matches ? 0 : info.tick / 60], size: [out.width, out.height], leftEdge: edges[0], rightEdge: edges[1] };
  let i = 0;
  for (const key in SHAPE) values[key] = now.slice(i, i += SHAPE[key]);
  values.tone[3] *= sunUp(info.tick) * (1 - (info.night ?? 0));
  values.spots = new Float32Array(LIGHTS * 4).fill(1);
  values.colors = new Float32Array(LIGHTS * 3);
  (info.lights ?? []).slice(0, LIGHTS).forEach((l, n) => {
    values.spots.set([l.x, l.y, Math.max(1, l.r), n * 2.4], n * 4);
    values.colors.set(rgb(l.color), n * 3);
  });

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, src);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  for (const name of ['edges', 'near', 'inside', 'mask', 'bright', 'lit']) pass(name, name, values);
  const blur = (from, to, dir) => pass('blur', to, { from, dir, size: [targets[to].w, targets[to].h] });
  blur('bright', 'half', [2 / W, 0]); blur('half', 'soft', [0, 2 / H]);
  blur('soft', 'quarter', [6 / W, 0]); blur('quarter', 'wide', [0, 6 / H]);
  pass('final', null, values);
}

return {
  levels: ['Off', 'Soft', 'Full'],
  level: 1,
  hide,
  setLevel(n) { this.level = Math.max(0, Math.min(2, Math.round(n) || 0)); if (!this.level) hide(); },
  // Call once a frame after drawing. Never throws: if anything fails, the plain game canvas shows.
  apply(canvas, info) {
    if (broken) return;
    if (!this.level) return hide();
    try { render(canvas, info); } catch { broken = true; hide(); }
  },
};
})();
