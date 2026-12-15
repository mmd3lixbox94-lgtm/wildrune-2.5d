// Writes three original, upbeat battle pieces for solo piano as MIDI files: node music/compose.js
// Style (not melodies) borrowed from fast chiptune-piano battle music: driving left-hand octaves,
// syncopated minor hooks, off-beat stabs, an octave-up last chorus and a chromatic run to the end.
const fs = require('fs'), path = require('path');
const PPQ = 480, S16 = PPQ / 4, BAR = 16;
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = n => { const [, l, acc, o] = n.match(/^([A-G])([#b]?)(\d)$/); return 12 * (+o + 1) + NOTE[l] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0); };
const chord = c => { const [, l, acc, m] = c.match(/^([A-G])([#b]?)(m?)$/); const r = NOTE[l] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0); return { root: r, third: m ? 3 : 4 }; };
let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

function song({ bpm, intro, a, b, chordsB, lh, mod = 0, pedal = false }) {
  const ev = []; let bar = 0;
  const add = (t16, len16, n, vel) => {
    const jit = Math.round((rnd() - .5) * 14), t = Math.max(0, bar * BAR * S16 + t16 * S16 + jit);
    ev.push([t, 0x90, n, Math.max(30, Math.min(127, Math.round(vel + (rnd() - .5) * 10)))], [t + Math.max(30, len16 * S16 - 25), 0x80, n, 0]);
  };
  const low = (r, o) => 12 * (o + 1) + r;
  const left = (c, shift) => {
    const { root, third } = chord(c), r = (root + shift) % 12, base = low(r, 2) < 36 ? low(r, 3) : low(r, 2);
    if (lh === 'pump') [0, 12, 12, 0, 12, 12, 0, 12].forEach((d, i) => add(i * 2, 1.6, base + d, [0, 3, 6].includes(i) ? 98 : 72));
    if (lh === 'gallop') for (let k = 0; k < 4; k++) { add(k * 4, 2, base, 96); add(k * 4 + 2, 1, base + 12, 70); add(k * 4 + 3, 1, base + 7 + 12 * (base + 19 > 64 ? 0 : 1) - 12, 74); }
    if (lh === 'arp') [0, 7, 12, third + 12, 19, third + 12, 12, 7].concat([0, 7, 12, third + 12, 19, 24, 19, 12]).forEach((d, i) => add(i, 1.5, base + d, i % 4 ? 66 : 88));
  };
  const stabs = (c, shift, o = 5) => {
    const { root, third } = chord(c), r = low((root + shift) % 12, o - 1);
    const v = [r, r + third, r + 7].map(n => n < 60 ? n + 12 : n);
    [0, 3, 6, 10, 12].forEach((t, i) => v.forEach(n => add(t, 2, n, i === 0 || i === 2 ? 104 : 88)));
  };
  const tune = (line, shift, up = 0, dbl = false) => {
    let t = 0;
    for (const [n, d] of line) { const m = midi(n) + shift + up; add(t, d, m, 96 + (d >= 3 ? 8 : 0)); if (dbl) add(t, d, m - 12, 84); t += d; }
  };
  const pedalBar = () => { if (pedal) { const t = bar * BAR * S16; ev.push([t + 15, 0xB0, 64, 127], [t + BAR * S16 - 20, 0xB0, 64, 0]); } };
  const section = (chords, fn, shift = 0) => chords.forEach((c, i) => { pedalBar(); left(c, shift); fn(c, i); bar++; });

  section(intro, c => stabs(c, 0));
  section(a.chords, (c, i) => tune(a.lines[i], 0));
  section(chordsB, c => stabs(c, 0)); // the bridge stays in the home key; the key change comes after it
  if (mod) section(a.chords, (c, i) => tune(a.lines[i], mod, 0, true), mod);
  section(a.chords, (c, i) => tune(a.lines[i], mod, 12, true), mod);
  // a chromatic run up to the home note, then the last chord rings
  const home = midi(a.home) + mod;
  for (let i = 0; i < 16; i++) add(i, 1, home - 16 + i, 80 + i * 2);
  left(a.chords[0], mod); bar++;
  ev.push([bar * BAR * S16 + 10, 0xB0, 64, 127]);
  const { root, third } = chord(a.chords[0]), r = 12 * 3 + (root + mod) % 12;
  [r, r + 12, r + 24, r + 24 + third, r + 31, r + 36].forEach(n => add(0, 14, n, 112));
  ev.push([bar * BAR * S16 + BAR * S16 + 200, 0xB0, 64, 0]);
  return { bpm, ev };
}

function writeMidi(file, { bpm, ev }) {
  ev.sort((x, y) => x[0] - y[0] || (x[1] === 0x80 ? -1 : 1));
  const vlq = n => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
  const us = Math.round(60e6 / bpm), data = [0, 0xFF, 0x51, 3, us >> 16 & 255, us >> 8 & 255, us & 255, 0, 0xC0, 0];
  let last = 0;
  for (const [t, s, a, b] of ev) { data.push(...vlq(t - last), s, a, b); last = t; }
  data.push(0, 0xFF, 0x2F, 0);
  const head = [0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, PPQ >> 8, PPQ & 255];
  const len = data.length, trk = [0x4D, 0x54, 0x72, 0x6B, len >>> 24, len >> 16 & 255, len >> 8 & 255, len & 255];
  fs.writeFileSync(file, Buffer.from([...head, ...trk, ...data]));
}

const L = s => s.trim().split(/\s+/).map(x => { const [n, d] = x.split(':'); return [n, +d]; });
const runebreaker = song({ bpm: 168, lh: 'pump', intro: ['Dm', 'Dm'], chordsB: ['Bb', 'C', 'Dm', 'Dm', 'Gm', 'A', 'Dm', 'A'], a: { home: 'D5', chords: ['Dm', 'Bb', 'C', 'Dm', 'Dm', 'Bb', 'Gm', 'A'], lines: [
  L('A4:2 D5:2 E5:2 F5:3 E5:1 D5:2 F5:2 A5:2'), L('G5:3 F5:3 D5:2 F5:2 G5:2 A5:4'), L('G5:2 E5:2 C5:2 E5:3 G5:3 C6:4'), L('A5:3 G5:3 F5:2 E5:2 D5:2 E5:2 F5:2'),
  L('A5:2 A5:2 D6:3 C6:1 A5:2 F5:2 A5:2 C6:2'), L('Bb5:3 A5:3 G5:2 F5:2 G5:2 Bb5:4'), L('G5:2 Bb5:2 D6:2 C6:3 Bb5:3 A5:4'), L('C#6:4 E6:4 A5:2 G5:2 E5:2 C#5:2')] } });
const cinder = song({ bpm: 152, lh: 'gallop', intro: ['Em', 'B'], chordsB: ['C', 'D', 'Em', 'Em', 'Am', 'B', 'C', 'B'], a: { home: 'E5', chords: ['Em', 'C', 'D', 'B', 'Em', 'C', 'Am', 'B'], lines: [
  L('E5:1 F#5:1 G5:2 B5:3 A5:1 G5:2 F#5:2 E5:2 B4:2'), L('C5:2 E5:2 G5:3 F#5:3 E5:2 G5:4'), L('F#5:2 A5:2 D6:3 C6:1 A5:2 F#5:2 D5:4'), L('D#5:4 F#5:4 B5:4 A5:2 F#5:2'),
  L('E6:3 D6:3 B5:2 G5:2 A5:2 B5:4'), L('C6:3 B5:3 G5:2 E5:2 G5:2 C6:4'), L('A5:2 C6:2 E6:4 D6:2 C6:2 B5:2 A5:2'), L('B5:6 D#6:2 F#6:4 D#6:2 B5:2')] } });
const lastLight = song({ bpm: 138, lh: 'arp', pedal: true, mod: 2, intro: ['C', 'G'], chordsB: ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'G'], a: { home: 'C5', chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'], lines: [
  L('E5:4 G5:4 C6:6 B5:2'), L('D6:4 B5:2 G5:2 D6:6 C6:2'), L('C6:4 E6:4 A5:6 B5:2'), L('C6:3 A5:3 F5:2 A5:4 C6:4'),
  L('G5:4 E6:4 D6:2 C6:2 D6:4'), L('B5:3 D6:3 G6:6 F6:2 E6:2'), L('F6:4 E6:2 D6:2 C6:4 A5:4'), L('B5:4 C6:2 D6:2 D6:8')] } });

const dir = __dirname;
for (const [name, s] of [['runebreaker', runebreaker], ['cinder-duel', cinder], ['last-light', lastLight]]) {
  for (const line of [].concat(s.ev)) if (line[2] > 108 && line[1] === 0x90) throw Error(name + ' note too high: ' + line[2]);
  writeMidi(path.join(dir, name + '.mid'), s);
  console.log(name, (s.ev.at(-1)[0] / PPQ * 60 / s.bpm).toFixed(1) + 's');
}
