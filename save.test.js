// Run: node save.test.js
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
globalThis.PLAYER_LOOK = {}; // from art.js
globalThis.MessageChannel = class { port1 = {}; port2 = {}; }; // the real one would keep Node running
for (const f of ['data.js', 'rules.js', 'game.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), f);
vm.runInThisContext(`(assert) => {
  const entry = MAPS.town.warps.find(w => w.to === 'route'), fresh = () => ({ ...newGame(), name: 'Kai' });
  const good = () => ({ ...fresh(), map: 'route', x: entry.tx, y: entry.ty, starter: 'fire', flags: { starter: true, pim: true }, coins: 320,
    items: { ...fresh().items, rune: 4, salve: 99 }, party: [makeMon('fire', 12), makeMon('stone', 50)], box: [makeMon('storm', 3)] });
  const read = s => readSave(JSON.stringify(s));

  // Round trips: a fresh game, a game in progress, a full team and storage, and an evolution still waiting
  for (const s of [fresh(), { ...good(), name: 'A b~!' }, good()]) assert.deepStrictEqual(read(s), s);
  // A save from before IVs and growth groups: the Runekin gets IVs and its XP is fitted to the new curve
  const old = good(); delete old.party[0].iv; old.party[0].hp = 1; old.party[0].xp = oldXpFor(13) - 1;
  const fit = read(old).party[0];
  assert(fit.iv.length === 4 && fit.iv.every(v => v >= 0 && v <= 31) && fit.xp === xpFor(13, 'fire') - 1 && fit.hp <= stat(fit, 'hp'));
  const full = good();
  full.party = Array.from({ length: 6 }, () => makeMon('water', 49)); full.box = Array.from({ length: MAX_BOX }, () => makeMon('water', 49));
  assert.deepStrictEqual(read(full), full);
  const late = good(); Object.assign(late.party[0], { hp: 0, stage: 0 }); late.party[0].moves[0].pp = 0;
  assert.deepStrictEqual(read(late), late);
  assert(!('junk' in read({ ...good(), junk: 1 })));

  // Every bad file is refused with a readable message
  const bad = (why, change) => {
    const s = good(), text = change(s);
    assert.throws(() => readSave(typeof text === 'string' ? text : JSON.stringify(s)), e => /^(Its?|One) .+\\.$/.test(e.message), why);
  };
  bad('empty', () => ''); bad('not json', () => '{oops'); bad('array', () => '[]'); bad('null', () => 'null'); bad('number', () => '7');
  bad('cut short', s => JSON.stringify(s).slice(0, -9)); bad('too big', s => JSON.stringify(s) + ' '.repeat(MAX_SAVE));
  assert.throws(() => readSave(null), /too big/);
  const set = (path, ...values) => values.forEach(v => bad(path + ' = ' + JSON.stringify(v), s => {
    const keys = path.split('.'), end = keys.pop(), o = keys.reduce((o, k) => o[k], s);
    if (v === undefined) delete o[end]; else o[end] = v;
  }));
  const counts = [undefined, null, -1, 1.5, '3', 1e9, [], {}, true];
  set('version', undefined, 0, 2, '1');
  set('name', undefined, null, '', ' ', ' Kai', 'Kai ', 'elevenchars', 'Zo\u00eb', 'a\\nb', 'Kai\\n', 7, ['Kai']);
  set('map', undefined, 'moon', '__proto__', 'constructor', 'toString', ['route'], 3);
  set('x', ...counts); set('y', ...counts);
  set('dir', undefined, 'north', '__proto__', ['up']);
  // A spot that is now a tree, or off the map, keeps the progress and starts in town
  for (const spot of [{ x: 0, y: 0 }, { x: 999, y: 999 }]) assert.deepStrictEqual(read({ ...late, ...spot }), { ...late, map: 'town', ...MAPS.town.start });
  set('coins', ...counts); set('items', undefined, null, [], 3); set('items.rune', ...counts.slice(1), 100);
  { const old = good(); delete old.items.great; assert.strictEqual(read(old).items.great, 0); } // a save from before an item existed
  set('flags', undefined, null, [], 'x', {}, { starter: 1 }, { starter: true, moon: true }, { starter: true, constructor: true }, { starter: true, sable: true }, { starter: true, badge: true });
  bad('proto flag', s => JSON.stringify(s).replace('"pim":true', '"__proto__":true'));
  set('starter', undefined, null, 'storm', '__proto__', 1);
  set('party', undefined, null, {}, [], [null], [[]], Array(7).fill(makeMon('leaf', 5)));
  set('box', undefined, {}, [5], Array(MAX_BOX + 1).fill(makeMon('leaf', 5)));
  set('party.0.line', undefined, 'ghost', '__proto__', 'hasOwnProperty', ['fire']);
  set('party.0.nature', undefined, 'Grumpy', '__proto__');
  set('party.0.level', ...counts, 0, 51); set('party.0.stage', undefined, null, -1, '1', 3, 4);
  set('party.0.hp', ...counts, 500); set('party.0.xp', ...counts, 0, Math.max(xpFor(13, 'fire'), oldXpFor(13)));
  set('party.0.moves', undefined, null, {}, [], [null], ['bump', 'bump'].map(newMove), ['bump', 'dash', 'jet', 'dart', 'hone'].map(newMove));
  set('party.0.moves.0.id', undefined, 'splat', '__proto__', 'valueOf'); set('party.0.moves.0.pp', ...counts, 99);
  bad('all fainted', s => s.party.forEach(m => { m.hp = 0; }));
  bad('outside without a starter', s => Object.assign(s, fresh(), { map: 'route', x: entry.tx, y: entry.ty }));

  // The player may have saved on the home tile of someone who was out walking: accept it and move that person aside
  const onWarp = (x, y) => here().warps.some(w => w.x === x && w.y === y), apart = () => new Set([P, ...npcs].map(p => p.x + ',' + p.y)).size === npcs.length + 1;
  for (const [map, m] of Object.entries(MAPS)) for (const n of m.npcs) {
    if (!WALKABLE.includes(m.rows[n.y][n.x])) continue;
    S = read({ ...good(), map, x: n.x, y: n.y });
    enterMap(map, S.x, S.y, S.dir);
    const moved = npcs.find(p => p.id === n.id);
    assert(P.x === n.x && P.y === n.y && apart() && WALKABLE.includes(tileAt(moved.x, moved.y)) && !onWarp(moved.x, moved.y), 'not moved aside: ' + n.id);
    assert(Math.abs(moved.x - n.x) + Math.abs(moved.y - n.y) <= 3, 'moved too far: ' + n.id);
  }
  // People wander for an hour: always on free ground, off warps and doorsteps, near home; trainers and staff stay put
  for (const [map, m] of Object.entries(MAPS)) {
    S = { ...good(), map };
    const entry = Object.values(MAPS).flatMap(o => o.warps).find(w => w.to === map), steps = {};
    enterMap(map, entry.tx, entry.ty, 'down');
    for (let t = 0; t < 216000; t++) {
      wander(true);
      for (const n of npcs) if (n.left === 16) {
        steps[n.id] = (steps[n.id] ?? 0) + 1;
        assert(apart() && WALKABLE.includes(tileAt(n.x, n.y)) && Math.abs(n.x - n.home.x) <= 2 && Math.abs(n.y - n.home.y) <= 2, n.id + ' went astray');
        assert(!here().warps.some(w => Math.abs(w.x - n.x) + Math.abs(w.y - n.y) < 2), n.id + ' blocks a door');
      }
    }
    for (const n of m.npcs) assert.strictEqual(!!steps[n.id], !n.trainer && !n.role && n.id !== 'guard', n.id + ' steps: ' + steps[n.id]);
  }
  console.log('ok');
}`)(assert);
