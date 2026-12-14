// Run: node save.test.js
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
globalThis.MessageChannel = class { port1 = {}; port2 = {}; }; // the real one would keep Node running
for (const f of ['data.js', 'rules.js', 'game.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), f);
vm.runInThisContext(`(assert) => {
  const entry = MAPS.town.warps.find(w => w.to === 'route'), fresh = () => ({ ...newGame(), name: 'Kai' });
  const good = () => ({ ...fresh(), map: 'route', x: entry.tx, y: entry.ty, starter: 'fire', flags: { starter: true, pim: true }, coins: 320,
    items: { rune: 4, salve: 99 }, party: [makeMon('fire', 12), makeMon('stone', 50)], box: [makeMon('storm', 3)] });
  const read = s => readSave(JSON.stringify(s));

  // Round trips: a fresh game, a game in progress, a full team and storage, and an evolution still waiting
  for (const s of [fresh(), { ...good(), name: 'A b~!' }, good()]) assert.deepStrictEqual(read(s), s);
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
  set('x', ...counts, 0); set('y', ...counts, 0);
  set('dir', undefined, 'north', '__proto__', ['up']);
  bad('on a person', s => { const n = MAPS.route.npcs[0]; s.x = n.x; s.y = n.y; });
  set('coins', ...counts); set('items', undefined, null, [], 3); set('items.rune', ...counts, 100);
  set('flags', undefined, null, [], 'x', {}, { starter: 1 }, { starter: true, moon: true }, { starter: true, constructor: true }, { starter: true, sable: true }, { starter: true, badge: true });
  bad('proto flag', s => JSON.stringify(s).replace('"pim":true', '"__proto__":true'));
  set('starter', undefined, null, 'storm', '__proto__', 1);
  set('party', undefined, null, {}, [], [null], [[]], Array(7).fill(makeMon('leaf', 5)));
  set('box', undefined, {}, [5], Array(MAX_BOX + 1).fill(makeMon('leaf', 5)));
  set('party.0.line', undefined, 'ghost', '__proto__', 'hasOwnProperty', ['fire']);
  set('party.0.nature', undefined, 'Grumpy', '__proto__');
  set('party.0.level', ...counts, 0, 51); set('party.0.stage', undefined, null, -1, '1', 3, 4);
  set('party.0.hp', ...counts, 500); set('party.0.xp', ...counts, 0, xpFor(13));
  set('party.0.moves', undefined, null, {}, [], [null], ['bump', 'bump'].map(newMove), ['bump', 'dash', 'jet', 'dart', 'hone'].map(newMove));
  set('party.0.moves.0.id', undefined, 'splat', '__proto__', 'valueOf'); set('party.0.moves.0.pp', ...counts, 99);
  bad('all fainted', s => s.party.forEach(m => { m.hp = 0; }));
  bad('outside without a starter', s => Object.assign(s, fresh(), { map: 'route', x: entry.tx, y: entry.ty }));
  console.log('ok');
}`)(assert);
