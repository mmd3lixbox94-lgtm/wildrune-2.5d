// Indoors for the 2.5D view: the shells of houses, gyms and battle halls, and what stands in them. Loads after w3d-furniture.js and w3d-nature.js.
// A room is open towards the viewer and above, like a stage. Walls meet the map: the back wall's face is at z = 2, the sides at x = 0 and x = width.
const ROOMS = (() => {
const STYLES = {
  warm: { floor: MAT.PLANKS, floorC: '#b98553', wall: MAT.PAPER, wallC: '#ecd2ac', trim: '#8a5636', wood: MAT.WOOD, cap: '#4a3026' },
  cool: { floor: MAT.TILES, floorC: '#cfdadf', wall: MAT.PAPER, wallC: '#bdd5dc', trim: '#6f8798', wood: MAT.PLASTER, cap: '#2f3f4d' },
  stone: { floor: MAT.FLAGS, floorC: '#a6957b', wall: MAT.BRICK, wallC: '#a88c6e', trim: '#8d7760', wood: MAT.ROCK, cap: '#3a2f2a' },
};
const HIGH = 2.7;
// Which look a map has, from the art it already uses
const styleOf = id => { const art = MAPS[id].art ?? id; return art === 'gym' ? 'stone' : art === 'lab' ? 'cool' : 'warm'; };
const windowsOf = (id, w) => styleOf(id) === 'stone' ? [] : [...Array(w).keys()].filter(x => x % 4 === 2 && MAPS[id].rows[2][x] !== 'x');

function wallRun(m, s, from, to, holes) { // the back wall with real window openings, so the sun falls through them
  const lo = 1.02, hi = 2.08, half = .62, piece = (a, b, y, h) => { if (b - a > .001) m.box((a + b) / 2, y, 1.85, b - a, h, .3, { mat: s.wall, color: s.wallC }); };
  let x = from;
  for (const c of holes) {
    piece(x, c - half, 0, HIGH); piece(c - half, c + half, 0, lo); piece(c - half, c + half, hi, HIGH - hi); x = c + half;
    const W = { mat: s.wood, color: s.trim };
    for (const k of [-1, 1]) m.box(c + k * half, lo - .04, 2.01, .09, hi - lo + .1, .12, W);
    m.box(c, hi, 2.01, half * 2 + .2, .1, .14, W); m.box(c, lo - .1, 2.05, half * 2 + .28, .09, .26, W);
    m.box(c, lo, 1.86, .05, hi - lo, .05, W); m.box(c, (lo + hi) / 2, 1.86, half * 2, .05, .05, W);
    m.quad([c - half, lo, 1.74], [c + half, lo, 1.74], [c + half, hi, 1.74], [c - half, hi, 1.74], { mat: MAT.PANE, color: '#ffffff', uv: [0, 0, 1, 1] });
    for (const k of [-1, 1]) for (let i = 0; i < 4; i++) m.box(c + k * (half + .03 + i * .065), lo - .16, 2.1 + (i & 1) * .03, .075, hi - lo + .3, .05, { mat: MAT.CLOTH, color: s.floor === MAT.TILES ? '#8fb3c4' : '#b4564e' });
    m.rod([c - half - .36, hi + .16, 2.12], [c + half + .36, hi + .16, 2.12], .022, .022, { mat: MAT.METAL, color: '#5a4636' });
  }
  piece(x, to, 0, HIGH);
}
function shell(id) {
  const { rows } = MAPS[id], w = rows[0].length, h = rows.length, s = STYLES[styleOf(id)], m = mesh(), holes = windowsOf(id, w).map(x => x + .5), T = { mat: s.wood, color: s.trim };
  m.quad([0, 0, h], [w, 0, h], [w, 0, 2], [0, 0, 2], { mat: s.floor, color: s.floorC });
  m.box(w / 2, -.34, h + .06, w + .6, .33, .14, T); // the edge of the stage
  wallRun(m, s, -.3, w + .3, holes);
  for (const x of [-.15, w + .15]) m.box(x, 0, h / 2 + .9, .3, HIGH, h - 1.8, { mat: s.wall, color: s.wallC });
  for (const [y, hi, d] of [[0, .26, .07], [.95, .05, .05], [HIGH - .16, .16, .1]]) { // skirting, rail and cornice
    if (y !== .95 || s.floor === MAT.PLANKS) {
      let x = 0; for (const c of y === .95 ? holes : []) { m.box((x + c - .62) / 2, y, 2 + d / 2, c - .62 - x, hi, d, T); x = c + .62; }
      if (w - x > .01) m.box((x + w) / 2, y, 2 + d / 2, w - x, hi, d, T);
    }
    if (y !== .95 || s.floor === MAT.PLANKS) for (const k of [0, 1]) m.box(k ? w - d / 2 : d / 2, y, h / 2 + 1, d, hi, h - 2, T);
  }
  // dark caps where the walls are cut open
  m.box(w / 2, HIGH, 1.85, w + .6, .05, .32, { color: s.cap, mat: MAT.CLOTH }); for (const x of [-.15, w + .15]) m.box(x, HIGH + .001, h / 2 + .9, .32, .05, h - 1.8, { color: s.cap, mat: MAT.CLOTH });
  if (s.floor === MAT.FLAGS) for (const x of [0, w / 3, w * 2 / 3, w]) { const a = Math.min(w - .28, Math.max(.28, x)); m.box(a, 0, 2.12, .5, .3, .34, T); m.box(a, .3, 2.1, .38, HIGH - .55, .26, T); m.box(a, HIGH - .25, 2.12, .5, .25, .34, T); }
  // an unseen ceiling keeps the sun out, except through the windows
  m.quad([-3, HIGH, h + 5], [w + 3, HIGH, h + 5], [w + 3, HIGH, 1.7], [-3, HIGH, 1.7], { mat: MAT.SHADE });
  return m;
}
// A battle hall: wide stone (or wooden) room with pillars, tall windows and a trodden ring
function hall(style) {
  const s = STYLES[style], m = mesh(), T = { mat: s.wood, color: s.trim }, back = -21, side = 14.5, top = 12, at = [-9.6, -4.8, 0, 4.8, 9.6];
  m.quad([-side, 0, 11], [side, 0, 11], [side, 0, back], [-side, 0, back], { mat: s.floor, color: s.floorC });
  let x = -side; const B = { mat: s.wall, color: s.wallC }, piece = (a, b, y, h) => m.box((a + b) / 2, y, back - .5, b - a, h, 1, B);
  for (const c of at) {
    piece(x, c - .85, 0, top); piece(c - .85, c + .85, 0, 3.2); piece(c - .85, c + .85, 6.9, top - 6.9); x = c + .85;
    m.box(c, 3.05, back + .06, 2.1, .2, .3, T); m.box(c, 6.9, back + .06, 2.1, .25, .3, T); for (const k of [-1, 1]) m.box(c + k * .92, 3.2, back + .05, .18, 3.7, .22, T);
    m.box(c, 3.2, back - .4, .07, 3.7, .07, T); for (const y of [4.4, 5.6]) m.box(c, y, back - .4, 1.7, .07, .07, T);
    m.quad([c - .85, 3.2, back - .8], [c + .85, 3.2, back - .8], [c + .85, 6.9, back - .8], [c - .85, 6.9, back - .8], { mat: MAT.PANE, uv: [0, 0, 1, 1] });
  }
  piece(x, side, 0, top);
  for (const k of [-1, 1]) m.box(k * (side + .5), 0, -5, 1, top, 33, B);
  m.box(0, 0, back + .12, side * 2, .5, .24, T); m.box(0, 8, back + .12, side * 2, .4, .3, T);
  for (const k of [-1, 1]) for (const z of [-19, -13, -7]) { // pillars along both sides
    const a = k * 11.6; m.box(a, 0, z, 1.5, .5, 1.5, T); m.cyl(a, .5, z, .52, .46, 7.2, { ...T, sides: 18 }); m.box(a, 7.7, z, 1.5, .5, 1.5, T); m.box(a, 8.2, z, 1, 3.8, 1, B);
  }
  m.lathe(1.6, 0, -4, [[8.6, .004], [8.6, .05], [8.2, .05], [8.2, .004]], { sides: 64, ...T }); // the ring
  m.quad([-20, top, 14], [20, top, 14], [20, top, back - 1], [-20, top, back - 1], { mat: MAT.SHADE });
  return m;
}
function spikes(seed) { // stone hanging from a cave roof; the origin is at the roof
  const m = mesh(), r = seeded(seed * 17 + 3);
  for (let i = 0; i < 5; i++) { const a = r() * 6.28, d = i ? .25 + r() * .45 : 0, l = (i ? .7 : 1.7) * (.7 + r() * .6); m.lathe(Math.cos(a) * d, -l, Math.sin(a) * d, [[0, 0], [.05, l * .25], [.11, l * .6], [.3, l + .1]], { sides: 9, mat: MAT.ROCK, color: '#857d78' }); }
  return m;
}
return { shell, hall, spikes, styleOf, windowsOf };
})();
