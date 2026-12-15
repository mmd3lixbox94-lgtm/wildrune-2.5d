// Battle and growth rules. No drawing or input here, so test.js can run it in Node.
const MAX_LEVEL = 50;
const YIELD = [64, 142, 220, 270]; // XP a beaten Runekin gives, by its stage
// Total XP to reach a level. Starters grow "medium slow", the rest "medium fast" (level cubed).
const xpFor = (level, line) => LINES[line]?.slow ? Math.floor(1.25 * level ** 3) : line in COUNTER ? Math.max(0, Math.floor(1.2 * level ** 3 - 15 * level ** 2 + 100 * level - 140)) : level ** 3;
const oldXpFor = level => Math.floor(.6 * level ** 3); // the curve before growth groups, so older saves still load
const pick = (list, rng = Math.random) => list[Math.floor(rng() * list.length)];
const stageAt = (level, line) => Math.min(EVOLVE_AT.filter(l => level >= l).length, LINES[line].names.length - 1);
const monName = mon => LINES[mon.line].names[mon.stage];
const monType = mon => LINES[mon.line].type;
const newMove = id => ({ id, pp: MOVES[id].pp });

function stat(mon, key) {
  const base = LINES[mon.line].base[mon.stage][['hp', 'atk', 'def', 'spd'].indexOf(key)];
  const raw = Math.floor((base * 2 + mon.iv[['hp', 'atk', 'def', 'spd'].indexOf(key)]) * mon.level / 100);
  if (key === 'hp') return raw + mon.level + 10;
  const [up, down] = NATURES[mon.nature];
  return Math.floor((raw + 5) * (key === up ? 1.1 : key === down ? .9 : 1));
}

const newIvs = (rng = Math.random) => Array.from({ length: 4 }, () => Math.floor(rng() * 32));
function makeMon(line, level, rng = Math.random) {
  const moves = LINES[line].learn.filter(([l]) => l <= level).slice(-4).map(([, id]) => newMove(id));
  const mon = { line, level, stage: stageAt(level, line), xp: xpFor(level, line), nature: pick(Object.keys(NATURES), rng), moves, iv: newIvs(rng) };
  mon.hp = stat(mon, 'hp');
  return mon;
}

function healMon(mon) {
  mon.hp = stat(mon, 'hp');
  for (const m of mon.moves) m.pp = MOVES[m.id].pp;
}

// Runs a change that raises max HP and gives the monster the HP it gained.
function keepDamage(mon, change) {
  const before = stat(mon, 'hp');
  change();
  mon.hp += stat(mon, 'hp') - before;
}

// Raises one level if there is enough XP; returns the moves learned at it, or null.
function levelUp(mon) {
  if (mon.level >= MAX_LEVEL || mon.xp < xpFor(mon.level + 1, mon.line)) return null;
  keepDamage(mon, () => mon.level++);
  return LINES[mon.line].learn.filter(([l]) => l === mon.level).map(([, id]) => id);
}
const canEvolve = mon => mon.stage < stageAt(mon.level, mon.line);
const evolve = mon => keepDamage(mon, () => mon.stage++);
const xpYield = (mon, trainer) => Math.floor((LINES[mon.line].yield ?? YIELD[mon.stage]) * mon.level / 7 * (trainer ? 1.5 : 1));

// A side is a monster in battle plus its temporary stat stages.
const newSide = mon => ({ mon, atk: 0, def: 0 });
const boosted = (side, key) => stat(side.mon, key) * (side[key] >= 0 ? (2 + side[key]) / 2 : 2 / (2 - side[key]));
const effect = (moveId, target) => CHART[MOVES[moveId].type][monType(target)] ?? 1;

// Battle weather: some move types hit harder or softer while it lasts. null = clear skies.
let weather = null;
const WEATHER = { rain: { water: 1.3, fire: .7 }, storm: { storm: 1.3, water: 1.1 }, sun: { fire: 1.3, leaf: 1.1, water: .8 } };
function damage(att, def, moveId, rng = Math.random) {
  const move = MOVES[moveId], eff = effect(moveId, def.mon), crit = rng() < 1 / 16;
  let n = (2 * att.mon.level / 5 + 2) * move.power * boosted(att, 'atk') / boosted(def, 'def') / 50 + 2;
  const ability = LINES[att.mon.line].ability;
  if (move.type === monType(att.mon)) {
    n *= 1.5;
    if (ability === 'stand' && att.mon.hp <= stat(att.mon, 'hp') / 3) n *= 1.5;
  }
  if (eff > 1 && LINES[def.mon.line].ability === 'hide') n *= .75;
  n *= eff * (crit ? 1.5 : 1) * (.85 + .15 * rng()) * (WEATHER[weather]?.[move.type] ?? 1);
  return { n: Math.max(1, Math.floor(n)), eff, crit };
}

// Applies a move to both sides. Returns { hit, texts } for the screen to show.
function applyMove(att, def, moveId, rng = Math.random) {
  const move = MOVES[moveId], texts = [], slot = att.mon.moves.find(m => m.id === moveId);
  if (slot) slot.pp--;
  if (rng() * 100 >= move.acc) return { hit: false, texts: ['But it missed!'] };
  if (move.power) {
    const d = damage(att, def, moveId, rng), dealt = Math.min(d.n, def.mon.hp);
    def.mon.hp -= dealt;
    if (d.crit) texts.push('A critical hit!');
    if (d.eff > 1) texts.push("It's super effective!");
    if (d.eff < 1) texts.push("It's not very effective...");
    if (move.drain) {
      att.mon.hp = Math.min(stat(att.mon, 'hp'), att.mon.hp + Math.ceil(dealt * move.drain));
      texts.push(`${monName(att.mon)} drained energy!`);
    }
  }
  if (move.heal) {
    const max = stat(att.mon, 'hp'), full = att.mon.hp === max;
    att.mon.hp = Math.min(max, att.mon.hp + Math.floor(max * move.heal));
    texts.push(full ? 'But nothing happened!' : `${monName(att.mon)} recovered HP!`);
  }
  if (move.stat) {
    const side = move.by > 0 ? att : def, label = { atk: 'attack', def: 'defense' }[move.stat];
    const next = Math.max(-4, Math.min(4, side[move.stat] + move.by));
    texts.push(next === side[move.stat] ? 'But nothing happened!' : `${monName(side.mon)}'s ${label} ${move.by > 0 ? 'rose' : 'fell'}!`);
    side[move.stat] = next;
  }
  return { hit: !!move.power, texts };
}

const usable = mon => mon.moves.filter(m => m.pp > 0).map(m => m.id);

// Wild monsters act at random; trainers look for the best move.
function chooseMove(att, def, smart, rng = Math.random) {
  const ids = usable(att.mon);
  if (!ids.length) return 'flail';
  if (!smart) return pick(ids, rng);
  if (ids.includes('mend') && att.mon.hp < stat(att.mon, 'hp') * .4 && rng() < .6) return 'mend';
  const setup = ids.filter(id => MOVES[id].stat && Math.abs((MOVES[id].by > 0 ? att : def)[MOVES[id].stat]) < 1);
  if (setup.length && att.mon.hp > stat(att.mon, 'hp') * .8 && rng() < .25) return pick(setup, rng);
  const value = id => MOVES[id].power ? damage(att, def, id, () => .5).n * MOVES[id].acc : 0;
  return ids.reduce((best, id) => value(id) > value(best) ? id : best);
}

function goesFirst(a, aMove, b, bMove, rng = Math.random) {
  const rank = (s, id) => (MOVES[id].priority ?? 0) * 2 + (LINES[s.mon.line].ability === 'wing' && s.mon.hp === stat(s.mon, 'hp') ? 1 : 0);
  const diff = rank(a, aMove) - rank(b, bMove) || stat(a.mon, 'spd') - stat(b.mon, 'spd');
  return diff ? diff > 0 : rng() < .5;
}

// Later stages are harder to bind; low HP makes it easier.
const catchChance = mon => LINES[mon.line].catch * (1 - .15 * mon.stage) * (1.5 - 1.1 * mon.hp / stat(mon, 'hp'));
