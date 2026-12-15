// Saves -----------------------------------------------------------------------------------------
const SAVE_KEY = 'wildrune-save', FILE_KEY = 'wildrune-file-choice', FX_KEY = 'wildrune-effects';
const MAX_SAVE = 200000, MAX_COINS = 999999, MAX_ITEM = 99, MAX_BOX = 300;

// Turns untrusted text into a fresh, fully checked game state, or throws an Error with a message for the player.
function readSave(text) {
  const need = (ok, why) => { if (!ok) throw new Error(why); };
  const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
  const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  const isObj = o => typeof o === 'object' && o !== null && !Array.isArray(o);
  need(typeof text === 'string' && text.length <= MAX_SAVE, 'It is too big to be a Wildrune save.');
  let s;
  try { s = JSON.parse(text); } catch { throw new Error('It is not a Wildrune save file.'); }
  need(isObj(s) && own(s, 'version'), 'It is not a Wildrune save file.');
  need(s.version === 1, 'It comes from a different version of Wildrune.');

  const badPlace = 'Its location is damaged.', badBag = 'Its bag is damaged.', badFlags = 'Its progress is damaged.';
  need(own(MAPS, s.map) && int(s.x, 0, 999) && int(s.y, 0, 999) && ['up', 'down', 'left', 'right'].includes(s.dir), badPlace);
  const map = MAPS[s.map];
  // A spot that a later version of the map has filled in must not cost the player their progress: start them in town.
  // A person's home tile is fine, enterMap moves them aside.
  const spot = WALKABLE.includes(map.rows[s.y]?.[s.x] ?? '#') ? { map: s.map, x: s.x, y: s.y } : { map: 'town', ...MAPS.town.start };

  need(typeof s.name === 'string' && /^[!-~]([ -~]{0,8}[!-~])?$/.test(s.name), 'Its player name is damaged.');
  need(int(s.coins, 0, MAX_COINS) && isObj(s.items), badBag);
  const items = {};
  for (const k in ITEMS) {
    need(!own(s.items, k) || int(s.items[k], 0, MAX_ITEM), badBag); // items newer than the save start at 0
    items[k] = s.items[k] ?? 0;
  }

  const trainers = Object.values(MAPS).flatMap(m => m.npcs).filter(n => n.trainer), flags = {};
  const known = ['starter', ...trainers.flatMap(n => n.gives ? [n.id, n.gives] : [n.id]), ...Object.values(MAPS).flatMap(m => m.boss ? [m.boss.flag] : [])];
  need(isObj(s.flags), badFlags);
  for (const k of Object.keys(s.flags)) {
    need(known.includes(k) && s.flags[k] === true, badFlags);
    flags[k] = true;
  }
  // A beaten trainer without their gift would block the story for good
  need(trainers.every(n => !n.gives || flags[n.id] === flags[n.gives]), badFlags);

  const readMon = m => {
    const bad = 'One of its Runekin is damaged.';
    need(isObj(m) && own(LINES, m.line) && own(NATURES, m.nature) && int(m.level, 1, MAX_LEVEL) && int(m.stage, 0, stageAt(m.level, m.line)), bad);
    const top = m.level === MAX_LEVEL ? xpFor(MAX_LEVEL, m.line) : xpFor(m.level + 1, m.line) - 1, oldTop = m.level === MAX_LEVEL ? oldXpFor(MAX_LEVEL) : oldXpFor(m.level + 1) - 1;
    need(int(m.xp, Math.min(xpFor(m.level, m.line), oldXpFor(m.level)), Math.max(top, oldTop)), bad);
    need(m.iv === undefined || Array.isArray(m.iv) && m.iv.length === 4 && m.iv.every(v => int(v, 0, 31)), bad);
    need(Array.isArray(m.moves) && int(m.moves.length, 1, 4) && m.moves.every(v => isObj(v) && own(MOVES, v.id) && int(v.pp, 0, MOVES[v.id].pp)), bad);
    need(new Set(m.moves.map(v => v.id)).size === m.moves.length, bad);
    const mon = { line: m.line, level: m.level, stage: m.stage, xp: Math.min(top, Math.max(xpFor(m.level, m.line), m.xp)), nature: m.nature, moves: m.moves.map(v => ({ id: v.id, pp: v.pp })), iv: m.iv ? [...m.iv] : newIvs() };
    need(int(m.hp, 0, stat(mon, 'hp')), bad);
    mon.hp = m.hp;
    return mon;
  };
  const badTeam = 'Its team is damaged.';
  need(Array.isArray(s.party) && s.party.length <= 6 && Array.isArray(s.box) && s.box.length <= MAX_BOX, badTeam);
  const party = s.party.map(readMon), box = s.box.map(readMon);
  if (s.starter === null) need(!party.length && !box.length && !flags.starter && !map.wild && !map.npcs.some(n => n.trainer), badTeam);
  else need(own(COUNTER, s.starter) && flags.starter && party.some(alive), badTeam);
  const rest = healerIn(s.rest) ? s.rest : undefined; // the last place the team was healed, where a lost battle sends you
  return { version: 1, name: s.name, ...spot, dir: s.dir, starter: s.starter, flags, coins: s.coins, items, party, box, ...(rest && { rest }) };
}
function healerIn(map) { return Object.hasOwn(MAPS, map ?? '') && MAPS[map].npcs.find(n => n.role === 'keeper' || n.role === 'healer'); }

const newGame = () => ({ version: 1, name: '', map: 'town', ...MAPS.town.start, dir: 'down', starter: null, flags: {}, coins: 200, items: Object.fromEntries(Object.keys(ITEMS).map(k => [k, 0])), party: [], box: [] });

// Loop and input --------------------------------------------------------------------------------
const KEYS = {
  up: ['arrowup', 'w'], down: ['arrowdown', 's'], left: ['arrowleft', 'a'], right: ['arrowright', 'd'],
  ok: ['z', ' ', 'enter', 'j'], back: ['x', 'escape', 'backspace', 'k'], run: ['x', 'shift'], menu: ['enter', 'escape', 'l'], bag: ['b'],
};
const USED = new Set([...Object.values(KEYS).flat(), 'm']);
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const TURN = { up: 'down', down: 'up', left: 'right', right: 'left' };
const held = new Set();
// S = saved state, P = player on the map, B = current battle
let ctx, S, P, B = null, npcs = [], view = () => {}, fade = 0, fadeColor = '#000', banner = '', bannerEnd = 0, grace = 0;
let tick = 0, due = 0, last = 0, wake = null;
let pressed = '', now = '', clicked = null, click = null, hover = null; // the waiting press and click, and this step's
let goal = null, busy = false; // who or what the player is walking to by mouse; true while a trainer walks up
let talking = false; // someone's words are appearing right now
let typing = null; // the text so far while the player types a name
const layers = [], steps = new MessageChannel();

const step = () => new Promise(r => { wake = r; });
const takeClick = () => { const c = click; click = null; return c; };
// A press or click lives for one step and is used up by whoever takes it, so it can never do two things.
const take = name => KEYS[name].includes(now) && (now = '', true);
const wait = async n => { while (n-- > 0) await step(); };
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// One step per browser task, so everything awaiting this step settles before the next one starts.
function runStep() {
  if (due < 1) return;
  due--; tick++;
  if (S && view === drawWorld) S.time = (S.time ?? START_HOUR * HOUR) + 1;
  dock?.step(view === drawWorld ? S : null, view === drawBattle ? B.weather : null);
  now = pressed; pressed = '';
  click = clicked; clicked = null;
  wander(view === drawWorld && !layers.length && !fade && !busy);
  const go = wake; wake = null;
  go?.();
  steps.port2.postMessage(0);
}
steps.port1.onmessage = runStep;

function frame(t) {
  requestAnimationFrame(frame);
  let n = (t - last) * .06;
  if (Math.abs(n - 1) < .1) n = 1; // near 60Hz: exactly one step a frame, so walking never judders
  last = t;
  deep = deepScene();
  draw();
  if (deep) drawDeep();
  else { if (world3d) world3d.hide(); applyEffects(); }
  document.body.classList.toggle('deep', deep);
  document.body.classList.toggle('bars', deep && layers.includes(cineBars));
  dock?.show(!!S && !!P && (view === drawWorld || view === drawBattle), layers.includes(cineBars));
  due = Math.min(due + n, 5);
  runStep();
}

function draw() {
  view();
  if (tick < bannerEnd) {
    drawWindow(ctx, 4, 4, textWidth(banner) + 16, 18);
    drawText(ctx, banner, 12, 9);
  }
  for (const l of layers) l();
  if (fade > 0) {
    ctx.globalAlpha = fade; ctx.fillStyle = fadeColor;
    if (deep) ctx.globalCompositeOperation = 'destination-out'; // the landscape behind fades by itself
    ctx.fillRect(0, 0, 240, 160);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
}

// The 2.5D view (w3d.js) draws places and battles as a real landscape or room behind this canvas. Without it, or with View on Classic, everything is drawn here.
const VIEW_KEY = 'wildrune-view', VIEWS = ['Classic', '2.5D', '2.5D high'];
const world3d = typeof W3D === 'undefined' ? null : W3D;
const dock = typeof DOCK === 'undefined' ? null : DOCK; // camera, time of day and weather
let deep = false, viewLevel = VIEWS[stored(VIEW_KEY)] ? +stored(VIEW_KEY) : 2;
const deepScene = () => !!world3d && !world3d.failed && viewLevel > 0 && !!S && !!P && (view === drawWorld || view === drawBattle);
const boxes = new WeakMap();
function solidBox(pic) { // the drawn part of a picture: left, top, right, bottom
  if (boxes.has(pic)) return boxes.get(pic);
  const w = pic.width, a = pic.getContext('2d').getImageData(0, 0, w, pic.height).data;
  let l = w, r = -1, t = pic.height, b = -1;
  for (let i = 3; i < a.length; i += 4) if (a[i] > 100) { const x = (i >> 2) % w, y = (i >> 2) / w | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  if (r < 0) return { l: 0, t: 0, r: w - 1, b: pic.height - 1 }; // still loading: ask again next time
  const box = { l, t, r, b };
  boxes.set(pic, box);
  return box;
}
// A battle picture whose top left corner belongs at x, y on the game screen
function battleCard(pic, x, y, side) { // the far side stands a little further off, so the HP panel leaves its feet free
  const b = solidBox(pic), low = b.b + 1, far = y < 0, k = far ? .84 : 1, s = world3d.stand(ctx.canvas, x + 48, y + low - (far ? 8 : 0), 96 * k, 96 * k), drop = side?.drop ?? 0;
  return { canvas: pic, ...s, x: s.x + (side?.dx ?? 0) * s.unit, lift: -((96 - low) * k + drop) * s.unit, white: side?.white ? 1 : 0, fire: side?.mon.line === 'fire' ? 1 : 0, foot: (b.r - b.l) / 96 * .42 * k, shadow: drop > 60 ? 0 : 1 };
}
const UPRIGHT = 1.2; // people are drawn a little taller, as the camera looks down on them
function worldCards() {
  const m = here(), cards = [], add = (pic, px, py, w, h, o = {}) => { const x = px / 16 + .5, z = py / 16 + .78; cards.push({ canvas: pic, x, z, w, h: h * UPRIGHT, ground: world3d.heightAt(S.map, x, z), ...o }); };
  for (const p of [...npcs, P]) add(personSprite(p.look, p.dir, p.frame), p.px, p.py, 1.12, 1.12 * 21 / 16);
  const lead = S.party.find(alive), pic = F && lead && !(F.x === P.x && F.y === P.y) && followerPic(lead, F.dir);
  if (pic) {
    const moving = F.px !== F.x * 16 || F.py !== F.y * 16, idle = tick % 260, hop = moving ? (tick >> 3) % 2 : idle < 12 ? Math.sin(idle / 12 * Math.PI) * 3 : 0;
    add(pic, F.px, F.py, pic.width / 15, pic.height / 15, { lift: hop / 16, z: F.py / 16 + .74 });
  }
  if (m.boss && !S.flags[m.boss.flag]) { const b = monSprite(m.boss.line, 0); if (b) add(b, m.boss.x * 16, m.boss.y * 16, 3, 3, { lift: -(95 - solidBox(b).b) / 32 * UPRIGHT + .06 * Math.sin(tick / 40), fire: m.boss.line === 'fire' ? 1 : 0 }); }
  return cards;
}
function drawDeep() {
  effects?.hide();
  const common = { hour: hour(), night: nightness(), dusk: duskness(), time: tick / 60, theme: S.map, calm: calm.matches, fade, fadeColor, quality: viewLevel, air: dock?.air, bolt: dock?.bolt, zoom: dock?.zoom };
  if (view === drawWorld) return world3d.frame(ctx.canvas, { ...common, kind: 'world', target: [P.px / 16 + .5, P.py / 16 + .5], hole: [P.px / 16 + .5, P.py / 16 + .78], sprites: worldCards() });
  const sprites = [];
  if (B.showTrainer && personPicture(B.trainer.id)) sprites.push(battleCard(personPicture(B.trainer.id), 136, -10));
  for (const [side, x, y, back] of [[B.foe, 136, -10, false], [B.me, 12, 16, true]]) if (!side.hide) sprites.push(battleCard(monSprite(side.mon.line, side.mon.stage, back), x, y, side));
  world3d.frame(ctx.canvas, { ...common, kind: 'battle', sprites, dim: B.dim, shake: calm.matches ? 0 : B.shake, flash: B.flash?.a > .02 ? B.flash : null });
}
// Screen effects are optional: with fx.js missing or failing, the plain canvas is the game.
let effects = typeof FX === 'undefined' ? null : FX, covered = -1; // covered = tick at which a full-screen list hid the scene
function applyEffects() {
  if (!effects) return;
  const scene = !S || covered === tick ? 'menu' : view === drawWorld ? 'world' : view === drawBattle ? 'battle' : 'cinematic';
  try {
    effects.apply(ctx.canvas, { scene, theme: S?.map ?? 'town', tick, night: S && P && outdoors() ? nightness() : 0, lights: scene === 'world' ? worldLights() : scene === 'battle' ? battleLights() : [] });
  } catch (e) {
    console.warn('Effects turned off:', e.message);
    try { effects.setLevel(0); } catch { /* nothing more to switch off */ }
    effects = null;
  }
}
function worldLights() {
  const [cx, cy] = camera(), m = here(), lights = [];
  const GLOW = { L: [8, -2, 40, '#ffd890'], c: [8, 6, 34, '#70d8ff'], ...(m.dark && { m: [8, 10, 22, '#90f0a0'] }) };
  for (let y = (cy >> 4) - 2; y <= (cy >> 4) + 12; y++) for (let x = (cx >> 4) - 2; x <= (cx >> 4) + 17; x++) {
    const g = GLOW[m.rows[y]?.[x]];
    if (g) lights.push({ x: x * 16 + g[0] - cx, y: y * 16 + g[1] - cy, r: g[2], color: g[3] });
  }
  if (m.dark) lights.unshift({ x: Math.round(P.px) - cx + 8, y: Math.round(P.py) - cy + 4, r: 84, color: '#ffe0b0' });
  return lights;
}
const battleLights = () => [[B.foe, 202, 40], [B.me, 40, 74]] // roughly where the tail flames are
  .filter(([s]) => !s.hide && s.mon.line === 'fire').map(([s, x, y]) => ({ x: x + s.dx, y: y + s.drop, r: 26 + 4 * s.mon.stage, color: '#ff9040' }));

function showBanner(text) { banner = text; bannerEnd = tick + 100; }
async function fadeTo(to, frames = 14, color = '#000') {
  fadeColor = color;
  const from = fade;
  for (let i = 1; i <= frames; i++) { fade = from + (to - from) * i / frames; await step(); }
}

// Text boxes and menus --------------------------------------------------------------------------
async function layer(drawIt, body) {
  layers.push(drawIt);
  const result = await body();
  layers.splice(layers.indexOf(drawIt), 1);
  return result;
}

function wrap(text, width) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = lines.at(-1) ? lines.at(-1) + ' ' + word : word;
    if (textWidth(longer) <= width) lines[lines.length - 1] = longer; else lines.push(word);
  }
  return lines;
}
function pages(text) {
  const lines = wrap(text, 222), out = [];
  while (lines.length) out.push(lines.splice(0, 3));
  return out;
}
// A window on the bottom strip. Over the landscape it floats clear of the screen's edges.
function stripWindow(x, w) { if (deep) drawWindow(ctx, x || 3, 109, w - (x ? 0 : 3) - (x + w === 240 ? 3 : 0), 50); else drawWindow(ctx, x, 112, w, 48); }
function drawBox(lines, chars = 999) {
  stripWindow(0, 240);
  lines.forEach((l, i) => { drawText(ctx, l.slice(0, Math.max(0, chars)), 9, 120 + i * 12); chars -= l.length; });
}

function drawSpeaker(who) {
  const face = who && portrait(who);
  if (!face) return;
  drawWindow(ctx, 4, 40, 72, 72);
  ctx.drawImage(face, 8, 44);
}

// auto = battle pace: moves on by itself, and one press skips it. who = id of the person speaking, for the portrait.
async function say(text, auto = false, who = null) {
  for (const lines of pages(text)) {
    const total = lines.join('').length;
    let shown = 0, age = 0;
    await layer(() => {
      drawSpeaker(who);
      drawBox(lines, shown);
      if (!auto && shown >= total && tick % 40 < 26) { ctx.fillStyle = '#d85040'; for (let i = 0; i < 3; i++) ctx.fillRect(226 + i, 149 + i, 5 - 2 * i, 1); }
    }, async () => {
      for (;;) {
        await step();
        const done = shown >= total;
        shown += TEXT_SPEEDS[textSpeed][1];
        talking = shown < total;
        if (done) age++;
        if (take('ok') || take('back') || takeClick()) {
          if (auto || done) return;
          shown = total;
          talking = false;
        }
        if (auto && age > 26 + total / 2) return;
      }
    });
  }
}
const tell = text => say(text, true);
const speak = (who, text) => say(text, false, who);

// Returns the chosen index, or -1 for back. away = clicking beside the menu goes back. Items are a label or [label, right-hand label]. info(index, top) draws extras.
async function choose(items, { x = 0, y = 0, w = 84, dy = 12, cols = 1, rows = 99, h, at = 0, back = true, away = back, info } = {}) {
  const strip = y === 112;
  if (deep && strip) { y -= 2; if (!x) { x = 3; w -= 3; } } // keeps the list inside the floating window
  const n = items.length, cw = (w - 8) / cols;
  let i = clamp(at, 0, n - 1), top = 0;
  rows = Math.min(rows, Math.ceil(n / cols));
  h ??= rows * dy + 8;
  const rowAt = p => {
    const c = Math.floor((p.x - x - 4) / cw), r = Math.floor((p.y - y - 4) / dy), k = (top + r) * cols + c;
    return c >= 0 && c < cols && r >= 0 && r < rows && k < n ? k : -1;
  };
  return layer(() => {
    const row = Math.floor(i / cols);
    top = clamp(top, row - rows + 1, row);
    strip ? stripWindow(x - (deep && x === 3 ? 3 : 0), w + (deep && x === 3 ? 3 : 0)) : drawWindow(ctx, x, y, w, h);
    for (let k = top * cols; k < Math.min(n, (top + rows) * cols); k++) {
      const [label, right] = [items[k]].flat(), tx = x + 5 + k % cols * cw;
      const ty = y + 4 + (Math.floor(k / cols) - top) * dy + Math.floor((Math.min(dy, 20) - 8) / 2);
      if (k === i) drawText(ctx, '>', tx, ty, '#c83828');
      drawText(ctx, label, tx + 8, ty);
      if (right) drawText(ctx, right, x + w - 7 - textWidth(right), ty);
    }
    info?.(i, top);
  }, async () => {
    for (;;) {
      await step();
      const move = (take('down') - take('up')) * cols + (cols > 1 ? take('right') - take('left') : 0);
      const to = cols > 1 ? i + move : (i + move + n) % n;
      if (to !== i && to >= 0 && to < n) { i = to; sfx('cursor'); }
      if (hover) { const k = rowAt(hover); hover = null; if (k >= 0) i = k; }
      const spot = takeClick();
      if (spot) {
        const k = rowAt(spot);
        if (k >= 0) { sfx('confirm'); return i = k; }
        if (away) return -1;
      }
      if (take('ok')) { sfx('confirm'); return i; }
      if (back && take('back')) return -1;
    }
  });
}

async function ask(text, options = ['Yes', 'No'], who = null) {
  const all = pages(text), end = all.pop();
  for (const p of all) await speak(who, p.join(' '));
  const w = Math.max(...options.map(textWidth)) + 22, h = options.length * 12 + 8;
  return layer(() => { drawSpeaker(who); drawBox(end); }, () => choose(options, { x: 240 - w, y: 112 - h, w, away: false }));
}

// Runekin and bag screens -----------------------------------------------------------------------
const alive = m => m.hp > 0;
const typeName = t => t[0].toUpperCase() + t.slice(1);
const hpColor = part => part > .5 ? '#48b850' : part > .2 ? '#e0a820' : '#d84030';
// A rounded dark track with a glossy fill: a light line on top, a darker one below.
function bar(x, y, w, part, color, h = 3) {
  const r = (c, a, b, i, j) => { ctx.fillStyle = c; ctx.fillRect(x + a, y + b, i, j); }, fill = part > 0 ? Math.max(1, Math.round(w * part)) : 0;
  const shade = k => '#' + [1, 3, 5].map(i => Math.round(Math.min(255, Math.max(0, parseInt(color.slice(i, i + 2), 16) * k + (k > 1 ? 40 : 0)))).toString(16).padStart(2, '0')).join('');
  r('#1e2238', 0, -1, w, h + 2); r('#1e2238', -1, 0, w + 2, h);
  r('#4a4458', 0, 0, w, h); r('#5c566a', 0, 0, w, 1);
  if (!fill) return;
  r(color, 0, 0, fill, h);
  r(shade(1.15), 0, 0, fill, 1);
  if (h > 2) r(shade(.72), 0, h - 1, fill, 1);
}

function drawMon(mon) {
  const line = LINES[mon.line], [up, down] = NATURES[mon.nature], ability = ABILITIES[line.ability], x = 96;
  drawWindow(ctx, 88, 0, 152, 160);
  ctx.drawImage(monSprite(mon.line, mon.stage), 146, -12);
  drawText(ctx, typeName(line.type), x, 7, TYPE_COLOR[line.type]);
  drawText(ctx, mon.nature + ' nature', x, 17);
  drawText(ctx, `HP ${mon.hp}/${stat(mon, 'hp')}`, x, 27);
  [['atk', 'Attack'], ['def', 'Defense'], ['spd', 'Speed']].forEach(([k, label], i) =>
    drawText(ctx, `${label} ${stat(mon, k)}`, x, 37 + i * 10, k === up ? '#c83828' : k === down ? '#3868c0' : undefined));
  drawText(ctx, mon.level < MAX_LEVEL ? `Next level: ${xpFor(mon.level + 1, mon.line) - mon.xp} XP` : 'Top level', x, 68);
  drawText(ctx, ability.name, x, 80, '#7848a0');
  wrap(ability.info, 138).forEach((l, i) => drawText(ctx, l, x, 90 + i * 10));
  mon.moves.forEach((m, i) => {
    const pp = `${m.pp}/${MOVES[m.id].pp}`;
    drawText(ctx, MOVES[m.id].name, x, 113 + i * 10, TYPE_COLOR[MOVES[m.id].type]);
    drawText(ctx, pp, 233 - textWidth(pp), 113 + i * 10);
  });
}

const pickMon = (list, opts) => choose(list.map(monName), { w: 88, h: 160, dy: 24, rows: 6, ...opts, info: (i, top) => {
  covered = tick;
  list.slice(top, top + 6).forEach((m, r) => {
    const y = 19 + r * 24, part = m.hp / stat(m, 'hp');
    drawText(ctx, 'Lv' + m.level, 13, y, '#606068');
    bar(42, y + 3, 38, part, hpColor(part));
  });
  if (opts?.back !== false) drawText(ctx, '< Back', 7, 147, '#707078', null);
  if (list.length > 6) drawText(ctx, `${i + 1}/${list.length}`, 81 - textWidth(`${i + 1}/${list.length}`), 147, '#707078', null);
  drawMon(list[i]);
} });

async function monstersScreen() {
  if (!S.party.length) return say('You have no Runekin yet.');
  for (let i = 0; (i = await pickMon(S.party, { at: i })) >= 0;) {
    if (i && await ask(`Make ${monName(S.party[i])} your lead Runekin?`) === 0) {
      S.party.unshift(...S.party.splice(i, 1));
      i = 0;
    }
  }
}

const ITEM_IDS = Object.keys(ITEMS);
const itemInfo = i => {
  const id = ITEM_IDS[i], coins = `Coins: ${S.coins}`;
  drawBox(id ? [ITEMS[id].info, `You have ${S.items[id]}.`, coins] : [coins]);
};
// The bag: only what the player has. Resolves to an item, or undefined.
async function pickItem(prev) {
  const have = ITEM_IDS.filter(id => S.items[id] > 0);
  if (!have.length) { await say('Your bag is empty.'); return; }
  const at = await choose([...have.map(id => [ITEMS[id].name, 'x' + S.items[id]]), 'Back'], { x: 128, y: 4, w: 112, at: Math.max(0, have.indexOf(prev)), info: i => itemInfo(ITEM_IDS.indexOf(have[i])) });
  return have[at];
}
// A salve or a revive herb on one Runekin of the team. Returns true if it was used.
async function useHeal(id) {
  const mon = S.party[await pickMon(S.party)], item = ITEMS[id];
  if (!mon) return false;
  const max = stat(mon, 'hp');
  if (item.revive && alive(mon)) { await say(`${monName(mon)} has not fainted.`); return false; }
  if (item.heal && !alive(mon)) { await say(`${monName(mon)} has fainted. A REVIVE HERB or a rest can help.`); return false; }
  const gain = item.revive ? Math.max(1, Math.floor(max * item.revive)) : Math.min(item.heal, max - mon.hp);
  if (!gain) { await say(`${monName(mon)} is already at full HP.`); return false; }
  S.items[id]--;
  mon.hp += gain;
  sfx('heal');
  await say(item.revive ? `${monName(mon)} woke up!` : `${monName(mon)} recovered ${gain} HP.`, !!B);
  return true;
}
async function bagScreen() {
  for (let id; (id = await pickItem(id));) {
    if (ITEMS[id].bind) await say('Throw it at a wild Runekin during a battle.');
    else if (id === 'hush') { S.items.hush--; hush = 150; sfx('confirm'); await say('The bell rings softly. Wild Runekin will keep away for a while.'); }
    else if (id === 'feather') {
      if (!outdoors()) { await say('You need open sky to use it.'); continue; }
      S.items.feather--;
      await say('The WAYFEATHER lifts you into the sky!');
      await fadeTo(1);
      enterMap('town', 32, 13, 'down');
      await fadeTo(0);
      return;
    } else if (S.party.length) await useHeal(id);
    else await say('You have no Runekin yet.');
  }
}

// Saving and loading ----------------------------------------------------------------------------
const saveText = () => JSON.stringify({ ...S, x: P.x, y: P.y, dir: P.dir });
function stored(key) { try { return localStorage.getItem(key); } catch { return null; } }

async function saveFile() {
  try {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([saveText()], { type: 'application/json' }));
    a.href = url; a.download = 'wildrune-save.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { return say('Sorry, your browser would not create the file.'); }
  // The page cannot see whether a download finished, so the player has to check
  await say('Your browser was asked to download wildrune-save.json. Check that it is in your downloads, and keep it somewhere safe.');
}

async function saveGame() {
  const text = saveText();
  try {
    localStorage.setItem(SAVE_KEY, text);
    if (localStorage.getItem(SAVE_KEY) !== text) throw new Error('not stored');
  } catch {
    if (await ask('NOT saved: this browser will not store data for the game. Download a save file instead?') === 0) await saveFile();
    return;
  }
  sfx('save');
  await say('Progress saved in this browser.');
  let choice = stored(FILE_KEY);
  if (!choice) {
    choice = await ask('Also download a save file each time? It keeps you safe if browser data is cleared.') === 0 ? 'yes' : 'no';
    try { localStorage.setItem(FILE_KEY, choice); } catch { /* asks again next time */ }
    if (choice === 'no') await say('OK. "Save file" is in the menu whenever you want one.');
  }
  if (choice === 'yes') await saveFile();
}

// Returns a checked game state, or null.
async function loadFile() {
  const input = document.getElementById('file');
  let file;
  input.value = '';
  input.onchange = () => { file = input.files[0] ?? null; };
  input.oncancel = () => { file = null; };
  input.click();
  await layer(() => drawBox(['Choose your wildrune-save.json file.', 'Press X to go back.']), async () => {
    while (file === undefined) { await step(); if (take('back')) file = null; }
  });
  input.onchange = input.oncancel = null;
  if (!file) return null;
  try {
    const state = readSave(file.size > MAX_SAVE ? null : await file.text());
    await say('Save file loaded! To keep it in this browser too, pick Save in the menu.');
    return state;
  } catch (e) {
    await say(`That file cannot be loaded. ${e.message} Nothing was changed.`);
    return null;
  }
}

// World -----------------------------------------------------------------------------------------
const here = () => MAPS[S.map];
const tileAt = (x, y) => here().rows[y]?.[x] ?? '#';
const npcAt = (x, y) => npcs.find(n => n.x === x && n.y === y);
// the boss takes up three tiles until it is caught
const bossAt = (x, y) => { const b = here().boss; return !!b && !S.flags[b.flag] && y === b.y && Math.abs(x - b.x) <= 1; };
const isOpen = (x, y) => WALKABLE.includes(tileAt(x, y)) && !npcAt(x, y) && !bossAt(x, y);
const place = (who, x, y, dir) => Object.assign(who, { x, y, dir, px: x * 16, py: y * 16, frame: 0, foot: 0 });

function enterMap(map, x, y, dir) {
  S.map = map;
  P = place({ look: PLAYER_LOOK }, x, y, dir);
  F = { x, y, px: P.px, py: P.py, dir }; // tucked under the player until the first step
  npcs = here().npcs.map(n => place({ ...n, home: n, left: 0 }, n.x, n.y, n.dir));
  busy = false;
  const n = npcAt(x, y); // they were out walking when the player took their place
  if (n) {
    const at = { x, y };
    for (const d of findPath(mayStand) ?? []) { at.x += DIRS[d][0]; at.y += DIRS[d][1]; }
    place(n, at.x, at.y, n.dir);
  }
  showBanner(here().name);
}

// People keep clear of the player, each other, and every warp and the tile next to it.
const mayStand = (x, y) => isOpen(x, y) && !(P.x === x && P.y === y) && !here().warps.some(w => Math.abs(w.x - x) + Math.abs(w.y - y) < 2);

// Runs every step: finishes steps already begun and, if allowed, lets people look around or start one.
function wander(allowed) {
  for (const n of npcs) {
    if (n.left) {
      n.left--;
      const [dx, dy] = DIRS[n.way];
      n.px = n.x * 16 - dx * n.left; n.py = n.y * 16 - dy * n.left;
      n.frame = n.left > 8 ? 1 + n.foot : 0;
    } else if (allowed && n !== goal && !n.trainer && !n.role && n.id !== 'guard' && Math.random() < 1 / 240) {
      n.dir = n.way = pick(Object.keys(DIRS));
      const x = n.x + DIRS[n.dir][0], y = n.y + DIRS[n.dir][1];
      if (Math.random() < .3 || Math.abs(x - n.home.x) > 2 || Math.abs(y - n.home.y) > 2 || !mayStand(x, y)) continue;
      n.x = x; n.y = y; n.foot ^= 1; n.left = 16;
    }
  }
}

function camera() {
  const W = here().rows[0].length * 16, H = here().rows.length * 16;
  return [W <= 240 ? (W - 240) / 2 : clamp(Math.round(P.px) - 112, 0, W - 240), H <= 160 ? (H - 160) / 2 : clamp(Math.round(P.py) - 72, 0, H - 160)];
}

// Day and night: one game hour is one real minute, so a whole day takes 24 minutes. The time is saved with the game.
const HOUR = 3600, START_HOUR = 9;
const hour = () => ((S?.time ?? START_HOUR * HOUR) % (24 * HOUR)) / HOUR;
// 0 by day, 1 at night, easing through dusk (18 to 21) and dawn (5 to 7)
function nightness() { const h = hour(); return h >= 21 || h < 5 ? 1 : h >= 18 ? (h - 18) / 3 : h < 7 ? 1 - (h - 5) / 2 : 0; }
const outdoors = (m = here()) => !m.dark && !m.rows.some(r => r.includes('W'));
function drawSky(night, dusk, height) { // night blue over everything outdoors, a warm glow at dusk
  if (dusk > 0) { ctx.fillStyle = `rgba(250,120,60,${(.16 * dusk).toFixed(3)})`; ctx.fillRect(0, 0, 240, height); }
  if (night > 0) { ctx.fillStyle = `rgba(12,16,56,${(.68 * night).toFixed(3)})`; ctx.fillRect(0, 0, 240, height); }
}
const duskness = () => { const h = hour(); return h >= 16.5 && h < 20.5 ? Math.sin((h - 16.5) / 4 * Math.PI) : 0; };

// The lead Runekin walks one tile behind the player. Its small sprite is its battle picture shrunk down, so it is clearly the same Runekin.
let hush = 0; // steps left on a HUSH BELL
let F = null; // { x, y, px, py, dir, steps }
const tiny = {};
function followerPic(mon, dir) {
  const key = mon.line + mon.stage + dir;
  if (tiny[key]) return tiny[key];
  const src = monSprite(mon.line, mon.stage, dir === 'up' && 'walk');
  if (!src) return null;
  const a = src.getContext('2d').getImageData(0, 0, src.width, src.height).data, sw = src.width, solid = (x, y) => a[(y * sw + x) * 4 + 3] > 100;
  let l = sw, r = -1, t = sw, b = -1;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < sw; x++) if (solid(x, y)) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  if (r < 0) return null; // its picture is still loading
  const s = Math.min((13 + mon.stage * 2) / (b - t + 1), 19 / (r - l + 1)), w = Math.max(1, Math.round((r - l + 1) * s)), h = Math.max(1, Math.round((b - t + 1) * s)), W2 = w + 2, H2 = h + 2;
  const c = makeCanvas(W2, H2), g = c.getContext('2d'), img = g.createImageData(W2, H2), on = new Uint8Array(W2 * H2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0, all = 0;
    for (let yy = Math.floor(t + y / s); yy < Math.ceil(t + (y + 1) / s); yy++) for (let xx = Math.floor(l + x / s); xx < Math.ceil(l + (x + 1) / s); xx++) { all++; if (solid(xx, yy)) n++; }
    if (n * 2 < all) continue; // mostly empty under this pixel
    const cx = Math.min(r, Math.floor(l + (x + .5) / s)), cy = Math.min(b, Math.floor(t + (y + .5) / s)), i = (cy * sw + cx) * 4, o = (y + 1) * W2 + x + 1;
    on[o] = 1; img.data.set(solid(cx, cy) ? [a[i], a[i + 1], a[i + 2], 255] : [40, 32, 56, 255], o * 4);
  }
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { // a dark outline keeps it readable this small
    const o = y * W2 + x;
    if (!on[o] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => x + dx >= 0 && x + dx < W2 && y + dy >= 0 && y + dy < H2 && on[(y + dy) * W2 + x + dx])) img.data.set([26, 20, 40, 255], o * 4);
  }
  g.putImageData(img, 0, 0);
  if (dir !== 'right') return tiny[key] = c;
  const m = makeCanvas(W2, H2), mg = m.getContext('2d');
  mg.translate(W2, 0); mg.scale(-1, 1); mg.drawImage(c, 0, 0);
  return tiny[key] = m;
}
function drawFollower() {
  const lead = S.party.find(alive);
  if (!F || !lead || (F.x === P.x && F.y === P.y)) return;
  const pic = followerPic(lead, F.dir);
  if (!pic) return;
  const moving = F.px !== F.x * 16 || F.py !== F.y * 16; // mid-step; asking per drawn frame made the trot flicker
  const idle = tick % 260, hop = moving ? (tick >> 3) % 2 : idle < 12 ? Math.round(Math.sin(idle / 12 * Math.PI) * 3) : 0; // trots while walking, now and then a happy hop
  const x = Math.round(F.px) + 8 - (pic.width >> 1), y = Math.round(F.py) + 15 - pic.height - hop;
  ctx.fillStyle = 'rgba(20,16,40,.3)';
  for (let k = -1; k <= 1; k++) ctx.fillRect(Math.round(F.px) + 8 - (pic.width >> 2) + Math.abs(k), Math.round(F.py) + 14 + k, (pic.width >> 1) - 2 * Math.abs(k), 1);
  ctx.drawImage(pic, x, y);
  if (tileAt(F.x, F.y) === 'w') drawGrassFront(ctx, F.x * 16, F.y * 16);
}

function drawWorld() {
  if (deep) { // only the marks above people's heads are left to draw
    ctx.clearRect(0, 0, 240, 160);
    for (const p of npcs) if (p.alert) { const s = world3d.screen([p.px / 16 + .5, 2.1, p.py / 16 + .78]), x = Math.round(s.x) - 8, y = Math.round(s.y) - 18; drawWindow(ctx, x, y, 16, 18); drawText(ctx, '!', x + 7, y + 5, '#d02818', null); }
    return;
  }
  const m = here(), [cx, cy] = camera();
  const x0 = Math.max(0, cx >> 4), x1 = Math.min(m.rows[0].length - 1, (cx + 239) >> 4), y0 = Math.max(0, cy >> 4), y1 = (cy + 159) >> 4;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 240, 160);
  ctx.save();
  ctx.translate(-cx, -cy);
  for (let y = y0; y <= Math.min(y1, m.rows.length - 1); y++) for (let x = x0; x <= x1; x++) drawGround(ctx, m.rows[y][x], x * 16, y * 16, tick, S.map);
  // Back to front. Buildings are 4 rows tall, so look past the bottom edge for them.
  for (let y = y0; y <= y1 + 4; y++) {
    for (const b of m.buildings ?? []) if (b.y + 3 === y) drawBuilding(ctx, b, b.x * 16, b.y * 16);
    if (typeof drawFeature === 'function') for (const v of m.features ?? []) if (v.y + (v.type === 'fountain' ? 2 : 1) === y) drawFeature(ctx, v, v.x * 16, v.y * 16, tick);
    if (F && Math.ceil(F.py / 16) === y) drawFollower();
    for (const p of [...npcs, P]) if (Math.ceil(p.py / 16) === y) {
      const px = Math.round(p.px), py = Math.round(p.py);
      ctx.drawImage(personSprite(p.look, p.dir, p.frame), px, py - 7);
      for (const gx of new Set([Math.floor(p.px / 16), Math.ceil(p.px / 16)])) if (tileAt(gx, y) === 'w') drawGrassFront(ctx, gx * 16, y * 16);
      if (p.alert) {
        drawWindow(ctx, px, py - 26, 16, 18);
        drawText(ctx, '!', px + 7, py - 21, '#d02818', null);
      }
    }
    const boss = m.boss && !S.flags[m.boss.flag] && m.boss.y === y && monSprite(m.boss.line, 0);
    if (boss) ctx.drawImage(boss, m.boss.x * 16 - 16, y * 16 - 34 + Math.round(Math.sin(tick / 40) * 1.5), 48, 48);
    if (m.rows[y]) for (let x = Math.max(0, x0 - 1); x <= Math.min(m.rows[0].length - 1, x1 + 1); x++) drawObject(ctx, m.rows[y][x], x * 16, y * 16, S.map, tick); // trees lean over their neighbours
  }
  ctx.restore();
  tint(ctx, m.tint, 240, 160);
  if (typeof drawAmbient === 'function') drawAmbient(ctx, S.map, tick, cx, cy);
  if (outdoors(m)) { drawSky(nightness(), duskness(), 160); drawWeather(CLASSIC_SKY[dock?.sky], 160); }
  if (m.dark && !effects?.level) { // the effects light the cave themselves
    const mid = Math.round(P.px) - cx + 8, eye = Math.round(P.py) - cy + 4;
    ctx.fillStyle = 'rgba(8,8,28,.3)';
    for (const r of [60, 88]) for (let y = 0; y < 160; y++) {
      const half = Math.round(Math.sqrt(Math.max(0, r * r - (y - eye) ** 2)));
      ctx.fillRect(0, y, Math.max(0, mid - half), 1);
      ctx.fillRect(mid + half, y, Math.max(0, 240 - mid - half), 1);
    }
  }
}

async function walk(who, dir, frames) {
  const [dx, dy] = DIRS[dir], fx = who.px, fy = who.py;
  let key = '', spot = null;
  const trail = who === P && F ? [F.px, F.py, fx, fy] : null; // the follower steps into the tile the player leaves
  if (trail) { if (F.x !== who.x || F.y !== who.y) F.dir = fx > F.px ? 'right' : fx < F.px ? 'left' : fy < F.py ? 'up' : 'down'; F.x = who.x; F.y = who.y; }
  who.dir = dir; who.x += dx; who.y += dy; who.foot ^= 1;
  for (let i = 1; i <= frames; i++) {
    who.px = fx + dx * 16 * i / frames; who.py = fy + dy * 16 * i / frames;
    if (trail) { F.px = trail[0] + (trail[2] - trail[0]) * i / frames; F.py = trail[1] + (trail[3] - trail[1]) * i / frames; }
    who.frame = i <= frames / 2 ? 1 + who.foot : 0;
    await step();
    key = now || key; spot = click || spot;
  }
  now = key; click = spot; // pressed mid-tile: act on it now
}

const dirOf = key => Object.keys(DIRS).find(d => KEYS[d].includes(key));
const heldDir = () => [...held].map(dirOf).filter(Boolean).at(-1); // the newest key wins
const warpAt = (x, y) => here().warps.find(w => w.x === x && w.y === y);

// Shortest way to the first tile where done(x, y) is true, as a list of directions; null if there is none.
function findPath(done) {
  const seen = new Set([P.x + ',' + P.y]), todo = [{ x: P.x, y: P.y, path: [] }];
  for (const { x, y, path } of todo) {
    if (done(x, y)) return path;
    for (const dir in DIRS) {
      const nx = x + DIRS[dir][0], ny = y + DIRS[dir][1], key = nx + ',' + ny;
      if (seen.has(key) || !isOpen(nx, ny) || (warpAt(nx, ny) && !done(nx, ny))) continue;
      seen.add(key);
      todo.push({ x: nx, y: ny, path: [...path, dir] });
    }
  }
  return null;
}

// What a click on the map means: { menu }, or done(x, y) for where to walk plus, for a person or sign, the target to use there.
function aim(spot) {
  const [cx, cy] = camera();
  let x = spot.x + cx, y = spot.y + cy, over = p => x >= p.px && x < p.px + 16 && y >= p.py - 7 && y < p.py + 16;
  if (deep) {
    const at = (a, h, b) => world3d.screen([a, h, b]), ground = world3d.onPlane(spot.x, spot.y, 1, 0);
    x = ground[0] * 16; y = ground[2] * 16;
    over = p => { const l = at(p.px / 16, 0, p.py / 16 + .78), r = at(p.px / 16 + 1, 1.6, p.py / 16 + .78); return spot.x >= l.x && spot.x < r.x && spot.y >= r.y && spot.y < l.y + 2; };
    const front = (z, l, r, top) => { const h = world3d.onPlane(spot.x, spot.y, 2, z); return h[0] >= l && h[0] < r && h[1] >= 0 && h[1] < top; }; // things that stand up hide the ground behind them
    const b = here().buildings?.find(b => front(b.y + 3.1, b.x, b.x + 5, 2.6)), sign = Object.keys(here().signs ?? {}).map(k => k.split(',').map(Number)).find(([a, c]) => front(c + .5, a, a + 1, 1.1));
    if (sign) { x = sign[0] * 16 + 8; y = sign[1] * 16 + 8; } else if (b) { x = b.x * 16 + 40; y = b.y * 16 + 56; }
  }
  const tx = Math.floor(x / 16), ty = Math.floor(y / 16);
  const target = npcs.find(over) ?? (here().signs?.[tx + ',' + ty] ? { x: tx, y: ty } : null);
  if (target) return { target, done: (a, b) => Math.abs(a - target.x) + Math.abs(b - target.y) === 1 && !warpAt(a, b) };
  if (over(P)) return { menu: true };
  const b = here().buildings?.find(b => tx >= b.x && tx < b.x + 5 && ty >= b.y && ty < b.y + 4); // a building means its door
  const [gx, gy] = b ? [b.x + 2, b.y + 3] : [tx, ty];
  return { done: (a, b) => a === gx && b === gy };
}

async function world() {
  let idle = true, path = [], done = null;
  const stop = () => { idle = true; path = []; goal = null; };
  for (;;) {
    if (now) { path = []; goal = null; }
    if (take('menu')) { await menu(); continue; }
    if (take('bag')) { await bagScreen(); continue; }
    if (take('ok')) { await interact(); continue; }
    const spot = takeClick();
    if (spot) {
      const to = aim(spot);
      stop();
      if (to.menu) { await menu(); continue; }
      path = findPath(to.done) ?? [];
      done = to.done;
      if (path.length || done(P.x, P.y)) goal = to.target ?? null; // they wait for the player
    }
    if (goal && !path.length) {
      P.dir = Object.keys(DIRS).find(d => P.x + DIRS[d][0] === goal.x && P.y + DIRS[d][1] === goal.y);
      stop();
      await interact();
      continue;
    }
    const auto = path.length > 0, dir = auto ? path.shift() : heldDir() ?? dirOf(now);
    if (!dir) { idle = true; P.frame = 0; await step(); continue; }
    if (idle && !auto && dir !== P.dir) { // a tap only turns
      P.dir = dir;
      await wait(6);
      if (heldDir() !== dir) continue;
    }
    idle = false;
    P.dir = dir;
    const x = P.x + DIRS[dir][0], y = P.y + DIRS[dir][1], warp = warpAt(x, y);
    if (warp?.need && ![].concat(warp.need).every(f => S.flags[f])) {
      P.frame = 0;
      await say(warp.deny);
      held.clear(); // a key still down must not ask again
      stop();
    } else if (!isOpen(x, y)) {
      P.frame = 0;
      await step();
      if (auto) {
        path = findPath(done) ?? [];
        if (!path.length) stop();
      }
    } else {
      await walk(P, dir, auto || KEYS.run.some(k => held.has(k)) ? 8 : 16); // mouse walks run
      if (await arrive(warp)) stop();
    }
  }
}

// Returns true if something happened there.
async function arrive(warp) {
  if (warp) {
    P.frame = 0;
    await fadeTo(1);
    enterMap(warp.to, warp.tx, warp.ty, P.dir);
    await fadeTo(0);
    return true;
  }
  for (const n of npcs) if (n.trainer && !S.flags[n.id] && sees(n)) { await trainerSpots(n); return true; }
  const wild = here().wild;
  if (hush > 0 && !--hush) await say('The HUSH BELL has gone quiet.');
  if (grace > 0) grace--;
  else if (wild && !hush && tileAt(P.x, P.y) === wild.tile && Math.random() < wild.rate) {
    const [lo, hi] = wild.levels;
    P.frame = 0;
    await fight([makeMon(pick(wild.night && nightness() > .5 ? wild.night : wild.lines), lo + Math.floor(Math.random() * (hi - lo + 1)))]);
    return true;
  }
}

// How many tiles ahead a trainer sees the player, or 0.
function sees(n) {
  const [dx, dy] = DIRS[n.dir];
  for (let i = 1; i <= 4; i++) {
    const x = n.x + dx * i, y = n.y + dy * i;
    if (P.x === x && P.y === y) return i;
    if (!isOpen(x, y)) return 0;
  }
  return 0;
}

async function trainerSpots(n) {
  const look = n.dir, far = sees(n) - 1;
  busy = true;
  P.frame = 0;
  n.alert = true;
  sfx('alert');
  await wait(40);
  n.alert = false;
  for (let i = 0; i < far; i++) await walk(n, look, 12);
  P.dir = TURN[look];
  if (!await challenge(n)) return;
  // Back to their post, so nobody is ever left standing in a path or on a saved position
  for (let i = 0; i < far; i++) await walk(n, TURN[look], 12);
  n.dir = look;
  busy = false;
}

// Returns false if the player lost.
async function challenge(n) {
  const t = n.trainer;
  if (t.talk) await talkScene(t.talk);
  await speak(n.id, `${t.name}: ${t.intro}`);
  if (!await fight(t.team.map(([line, level]) => makeMon(line === 'counter' ? COUNTER[S.starter] : line, level)), { ...t, look: n.look, id: n.id })) return false;
  S.flags[n.id] = true;
  if (n.gives) { S.flags[n.gives] = true; sfx('catch'); }
  if (n.gives === 'stone') await say('You received the ECHO STONE!');
  if (n.gives === 'badge') {
    await say('You earned the FERNHOLLOW BADGE!');
    await say('Word travels fast: the marsh warden on the west side of Route 1 will now let you into MISTMARSH.');
  }
  if (n.gives === 'emberbadge') await say('You earned the EMBER BADGE!');
  if (n.gives?.startsWith('shard')) await say(`You received a RUNE SHARD! (${['shard1', 'shard2', 'shard3'].filter(f => S.flags[f]).length} of 3)`);
  await speak(n.id, `${t.name}: ${t.after}`);
  return true;
}

async function bossFight(b) {
  cry(b.line, 0);
  await say('The ground shakes. IGNAROK rises from the magma!');
  const result = await fight([makeMon(b.line, b.level)]);
  if (result === 'caught') S.flags[b.flag] = true;
  else if (result) await say('IGNAROK sinks back into the magma. It will rise again...');
}

async function interact() {
  const x = P.x + DIRS[P.dir][0], y = P.y + DIRS[P.dir][1], n = npcAt(x, y), sign = here().signs?.[x + ',' + y];
  P.frame = 0;
  if (sign) return say(sign);
  if (bossAt(x, y)) return bossFight(here().boss);
  if (!n) return;
  const was = n.dir;
  n.dir = TURN[P.dir];
  if (n.role === 'prof') await professor();
  else if (n.role === 'keeper') await keeper();
  else if (n.role === 'healer') {
    if (S.party.length) { S.party.forEach(healMon); sfx('heal'); S.rest = S.map; }
    for (const line of n.lines) await speak(n.id, line);
  } else if (n.role === 'clerk') {
    await speak('clerk', 'Welcome to the SHOP! Take a look around.');
    await shop();
    await speak('clerk', 'Come again!');
  }
  else if (!n.trainer) for (const l of n.lines) await speak(n.id, l);
  else if (S.flags[n.id]) await speak(n.id, `${n.trainer.name}: ${n.trainer.after}`);
  else await challenge(n);
  n.dir = was;
}

async function professor() {
  if (S.starter) return speak('prof', 'Professor: ' + (
    S.flags.badge ? 'A badge already! Final forms awaken at level 18. Can you raise one of every kind?'
    : S.flags.stone ? 'The ECHO STONE! It opens the GYM on the east side of town. Rest your team before you go in.'
    : S.flags.ivo || S.flags.lia ? 'ECHO CAVE is at the north end of Route 1. The ECHO STONE should be deep inside, far to the north.'
    : 'Catch a few Runekin in the tall grass of Route 1, north of town. ECHO CAVE lies beyond it.'));
  await speak('prof', `Professor: There you are, ${S.name}! Three young Runekin are looking for a partner. Which one will you choose?`);
  const lines = Object.keys(COUNTER);
  for (let i = 0; ;) {
    i = await choose([...lines.map(l => LINES[l].names[0]), 'Not yet'], { x: 8, y: 20, w: 80, dy: 16, at: i, away: false, info: k => {
      if (!lines[k]) return;
      const line = LINES[lines[k]];
      drawWindow(ctx, 96, 8, 136, 96);
      ctx.drawImage(monSprite(lines[k], 0), 116, -15);
      drawText(ctx, `${typeName(line.type)} type`, 106, 78, TYPE_COLOR[line.type]);
      drawText(ctx, ABILITIES[line.ability].name, 106, 89);
    } });
    if (!lines[i]) return speak('prof', 'Professor: Take your time. Come back when you are ready.');
    cry(lines[i], 0);
    if (await ask(`${LINES[lines[i]].names[0]}, the ${lines[i].toUpperCase()} Runekin. Is this your partner?`, ['Yes', 'No'], 'prof') !== 0) continue;
    S.starter = lines[i];
    S.flags.starter = true;
    S.party.push(makeMon(lines[i], 5));
    S.items.rune += 5; S.items.salve += 2;
    sfx('catch');
    await say(`${monName(S.party[0])} joined you! You also received 5 RUNES and 2 SALVES.`);
    return speak('prof', 'Professor: Throw a RUNE at a weakened wild Runekin to bind it to you. Route 1 starts at the north gate. Good luck!');
  }
}

// The world map: only places and paths, never who is where.
const WORLD = [
  { id: 'town', x: 120, y: 132, color: '#e8b860', open: () => true },
  { id: 'route', x: 120, y: 92, color: '#78b048', open: () => S.flags.starter },
  { id: 'cave', x: 120, y: 48, color: '#8c7458', open: () => S.flags.starter },
  { id: 'mistmarsh', x: 54, y: 100, color: '#70a090', open: () => S.flags.badge },
  { id: 'cinderpeak', x: 46, y: 52, color: '#d06040', open: () => S.flags.badge },
  { id: 'hollow', x: 86, y: 24, color: '#a03020', open: () => ['shard1', 'shard2', 'shard3'].every(f => S.flags[f]) },
  { id: 'skyreach', x: 194, y: 64, color: '#90a8e0', open: () => S.flags.emberbadge },
];
const PATHS = [['town', 'route'], ['route', 'cave'], ['route', 'mistmarsh'], ['mistmarsh', 'cinderpeak'], ['cinderpeak', 'hollow'], ['route', 'skyreach']];
function drawWorldMap() {
  const at = id => WORLD.find(w => w.id === id), here = at(S.map) ?? at(MAPS[S.map].warps?.[0]?.to);
  ctx.fillStyle = '#d8c49a'; ctx.fillRect(0, 0, 240, 160);
  ctx.fillStyle = '#c8b086'; for (let i = 0; i < 60; i++) ctx.fillRect((i * 97) % 240, (i * 53) % 160, 2, 1); // paper grain
  ctx.strokeStyle = '#5c4630'; ctx.lineWidth = 2; ctx.strokeRect(3, 3, 234, 154); ctx.lineWidth = 1; ctx.strokeRect(7, 7, 226, 146);
  drawText(ctx, 'DARKSASIA', 10, 11, '#5c4630', '#e8d8b0');
  for (const [a, b] of PATHS) {
    const A = at(a), D = at(b), open = A.open() && D.open(), n = Math.hypot(D.x - A.x, D.y - A.y) / 3 | 0;
    ctx.fillStyle = open ? '#7a5a38' : '#a89878';
    for (let i = 0; i <= n; i++) if (open || i % 2 === 0) ctx.fillRect(Math.round(A.x + (D.x - A.x) * i / n) - 1, Math.round(A.y + (D.y - A.y) * i / n) - 1, 2, 2);
  }
  for (const w of WORLD) {
    const open = w.open(), name = MAPS[w.id].name;
    ctx.fillStyle = '#3c2c20'; ctx.fillRect(w.x - 7, w.y - 7, 14, 14);
    ctx.fillStyle = open ? w.color : '#9a9080'; ctx.fillRect(w.x - 6, w.y - 6, 12, 12);
    if (!open) { ctx.fillStyle = '#3c2c20'; ctx.fillRect(w.x - 2, w.y - 3, 5, 2); ctx.fillRect(w.x - 3, w.y - 1, 7, 5); ctx.fillStyle = '#d8c49a'; ctx.fillRect(w.x, w.y + 1, 1, 2); } // a padlock
    const tx = clamp(w.x - (textWidth(name) >> 1), 10, 230 - textWidth(name));
    drawText(ctx, name, tx, w.y + 9, open ? '#3c2c20' : '#8c8070', open ? '#e8d8b0' : '#d8c49a');
  }
  if (here && tick % 40 < 28) { // you are here
    ctx.fillStyle = '#d83828';
    for (let i = 0; i < 4; i++) ctx.fillRect(here.x - 3 + i, here.y - 16 + i, 7 - 2 * i, 1);
    ctx.fillRect(here.x - 3, here.y - 18, 7, 2);
  }
  drawText(ctx, 'Grey = locked', 230 - textWidth('Grey = locked'), 11, '#5c4630', '#e8d8b0');
}
async function mapScreen() {
  await layer(drawWorldMap, async () => { for (;;) { await step(); if (take('ok') || take('back') || take('menu') || takeClick()) return; } });
}

async function keeper() {
  await speak('keeper', 'Welcome to the REST HOUSE!');
  for (;;) {
    const i = await ask('How can I help you?', ['Heal', 'Storage', 'Leave'], 'keeper');
    if (i === 0) {
      if (!S.party.length) { await speak('keeper', 'You have no Runekin yet. See the Professor in the LAB.'); continue; }
      S.party.forEach(healMon);
      sfx('heal');
      S.rest = S.map;
      await speak('keeper', 'Your Runekin are fully rested.');
    } else if (i === 1) await storage();
    else return speak('keeper', 'Take care out there!');
  }
}

async function shop() {
  for (let i = 0; ;) {
    i = await choose([...ITEM_IDS.map(id => [ITEMS[id].name, '' + ITEMS[id].price]), 'Done'], { x: 128, y: 4, w: 112, at: i, info: itemInfo });
    const id = ITEM_IDS[i];
    if (!id) return;
    if (S.coins < ITEMS[id].price) await say('You do not have enough coins.');
    else if (S.items[id] >= MAX_ITEM) await say('Your bag cannot hold any more of those.');
    else { S.coins -= ITEMS[id].price; S.items[id]++; }
  }
}

async function storage() {
  for (let i = 0; ;) {
    if (!S.box.length) return say('Storage is empty. New Runekin come here when your team of 6 is full.');
    i = await pickMon(S.box, { at: i });
    if (i < 0) return;
    const mon = S.box[i];
    if (S.party.length < 6) {
      S.box.splice(i, 1);
      S.party.push(mon);
    } else {
      await say(`Your team is full. Who should swap places with ${monName(mon)}?`);
      const j = await pickMon(S.party);
      if (j < 0) continue;
      const out = S.party[j];
      healMon(out);
      S.box[i] = out;
      S.party[j] = mon;
      await say(`${monName(out)} went to storage.`);
    }
    healMon(mon);
    await say(`${monName(mon)} joined your team.`);
  }
}

const LEVELS = ['Off', 'Low', 'Medium', 'High'];
const TEXT_SPEEDS = [['Slow', 1], ['Normal', 2], ['Fast', 4], ['Instant', 999]], TEXT_KEY = 'wildrune-text-speed';
let textSpeed = [0, 1, 2, 3].includes(+stored(TEXT_KEY)) && stored(TEXT_KEY) !== null ? +stored(TEXT_KEY) : 1;
async function settings(x = 62, y = 30) {
  for (let i = 0; ;) {
    const rows = [['Sound', LEVELS[soundLevel()]], ...(effects ? [['Effects', effects.levels[effects.level]]] : []), ...(world3d && !world3d.failed ? [['View', VIEWS[viewLevel]]] : []), ['Text', TEXT_SPEEDS[textSpeed][0]], 'Back'];
    i = await choose(rows, { x, y, w: 104, at: i });
    const name = rows[i]?.[0], sub = { x: x + 24, y: y + 12 };
    if (name === 'Sound') {
      const level = await choose(LEVELS, { ...sub, at: soundLevel() });
      if (level >= 0) { setSound(level); sfx('confirm'); }
    } else if (name === 'Effects') {
      const level = await choose(effects.levels, { ...sub, at: effects.level });
      if (level >= 0) {
        effects.setLevel(level);
        try { localStorage.setItem(FX_KEY, String(level)); } catch { /* remembered for this visit only */ }
      }
    } else if (name === 'View') {
      const v = await choose(VIEWS, { ...sub, at: viewLevel });
      if (v >= 0) {
        viewLevel = v;
        try { localStorage.setItem(VIEW_KEY, String(v)); } catch { /* remembered for this visit only */ }
      }
    } else if (name === 'Text') {
      const s = await choose(TEXT_SPEEDS.map(t => t[0]), { ...sub, at: textSpeed });
      if (s >= 0) {
        textSpeed = s;
        try { localStorage.setItem(TEXT_KEY, String(s)); } catch { /* remembered for this visit only */ }
      }
    } else return;
  }
}
async function menu() {
  P.frame = 0;
  sfx('confirm');
  for (let i = 0; ;) {
    const rows = ['Runekin', 'Bag', 'Map', 'Save', 'Save file', 'Settings', 'Close'];
    i = await choose(rows, { x: 146, y: 4, w: 94, at: i, info: () => {
      drawWindow(ctx, 4, 128, 112, 28);
      drawText(ctx, S.name, 11, 133);
      drawText(ctx, `Coins: ${S.coins}`, 11, 144);
    } });
    if (i === 0) await monstersScreen();
    else if (i === 1) await bagScreen();
    else if (i === 2) await mapScreen();
    else if (i === 3) return saveGame();
    else if (i === 4) return saveFile();
    else if (i === 5) await settings(40, 30);
    else return;
  }
}

// Battle ----------------------------------------------------------------------------------------
const xpPart = mon => (mon.xp - xpFor(mon.level, mon.line)) / (xpFor(mon.level + 1, mon.line) - xpFor(mon.level, mon.line));
const sideOf = mon => ({ ...newSide(mon), hp: mon.hp, xp: xpPart(mon), dx: 0, drop: 0, white: false, hide: true });
const nameOf = side => (side === B.me ? '' : B.trainer ? 'Foe ' : 'Wild ') + monName(side.mon);

function drawSide(side, x, y, back) {
  if (side.hide) return;
  let img = monSprite(side.mon.line, side.mon.stage, back);
  if (side.white) img = silhouette(img, '#f8f8f8');
  const h = img.height - side.drop;
  if (h > 0) ctx.drawImage(img, 0, 0, img.width, h, x + Math.round(side.dx), y + side.drop, img.width, h);
}
function drawInfo(side, x, y, own) {
  if (side.hide) return;
  const max = stat(side.mon, 'hp'), lv = 'Lv' + side.mon.level, more = own && deep ? 4 : 0, barY = y + (own ? 15 + more / 2 : 19); // more: taller over the landscape, where there is room
  drawWindow(ctx, x, y, 104, own ? 32 + more : 30);
  drawText(ctx, monName(side.mon), x + 7, y + 5);
  drawText(ctx, lv, x + 97 - textWidth(lv), y + 5);
  drawText(ctx, 'HP', x + 7, barY - 2, '#a06820', null);
  bar(x + 24, barY, 72, side.hp / max, hpColor(side.hp / max));
  if (!own) return;
  const hp = `${Math.ceil(side.hp)}/${max}`;
  drawText(ctx, hp, x + 97 - textWidth(hp), y + 18 + more);
  bar(x + 8, y + 27 + more, 88, side.xp, '#3890d8', 1);
}
// The battle scene is built from the zone's own map tiles, so a fight looks like the place you walked in.
const scenes = {};
// a zone's colour wash: multiply keeps the pixels and shifts the mood
function tint(g, color, w, h) {
  if (!color) return;
  g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
}
function battleScene(theme) {
  const m = MAPS[theme] ?? MAPS.route, c = makeCanvas(240, 112), g = c.getContext('2d'), wild = m.wild?.tile;
  drawBattleBack(g, theme);
  if (!m.dark && look(theme) !== 'gym' && !outdoors(m)) return c; // indoors keeps the plain room
  if (outdoors(m)) for (let i = 0; i < 19; i++) drawObject(g, 'T', i * 14 - 10 + i * 7 % 5, 30 + i * 5 % 7, theme, 0); // a tree line on the horizon
  const good = m.dark ? '_mycoy' : look(theme) === 'gym' ? 'f' : 'w.,glmyb';
  let best = [0, 0], top = -1e9; // the piece of this map with the most open ground; the wild tile counts double
  for (let y = 0; y + 4 <= m.rows.length; y++) for (let x = 0; x + 15 <= m.rows[0].length; x++) {
    let n = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 15; i++) { const t = m.rows[y + j][x + i]; n += t === wild ? 2 : good.includes(t) ? 1 : -4; }
    if (n > top) { top = n; best = [x, y]; }
  }
  g.save(); g.translate(-best[0] * 16, 48 - best[1] * 16);
  const each = fn => { for (let j = 0; j < 5; j++) for (let i = 0; i < 15; i++) { const t = m.rows[best[1] + j]?.[best[0] + i]; if (t) fn(t, (best[0] + i) * 16, (best[1] + j) * 16); } };
  each((t, x, y) => drawGround(g, t, x, y, 0, theme));
  each((t, x, y) => drawObject(g, t, x, y, theme, 0));
  g.restore();
  tint(g, m.tint, 240, 112);
  g.fillStyle = 'rgba(20,16,40,.3)'; // a soft ground shadow under each Runekin
  for (const [x, y, rx, ry] of [[184, 76, 44, 9], [60, 108, 58, 12]]) for (let k = -ry; k <= ry; k++) { const half = Math.round(rx * Math.sqrt(1 - (k / ry) ** 2)); g.fillRect(x - half, y + k, half * 2, 1); }
  return c;
}
const WEATHER_SAYS = { rain: 'Rain is falling! Water moves are stronger, fire moves weaker.', storm: 'A storm is raging! Storm moves are stronger.', sun: 'The sun is blazing! Fire moves are stronger.' };
function pickWeather() {
  if (!outdoors()) return null;
  const r = Math.random();
  return r < .14 ? 'rain' : r < .24 ? 'storm' : r < .36 && nightness() < .5 ? 'sun' : null;
}
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const CLASSIC_SKY = { sunny: 'sun', cloudy: 'cloudy', overcast: 'overcast', drizzle: 'rain', rain: 'rain', thunder: 'storm', storm: 'storm', fog: 'fog', snow: 'snow' };
// h: how much of the screen is open air
function drawWeather(w, h = 112) {
  if (w === 'fog' || w === 'cloudy' || w === 'overcast') { ctx.fillStyle = w === 'fog' ? 'rgba(200,210,222,.42)' : 'rgba(60,72,92,.2)'; ctx.fillRect(0, 0, 240, h); return; }
  if (w === 'snow') {
    ctx.fillStyle = 'rgba(206,220,244,.2)'; ctx.fillRect(0, 0, 240, h); ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 60; i++) ctx.fillRect(Math.round((i * 97 + Math.sin(tick / 40 + i) * 8 + tick * .2) % 240), Math.round((i * 61 + tick * (.4 + i % 3 * .2)) % h), 1 + (i & 1), 1 + (i & 1));
    return;
  }
  if (w === 'sun') {
    ctx.fillStyle = 'rgba(255,196,110,.1)'; ctx.fillRect(0, 0, 240, h);
    for (let i = 0; i < 12; i++) { ctx.fillStyle = `rgba(255,244,190,${(.35 + .3 * Math.sin(tick / 20 + i)).toFixed(2)})`; ctx.fillRect(Math.round((i * 53 + tick * .3) % 240), Math.round((i * 29 + Math.sin(tick / 30 + i) * 6 + h - 6) % (h - 6)), 1, 1); }
    return;
  }
  if (!w) return;
  const storm = w === 'storm', speed = storm ? 6 : 4;
  ctx.fillStyle = storm ? 'rgba(14,16,44,.5)' : 'rgba(34,52,90,.26)'; ctx.fillRect(0, 0, 240, h);
  ctx.fillStyle = 'rgba(206,222,255,.6)';
  for (let i = 0; i < (storm ? 70 : 44); i++) { // slanted streaks, and a tiny splash where each lands
    const x = (i * 97 + tick * speed * .5) % 260 - 10, y = (i * 61 + tick * speed) % (h + 12) - 12;
    for (let k = 0; k < 4; k++) ctx.fillRect(Math.round(x - k * .5), Math.round(y + k), 1, 1);
    if (y > h - 12) ctx.fillRect(Math.round(x) - 1, h - 4, 3, 1);
  }
  const t = tick % 320; // lightning now and then
  if (storm && !calm.matches && (t < 3 || t > 7 && t < 10)) { ctx.fillStyle = 'rgba(236,240,255,.4)'; ctx.fillRect(0, 0, 240, h); }
}
function drawBattle() {
  if (deep) { // w3d.js draws the field, the Runekin and the weather
    ctx.clearRect(0, 0, 240, 160);
    if (B.chains) drawChains();
    drawParts();
    return drawBattlePanels();
  }
  ctx.save();
  if (B.shake > 0) ctx.translate(tick % 4 < 2 ? 2 : -2, tick % 6 < 3 ? 1 : 0);
  ctx.drawImage(scenes[S.map] ??= battleScene(S.map), 0, 0);
  if (outdoors()) drawSky(nightness() * .8, duskness(), 112);
  if (B.dim > .02) { ctx.fillStyle = `rgba(14,8,28,${B.dim})`; ctx.fillRect(-4, -4, 248, 120); } // the strongest moves darken the field
  if (B.showTrainer) ctx.drawImage(personPicture(B.trainer.id) || personSprite(B.trainer.look, 'down', 0), 136, -10);
  drawSide(B.foe, 136, -10, false);
  if (B.chains) drawChains();
  drawSide(B.me, 12, 16, true); // feet on the text box: every back picture fits 96 wide and 70 tall
  drawParts();
  ctx.restore();
  const air = B.weather ?? (outdoors() ? CLASSIC_SKY[dock?.sky] : null);
  if (air) drawWeather(air);
  drawBattlePanels();
}
function drawBattlePanels() {
  drawInfo(B.foe, 8, 10, false);
  drawInfo(B.me, 130, deep ? 72 : 79, true);
  if (B.rune) drawRune(ctx, Math.round(B.rune.x), Math.round(B.rune.y), B.rune.open);
  stripWindow(0, 240);
}

async function sendOut(side, text) {
  const from = side === B.me ? -100 : 100;
  side.hide = false;
  cry(side.mon.line, side.mon.stage);
  for (let i = 12; i >= 0; i--) { side.dx = from * i / 12; await step(); }
  await tell(text);
}
async function switchIn(mon) {
  B.me = sideOf(mon);
  await sendOut(B.me, `Go, ${monName(mon)}!`);
}

// Moves the HP bars to the real values.
async function drain() {
  while ([B.me, B.foe].some(s => s.hp !== s.mon.hp)) {
    for (const s of [B.me, B.foe]) {
      const by = stat(s.mon, 'hp') / 40;
      s.hp = Math.abs(s.mon.hp - s.hp) <= by ? s.mon.hp : s.hp + Math.sign(s.mon.hp - s.hp) * by;
    }
    await step();
  }
}


// ---- move effects: each move has a short frame-by-frame script that spawns particles ----
const rr = (a, b) => a + Math.random() * (b - a);
const fxAt = side => side === B.me ? { x: 60, y: 76 } : { x: 184, y: 44 }; // the middle of each Runekin
const part = o => B.parts.push({ trail: false, vx: 0, vy: 0, ay: 0, drag: 1, life: 0, max: 12, size: 2, kind: 'dot', color: '#fff', ...o });
const between = (A, D, k, arc = 0) => ({ x: A.x + (D.x - A.x) * k, y: A.y + (D.y - A.y) * k - Math.sin(k * Math.PI) * arc });
const spray = (P, n, colors, o = {}) => {
  for (let i = 0; i < n; i++) {
    const a = rr(0, Math.PI * 2), s = rr(o.min ?? .8, o.speed ?? 2.5);
    part({ x: P.x + rr(-3, 3), y: P.y + rr(-3, 3), vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up ?? 0), ay: o.ay ?? 0, drag: o.drag ?? .9, max: Math.round(rr(10, o.max ?? 18)), size: o.size ?? 2, kind: o.kind ?? 'dot', color: pick(colors) });
  }
};
const ring = (P, color, grow = 1.6, max = 12, r = 3) => part({ x: P.x, y: P.y, kind: 'ring', color, grow, max, r });
const bolt = (x, y, x2, y2, color = '#fff070', max = 7) => part({ x, y, x2, y2, kind: 'bolt', color, max, seed: Math.random() * 1e4 });
const flash = (c, a) => { B.flash = { c, a }; };
const FXC = { fire: ['#f8d050', '#f08830', '#e04820', '#fff0a0'], water: ['#68b8f8', '#a8e0ff', '#ffffff', '#3888d8'], leaf: ['#78c850', '#a8e070', '#408838', '#d8f0a0'],
  storm: ['#fff070', '#ffffff', '#f8d838', '#a0d8ff'], stone: ['#a08868', '#806850', '#c8b090', '#5c4a3a'], plain: ['#ffffff', '#f8f0d0', '#fff8a0'] };
// a projectile from start to start + dur; hit() runs on the frame after it lands
const fly = (t, A, D, start, dur, arc, each, hit) => { const k = (t - start) / dur; if (k >= 0 && k <= 1) { const P = between(A, D, k, arc); each(P, k); part({ ...P, vx: rr(-.3, .3), vy: rr(-.3, .3), size: 2, max: 8, color: pick(B.fxc), trail: true }); } if (t === start + dur + 1) hit?.(); };
const stream = (t, A, D, until, colors, size, reach) => { if (t < until) for (let i = 0; i < 5; i++) part({ x: A.x + rr(-4, 4), y: A.y + rr(-4, 4), vx: (D.x - A.x) / reach + rr(-.5, .5), vy: (D.y - A.y) / reach + rr(-.5, .5), size, max: reach + 2, color: pick(colors) }); };
const fireball = P => { part({ ...P, size: 4, max: 2, color: '#fff0a0', glow: '#f08830' }); part({ ...P, vx: rr(-.4, .4), vy: rr(-.9, -.2), color: pick(FXC.fire), max: 9 }); };
const MOVE_FX = {
  bump: { len: 10, run: (t, A, D) => { if (t === 4) { part({ ...D, kind: 'star', color: '#fff8d0', max: 9 }); spray(D, 8, FXC.plain); } } },
  dash: { len: 12, run: (t, A, D) => {
    if (t < 8) for (let i = 0; i < 3; i++) { const P = between(A, D, rr(0, .7)); part({ x: P.x, y: P.y + rr(-14, 14), vx: (D.x - A.x) / 6, vy: (D.y - A.y) / 6, kind: 'streak', color: '#ffffff', max: 5 }); }
    if (t === 8) { part({ ...D, kind: 'star', color: '#ffffff', max: 10 }); spray(D, 10, FXC.plain, { speed: 3 }); } } },
  cinder: { len: 26, run: (t, A, D) => { for (let j = 0; j < 3; j++) fly(t, A, D, j * 4, 12, 16, fireball, () => { spray(D, 9, FXC.fire, { up: .6 }); ring(D, '#f08830'); }); } },
  flame: { len: 22, run: (t, A, D) => {
    stream(t, A, D, 14, FXC.fire, 3, 10);
    if (t > 10 && t < 20) spray({ x: D.x + rr(-10, 10), y: D.y + rr(-8, 8) }, 3, FXC.fire, { up: 1, speed: 1.5 });
    if (t === 14) { ring(D, '#f8d050', 2); flash('#f08830', .25); } } },
  inferno: { len: 30, run: (t, A, D) => {
    if (t < 24) for (let i = 0; i < 2; i++) { const a = t * .5 + i * Math.PI; part({ x: D.x + Math.cos(a) * 26, y: D.y + 22 + Math.sin(a) * 7, vy: -rr(1, 2), size: 3, max: 14, color: pick(FXC.fire) }); }
    if (t === 22) { spray(D, 24, FXC.fire, { speed: 3.5, size: 3 }); ring(D, '#fff0a0', 2.4, 14); ring(D, '#e04820', 1.6, 14); flash('#f08830', .45); B.shake = 10; } } },
  skyfire: { len: 34, run: (t, A, D) => {
    for (let j = 0; j < 4; j++) fly(t, { x: D.x + 70 - j * 40, y: -24 }, D, j * 6, 10, 0, P => { part({ ...P, size: 5, max: 2, color: '#fff0a0', glow: '#e04820' }); for (let i = 0; i < 2; i++) part({ ...P, vx: rr(-.6, .6), vy: rr(-1, 0), color: pick(FXC.fire), max: 10, size: 3 }); },
      () => { spray(D, 14, FXC.fire, { speed: 3.2, size: 3 }); ring(D, '#f8d050', 2.2); B.shake = 8; if (j === 3) flash('#f8a040', .55); }); } },
  jet: { len: 20, run: (t, A, D) => {
    stream(t, A, D, 13, FXC.water, 2, 7);
    if (t > 7 && t < 17) spray({ x: D.x + rr(-6, 6), y: D.y + rr(-4, 4) }, 4, FXC.water, { up: 2.2, ay: .3, drag: .97, speed: 1.8 });
    if (t === 9) ring(D, '#a8e0ff', 2); } },
  riptide: { len: 30, run: (t, A, D) => {
    fly(t, A, D, 0, 8, 0, P => { part({ ...P, size: 5, max: 2, color: '#a8e0ff', glow: '#3888d8' }); part({ ...P, color: pick(FXC.water), max: 8 }); });
    if (t >= 9 && t < 26) for (let i = 0; i < 3; i++) { const a = t * .55 + i * 2.1, r = 26 - (t - 9); part({ x: D.x + Math.cos(a) * r, y: D.y + Math.sin(a) * r * .6, vx: -Math.sin(a) * 1.5, vy: Math.cos(a), size: 2, max: 8, color: pick(FXC.water) }); }
    if (t === 26) { spray(D, 16, FXC.water, { up: 2, ay: .3, drag: .97, speed: 2.5 }); ring(D, '#ffffff', 2); } } },
  abyss: { len: 32, run: (t, A, D) => {
    if (t === 0) part({ x: D.x, y: D.y, kind: 'wave', color: '#3888d8', max: 30 });
    if (t < 26) part({ x: D.x + rr(-40, 40), y: D.y + 30, vy: -rr(1, 2.5), size: rr(2, 4) | 0, max: 16, color: '#d8f4ff' });
    if (t === 15) { spray(D, 22, FXC.water, { up: 2.5, ay: .3, drag: .97, speed: 3 }); flash('#3888d8', .35); B.shake = 8; } } },
  dart: { len: 24, run: (t, A, D) => { for (let j = 0; j < 3; j++) fly(t, { x: A.x, y: A.y + j * 6 - 6 }, D, j * 3, 10, 6, P => part({ ...P, kind: 'leaf', max: 2, color: '#78c850' }), () => spray(D, 6, FXC.leaf, { kind: 'leaf', ay: .1 })); } },
  root: { len: 34, run: (t, A, D) => {
    if (t < 12) for (let i = 0; i < 2; i++) part({ x: D.x + rr(-24, 24), y: D.y + 34, vy: -rr(2, 3.2), drag: .95, size: 2, max: 14, color: pick(['#408838', '#68a840', '#2c6028']) });
    if (t === 12) spray(D, 10, FXC.leaf);
    if (t >= 14 && t < 28 && t % 2 === 0) part({ x: D.x + rr(-6, 6), y: D.y + rr(-6, 6), vx: (A.x - D.x) / 14, vy: (A.y - D.y) / 14, size: 3, max: 15, color: '#c8f890', glow: '#68c840' });
    if (t === 30) for (let i = 0; i < 4; i++) part({ x: A.x + rr(-14, 14), y: A.y + rr(-6, 10), vy: -.8, kind: 'plus', color: '#78e060', max: 14 }); } },
  elder: { len: 32, run: (t, A, D) => {
    if (t < 24) for (let i = 0; i < 3; i++) { const a = t * .4 + i * 2.1, r = 44 - t * 1.4; part({ x: D.x + Math.cos(a) * r, y: D.y + Math.sin(a) * r * .7, vx: -Math.sin(a) * 2, vy: Math.cos(a) * 1.4, kind: 'leaf', max: 7, color: pick(FXC.leaf) }); }
    if (t === 24) { spray(D, 22, FXC.leaf, { speed: 3.4, kind: 'leaf' }); ring(D, '#d8f0a0', 2.4, 14); flash('#78c850', .35); B.shake = 6; } } },
  peck: { len: 16, run: (t, A, D) => { if (t % 4 === 0 && t < 12) { const x = D.x + rr(-14, 14); bolt(x, D.y - 26, D.x + rr(-6, 6), D.y + rr(-4, 6), '#fff070', 5); spray(D, 5, FXC.storm, { speed: 2 }); } } },
  gale: { len: 20, run: (t, A, D) => {
    if (t < 10) for (let i = 0; i < 2; i++) { const P = between(A, D, rr(0, .8)); part({ x: P.x, y: P.y + rr(-12, 12), vx: (D.x - A.x) / 8, vy: (D.y - A.y) / 8, kind: 'streak', color: '#e8f4ff', max: 6 }); }
    if (t === 10) { bolt(A.x, A.y, D.x, D.y, '#fff070', 8); spray(D, 12, FXC.storm, { speed: 3 }); flash('#fff8c0', .35); } } },
  tempest: { len: 28, run: (t, A, D) => {
    if (t % 5 === 0 && t < 22) { const x = D.x + rr(-30, 30); bolt(x, -4, D.x + rr(-10, 10), D.y + rr(-6, 10), '#fff070', 7); flash('#ffffe0', .4); spray({ x: D.x + rr(-8, 8), y: D.y + 6 }, 6, FXC.storm, { speed: 2.4 }); }
    if (t === 20) { spray(D, 20, FXC.storm, { speed: 3.4 }); B.shake = 10; } } },
  pebble: { len: 26, run: (t, A, D) => { for (let j = 0; j < 4; j++) fly(t, A, { x: D.x + j * 4 - 6, y: D.y }, j * 3, 11, 22, P => part({ ...P, kind: 'rock', size: 3, max: 2, color: '#a08868' }), () => spray(D, 5, FXC.stone, { ay: .2 })); } },
  crush: { len: 22, run: (t, A, D) => fly(t, { x: D.x, y: -30 }, D, 0, 12, 0, P => part({ ...P, kind: 'rock', size: 10, max: 2, color: '#8c7458' }),
    () => { spray(D, 14, FXC.stone, { speed: 3, ay: .25, kind: 'rock', size: 3 }); spray({ x: D.x, y: D.y + 20 }, 10, ['#c8bca8', '#a89c88'], { speed: 1, size: 4, max: 20 }); B.shake = 10; }) },
  quake: { len: 26, run: (t, A, D) => {
    if (t === 0) B.shake = 26;
    if (t > 2 && t < 20) part({ x: D.x + rr(-34, 34), y: D.y + 34, vx: rr(-.6, .6), vy: -rr(2.5, 4.5), ay: .3, kind: 'rock', size: rr(2, 5) | 0, max: 22, color: pick(FXC.stone) });
    if (t % 3 === 0 && t < 20) spray({ x: D.x + rr(-30, 30), y: D.y + 34 }, 3, ['#c8bca8', '#a89c88'], { speed: .8, size: 4, max: 20 });
    if (t === 18) { spray(D, 12, FXC.stone, { speed: 3, kind: 'rock', size: 3, ay: .2 }); flash('#806850', .3); } } },
  glower: { len: 22, run: (t, A, D) => {
    if (t === 0) { part({ x: A.x - 5, y: A.y - 10, size: 3, max: 10, color: '#ff4040', glow: '#a01818' }); part({ x: A.x + 5, y: A.y - 10, size: 3, max: 10, color: '#ff4040', glow: '#a01818' }); }
    if (t === 6) ring(A, '#c03030', 3, 10, 8);
    if (t === 12) for (let i = 0; i < 3; i++) part({ x: D.x - 14 + i * 14, y: D.y - 16, vy: .8, kind: 'arrow', dir: 1, color: '#e05050', max: 14 }); } },
  brace: { len: 20, run: (t, A, D) => {
    if (t === 0) ring(A, '#80c0ff', .25, 18, 26);
    if (t === 4) ring(A, '#d0e8ff', .25, 14, 24);
    if (t === 6) for (let i = 0; i < 3; i++) part({ x: A.x - 16 + i * 16, y: A.y + 10, vy: -.8, kind: 'arrow', dir: -1, color: '#6098e0', max: 14 }); } },
  hone: { len: 20, run: (t, A, D) => {
    if (t < 10) spray({ x: A.x + rr(-20, 20), y: A.y + rr(-20, 16) }, 2, ['#ffc040', '#fff0a0', '#ff8020'], { speed: 1, kind: 'star4', max: 12 });
    if (t === 6) for (let i = 0; i < 3; i++) part({ x: A.x - 16 + i * 16, y: A.y + 10, vy: -.8, kind: 'arrow', dir: -1, color: '#f07030', max: 14 }); } },
  mend: { len: 22, run: (t, A, D) => { if (t % 2 === 0 && t < 16) part({ x: A.x + rr(-20, 20), y: A.y + rr(-4, 18), vy: -1, kind: 'plus', color: pick(['#78e060', '#b0f890']), max: 16 }); if (t === 2) ring(A, '#a8f090', 1.4, 14, 10); } },
};
MOVE_FX.flail = MOVE_FX.bump;
const tierOf = m => !m.power ? 0 : m.power >= 95 ? 2 : m.power >= 65 ? 1 : 0;
// before the move: the attacker gathers power, more for stronger moves
function charge(t, A, n) {
  for (let i = 0; i < 2 + tierOf(B.move); i++) { const a = rr(0, 6.3), r = rr(18, 30); part({ x: A.x + Math.cos(a) * r, y: A.y + Math.sin(a) * r, vx: -Math.cos(a) * r / 8, vy: -Math.sin(a) * r / 8, size: 2, max: 8, color: pick(B.fxc) }); }
  if (t === n - 4) ring(A, pick(B.fxc), -2.2, 9, 22);
}
// while the target flashes: what the move leaves behind
function aftermath(t, D, type) {
  if (t === 0) { B.shake = Math.max(B.shake, [3, 6, 10][tierOf(B.move)]); ring(D, '#ffffff', 2.6, 8, 4); spray(D, 8 + 6 * tierOf(B.move), B.fxc, { speed: 3 }); }
  if (t % 2) return;
  const x = D.x + rr(-18, 18), y = D.y + rr(-10, 16);
  if (type === 'fire') part({ x, y, vy: -rr(.6, 1.4), vx: rr(-.3, .3), size: 2, max: 16, color: pick(FXC.fire), glow: '#e04820' });
  else if (type === 'water') part({ x, y: y - 10, vx: rr(-1, 1), vy: -rr(1, 2.2), ay: .25, size: 2, max: 16, color: pick(FXC.water) });
  else if (type === 'leaf') part({ x, y: y - 20, vx: Math.sin(t) * .6, vy: .5, kind: 'leaf', max: 18, color: pick(FXC.leaf) });
  else if (type === 'storm') { if (t % 4 === 0) bolt(x, y, x + rr(-10, 10), y + rr(-10, 10), '#fff070', 4); }
  else if (type === 'stone') part({ x, y: D.y + 22, vx: rr(-.6, .6), vy: -rr(.1, .4), size: 4, max: 20, color: pick(['#c8bca8', '#a89c88', '#d8ccb8']) });
  else part({ x, y, kind: 'star4', color: '#fff8d0', max: 10 });
}
// moves are updated once per game step and drawn every frame
function drawParts() {
  if (B.pt !== tick) {
    B.pt = tick;
    const trails = [];
    for (const p of B.parts) { if (p.trail) trails.push({ ...p, trail: false, vx: 0, vy: 0, ay: 0, life: 0, max: 5, size: Math.max(1, p.size - 1), glow: null }); p.life++; p.vx *= p.drag; p.vy = p.vy * p.drag + p.ay; p.x += p.vx; p.y += p.vy; }
    B.parts = B.parts.filter(p => p.life < p.max).concat(trails);
    B.dim += (B.dimTo - B.dim) * .2;
    if (B.flash) B.flash.a *= .8;
    if (B.shake > 0) B.shake--;
  }
  for (const p of B.parts) {
    const a = Math.min(1, (p.max - p.life) / p.max * 2.2), x = Math.round(p.x), y = Math.round(p.y), s = Math.round(p.size * 1.5);
    ctx.globalAlpha = a; ctx.fillStyle = ctx.strokeStyle = p.color;
    if (p.kind === 'dot') {
      if (p.glow) { ctx.globalAlpha = a * .45; ctx.fillStyle = p.glow; ctx.fillRect(x - s, y - s, s * 2 + 1, s * 2 + 1); ctx.globalAlpha = a; ctx.fillStyle = p.color; }
      ctx.globalAlpha = a * .55; ctx.fillStyle = '#1c1430'; ctx.fillRect(x - (s >> 1) - 1, y - (s >> 1) - 1, s + 2, s + 2); // a dark edge so it reads on grass and sky
      ctx.globalAlpha = a; ctx.fillStyle = p.color; ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s);
    } else if (p.kind === 'leaf') {
      const f = (p.life + (x & 3)) >> 1 & 3;
      if (f % 2) { ctx.fillRect(x - 2, y, 5, 2); ctx.fillStyle = '#2c6028'; ctx.fillRect(x - 1, y + 1, 3, 1); } else { ctx.fillRect(x, y - 2, 2, 5); ctx.fillStyle = '#2c6028'; ctx.fillRect(x + 1, y - 1, 1, 3); }
    } else if (p.kind === 'streak') ctx.fillRect(x - 6, y, 12, 1);
    else if (p.kind === 'ring') { ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, p.r + p.life * p.grow, 0, Math.PI * 2); ctx.stroke(); }
    else if (p.kind === 'star' || p.kind === 'star4') {
      const r = p.kind === 'star' ? 4 + p.life * 1.4 : 2 + (p.life & 2);
      ctx.fillRect(x - r, y, r * 2 + 1, 1); ctx.fillRect(x, y - r, 1, r * 2 + 1);
      if (p.kind === 'star') { const d = r * .6 | 0; for (let i = -d; i <= d; i++) { ctx.fillRect(x + i, y + i, 1, 1); ctx.fillRect(x + i, y - i, 1, 1); } }
    } else if (p.kind === 'rock') {
      ctx.fillStyle = '#4c3c30'; ctx.fillRect(x - (s >> 1) - 1, y - (s >> 1), s + 2, s); ctx.fillRect(x - (s >> 1), y - (s >> 1) - 1, s, s + 2);
      ctx.fillStyle = p.color; ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s); ctx.fillStyle = '#d8c8a8'; ctx.fillRect(x - (s >> 1), y - (s >> 1), Math.max(1, s >> 1), 1);
    } else if (p.kind === 'plus') { ctx.fillRect(x - 3, y - 1, 7, 3); ctx.fillRect(x - 1, y - 3, 3, 7); ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 2, y, 5, 1); ctx.fillRect(x, y - 2, 1, 5); }
    else if (p.kind === 'arrow') { for (let i = 0; i < 4; i++) ctx.fillRect(x - i, y + p.dir * i, i * 2 + 1, 1); ctx.fillRect(x - 1, y - p.dir * 4, 3, 5 * p.dir || 5); ctx.fillRect(x - 1, Math.min(y - p.dir * 5, y), 3, 5); }
    else if (p.kind === 'bolt') {
      let s2 = p.seed; const rnd = () => (s2 = s2 * 16807 % 2147483647) / 2147483647, pts = [[p.x, p.y]];
      for (let i = 1; i < 7; i++) pts.push([p.x + (p.x2 - p.x) * i / 7 + (rnd() - .5) * 14, p.y + (p.y2 - p.y) * i / 7 + (rnd() - .5) * 8]);
      pts.push([p.x2, p.y2]);
      for (const [w, c] of [[4, p.color], [1, '#ffffff']]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.globalAlpha = a * (w > 1 ? .55 : 1); ctx.beginPath(); pts.forEach(([u, v], i) => i ? ctx.lineTo(u, v) : ctx.moveTo(u, v)); ctx.stroke(); }
    } else if (p.kind === 'wave') {
      const k = p.life / p.max, top = 112 - Math.sin(k * Math.PI) * 86;
      for (let i = -56; i <= 56; i += 2) { const h = top + Math.sin(i / 7 + p.life * .5) * 4; ctx.globalAlpha = .75; ctx.fillStyle = '#3888d8'; ctx.fillRect(x + i, h, 2, 112 - h); ctx.fillStyle = '#a8e0ff'; ctx.fillRect(x + i, h, 2, 2); }
    }
  }
  ctx.globalAlpha = 1; ctx.lineWidth = 1;
  if (B.flash?.a > .02 && !deep) { ctx.globalAlpha = B.flash.a; ctx.fillStyle = B.flash.c; ctx.fillRect(0, 0, 240, 112); ctx.globalAlpha = 1; }
}

async function attack(att, def, id) {
  const push = att === B.me ? 1 : -1;
  await tell(`${nameOf(att)} used ${MOVES[id].name}!`);
  const { hit, texts } = applyMove(att, def, id), fx = MOVE_FX[id] ?? MOVE_FX.bump, status = !MOVES[id].power;
  const play = async () => {
    const A = fxAt(att), D = fxAt(def), move = MOVES[id], n = [6, 10, 14][tierOf(move)];
    B.move = move; B.fxc = FXC[move.type]; B.dimTo = tierOf(move) === 2 ? .5 : 0;
    moveSfx(id);
    for (let t = 0; t < n; t++) { charge(t, A, n); await step(); }
    for (let t = 0; t < fx.len; t++) { fx.run(t, A, D); await step(); }
    B.dimTo = 0;
  };
  if (hit) {
    for (const dx of [4, 8, 12, 6, 0]) { att.dx = dx * push; await wait(2); }
    await play();
    sfx(effect(id, def.mon) > 1 ? 'super' : 'hit');
    for (let i = 0; i < 16; i++) { aftermath(i, fxAt(def), MOVES[id].type); def.white = i % 8 < 4; def.dx = i % 4 < 2 ? 2 : -2; await step(); }
    def.white = false; def.dx = 0;
  } else if (status) { await play(); for (let i = 0; i < 10; i++) { if (i % 2 === 0) part({ x: fxAt(att).x + rr(-20, 20), y: fxAt(att).y + rr(-16, 16), kind: 'star4', color: pick(['#ffffff', '#fff0a0']), max: 10 }); await step(); } }
  await drain();
  for (const t of texts) await tell(t);
  if (alive(def.mon)) return;
  cry(def.mon.line, def.mon.stage, true);
  for (; def.drop < 96; def.drop += 6) await step();
  await tell(`${nameOf(def)} fainted!`);
  def.hide = true;
}

async function learn(mon, id) {
  if (mon.moves.some(m => m.id === id)) return;
  const name = monName(mon), move = MOVES[id].name;
  if (mon.moves.length < 4) mon.moves.push(newMove(id));
  else {
    await say(`${name} can learn ${move}, but it already knows four moves. Which one should it forget?`);
    const all = [...mon.moves.map(m => m.id), id];
    const i = await choose([...mon.moves.map(m => MOVES[m.id].name), 'Skip ' + move], { x: 120, y: 40, w: 120, back: false, info: k => {
      const m = MOVES[all[k]];
      const what = m.power ? `Power ${m.power}` : m.heal ? 'Restores HP' : `${m.by > 0 ? 'Raises own' : 'Lowers foe'} ${{ atk: 'attack', def: 'defense' }[m.stat]}`;
      drawBox([m.name, what, `Hits ${m.acc}%   PP ${m.pp}`]);
      drawText(ctx, typeName(m.type), 180, 120, TYPE_COLOR[m.type]);
    } });
    if (i === 4) return tell(`${name} did not learn ${move}.`);
    await tell(`${name} forgot ${MOVES[mon.moves[i].id].name}...`);
    mon.moves[i] = newMove(id);
  }
  await tell(`${name} learned ${move}!`);
}

async function gainXp(total) {
  const give = (mon, n) => { mon.xp = Math.min(mon.xp + n, xpFor(MAX_LEVEL, mon.line)); };
  const me = B.me.mon, others = S.party.filter(m => alive(m) && m !== me), half = Math.floor(total / 2);
  give(me, total);
  await tell(`${monName(me)} gained ${total} XP!`);
  await grow(me, B.me);
  if (!others.length) return;
  await tell(`The rest of your team gained ${half} XP each.`);
  for (const mon of others) { give(mon, half); await grow(mon); }
}
// side = the Runekin's battle side if it is on screen.
async function grow(mon, side) {
  for (;;) {
    if (side) for (const to = Math.min(1, xpPart(mon)); side.xp < to;) { side.xp = Math.min(to, side.xp + .025); await step(); }
    const ids = levelUp(mon);
    if (!ids) return;
    if (side) { side.xp = 0; side.hp = mon.hp; }
    sfx('level');
    await tell(`${monName(mon)} grew to level ${mon.level}!`);
    for (const id of ids) await learn(mon, id);
  }
}

// Returns true if the foe is caught.
// Rune Chains: a glowing rune opens under the foe and three chains of light wrap it.
// Each struggle tests one chain; if all three hold, it turns to light and sinks into the stone.
const CHAIN = ['#e8fcff', '#80d8ff', '#24508c'];
function drawChains() {
  const C = B.chains, { cx: CX, gy: GY, half } = C;
  if (C.ring > 0) {
    ctx.save();
    ctx.globalAlpha = (.6 + .25 * Math.sin(tick / 5)) * C.ring;
    ctx.strokeStyle = CHAIN[1];
    for (const k of [1, .74]) { ctx.beginPath(); ctx.ellipse(CX, GY, (half + 4) * k * C.ring, 8 * k * C.ring, 0, 0, 7); ctx.stroke(); }
    ctx.fillStyle = CHAIN[0];
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + tick / 24; ctx.fillRect(Math.round(CX + Math.cos(a) * half * C.ring), Math.round(GY + Math.sin(a) * 7 * C.ring), 2, 1); }
    ctx.restore();
  }
  for (const c of C.list) for (let i = 0, links = Math.round(half / 2.2), n = Math.floor((links + 1) * c.len); i < n; i++) {
    const k = i / links, x = Math.round(CX - half + 2 * half * k), y = Math.round(c.y + c.tilt * (k - .5) + Math.sin(k * Math.PI) * 4), wide = i % 2;
    ctx.fillStyle = CHAIN[2]; ctx.fillRect(x - 1, y - (wide ? 2 : 3), wide ? 7 : 4, wide ? 4 : 6); // dark rim, then the lit link
    ctx.fillStyle = (i + (tick >> 2)) % 7 === 0 || c.lit > 0 ? '#ffffff' : CHAIN[wide];
    ctx.fillRect(x, y - (wide ? 1 : 2), wide ? 5 : 2, wide ? 2 : 4);
  }
}
async function throwRune(id = 'rune') {
  const mon = B.foe.mon, r = { x: 60, y: 90, open: false }, foe = B.foe;
  // Fit the chains to the foe's own outline (drawn at 136, -10)
  const src = monSprite(mon.line, mon.stage), a = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
  let l = src.width, rt = 0, top = src.height, bot = 0;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (a[(y * src.width + x) * 4 + 3] > 100) { l = Math.min(l, x); rt = Math.max(rt, x); top = Math.min(top, y); bot = Math.max(bot, y); }
  const C = { ring: 0, list: [], cx: 136 + (l + rt) / 2, gy: Math.min(76, bot - 12), half: Math.max(16, (rt - l) / 2 + 4) }, CX = C.cx, GY = C.gy;
  S.items[id]--;
  await tell(`You threw a ${ITEMS[id].name.toUpperCase()}!`);
  B.rune = r;
  const sx = CX - C.half - 2; // the stone lands at the edge of the rune, not on top of the foe
  for (let i = 0; i <= 24; i++) { r.x = 60 + (sx - 60) * i / 24; r.y = 90 + (Math.min(GY, 70) - 90) * i / 24 - Math.sin(Math.PI * i / 24) * 40; await step(); }
  B.chains = C;
  sfx('confirm');
  ring({ x: CX, y: GY }, CHAIN[1], 2.4, 16, 4);
  for (let i = 1; i <= 16; i++) { C.ring = i / 16; await step(); }
  for (let k = 0; k < 3; k++) {
    const c = { y: Math.round(top - 10 + (bot - top) * (k + 1) / 4), tilt: k % 2 ? -6 : 6, len: 0, lit: 0 };
    C.list.push(c);
    for (let i = 1; i <= 10; i++) { c.len = i / 10; if (i % 4 === 0) sfx('cursor'); await step(); }
    spray({ x: CX + C.half, y: c.y + c.tilt / 2 }, 6, [CHAIN[0], CHAIN[1]], { speed: 1.6 });
    await wait(6);
  }
  const caught = Math.random() < Math.min(1, catchChance(mon) * ITEMS[id].bind), holds = caught ? 3 : Math.floor(Math.random() * 3);
  for (let s = 0; s < 3; s++) {
    await wait(18);
    sfx('hit');
    for (const dx of [-3, 3, -3, 3, -2, 2, -1, 1, 0]) { foe.dx = dx; await wait(2); }
    if (s >= holds) break;
    C.list[s].lit = 1; sfx('confirm'); // this chain held
    spray({ x: CX, y: C.list[s].y }, 4, [CHAIN[0]], { speed: 1.2 });
  }
  await wait(10);
  if (!caught) {
    sfx('super'); flash('#ffffff', .5);
    for (const c of C.list) for (let x = CX - C.half; x <= CX + C.half; x += 9) spray({ x, y: c.y }, 2, [CHAIN[0], CHAIN[1], CHAIN[2]], { speed: 3 });
    C.list = [];
    for (let i = 15; i >= 0; i--) { C.ring = i / 16; await step(); }
    B.rune = null; B.chains = null;
    cry(mon.line, mon.stage);
    await tell(`${monName(mon)} snapped the chains and broke free!`);
    return false;
  }
  // Bound: it turns to light and sinks into the stone, pulling the chains down with it
  foe.white = true; sfx('heal');
  const h = monSprite(mon.line, mon.stage).height;
  for (let i = 1; i <= 36; i++) {
    foe.drop = Math.round(h * i / 36);
    for (const c of C.list) c.y += (GY - c.y) * .08;
    if (i % 6 === 0) spray({ x: CX + rr(-20, 20), y: GY - 4 }, 3, [CHAIN[0], '#ffffff'], { speed: 1.4 });
    await step();
  }
  foe.hide = true; C.list = [];
  ring({ x: r.x, y: r.y }, '#ffffff', 2, 12, 3); flash('#e8fcff', .4);
  for (let i = 15; i >= 0; i--) { C.ring = i / 16; await step(); }
  B.chains = null;
  sfx('catch');
  await say(`${monName(mon)} is bound to you!`);
  await gainXp(xpYield(mon, false));
  if (S.party.length < 6) {
    S.party.push(mon);
    await say(`${monName(mon)} joined your team.`);
  } else {
    healMon(mon);
    S.box.push(mon);
    await say(`Your team is full, so ${monName(mon)} went to storage at the REST HOUSE.`);
  }
  return true;
}

async function pickFighter(back) {
  for (;;) {
    const mon = S.party[await pickMon(S.party, { back })];
    if (!mon) return null;
    if (!alive(mon)) await say(`${monName(mon)} has no energy left to fight.`);
    else if (mon === B.me.mon) await say(`${monName(mon)} is already fighting.`);
    else return mon;
  }
}

async function pickMove(mon) {
  const i = await choose(mon.moves.map(m => MOVES[m.id].name), { y: 112, w: 112, h: 48, dy: 10, at: B.me.lastMove, info: k => {
    const m = mon.moves[k], move = MOVES[m.id], eff = effect(m.id, B.foe.mon);
    stripWindow(112, 128);
    drawText(ctx, typeName(move.type), 120, 119, TYPE_COLOR[move.type]);
    drawText(ctx, `PP ${m.pp}/${move.pp}`, 120, 131, m.pp ? undefined : '#c83828');
    const [text, color] = !move.power ? [move.info, '#4858a0'] : eff > 1 ? ['Strong against foe', '#288038'] : eff < 1 ? ['Weak against foe', '#c83828'] : ['Normal damage'];
    drawText(ctx, text, 120, 143, color);
  } });
  if (i >= 0) B.me.lastMove = i;
  return mon.moves[i];
}

// Returns { move } to attack, { end } to leave the battle, or {} when the turn went on something else.
async function playerTurn() {
  const mon = B.me.mon;
  for (let at = 0; ;) {
    at = await layer(() => drawBox(wrap(`What will ${monName(mon)} do?`, 104)),
      () => choose(['Fight', 'Bag', 'Runekin', 'Run'], { x: 118, y: 112, w: 122, h: 48, dy: 20, cols: 2, at, back: false }));
    if (at === 0) {
      if (!usable(mon).length) { await tell(`${monName(mon)} has no PP left!`); return { move: 'flail' }; }
      const slot = await pickMove(mon);
      if (slot?.pp) return { move: slot.id };
      if (slot) await tell('No PP left for that move!');
    } else if (at === 1) {
      const id = await pickItem();
      if ((ITEMS[id]?.heal || ITEMS[id]?.revive) && await useHeal(id)) { await drain(); return {}; }
      if (id && !ITEMS[id].bind) { if (ITEMS[id].heal == null && !ITEMS[id].revive) await tell('That cannot be used in battle.'); continue; }
      if (!id) continue;
      if (B.trainer) await tell("You cannot bind another trainer's Runekin!");
      else if (S.party.length === 6 && S.box.length >= MAX_BOX) await tell('Your team and storage are both full!');
      else return await throwRune(id) ? { end: 'caught' } : {};
    } else if (at === 2) {
      const next = await pickFighter(true);
      if (!next) continue;
      await tell(`${monName(mon)}, come back!`);
      await switchIn(next);
      return {};
    } else if (B.trainer) await tell('You cannot run from a trainer battle!');
    else if (stat(mon, 'spd') >= stat(B.foe.mon, 'spd') || Math.random() < .6) { await tell('You got away safely!'); return { end: 'ran' }; }
    else { await tell('You could not get away!'); return {}; }
  }
}

async function battle(foes) {
  const { trainer } = B, foeMove = () => chooseMove(B.foe, B.me, !!trainer);
  const foeEnters = () => sendOut(B.foe, trainer ? `${trainer.name} sent out ${monName(B.foe.mon)}!` : `A wild ${monName(B.foe.mon)} appeared!`);
  if (trainer) { await tell(`${trainer.name} wants to battle!`); B.showTrainer = false; }
  await foeEnters();
  await switchIn(B.me.mon);
  if (B.weather) await tell(WEATHER_SAYS[B.weather]);
  for (let f = 0; ;) {
    const { move, end } = await playerTurn();
    if (end) return end;
    if (move) {
      const reply = foeMove(), turns = [[B.me, B.foe, move], [B.foe, B.me, reply]];
      if (!goesFirst(B.me, move, B.foe, reply)) turns.reverse();
      for (const [a, d, id] of turns) if (alive(a.mon) && alive(d.mon)) await attack(a, d, id);
    } else await attack(B.foe, B.me, foeMove());
    if (!alive(B.foe.mon)) {
      await gainXp(xpYield(B.foe.mon, !!trainer));
      if (++f === foes.length) break;
      B.foe = sideOf(foes[f]);
      await foeEnters();
    } else if (!alive(B.me.mon)) {
      if (!S.party.some(alive)) return 'lost';
      await switchIn(await pickFighter(false));
    }
  }
  if (trainer) {
    B.showTrainer = true;
    await speak(trainer.id, `${trainer.name}: ${trainer.lose}`);
    S.coins = Math.min(MAX_COINS, S.coins + trainer.coins);
    await say(`You won ${trainer.coins} coins!`);
  }
  return 'won';
}

// Runs a whole battle with its transitions. Returns false if the player lost.
async function fight(foes, trainer = null) {
  B = { trainer, showTrainer: !!trainer, me: sideOf(S.party.find(alive)), foe: sideOf(foes[0]), rune: null, chains: null, weather: pickWeather(), parts: [], flash: null, shake: 0, pt: 0, dim: 0, dimTo: 0, fxc: FXC.plain, move: null };
  weather = B.weather;
  bannerEnd = 0;
  for (let i = 0; i < 2; i++) { await fadeTo(.6, 6); await fadeTo(0, 6); }
  await fadeTo(1);
  view = drawBattle;
  await fadeTo(0);
  const result = await battle(foes), lost = result === 'lost';
  weather = null;
  if (lost) await say('All your Runekin have fainted! You hurry back to where you last rested...');
  await fadeTo(1);
  B = null;
  if (result === 'won' || result === 'caught') for (const mon of S.party) while (canEvolve(mon)) await evolution(mon);
  view = drawWorld;
  grace = 5;
  if (lost) {
    S.party.forEach(healMon);
    const home = healerIn(S.rest) ? S.rest : 'rest', n = healerIn(home);
    enterMap(home, n.x, n.y + 1, 'up');
  }
  await fadeTo(0);
  if (lost) await say('You made it back safely, and your Runekin are fully rested. Try again when you are ready!');
  return !lost && result; // true-ish unless lost: 'won', 'caught' or 'ran'
}

async function evolution(mon) {
  const before = monName(mon), from = monSprite(mon.line, mon.stage), to = monSprite(mon.line, mon.stage + 1);
  let img = from, glory = 0; // glory: frames since it evolved, for the light rays and sparkles
  musicScene = 'evolve';
  view = () => {
    ctx.fillStyle = '#283050'; ctx.fillRect(0, 0, 240, 160);
    ctx.fillStyle = '#38446c'; ctx.fillRect(0, 34, 240, 56);
    if (glory) { // slow turning rays and sparkles behind the new form
      glory++;
      ctx.fillStyle = 'rgba(255,236,170,.16)';
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2 + glory / 120;
        ctx.beginPath(); ctx.moveTo(120, 60); ctx.lineTo(120 + Math.cos(a) * 200, 60 + Math.sin(a) * 200); ctx.lineTo(120 + Math.cos(a + .14) * 200, 60 + Math.sin(a + .14) * 200); ctx.fill();
      }
      for (let i = 0; i < 18; i++) {
        const k = (glory * 1.5 + i * 37) % 90, a = i * 2.4;
        ctx.fillStyle = `rgba(255,250,220,${(1 - k / 90).toFixed(2)})`;
        ctx.fillRect(Math.round(120 + Math.cos(a) * (20 + k)), Math.round(60 + Math.sin(a) * (14 + k * .7)), i % 3 ? 1 : 2, i % 3 ? 1 : 2);
      }
    }
    ctx.drawImage(img, 72, 12);
    drawWindow(ctx, 0, 112, 240, 48);
  };
  await fadeTo(0);
  cry(mon.line, mon.stage);
  await tell(`What? ${before} is changing!`);
  for (let gap = 22, pitch = 220; gap > 2; gap -= 2, pitch *= 1.12) { // faster and higher: the build-up
    play([['triangle', [pitch, pitch * 1.02], .14, .3, 0]]); img = silhouette(from, '#f8f8f8'); await wait(gap);
    play([['triangle', [pitch * 1.06, pitch * 1.08], .14, .3, 0]]); img = silhouette(to, '#f8f8f8'); await wait(gap);
  }
  await wait(20); // one held breath of silence-white
  evolve(mon);
  await fadeTo(1, 3, '#fff');
  img = to; glory = 1;
  sfx('fanfare'); sfx('evolve');
  musicScene = 'evolved';
  await fadeTo(0, 30, '#fff');
  await wait(40);
  cry(mon.line, mon.stage);
  await say(`${before} evolved into ${monName(mon)}!`);
  await fadeTo(1);
}

// Title and start -------------------------------------------------------------------------------
// Resolves to the game state to play.
// The title: two fully evolved Runekin trade blows at dusk, one pair after another, while the menu waits on the right.
// [your Runekin, its stage, the foe, its stage]: pairs whose back and front views read best
const TITLE_FIGHTS = [['storm', 3, 'fire', 3], ['fire', 2, 'water', 3], ['gecko', 3, 'leaf', 3], ['storm', 2, 'gecko', 3]];
const TYPE_GLOW = { fire: ['#ff8a30', '#ffe070'], water: ['#4aa8f0', '#d0f0ff'], leaf: ['#5cc040', '#d8f890'], storm: ['#f8d838', '#ffffff'], stone: ['#b8946a', '#eadcbc'] };
const FIGHT = 480; // frames per pair
let sparks = [];
function burst(x, y, line, n, speed) {
  const [a, b] = TYPE_GLOW[LINES[line].type];
  for (let i = 0; i < n; i++) { const r = Math.random() * Math.PI * 2, v = speed * (.3 + Math.random()); sparks.push({ x, y, vx: Math.cos(r) * v, vy: Math.sin(r) * v - .4, life: 30 + Math.random() * 30, c: i % 3 ? a : b, big: i % 4 === 0 }); }
}
let titleFrame = 0; // read by the screenshot check
function drawTitle(t, logo) {
  titleFrame = t;
  const f = t % FIGHT, [mine, myStage, theirs, foeStage] = TITLE_FIGHTS[Math.floor(t / FIGHT) % TITLE_FIGHTS.length], still = calm.matches;
  const foeImg = monSprite(theirs, foeStage), myImg = monSprite(mine, myStage, true);
  const scene = scenes.route ??= battleScene('route');
  ctx.drawImage(scene, 0, 0); ctx.drawImage(scene, 0, 72, 240, 40, 0, 112, 240, 40);
  const dusk = ctx.createLinearGradient(0, 0, 0, 160); // grade the field into a fiery dusk, so the fighters pop
  dusk.addColorStop(0, '#f0a070'); dusk.addColorStop(.35, '#c07888'); dusk.addColorStop(1, '#504070');
  ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = dusk; ctx.fillRect(0, 0, 240, 160); ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(255,214,140,.07)'; // slow light rays behind the foe
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + t / 400;
    ctx.beginPath(); ctx.moveTo(118, 58); ctx.lineTo(118 + Math.cos(a) * 220, 58 + Math.sin(a) * 220); ctx.lineTo(118 + Math.cos(a + .16) * 220, 58 + Math.sin(a + .16) * 220); ctx.fill();
  }
  const bob = k => Math.round(Math.sin(t / 24 + k) * 2);
  const myLunge = f >= 130 && f < 156 ? Math.sin((f - 130) / 26 * Math.PI) : 0, foeLunge = f >= 290 && f < 312 ? Math.sin((f - 290) / 22 * Math.PI) : 0;
  const hitFoe = f >= 143 && f < 165, hitMe = f >= 330 && f < 352, jolt = hit => hit && !still ? (t % 4 < 2 ? 3 : -3) : 0;
  if (f === 143) burst(118, 56, mine, 34, 2.4);
  if (f === 330) burst(46, 112, theirs, 34, 2.4);
  if (t % 5 === 0) { burst(118 + (Math.random() - .5) * 60, 100, theirs, 1, .3); burst(40 + (Math.random() - .5) * 60, 150, mine, 1, .3); }
  ctx.fillStyle = 'rgba(16,12,32,.35)';
  for (let k = -5; k <= 5; k++) { const half = Math.round(36 * Math.sqrt(1 - (k / 5.5) ** 2)); ctx.fillRect(118 - half, 103 + k, half * 2, 1); }
  ctx.drawImage(hitFoe && t % 6 < 3 ? silhouette(foeImg, '#ffffff') : foeImg, 70 + jolt(hitFoe) - Math.round(foeLunge * 16), 10 + bob(0) + Math.round(foeLunge * 6));
  ctx.drawImage(hitMe && t % 6 < 3 ? silhouette(myImg, '#ffffff') : myImg, -8 + jolt(hitMe) + Math.round(myLunge * 22), 64 + bob(2) - Math.round(myLunge * 12));
  if (f >= 300 && f < 330) { // the foe's blast flies at us, with a trail
    const [a, b] = TYPE_GLOW[LINES[theirs].type];
    for (let k = 0; k < 6; k++) {
      const p = Math.max(0, (f - 300 - k * 2) / 30), x = 104 - p * 60, y = 60 + p * 52 + Math.sin(p * 9) * 4, r = 14 - k * 2;
      if (!k) { ctx.fillStyle = a; ctx.globalAlpha = .35; ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
      ctx.fillStyle = k ? a : b; ctx.globalAlpha = 1 - k / 7; ctx.fillRect(Math.round(x - r / 2), Math.round(y - r / 2), r, r);
    }
    ctx.globalAlpha = 1;
  }
  sparks = sparks.filter(s => (s.life -= 1) > 0).slice(-160);
  for (const s of sparks) { s.x += s.vx; s.y += s.vy; s.vx *= .96; s.vy = s.vy * .96 - .02; ctx.globalAlpha = Math.min(1, s.life / 20); ctx.fillStyle = s.c; ctx.fillRect(Math.round(s.x), Math.round(s.y), s.big ? 2 : 1, s.big ? 2 : 1); }
  ctx.globalAlpha = 1;
  if ((hitFoe || hitMe) && !still && (f === 143 || f === 330)) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(0, 0, 240, 160); }
  const g = ctx.createRadialGradient(80, 80, 40, 80, 80, 170); // a dark edge pulls the eye to the fight
  g.addColorStop(0, 'rgba(10,8,24,0)'); g.addColorStop(1, 'rgba(10,8,24,.6)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 240, 160);
  const fadeIn = f < 18 ? 1 - f / 18 : f > FIGHT - 18 ? (f - FIGHT + 18) / 18 : 0;
  if (fadeIn) { ctx.fillStyle = `rgba(255,250,236,${fadeIn.toFixed(2)})`; ctx.fillRect(0, 0, 240, 160); }
  // the menu column
  const col = ctx.createLinearGradient(150, 0, 240, 0);
  col.addColorStop(0, 'rgba(20,18,40,0)'); col.addColorStop(.25, 'rgba(20,18,40,.82)'); col.addColorStop(1, 'rgba(14,12,30,.92)');
  ctx.fillStyle = col; ctx.fillRect(150, 0, 90, 160);
  ctx.fillStyle = '#d0a050'; ctx.fillRect(160, 0, 1, 160); ctx.fillStyle = '#6c4c2c'; ctx.fillRect(161, 0, 1, 160);
  // a dark plate keeps the logo readable over the fight behind it
  const plate = Math.max(logo.width * 2, textWidth('Runekin of Darksasia')) + 12;
  ctx.fillStyle = 'rgba(12,8,26,.62)'; ctx.fillRect(2, 2, plate, 36);
  ctx.fillStyle = '#d0a050'; ctx.fillRect(2, 38, plate, 1); ctx.fillStyle = 'rgba(12,8,26,.35)'; ctx.fillRect(2, 39, plate, 1);
  // the logo, with a shine that sweeps across now and then
  ctx.drawImage(logo, 8, 6, logo.width * 2, logo.height * 2);
  const band = (t % 300) * 1.4 - 30;
  if (band < logo.width * 2 + 20) { ctx.save(); ctx.beginPath(); ctx.rect(8 + band, 6, 6, logo.height * 2); ctx.clip(); ctx.drawImage(silhouette(logo, '#fffbe8'), 8, 6, logo.width * 2, logo.height * 2); ctx.restore(); }
  outlined(ctx, 'Runekin of Darksasia', 10, 28, '#fff4d8', '#14081c');
  drawText(ctx, 'Z: choose', 172, 146, '#a89cc0', '#14122a');
}
// text with a dark edge all round, for reading over busy pictures
function outlined(g, str, x, y, fill, edge) {
  for (const [a, b] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) drawText(g, str, x + a, y + b, edge, null);
  drawText(g, str, x, y, fill, null);
}
async function title() {
  const logo = makeCanvas(textWidth('WILDRUNE') + 4, 12), lg = logo.getContext('2d');
  outlined(lg, 'WILDRUNE', 2, 2, '#ffe070', '#1c0a18');
  musicScene = 'title';
  const t0 = tick;
  view = () => drawTitle(tick - t0, logo);
  for (let warned = false; ;) {
    const text = stored(SAVE_KEY);
    let save = null;
    if (text !== null) try { save = readSave(text); } catch (e) {
      if (!warned) await say(`The save in this browser cannot be used. ${e.message} It was left as it is.`);
      warned = true;
    }
    const options = [...(save ? ['Continue'] : []), 'New game', 'Load file', 'Settings'];
    const choice = options[await choose(options, { x: 166, y: 48, w: 70, back: false, info: save ? () => { drawWindow(ctx, 166, 108, 70, 26); drawText(ctx, save.name, 172, 113); drawText(ctx, `${save.party.length} Runekin`, 172, 122, '#6c6478'); } : undefined })];
    if (choice === 'Continue') return save;
    if (choice === 'Settings') { await settings(128, 40); continue; }
    if (choice === 'New game') {
      if (text === null || await ask('Start a new game? Your old save is kept until you save over it.') === 0) return newGame();
    } else {
      const loaded = await loadFile();
      if (loaded) return loaded;
    }
  }
}

// Opening scene, shown once per new game. Script: CONTRACT.md.
async function opening() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let t = 0, shake = 0;
  musicScene = 'opening';
  view = () => {
    drawOpening(ctx, t);
    if (shake > 0 && !still) ctx.drawImage(ctx.canvas, tick % 4 < 2 ? 2 : -2, tick % 6 < 3 ? 1 : -1);
  };
  fade = 0;
  for (; t < OPENING.length - 1; t++) {
    if (t === OPENING.roars[0] - 40) musicScene = 'ignarok';
    if (OPENING.roars.includes(t)) { roar(); shake = 90; }
    if (OPENING.fire.includes(t)) { fire(); shake = 60; }
    shake--;
    await step();
    if (take('ok') || take('back') || takeClick()) break;
  }
  await fadeTo(1, 20);

  let legend = false;
  musicScene = 'professor';
  view = () => {
    drawIntroBack(ctx);
    if (legend) ctx.drawImage(legendSprite(), 130, 16);
    ctx.drawImage(professorSprite(), legend ? -30 : 24, -40, 192, 192); // 2x, waist up: the text box covers his legs
  };
  await fadeTo(0, 20);
  await say('Ah... you saw it too.');
  legend = true;
  await say('That was IGNAROK. It is a RUNEKIN.');
  await say('Runekin are living legends, born from ancient runes.');
  legend = false;
  await say(await ask('Do you want to be the very best?') === 0 ? 'Good. I can see the fire in you.' : "Honest. I like that. Let's see if the road changes your mind.");
  do S.name = await enterName(); while (await ask(`So you are ${S.name}?`) !== 0);
  await say(`Welcome to DARKSASIA, ${S.name}!`);
  await say('A world of forests, deserts and neon cities, where you must capture all of the RUNEKIN.');
  await say('Come and find me in my LAB.');
}

// Cinematic talk: black bars, each line [who, text]; 'me' is the player.
const SPEAKERS = { mom: 'Mom', sable: 'Sable' };
const cineBars = () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 240, 14); ctx.fillRect(0, 146, 240, 14); };
async function talkScene(lines) {
  P.frame = 0;
  await layer(cineBars, async () => {
    for (const [who, text] of lines) {
      if (who === '') await say(text);
      else await speak(who === 'me' ? 'player' : who, `${who === 'me' ? S.name : SPEAKERS[who]}: ${text}`);
    }
  });
}

// The morning after the dream: Mom, your father's rune stone, and Sable at the door.
async function homeScene() {
  const mom = npcs.find(n => n.id === 'mom'), SAB = MAPS.cave.npcs.find(n => n.id === 'sable').look;
  busy = true;
  await wait(40);
  await talkScene([
    ['', 'You wake with a start. The roar from your dream still rings in your ears.'],
    ['me', 'That dream again... fire, falling out of the sky.'],
  ]);
  mom.alert = true; await wait(30); mom.alert = false;
  await walk(mom, 'up', 16);
  for (let i = 0; i < 4; i++) await walk(mom, 'left', 16);
  P.dir = 'right';
  await talkScene([
    ['mom', 'Morning, sleepyhead. You were talking in your sleep again.'],
    ['me', 'I saw it, Mom. A huge Runekin made of fire, right over Fernhollow.'],
    ['mom', '...IGNAROK. So you dream of it too.'],
    ['mom', 'Your father had the same dream, the year before he left.'],
    ['me', 'Dad did?'],
    ['mom', 'Sit with me a moment. You are old enough to hear all of it now.'],
    ['mom', 'Your father, Aren, was a RUNE BINDER. The best in DARKSASIA, people said.'],
    ['mom', 'Ten years ago the mountain at CINDERPEAK began to burn. IGNAROK had woken up, and it was angry.'],
    ['mom', 'Aren went up to calm it. He always said a Runekin is never evil, only frightened.'],
    ['mom', 'He never came back. All they brought home was this.'],
    ['', 'Mom opens her hand. In it lies a worn grey stone, carved with a rune.'],
    ['mom', 'His RUNE STONE. When he bound a Runekin, chains of light poured out of it.'],
    ['mom', 'It went dark the day he was lost. I have kept it in a drawer ever since.'],
    ['', 'You touch the stone. The rune flickers with a faint, warm light.'],
    ['mom', '...! It has not done that in ten years.'],
    ['mom', 'Then it is time. The Professor has been asking about you. Go and see him in his LAB.'],
    ['me', 'Are you sure, Mom?'],
    ['mom', 'No. But your father would be. Keep the stone close.'],
  ]);
  for (let i = 0; i < 3; i++) { sfx('hit'); await wait(12); }
  await talkScene([['', 'Knock, knock, knock!']]);
  const sable = place({ id: 'sable', look: SAB }, 5, 7, 'up');
  npcs.push(sable);
  for (let i = 0; i < 3; i++) await walk(sable, 'up', 14);
  sable.dir = 'left'; mom.dir = 'right'; P.dir = 'right';
  await talkScene([
    ['sable', 'Morning! Sorry, the door was open.'],
    ['mom', 'Sable! You are up early.'],
    ['sable', 'The Professor is giving out Runekin today. I am getting the strongest one.'],
    ['sable', 'You saw that thing in the sky last night too, right? The whole town did.'],
    ['me', 'It was IGNAROK.'],
    ['sable', 'Ha! Then I will be the one who binds it. Try to keep up.'],
    ['sable', 'See you at the LAB. Last one there sleeps with the Puffhowls!'],
  ]);
  sable.dir = 'down';
  for (let i = 0; i < 3; i++) await walk(sable, 'down', 10);
  npcs.splice(npcs.indexOf(sable), 1);
  mom.dir = 'left';
  await talkScene([
    ['mom', 'That child lost family in the same fire, you know.'],
    ['mom', 'Be kind to Sable, even on the days Sable is not kind to you.'],
    ['mom', 'Now go. And come home safe.'],
  ]);
  for (let i = 0; i < 4; i++) await walk(mom, 'right', 16);
  await walk(mom, 'down', 16);
  mom.dir = 'left';
  busy = false;
}

async function enterName() {
  const ok = { x: 92, y: 84, w: 56, h: 20 };
  typing = '';
  await layer(() => {
    drawBox(['What is your name?', 'Type it, then press Enter or click OK.']);
    drawWindow(ctx, 70, 56, 100, 24);
    drawText(ctx, typing + (tick % 40 < 24 ? '_' : ''), 80, 64);
    drawWindow(ctx, ok.x, ok.y, ok.w, ok.h);
    drawText(ctx, 'OK', ok.x + 28 - Math.round(textWidth('OK') / 2), ok.y + 6);
  }, async () => {
    for (;;) {
      await step();
      const c = takeClick();
      if (take('ok') || (c && c.x >= ok.x && c.x < ok.x + ok.w && c.y >= ok.y && c.y < ok.y + ok.h)) return sfx('confirm');
    }
  });
  const name = typing.trim() || 'Kai';
  typing = null;
  return name;
}

async function main() {
  S = await title();
  await fadeTo(1);
  const fresh = !S.name;
  if (fresh) { await opening(); await fadeTo(1); enterMap('home', 2, 3, 'down'); }
  else enterMap(S.map, S.x, S.y, S.dir);
  view = drawWorld;
  await fadeTo(0);
  if (fresh) await homeScene();
  await world();
}

function resize() {
  const c = ctx.canvas, scale = Math.max(1, Math.min(innerWidth / 240, innerHeight / 160));
  c.style.width = 240 * scale + 'px';
  c.style.height = 160 * scale + 'px';
  document.body.style.setProperty('--screen-h', c.style.height);
}

if (typeof document !== 'undefined') {
  ctx = document.getElementById('screen').getContext('2d');
  ctx.imageSmoothingEnabled = false;
  dock?.build();
  addEventListener('resize', resize);
  resize();
  addEventListener('keydown', e => {
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || e.altKey || dock?.inDock(e)) return;
    if (typing !== null) {
      if (key === 'enter') { if (!e.repeat) pressed = key; }
      else if (key === 'backspace') typing = typing.slice(0, -1);
      else if (!/^[ -~]$/.test(e.key)) return;
      else if (typing.length < 10) typing += e.key;
      return e.preventDefault();
    }
    if (!USED.has(key)) return;
    e.preventDefault();
    if (e.repeat) return;
    wakeSound();
    if (key === 'm') { setSound(muted ? volume : 0); return showBanner(muted ? 'Sound off' : 'Sound on'); }
    held.add(key);
    pressed = key;
  });
  addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
  const toScreen = e => {
    const r = ctx.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * 240 / r.width, y: (e.clientY - r.top) * 160 / r.height };
  };
  const onScreen = p => p.x >= 0 && p.x < 240 && p.y >= 0 && p.y < 160;
  // On the window, so the effects canvas lying over the game cannot swallow them
  // A click that only brings the window into focus, or lands while the keys are walking, is not a "walk here"
  let focusClick = false;
  addEventListener('mousedown', () => { focusClick = !document.hasFocus(); });
  addEventListener('click', e => {
    const p = toScreen(e);
    if (dock?.inDock(e)) return wakeSound();
    if (!onScreen(p)) return;
    wakeSound();
    if (focusClick || (!layers.length && heldDir())) return;
    clicked = p;
  });
  addEventListener('mousemove', e => { hover = toScreen(e); });
  addEventListener('wheel', e => { // scrolls long lists
    if (!layers.length || !onScreen(toScreen(e))) return;
    e.preventDefault();
    pressed = e.deltaY > 0 ? 'arrowdown' : 'arrowup';
  }, { passive: false });
  addEventListener('blur', () => held.clear());
  const level = stored(FX_KEY);
  if (effects && effects.levels[level]) effects.setLevel(Number(level));
  requestAnimationFrame(t => { last = t; frame(t); });
  main();
}
