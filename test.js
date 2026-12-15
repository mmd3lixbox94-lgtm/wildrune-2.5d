// Run: node test.js
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
for (const f of ['data.js', 'rules.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), f);
vm.runInThisContext(`(assert) => {
  // Content: every reference resolves
  for (const l of Object.values(LINES)) {
    assert([1, 4].includes(l.names.length) && l.base.length === l.names.length && ABILITIES[l.ability] && CHART[l.type]);
    for (const [, id] of l.learn) assert(MOVES[id], id);
  }
  // Maps: rectangular, and every warp, sign and person can be reached on foot from where you arrive
  for (const [id, m] of Object.entries(MAPS)) {
    const w = m.rows[0].length, solid = new Set(m.npcs.map(n => n.x + ',' + n.y));
    m.rows.forEach((r, y) => assert.strictEqual(r.length, w, id + ' row ' + y));
    const open = (x, y) => WALKABLE.includes(m.rows[y]?.[x] ?? '#') && !solid.has(x + ',' + y);
    const entries = Object.values(MAPS).flatMap(o => o.warps.filter(t => t.to === id));
    for (const e of entries) {
      assert(open(e.tx, e.ty), id + ' entry blocked');
      const seen = new Set([e.tx + ',' + e.ty]), todo = [[e.tx, e.ty]];
      while (todo.length) { const [x, y] = todo.pop(); for (const [a, b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) if (open(a, b) && !seen.has(a+','+b)) { seen.add(a+','+b); todo.push([a, b]); } }
      const near = (x, y) => [[x+1,y],[x-1,y],[x,y+1],[x,y-1]].some(p => seen.has(p.join()));
      for (const t of m.warps) assert(seen.has(t.x + ',' + t.y), id + ' warp unreachable');
      for (const n of m.npcs) assert(near(n.x, n.y), id + ' npc unreachable ' + n.id);
      for (const s of Object.keys(m.signs ?? {})) assert(near(...s.split(',').map(Number)), 'sign ' + s);
    }
  }
  // Growth: one monster levels from 5 to 18, evolves three times and keeps the damage it has taken
  const mon = makeMon('fire', 5); mon.hp -= 3; mon.xp = xpFor(18, 'fire');
  let learned = [], evolved = 0;
  for (let ids; (ids = levelUp(mon)); ) learned.push(...ids);
  while (canEvolve(mon)) { evolve(mon); evolved++; }
  assert.strictEqual(mon.level, 18); assert.strictEqual(evolved, 3); assert.strictEqual(monName(mon), 'Infernyx');
  assert.strictEqual(stat(mon, 'hp') - mon.hp, 3);
  assert.deepStrictEqual(learned, ['dash', 'flame', 'hone', 'inferno']);
  // Damage: type chart matters and HP never goes below zero
  const half = () => .5, f = newSide(makeMon('fire', 10, half)), l = newSide(makeMon('leaf', 10, half)), wa = newSide(makeMon('water', 10, half));
  assert(damage(f, l, 'cinder', half).n > 3 * damage(f, wa, 'cinder', half).n);
  l.mon.hp = 1; applyMove(f, l, 'cinder', half); assert.strictEqual(l.mon.hp, 0);
  // Out of PP falls back to Flail
  f.mon.moves.forEach(m => m.pp = 0); assert.strictEqual(chooseMove(f, wa, true), 'flail');
  // Catching gets easier as HP drops and stays a probability
  const ig = makeMon('ignarok', 40); assert(ig.stage === 0 && !canEvolve(ig) && xpFor(40, 'ignarok') === 80000); // a legendary never evolves
  for (const line in LINES) { const m = makeMon(line, 4), full = catchChance(m); m.hp = 1; assert(full > 0 && catchChance(m) > full && catchChance(m) < 1); }
  // Every matchup finishes, and each starter wins a fair share against the first wild monsters
  for (const a of ['fire', 'water', 'leaf']) { let wins = 0;
    for (let i = 0; i < 400; i++) {
      const s = [newSide(makeMon(a, 5)), newSide(makeMon(pick(MAPS.route.wild.lines), 4))]; let turns = 0;
      while (s[0].mon.hp > 0 && s[1].mon.hp > 0) { assert(++turns < 500, 'endless battle');
        const mv = [chooseMove(s[0], s[1], true), chooseMove(s[1], s[0], false)], first = goesFirst(s[0], mv[0], s[1], mv[1]) ? 0 : 1;
        for (const k of [first, 1 - first]) if (s[k].mon.hp > 0) applyMove(s[k], s[1 - k], mv[k]); }
      wins += s[0].mon.hp > 0;
    }
    console.log(a, 'beats early wilds', wins / 4 + '%'); assert(wins > 240, a + ' too weak'); }
  console.log('ok');
}`)(assert);
