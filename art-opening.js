// The opening film.
const { OPENING, drawOpening, legendSprite } = (() => {
const { paint, cached, mask, el, pg, cv, polar, burst, add, mark, flat, box, line, px, seam, both } = PAINT, WHITE = "#ffffff";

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


return { OPENING, drawOpening, legendSprite };
})();
