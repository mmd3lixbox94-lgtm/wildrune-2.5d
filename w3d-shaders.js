// All shader code of the 2.5D view (WebGL2). Colours are linear until the last pass.
const W3D_SHADERS = (() => {
const COMMON = `
uniform mat4 uVP, uSunVP;
uniform vec3 uEye, uFwd, uSun, uSunC, uSkyC, uGroundC, uFogC, uFogSun, uTint;
uniform vec4 uFog;            // density, height falloff, start, strength of cloud shadows
uniform float uTime, uNight, uDim, uExposure, uWind, uGust; // uGust: a clock that runs faster in strong wind
uniform vec2 uWet;            // how wet and how snowed-on the ground is
uniform sampler2D uTrail; uniform vec4 uTrailAt; // how everyone walking by has pushed the grass: x, z, down; middle x, z, 1 / size, reach
uniform highp sampler2DShadow uShadow;
uniform sampler2D uNoise;
uniform vec4 uLights[12]; uniform vec3 uLightC[12]; uniform int uLightN;
uniform vec4 uBlobs[16]; uniform int uBlobN; // feet: x, z, radius, strength
uniform vec2 uHoleIn; // in a room: the height below which furniture never hides anyone, and where the player stands; 0 outdoors
uniform vec4 uHole;           // window around the player: pixel x, y, radius, distance
const float PI = 3.14159265;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec4 noise(vec2 p) { return textureLod(uNoise, p, 0.); }
vec3 windAt(vec2 p) { // how far a blade tip leans, in world units per unit of sway
  float gust = noise(p * .011 - vec2(uGust * .022, uGust * .009)).r;
  gust = smoothstep(.32, .72, gust);
  float flutter = sin(uGust * 2.6 + p.x * 1.9 + p.y * 1.3) * .35 + sin(uGust * 4.3 + p.x * 3.1 - p.y * 2.2) * .16;
  return vec3(1., -.12, .35) * (gust * 1.5 + flutter * (.35 + gust)) * uWind;
}`;
const LIGHT = `
float clouds(vec3 p) { return mix(1., smoothstep(.38, .56, noise((p.xz + uSun.xz / max(uSun.y, .2) * -p.y) * .0085 + uTime * vec2(.0016, .0007)).r) * .75 + .25, uFog.w); }
float shade(vec3 p, vec3 n, int taps, float spread) {
  vec3 s = (uSunVP * vec4(p + n * .05, 1.)).xyz * .5 + .5;
  vec2 edge = abs(s.xy - .5);
  float outside = smoothstep(.44, .5, max(edge.x, edge.y));
  if (outside >= 1. || s.z > 1.) return .92;
  float turn = ign(gl_FragCoord.xy) * 6.2832, sum = 0.;
  for (int i = 0; i < taps; i++) {
    float r = sqrt((float(i) + .5) / float(taps)), a = float(i) * 2.39996 + turn;
    sum += texture(uShadow, vec3(s.xy + vec2(cos(a), sin(a)) * r * spread, s.z - .0011));
  }
  return mix(sum / float(taps), .92, outside);
}
float feet(vec3 p) { // contact shadow under everyone
  float k = 1.;
  for (int i = 0; i < uBlobN; i++) { vec2 d = (p.xz - uBlobs[i].xy) / uBlobs[i].z; d.y *= 1.7; k *= 1. - uBlobs[i].w * exp(-dot(d, d) * 2.2); }
  return k;
}
vec3 lit(vec3 albedo, vec3 n, vec3 p, float sun, float ao, float thin) {
  vec3 v = normalize(uEye - p);
  float nl = dot(n, uSun), up = n.y * .5 + .5;
  vec3 l = uSunC * sun * (max(nl, 0.) + thin * (max(-nl, 0.) * .55 + pow(max(dot(-v, uSun), 0.), 4.) * 1.3));
  l += mix(uGroundC, uSkyC, up) * ao;
  l += uSunC * vec3(.085, .075, .035) * ao * (1.15 - up); // sunlight thrown back by the grass
  for (int i = 0; i < uLightN; i++) {
    vec3 d = uLights[i].xyz - p; float r = length(d), k = max(0., 1. - r / uLights[i].w);
    l += uLightC[i] * k * k * (.35 + .65 * max(dot(n, d / max(r, .01)), 0.));
  }
  return albedo * l;
}
vec3 snowed(vec3 c, vec3 n, vec3 p, float k) { return uWet.y > 0. ? mix(c, vec3(.78, .83, .92), smoothstep(.75, .35, noise(p.xz * .21).r + noise(p.xz * .9).b * .25 + (1. - uWet.y) * .9 - n.y * .25) * smoothstep(.25, .7, n.y) * k) : c; }
vec3 lampShine(vec3 n, vec3 p, float k) { // lamps mirrored in wet stone and puddles
  vec3 o = vec3(0), v = normalize(uEye - p);
  for (int i = 0; i < uLightN; i++) { vec3 d = uLights[i].xyz - p; float r = length(d), f = max(0., 1. - r / (uLights[i].w * 1.5)); o += uLightC[i] * f * f * pow(max(dot(n, normalize(d / max(r, .01) + v)), 0.), 70.); }
  return o * k;
}
vec3 fogged(vec3 c, vec3 p) {
  vec3 d = p - uEye; float far = max(0., length(d) - uFog.z);
  float f = (1. - exp(-pow(far * uFog.x, 1.35))) * exp(-max(p.y, 0.) * uFog.y);
  vec3 haze = mix(uFogC, uFogSun, pow(max(dot(normalize(d), uSun), 0.), 5.));
  return mix(c * uTint, haze, clamp(f, 0., 1.)) * uDim;
}
vec3 bump(vec3 n, vec3 p, float h, float k) {
  vec3 dx = dFdx(p), dy = dFdy(p), r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  return normalize(abs(det) * n - k * sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
// The tone curve of the last pass backwards, so pixel art keeps the colours it was painted with.
vec3 curveBack(vec3 y) { y = clamp(y, 0., .94); vec3 a = 2.43 * y - 2.51, b = .59 * y - .03, c = .14 * y; return (-b - sqrt(b * b - 4. * a * c)) / (2. * a) / uExposure; }`;

const GROUND_TEX = `
uniform sampler2D uGround; uniform vec4 uArea; uniform vec3 uGrassA, uGrassB, uDirtC, uRockC;
vec4 groundAt(vec2 p) { // red bare earth, green water, blue rock floor, alpha tall grass
  vec2 w = (texture(uNoise, p * .11).rb - .5) * .55 + (texture(uNoise, p * .5).rb - .5) * .16;
  return texture(uGround, (p + w - uArea.xy) / uArea.zw);
}`;

const programs = {
  mesh: {
    vs: `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec3 aCol; layout(location=3) in vec4 aUv;
layout(location=4) in vec4 iPos; layout(location=5) in vec4 iRot; // x y z scale; yaw, hue, height, seed
uniform bool uCasting;
out vec3 vPos, vNrm, vCol; out vec2 vUv; out vec4 vExtra; flat out int vMat;
void main() {
  float c = cos(iRot.x), s = sin(iRot.x);
  vec3 p = aPos * iPos.w * vec3(1, iRot.z, 1);
  p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s) + iPos.xyz;
  p += windAt(iPos.xz + aPos.xz * .6) * aUv.w * iPos.w;
  vNrm = normalize(vec3(aNrm.x * c + aNrm.z * s, aNrm.y, aNrm.z * c - aNrm.x * s));
  vPos = p; vCol = aCol; vUv = aUv.xy; vMat = int(aUv.z + .5);
  vExtra = vec4(iRot.y, iRot.w, aPos.y, aPos.y * iPos.w * iRot.z);
  gl_Position = (uCasting ? uSunVP : uVP) * vec4(p, 1);
}`,
    fs: `
in vec3 vPos, vNrm, vCol; in vec2 vUv; in vec4 vExtra; flat in int vMat;
uniform sampler2D uLeaves, uLabels; uniform bool uCasting; uniform float uMoss; uniform vec3 uZenith, uHorizon;
layout(location=0) out vec4 outC;
vec4 tri(vec3 p, vec3 n, float k) { vec3 w = pow(abs(n), vec3(4)); w /= w.x + w.y + w.z; return texture(uNoise, p.zy * k) * w.x + texture(uNoise, p.xz * k) * w.y + texture(uNoise, p.xy * k) * w.z; }
void main() {
  float alpha = 1.;
  if (vMat == 7) {
    float a = texture(uLeaves, vUv).a;
    if (uCasting) { if (a < .45) discard; return; }
    alpha = clamp((a - .42) / max(fwidth(a), .0001) + .5, 0., 1.);
  } else if (uCasting) { if (vMat == 17 || vMat == 21) discard; return; } // sun comes through window panes
  if (vMat == 18) discard;
  float flame = 0.;
  if (vMat == 21) { // licking flames on a card
    float y = vUv.y, lick = texture(uNoise, vec2(vUv.x * .16 + vPos.x * .31, y * .2 - uTime * .32)).r - .5, wave = texture(uNoise, vec2(vPos.x * .7 + .4, y * .12 - uTime * .22)).r - .5;
    flame = 1. - abs((vUv.x - .5) * 2. + wave * y * 1.7) / (.95 * pow(max(0., 1. - y), .7) * smoothstep(-.25, .22, y) + .001) + lick * 1.5 * (.35 + y);
    alpha = smoothstep(0., .22, flame);
  }
  vec3 p = vPos; float away = dot(p - uEye, uFwd);
  if (uHoleIn.x > 0. ? p.y > uHoleIn.x && p.z > uHoleIn.y : p.y > .1 && away < uHole.w - ((vMat == 7 || vMat == 9) && vPos.y > .8 ? .1 : 1.1)) alpha *= mix(.06, 1., smoothstep(uHole.z * .6, uHole.z, length((gl_FragCoord.xy - uHole.xy) * vec2(1., .85))));
  alpha *= smoothstep(1.2, 3.2, away);
  if (alpha < .02) discard;
  vec3 n = normalize(vNrm), c = vCol, glow = vec3(0);
  if (!gl_FrontFacing && vMat != 7 && vMat != 0 && vMat != 10) n = -n;
  float thin = 0., ao = mix(.5, 1., smoothstep(0., .5, vExtra.w)), shine = 0.;
  if (vMat == 1) {
    vec4 a = tri(p, n, .23), b = tri(p, n, .9);
    float h = a.r * .55 + b.r * .25 + b.b * .12 + min(a.a, .5) * .35;
    n = bump(n, p, a.r * .55 + b.r * .25, .3); // only the smooth layers: fine ones turn into speckles far away
    c *= .5 + h * .95; c = mix(c, c * vec3(1.12, 1., .84), a.b);
    float moss = smoothstep(.52, .8, n.y * .55 + a.r * .65 - .06) * uMoss * smoothstep(.08, .4, vExtra.w);
    c = mix(c, uGround2() * (.55 + b.b * .7), moss * .85);
  } else if (vMat == 2) {
    vec2 q = vUv * vec2(2.6, 4.6); q.x += floor(q.y) * .5 + floor(q.y * .5) * .13; vec2 f = fract(q), e = min(f, 1. - f) * vec2(1.6, 1.); float id = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 4375.5), gap = smoothstep(.02, .11, min(e.x, e.y)), g = texture(uNoise, vUv * .8).b;
    n = bump(n, p, gap * .09 + g * .05, 1.); c *= mix(.42, .74 + id * .42, gap) * (.75 + g * .5);
  } else if (vMat == 3) {
    float g = texture(uNoise, vec2(vUv.x * 2.6, vUv.y * .28) + vCol.rg * 3.).b, ring = texture(uNoise, vUv * vec2(1.3, .12)).r;
    n = bump(n, p, g * .03, 1.); c *= .55 + g * .55 + ring * .35;
  } else if (vMat == 4) {
    vec2 q = vUv * vec2(3.4, 4.2); float row = floor(q.y); q.x += mod(row, 2.) * .5; vec2 f = fract(q); float id = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 4375.5), round_ = length(vec2((f.x - .5) * 1.25, max(0., .42 - f.y) * 1.5)), gap = smoothstep(.64, .56, round_);
    n = bump(n, p, gap * (1. - f.y) * .16, 1.); c *= mix(.4, 1., gap) * (.5 + id * .34) * (1.08 - f.y * .42) * (.82 + texture(uNoise, vUv * .6).b * .36);
    c = mix(c, vec3(.1, .14, .035), smoothstep(.62, .78, texture(uNoise, p.xz * .16).r) * .55); shine = .12;
  } else if (vMat == 5) {
    float g = texture(uNoise, p.xy * .3 + p.z * .2).r, d = texture(uNoise, p.xy * 1.2 + p.z).b;
    n = bump(n, p, d * .02, 1.); c *= .78 + g * .3 + d * .12; c *= mix(vec3(.62, .55, .45), vec3(1), smoothstep(.35, .95, vExtra.z + g * .3));
  } else if (vMat == 6) {
    vec3 r = reflect(normalize(p - uEye), n); c = mix(c * .35, uSkyC * .8, .25 + .5 * clamp(r.y, 0., 1.)); glow = vec3(1., .62, .24) * 3.2 * uNight; shine = .6;
  } else if (vMat == 7) {
    vec3 t = texture(uLeaves, vUv).rgb; c *= t * t * 2.3;
    c *= mix(vec3(1.16, .98, .78), vec3(.8, .96, 1.), vExtra.x); ao = clamp(dot(vCol, vec3(5.)), .35, 1.); thin = .9;
  } else if (vMat == 8) { glow = c * (vCol.r > vCol.b ? mix(.55, 5., uNight) : 1.1 + .4 * sin(uTime * 1.4 + vExtra.y * 9.)); }
  else if (vMat == 9) {
    float g = texture(uNoise, vec2(vUv.x * 1.6, vUv.y * .35)).r, b = texture(uNoise, vec2(vUv.x * 3.2, vUv.y * .7)).b, k = g * .6 + b * .4;
    n = bump(n, p, k * .13, 1.); c *= .35 + k * 1.15; c = mix(c, vec3(.12, .17, .04), smoothstep(.55, .75, g + .2 - vExtra.w * .4) * .6);
  } else if (vMat == 10) { float h = vExtra.x * 5.; c = h < 1. ? vec3(.92, .9, .84) : h < 2. ? vec3(.95, .72, .1) : h < 3. ? vec3(.82, .16, .2) : h < 4. ? vec3(.36, .27, .8) : vec3(.9, .4, .6); thin = .6; }
  else if (vMat == 11) shine = .5;
  else if (vMat == 12) { c *= .6; shine = 1.2; n = bump(n, p, texture(uNoise, p.xz * .3 + uTime * .04).b * .05, 1.); }
  else if (vMat == 13) { c = texture(uLabels, vUv).rgb; c *= c; }
  else if (vMat >= 14 && vMat <= 16) { // floors: planks, tiles, flagstones
    float px = fwidth(p.x) + fwidth(p.z); vec2 q, size = vMat == 14 ? vec2(2.2, .25) : vMat == 15 ? vec2(.5) : vec2(1.15, .9);
    float row = floor(p.z / size.y); q = vec2(p.x / size.x + (vMat == 15 ? 0. : fract(sin(row * 78.23) * 437.5)), p.z / size.y);
    vec2 f = fract(q), e = min(f, 1. - f) * size; float id = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 4375.5), wide = vMat == 16 ? .028 : .011;
    float gap = mix(smoothstep(wide * .3, wide + px, min(e.x, e.y)), .9, clamp(px * 9. - .25, 0., 1.)), worn = texture(uNoise, p.xz * .12).r, fine = texture(uNoise, p.xz * .7, .6).b;
    if (vMat == 14) { float g = texture(uNoise, vec2(p.x * .22 + id * 7., p.z * 1.7)).b; c *= (.68 + id * .34) * (.66 + g * .68); shine = .22 * gap; }
    else if (vMat == 15) { c *= mix(.8, 1.04, mod(floor(q.x) + floor(q.y), 2.)) * (.94 + id * .08); shine = .5 * gap; }
    else { c *= (.66 + id * .42) * (.6 + fine * .5 + worn * .4); n = bump(n, p, worn * .12 + gap * .02, 1.); }
    c *= mix(.34, 1., gap) * (.82 + worn * .34); float foot = feet(p); ao = foot; c *= mix(foot, 1., .45);
  }
  else if (vMat == 17) { c *= 0.; glow = mix(uHorizon, uZenith, vUv.y * .35) * 1.7; }
  else if (vMat == 19) { float g = texture(uNoise, vUv * 1.3 + vCol.rg).b; c *= .78 + g * .44; thin = .3; if (p.y < .12) ao = feet(p); }
  else if (vMat == 20) { c *= mix(.9, 1.02, smoothstep(.46, .5, abs(fract(vUv.x * 2.2) - .5) * 2.)) * (.9 + texture(uNoise, p.xy * .3 + p.z * .2).r * .2); ao = mix(.72, 1., smoothstep(0., .8, p.y)); }
  else if (vMat == 21) { glow = mix(vec3(2.1, .34, .04), vec3(3.6, 2., .62), smoothstep(.25, 1., flame * (1.35 - vUv.y * .8))); c = vec3(0); }
  if (vMat == 0) thin = .25;
  if (vMat != 8 && vMat != 17 && vMat != 21) { c = snowed(c, vMat == 7 ? normalize(n + vec3(0, .35, 0)) : n, p, .92); c *= 1. - .22 * uWet.x * (vMat == 7 ? .5 : 1.); if (uWet.x > .05 && n.y > .3 && (vMat == 1 || vMat == 4 || vMat == 2)) shine = max(shine, uWet.x * .5); }
  float sun = shade(p, n, 10, .0021) * clouds(p);
  vec3 o = lit(c, n, p, sun, ao, thin) + glow;
  if (shine > 0.) { vec3 h = normalize(uSun + normalize(uEye - p)); o += uSunC * sun * pow(max(dot(n, h), 0.), 60.) * shine; }
  outC = vec4(fogged(o, p), alpha);
}`.replace('uGround2()', 'vec3(.105, .15, .035)'),
  },
  ground: {
    vs: `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm;
uniform bool uCasting; out vec3 vPos, vNrm;
void main() { vPos = aPos; vNrm = aNrm; gl_Position = (uCasting ? uSunVP : uVP) * vec4(aPos, 1); }`,
    fs: `
in vec3 vPos, vNrm; uniform bool uCasting; layout(location=0) out vec4 outC;
${GROUND_TEX}
void main() {
  if (uCasting) return;
  vec3 p = vPos, n = normalize(vNrm); vec4 g = groundAt(p.xz);
  vec4 a = texture(uNoise, p.xz * .13), b = texture(uNoise, p.xz * .47), d = texture(uNoise, p.xz * .83, .6);
  float stone = (1. - smoothstep(.12, .24, texture(uNoise, p.xz * .19).g + (d.b - .5) * .12)) * smoothstep(.5, .62, b.r), crumb = d.b * .5 + d.r * .5;
  // meadow floor: thatch between the blades
  vec3 grass = mix(uGrassA, uGrassB, smoothstep(.3, .7, a.r * .6 + b.r * .4)) * (.28 + crumb * .42);
  grass = mix(grass, uDirtC * .62, smoothstep(.56, .72, b.r) * .35);
  // trodden earth with cracks, crumbs and small stones
  float h = crumb * .003 + a.r * .16 + b.r * .05 + stone * .016 - (1. - smoothstep(.0, .12, b.a)) * .012 * smoothstep(.45, .6, a.b);
  vec3 dirt = uDirtC * (.5 + crumb * .55 + a.r * .42); dirt = mix(dirt, uDirtC * vec3(1.25, 1.2, 1.12) * (.8 + d.b * .5), stone * .65);
  dirt *= 1. - .35 * (1. - smoothstep(0., .1, b.a)) * smoothstep(.45, .6, a.b);
  vec3 rock = uRockC * (.45 + b.r * .5 + crumb * .4) * (.55 + .45 * smoothstep(0., .12, a.a));
  float worn = smoothstep(.36, .62, g.r + (b.r - .5) * .5 + (d.b - .5) * .25), bare = smoothstep(.35, .6, g.b + (b.r - .5) * .4);
  vec3 c = mix(mix(grass, dirt, worn), rock, bare);
  float wet = smoothstep(.12, .5, g.g); c = mix(c, uDirtC * vec3(.5, .52, .46) * (.5 + crumb * .5), wet * .9);
  float pool = uWet.x * smoothstep(.56 - uWet.x * .1, .6, a.r * .75 + b.r * .25) * max(worn, bare) * (1. - wet); // puddles gather on bare ground
  c = mix(c * (1. - .34 * uWet.x), c * vec3(.28, .32, .36), pool);
  n = normalize(mix(bump(n, p, mix(crumb * .003 + a.r * .16 + b.r * .05, h, max(worn, bare)), 1.1), vec3(0, 1, 0), pool * .96));
  if (pool > .01) n = normalize(n + vec3(sin(p.x * 9. + uTime * 3.) + sin(p.z * 13. - uTime * 2.2), 0., cos(p.z * 10. + uTime * 2.7)) * .006 * pool);
  c = snowed(c, vec3(0, 1, 0), p, (1. - pool) * mix(1., .72, worn));
  float foot = feet(p), sun = shade(p, n, 14, .0023) * clouds(p);
  vec3 o = lit(c, n, p, sun * mix(foot, 1., .35), foot * mix(.72, 1., max(worn, bare)), 0.);
  if (uWet.x > .02) {
    vec3 v = normalize(uEye - p), m = reflect(-v, n); float fres = .05 + .8 * pow(1. - max(dot(n, v), 0.), 4.);
    o += (mix(uFogC, uSkyC, clamp(m.y, 0., 1.)) * fres * foot + uSunC * sun * pow(max(dot(n, normalize(uSun + v)), 0.), 180.) * 1.6) * (pool + .1 * uWet.x) + lampShine(n, p, pool * 2.2 + .1 * uWet.x);
  }
  outC = vec4(fogged(o, p), 1);
}`,
  },
  grass: {
    vs: `
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iLook; // x y z height; yaw, lean, hue, width
out vec3 vPos, vNrm; out vec3 vTint; // along the blade, hue, tallness
void main() {
  int id = gl_VertexID; float t = id == 6 ? 1. : float(id / 2) / 3., side = id == 6 ? 0. : float(id & 1) * 2. - 1.;
  float far = length(iPos.xyz - uEye), c = cos(iLook.x), s = sin(iLook.x);
  float w = iLook.w * (1. - t * t * .75) * (1. + max(0., far - 10.) * .045);
  vec3 across = vec3(c, 0, s), front = vec3(-s, 0, c);
  vec3 p = iPos.xyz; float h = iPos.w, b = t * t;
  vec4 trail = textureLod(uTrail, (p.xz) * uTrailAt.z, 0.) * smoothstep(uTrailAt.w, uTrailAt.w - 1.5, max(abs(p.x - uTrailAt.x), abs(p.z - uTrailAt.y)));
  float down = clamp(trail.z, 0., 1.); h *= 1. - .42 * down;
  vec3 bend = front * iLook.y * h + windAt(p.xz) * h * .3 * (1. - .6 * down) + vec3(trail.x, 0, trail.y) * (.1 + h * .85);
  p += vec3(0, h * t, 0) + bend * b - vec3(0, dot(bend, bend) * .35 * b / max(h, .05), 0) + across * side * w;
  vNrm = normalize(front * (.45 - iLook.y * .2) + across * side * .35 + vec3(0, .95, 0));
  vPos = p; vTint = vec3(t, iLook.z, smoothstep(.34, .6, iPos.w));
  gl_Position = uVP * vec4(p, 1);
}`,
    fs: `
in vec3 vPos, vNrm, vTint; layout(location=0) out vec4 outC;
uniform vec3 uGrassA, uGrassB, uGrassDry;
void main() {
  float t = vTint.x, hue = vTint.y;
  float patch_ = noise(vPos.xz * .045).r;
  vec3 c = mix(uGrassA, uGrassB, clamp(hue * .7 + (patch_ - .4) * 1.5, 0., 1.));
  c = mix(c, uGrassDry, smoothstep(.72, 1., hue) * .6 * t + smoothstep(.55, .7, patch_) * .18);
  c = mix(c, c * vec3(.66, .92, .8), vTint.z * .55);
  c *= .42 + 1.02 * t; c *= 1. - .2 * uWet.x; c = mix(c, vec3(.72, .78, .88), uWet.y * smoothstep(.25, .95, t) * .85);
  vec3 n = normalize(gl_FrontFacing ? vNrm : vNrm * vec3(-.4, 1, -.4));
  float foot = feet(vPos), sun = shade(vPos, vec3(0, 1, 0), 5, .0021) * clouds(vPos), ao = mix(.34, 1., t) * foot;
  vec3 o = lit(c, n, vPos, sun * mix(.45, 1., t) * mix(foot, 1., .3), ao, .85 * t);
  o += uSunC * sun * pow(max(dot(n, normalize(uSun + normalize(uEye - vPos))), 0.), 22.) * (.05 + .12 * uWet.x) * t;
  outC = vec4(fogged(o, vPos), 1);
}`,
  },
  water: {
    vs: `layout(location=0) in vec3 aPos; out vec3 vPos; void main() { vPos = aPos; gl_Position = uVP * vec4(aPos, 1); }`,
    fs: `
in vec3 vPos; layout(location=0) out vec4 outC; uniform vec3 uWaterC;
${GROUND_TEX}
void main() {
  vec3 p = vPos; float deep = groundAt(p.xz).g;
  vec2 q = p.xz * .16, r = p.xz * .41; float t = uTime * .018;
  vec3 a = texture(uNoise, q + vec2(t, t * .6)).rgb, b = texture(uNoise, r - vec2(t * 1.3, -t)).rgb;
  float h = a.r * .6 + b.r * .3 + texture(uNoise, r * 1.9 + t * 2., 1.).r * .12;
  vec3 n = bump(vec3(0, 1, 0), p, h, .3), v = normalize(uEye - p), m = reflect(-v, n);
  float fres = .04 + .96 * pow(1. - max(dot(n, v), 0.), 4.), sun = shade(p, vec3(0, 1, 0), 8, .003) * clouds(p);
  vec3 sky = mix(uFogC, uSkyC * 1.35, smoothstep(0., .6, m.y)) * (.65 + .6 * smoothstep(.45, .7, texture(uNoise, p.xz * .03 + m.xz * .12).r));
  vec3 body = mix(uDirtC * vec3(.45, .62, .5), uWaterC, smoothstep(.3, .85, deep)) * (uSkyC * .75 + uSunC * sun * .4);
  vec3 o = mix(body, sky * mix(.6, 1., sun), clamp(fres * 1.6 + .12, 0., .85)) + uSunC * sun * pow(max(dot(n, normalize(uSun + v)), 0.), 240.) * 2.4;
  float edge = deep + (a.b - .5) * .14 + sin(uTime * 1.1 + a.r * 14.) * .018, foam = smoothstep(.3, .36, edge) * (1. - smoothstep(.37, .47, edge));
  o = mix(o, (uSkyC + uSunC * sun * .5) * .62, foam * .5 * smoothstep(.3, .6, b.g));
  outC = vec4(fogged(o * mix(1., feet(p), .5), p), smoothstep(.24, .42, edge) * .96);
}`,
  },
  // Pixel-art people and Runekin: upright cards given by their four world corners
  sprite: {
    vs: `
uniform vec3 uCorner[4]; uniform bool uCasting; uniform vec4 uTurn; // shadow casting: centre x, z and the turn towards the sun
out vec2 vUv; out vec3 vPos;
void main() {
  int i = gl_VertexID; vec2 k = vec2(i & 1, i >> 1); vUv = vec2(k.x, 1. - k.y);
  vec3 p = uCorner[i];
  if (uCasting) { float d = p.x - uTurn.x; p.x = uTurn.x + d * uTurn.z; p.z = uTurn.y - d * uTurn.w; }
  vPos = p; gl_Position = (uCasting ? uSunVP : uVP) * vec4(p, 1);
}`,
    fs: `
in vec2 vUv; in vec3 vPos; layout(location=0) out vec4 outC;
uniform sampler2D uTex; uniform bool uCasting; uniform vec4 uLook; // ground height, white flash, fire glow, mirrored
uniform vec3 uSpriteSun, uSpriteSky; uniform vec2 uRim;
void main() {
  if (vPos.y < uLook.x) discard;
  vec2 uv = uLook.w > .5 ? vec2(1. - vUv.x, vUv.y) : vUv, size = vec2(textureSize(uTex, 0)), q = uv * size;
  if (uCasting) { if (texture(uTex, uv).a < .5) discard; return; }
  vec2 seam = floor(q + .5); q = seam + clamp((q - seam) / max(fwidth(q), vec2(.0001)), -.5, .5); // crisp pixels with smooth edges
  vec4 t = texture(uTex, q / size); if (t.a < .03) discard;
  vec3 c = pow(t.rgb / t.a, vec3(2.2));
  float up = vPos.y - uLook.x, open = shade(vPos + uSun * 1.1 + vec3(0, .25, 0), vec3(0, 1, 0), 8, .004) * clouds(vPos);
  vec3 l = uSpriteSky * mix(.74, 1., smoothstep(0., .55, up)) + uSpriteSun * open * (.86 + .26 * (1. - vUv.y));
  float rim = 1. - texture(uTex, uv + uRim * (uLook.w > .5 ? vec2(-1, 1) : vec2(1)) / size).a;
  l += uSpriteSun * open * rim * .75;
  vec3 lamp = vec3(0);
  for (int i = 0; i < uLightN; i++) { float k = max(0., 1. - length(uLights[i].xyz - vPos) / uLights[i].w); lamp += uLightC[i] * k * k * .3; }
  l += lamp * clamp(1.3 - max(l.r, l.g), .12, 1.); // lamps fill the dark, they never bleach a lit face
  float hi = max(c.r, max(c.g, c.b)), fire = smoothstep(.45, .85, c.r) * smoothstep(.45, .8, 1. - c.b / max(hi, .01)) * uLook.z;
  l = mix(l, max(l, vec3(1.06)), fire);
  vec3 o = curveBack(c * l) * mix(vec3(1), uTint, .5);
  o *= 1. + fire * 1.6;
  if (uLook.y > 0.) o = mix(o, vec3(2.6) / uExposure, uLook.y);
  outC = vec4(o, t.a);
}`,
  },
  sky: {
    vs: `out vec2 vNdc; void main() { vNdc = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(vNdc, 1, 1); }`,
    fs: `
in vec2 vNdc; layout(location=0) out vec4 outC; uniform mat4 uBack; uniform vec3 uZenith, uHorizon, uCloudC; uniform vec4 uLand; // mountain height, treeline height, cloud cover, stars
float fbm(vec2 p) { return texture(uNoise, p).r * .62 + texture(uNoise, p * 2.7 + .3).r * .26 + texture(uNoise, p * 7.1 + .7).b * .12; }
float puff(vec2 p) { return fbm(p) + (1. - texture(uNoise, p * .55 + .2).g) * .18 - .09; }
void main() {
  vec4 a = uBack * vec4(vNdc, 1, 1); vec3 d = normalize(a.xyz / a.w - uEye);
  float y = d.y, az = atan(d.x, -d.z), s = max(dot(d, uSun), 0.);
  vec3 c = mix(uHorizon, uZenith, pow(clamp(y * 1.75, 0., 1.), .62));
  c += uFogSun * (pow(s, 5.) * .42 + pow(s, 60.) * .9) * (1. - uNight * .85);
  c += step(.985, texture(uNoise, vec2(az * 3., y * 3.)).b * texture(uNoise, vec2(az, y) * 9.).g * 1.35) * uLand.w * .8;
  // heaped clouds seen from the side, lit from the sun's direction
  vec2 q = vec2(az * .2 + uTime * .0006, y * .43); vec2 toSun = normalize(vec2(atan(uSun.x, -uSun.z) - az, (uSun.y - y) * 1.6) + .0001) * .012;
  float cover = uLand.z - smoothstep(.05, .75, y) * .1 - smoothstep(.1, .0, y) * .04, dens = puff(q), body = smoothstep(cover, cover + .085, dens);
  float light = clamp(.62 + (dens - puff(q + toSun)) * 5.5 + (dens - puff(q + toSun * 2.6)) * 2.2, 0., 1.35);
  vec3 cloud = mix(uCloudC * mix(vec3(.5, .56, .74), vec3(.75, .74, .8), smoothstep(0., .5, y)), uCloudC * 1.22 + uFogSun * .12, light);
  c = mix(c, mix(cloud, uHorizon, smoothstep(.2, .0, y) * .45), body * smoothstep(.0, .06, y) * .96);
  // three ranges of mountains, then far woods
  for (int i = 0; i < 3; i++) {
    float k = float(i), u = az * (.23 + k * .1) + k * 3.7, ridge = texture(uNoise, vec2(u, .13 + k * .21)).r * .72 + texture(uNoise, vec2(u * 3.1, .4 + k * .1)).r * .21 + texture(uNoise, vec2(u * 11., .7)).b * .055;
    float top = (ridge - .3) * uLand.x * (1. - k * .23), in_ = smoothstep(0., .0025, top - y);
    float face = texture(uNoise, vec2(u * 4. + y * 1.4, y * 3.2 + k * .3)).r - texture(uNoise, vec2(u * 4. + y * 1.4 - .012 * sign(uSun.x), y * 3.2 + k * .3 + .006)).r;
    vec3 m = mix(uHorizon * vec3(.5, .6, .74), uHorizon * vec3(.3, .4, .42), k * .42) * (1. + face * 4.5);
    m = mix(m, uHorizon, (.4 - k * .11) * (1. - clamp(y / max(top, .01), 0., 1.) * .55)); m += uFogSun * pow(s, 4.) * .16;
    c = mix(c, m, in_);
  }
  float w = texture(uNoise, vec2(az * 2.3, .37)).r * .5 + texture(uNoise, vec2(az * 9., .62)).b * .5, crown = uLand.y * (.6 + .75 * w);
  c = mix(c, mix(uHorizon * vec3(.2, .3, .24), uHorizon, .3 + .25 * pow(s, 3.)) * (.75 + .5 * texture(uNoise, vec2(az * 6., y * 9.)).b), smoothstep(0., .004, crown - y));
  outC = vec4(c * uTint * uDim, 1);
}`,
  },
};
const FULL = `out vec2 vUv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.); vUv = p; gl_Position = vec4(p * 2. - 1., 0, 1); }`;
const POST = `in vec2 vUv; layout(location=0) out vec4 outC; uniform sampler2D uA, uB, uC, uD; uniform vec2 uPx; uniform mat4 uInv;
vec3 worldAt(vec2 uv, float z) { vec4 p = uInv * vec4(vec3(uv, z) * 2. - 1., 1); return p.xyz / p.w; }
`;
Object.assign(programs, {
  // ambient occlusion from the depth picture; green keeps the distance for the blur
  ao: { vs: FULL, fs: POST + `
void main() {
  vec2 o = vUv + uPx * .25; // the middle of a depth pixel: between two, rounding draws lines across the picture
  float z = texture(uA, o).r; if (z >= 1.) { outC = vec4(1, 999, 0, 1); return; }
  vec3 p = worldAt(o, z), px = worldAt(o + vec2(uPx.x, 0), texture(uA, o + vec2(uPx.x, 0)).r) - p, mx = p - worldAt(o - vec2(uPx.x, 0), texture(uA, o - vec2(uPx.x, 0)).r);
  vec3 py = worldAt(o + vec2(0, uPx.y), texture(uA, o + vec2(0, uPx.y)).r) - p, my = p - worldAt(o - vec2(0, uPx.y), texture(uA, o - vec2(0, uPx.y)).r);
  vec3 n = normalize(cross(dot(px, px) < dot(mx, mx) ? px : mx, dot(py, py) < dot(my, my) ? py : my));
  float far = dot(p - uEye, uFwd), size = .75, turn = ign(gl_FragCoord.xy) * 6.2832, sum = 0.; vec2 r = vec2(uPx.x / uPx.y, 1.) * min(.12, size / far);
  for (int i = 0; i < 12; i++) {
    float k = (float(i) + .6) / 12., a = float(i) * 2.39996 + turn; vec2 uv = o + vec2(cos(a), sin(a)) * r * k;
    vec3 d = worldAt(uv, texture(uA, uv).r) - p; float l = dot(d, d);
    sum += max(0., dot(d, n) - .03) / (l + .04) * smoothstep(size * size * 1.4, 0., l);
  }
  outC = vec4(clamp(1. - sum * .3, 0., 1.), far, 0, 1);
}` },
  aoBlur: { vs: FULL, fs: POST + `
void main() { vec2 m = texture(uA, vUv).rg; float s = 0., w = 0.; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 t = texture(uA, vUv + (vec2(x, y) + .5) * uPx).rg; float k = max(.001, 1. - abs(t.g - m.g) * 1.6); s += t.r * k; w += k; } outC = vec4(s / w, m.g, 0, 1); }` },
  // sunlight caught by the air: walk each view ray through the shadow map
  shafts: { vs: FULL, fs: POST + `uniform vec3 uAir;
void main() {
  vec3 p = worldAt(vUv, min(texture(uA, vUv).r, .99999)), d = p - uEye; float len = min(length(d), uAir.y); d = normalize(d);
  float j = ign(gl_FragCoord.xy), sum = 0.;
  for (int i = 0; i < 24; i++) { vec3 q = uEye + d * len * (float(i) + j) / 24.; vec3 s = (uSunVP * vec4(q, 1)).xyz * .5 + .5; float in_ = step(max(abs(s.x - .5), abs(s.y - .5)), .5); sum += mix(.55, texture(uShadow, vec3(s.xy, min(s.z, 1.) - .001)), in_) * exp(-max(q.y, 0.) * .13); }
  float g = dot(d, uSun), phase = .12 + .9 * pow(max(g, 0.), 5.);
  float lit_ = sum / 24.; if (uAir.z > 0. && texture(uA, vUv).r == 1.) lit_ = 0.; // nothing glows in the dark around a room
  outC = vec4(vec3(lit_ * lit_ * 1.5 * max(0., len - 7.5) * uAir.x * phase), 1); // squared: darker gaps between the beams; the air close by stays clear
}` },
  blur: { vs: FULL, fs: POST + `void main() { vec4 s = texture(uA, vUv) * .227; for (int i = 0; i < 2; i++) { vec2 o = uPx * (i == 0 ? 1.385 : 3.231); s += (texture(uA, vUv + o) + texture(uA, vUv - o)) * (i == 0 ? .316 : .0703); } outC = s; }` },
  combine: { vs: FULL, fs: POST + `void main() { vec3 c = texture(uA, vUv).rgb; float ao = texture(uB, vUv).r; c *= mix(vec3(.3, .28, .36), vec3(1), pow(ao, 1.35)); c += uFogSun * texture(uC, vUv).r; outC = vec4(min(c, 24.), 1); }` },
  bright: { vs: FULL, fs: POST + `void main() { vec3 c = vec3(0); for (int i = 0; i < 4; i++) { vec3 s = texture(uA, vUv + (vec2(i & 1, i >> 1) - .5) * uPx).rgb * uExposure; float l = max(s.r, max(s.g, s.b)); c += s * smoothstep(.95, 2.4, l) / (1. + l * .25); } outC = vec4(c * .25, 1); }` },
  shrink: { vs: FULL, fs: POST + `void main() { vec3 c = vec3(0); for (int i = 0; i < 4; i++) c += texture(uA, vUv + (vec2(i & 1, i >> 1) * 2. - 1.) * uPx * .5).rgb; outC = vec4(c * .25, 1); }` },
  grow: { vs: FULL, fs: POST + `void main() { vec3 c = texture(uA, vUv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 o = (vec2(i & 1, i >> 1) * 2. - 1.) * uPx; c += texture(uA, vUv + o).rgb + texture(uA, vUv + vec2(o.x, 0) * (i < 2 ? 1. : 0.) + vec2(0, o.y) * (i < 2 ? 0. : 1.)).rgb; } outC = vec4(c / 12. + texture(uB, vUv).rgb, 1); }` },
  final: { vs: FULL, fs: POST + `
uniform vec4 uFocus; // sharp from, sharp to, how fast it blurs, largest blur in pixels
uniform vec4 uFade, uFlash; uniform vec3 uRain; uniform vec4 uView; // rain, snow, wind; game rectangle for the vignette
float blurAt(float far) { return clamp(max((uFocus.x - far) / (uFocus.x * .55), (far - uFocus.y) * uFocus.z), 0., 1.); }
float distAt(vec2 uv) { float z = texture(uB, uv).r; return z >= 1. ? 90. : dot(worldAt(uv, z) - uEye, uFwd); }
void main() {
  float far = distAt(vUv), coc = blurAt(far); vec3 c = texture(uA, vUv).rgb;
  float turn = ign(gl_FragCoord.xy) * 6.2832; vec3 sum = c; float w = 1.;
  for (int i = 0; i < 14; i++) {
    float r = sqrt((float(i) + .5) / 14.), a = float(i) * 2.39996 + turn; vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uFocus.w * uPx;
    float d = distAt(uv), k = d < far - .4 ? blurAt(d) : min(coc, blurAt(d)); k = smoothstep(r - .25, r + .1, k);
    sum += texture(uA, uv).rgb * k; w += k;
  }
  c = sum / w * uExposure + texture(uC, vUv).rgb * .075;
  if (uRain.y > .02) for (int i = 0; i < 4; i++) { // snow: four sheets of flakes, the near ones larger and faster
    float k = float(i), s = 26. - k * 6.; vec2 q = vUv * vec2(uPx.y / uPx.x, 1.) * s + vec2(-uTime * uRain.z * (.5 + k * .3), uTime * (1.5 + k * .5)); q.x += sin(q.y * .7 + uTime * .6 + k) * .35;
    vec2 cell = floor(q), r = fract(sin(vec2(dot(cell, vec2(12.9, 78.2)), dot(cell, vec2(39.3, 11.1))) + k) * 4375.5); float d = length(fract(q) - .25 - r * .5);
    c = mix(c, vec3(.93, .96, 1.) * (.35 + .65 * dot(c, vec3(.4)) + .25), step(1. - uRain.y * .5, fract(r.x * 7. + r.y * 3.)) * smoothstep(.1 + k * .012, .03, d) * (.5 + k * .12));
  }
  if (uRain.x > .01) {
    for (int i = 0; i < 3; i++) { float k = float(i); vec2 q = vUv * vec2(uPx.y / uPx.x, 1.) * (9. + k * 7.); q.x += q.y * (.05 + .1 * uRain.z); float lane = floor(q.x * 5.), drop = fract(q.y * .5 + uTime * (3.2 + k * .7) + fract(sin(lane * 91.7 + k) * 437.5) * 9.), in_ = step(1. - min(uRain.x * .4, .42), fract(sin(lane * 12.9 + k * 7.) * 4375.)); c += vec3(.55, .65, .8) * .16 * in_ * smoothstep(.0, .22, drop) * smoothstep(.3, .22, drop) * smoothstep(.5, .1, abs(fract(q.x * 5.) - .5)); }
  }
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  float y = dot(c, vec3(.3, .59, .11)); c = mix(vec3(y), c, 1.06);
  vec2 v = (vUv - uView.xy) / uView.zw; c *= 1. - .26 * smoothstep(.35, 1.1, dot(v, v));
  c = mix(c, uFlash.rgb, uFlash.a); c = mix(c, uFade.rgb, uFade.a);
  outC = vec4(c + (ign(gl_FragCoord.xy + 17.) - .5) / 255., 1);
}` },
});
const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2DShadow;\n';
return Object.fromEntries(Object.entries(programs).map(([name, { vs, fs }]) => [name, { vs: HEAD + COMMON + vs, fs: HEAD + COMMON + LIGHT + fs }]));
})();
