// All sound is made here with WebAudio. Nothing plays until wakeSound() runs inside a key press.
const VOLUMES = [0, .03, .055, .1]; // Off, Low, Medium, High
let audio = null, mix = null, master = null, hiss = null, volume = 1, muted = false;
try {
  muted = localStorage.getItem('wildrune-muted') === '1';
  volume = { 2: 2, 3: 3 }[localStorage.getItem('wildrune-volume')] ?? 1;
} catch { /* storage blocked: start at Low */ }

function wakeSound() {
  try {
    if (!audio) {
      audio = new AudioContext();
      connectSound();
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch { audio = null; }
}

function connectSound() {
  // Every sound goes through a compressor first, so layered ones cannot jump out
  mix = audio.createDynamicsCompressor();
  mix.threshold.value = -20; mix.ratio.value = 16; mix.knee.value = 6; mix.attack.value = .002; mix.release.value = .15;
  master = audio.createGain();
  master.gain.value = VOLUMES[soundLevel()];
  mix.connect(master).connect(audio.destination);
  hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

const soundLevel = () => muted ? 0 : volume;
// Level 0 mutes but keeps the last volume, so M can bring it back.
function setSound(level) {
  muted = !level;
  volume = level || volume;
  try {
    localStorage.setItem('wildrune-muted', muted ? '1' : '0');
    localStorage.setItem('wildrune-volume', String(volume));
  } catch { /* remembered for this visit only */ }
  if (master) master.gain.value = VOLUMES[level];
}

// One note: pitch glides through `freqs`. vib = [rate, depth], am = growl rate. wave 'noise' is filtered hiss.
function note(wave, freqs, secs, vol, at = 0, vib = null, am = 0) {
  const t = audio.currentTime + at, env = audio.createGain(), noise = wave === 'noise';
  const src = noise ? audio.createBufferSource() : audio.createOscillator();
  let pitch = src.frequency, tail = env;
  if (noise) {
    const band = audio.createBiquadFilter();
    band.type = 'bandpass';
    src.buffer = hiss; src.loop = true; src.connect(band).connect(env);
    pitch = band.frequency;
  } else {
    src.type = wave; src.connect(env);
  }
  const lfo = (type, rate, depth, param) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = rate; g.gain.value = depth;
    o.connect(g).connect(param); o.start(t); o.stop(t + secs);
  };
  pitch.setValueAtTime(freqs[0], t);
  freqs.slice(1).forEach((f, i) => pitch.linearRampToValueAtTime(f, t + secs * (i + 1) / (freqs.length - 1)));
  if (vib) lfo('sine', vib[0], freqs[0] * vib[1], pitch);
  if (am) {
    tail = audio.createGain();
    tail.gain.value = .55;
    lfo('square', am, .45, tail.gain);
    env.connect(tail);
  }
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(vol, t + Math.min(.015, secs / 4));
  env.gain.setValueAtTime(vol, t + secs * .55);
  env.gain.linearRampToValueAtTime(0, t + secs);
  tail.connect(mix);
  src.start(t); src.stop(t + secs);
}

function play(notes) {
  if (!audio || muted) return;
  try { for (const n of notes) note(...n); } catch (e) { console.warn('Sound skipped:', e.message); }
}

const SFX = {
  cursor: [['square', [900], .03, .25]],
  confirm: [['square', [700], .04, .3], ['square', [1050], .06, .3, .04]],
  alert: [['square', [1200, 1500], .12, .4]],
  hit: [['noise', [1400, 300], .16, 1.4], ['triangle', [220, 70], .14, .8]],
  super: [['noise', [2600, 300], .3, 1.6], ['sawtooth', [520, 60], .28, .6], ['noise', [900, 200], .2, 1.2, .12]],
  heal: [523, 659, 784, 1047].map((f, i) => ['sine', [f], .16, .6, i * .09]),
  catch: [392, 523, 659, 784, 1047].map((f, i) => ['square', [f], i === 4 ? .35 : .1, .35, i * .1]),
  level: [523, 523, 784, 1047].map((f, i) => ['triangle', [f], i === 3 ? .3 : .08, .9, i * .09]),
  evolve: [330, 415, 494, 659, 831, 988, 1319].map((f, i) => ['triangle', [f, f * 1.01], i === 6 ? .7 : .16, .8, i * .11]),
  save: [['sine', [880], .1, .6], ['sine', [1319], .25, .6, .1]],
};
const sfx = name => play(SFX[name]);

// Move sounds: tier 0 = light, 1 = medium, 2 = the strongest moves (they also get a deep rumble)
const MOVE_SOUND = {
  fire: t => [['noise', [600, 2400, 900], .35 + .25 * t, 1 + .5 * t], ['sawtooth', [110, 220, 90], .3 + .2 * t, .25 + .1 * t]],
  water: t => [['noise', [3000, 1200, 2600], .4 + .25 * t, .9 + .4 * t], ['sine', [300, 700, 250], .3 + .2 * t, .5, 0, [18, .2]]],
  leaf: t => [['noise', [5000, 3000, 5000], .3 + .2 * t, .6 + .3 * t, 0, null, 30], ['triangle', [500, 800, 600], .25 + .2 * t, .35]],
  storm: t => [['square', [1600, 400, 1800, 300], .18 + .15 * t, .3 + .1 * t, 0, [60, .3]], ['noise', [6000, 2000], .2 + .25 * t, 1 + .5 * t, .05]],
  stone: t => [['noise', [400, 150], .35 + .3 * t, 1.4 + .5 * t], ['triangle', [90, 40], .4 + .3 * t, .9]],
  plain: t => [['noise', [2000, 600], .15 + .1 * t, .8], ['square', [600, 900], .08, .2]],
};
const RAISE = [440, 554, 659, 880].map((f, i) => ['triangle', [f, f * 1.3], .12, .4, i * .07]);
const LOWER = [660, 520, 390, 300].map((f, i) => ['square', [f, f * .7], .12, .22, i * .08]);
function moveSfx(id) {
  const m = MOVES[id];
  if (!m.power) return play(m.heal ? SFX.heal : m.by > 0 ? RAISE : LOWER);
  const t = m.power >= 95 ? 2 : m.power >= 65 ? 1 : 0, notes = MOVE_SOUND[m.type](t);
  if (t === 2) notes.push(['sine', [70, 30], 1, 1], ['noise', [300, 80], .9, 1.6, .2]);
  play(notes);
}

// Ignarok: long, layered and far deeper than any cry.
const roar = () => play([
  ['sawtooth', [70, 135, 150, 120, 48], 3, .8, 0, [7, .06], 31],
  ['sawtooth', [47, 91, 100, 78, 33], 3.2, .8, 0, [5, .05], 23],
  ['square', [210, 420, 390, 260, 90], 2.5, .22, .1, [11, .09], 47],
  ['noise', [350, 900, 700, 250], 3, 2.2, 0, null, 37],
  ['noise', [1500, 2800, 1200], 2.2, .9, .15, null, 61],
  ['sine', [42, 58, 30], 3.4, 1],
]);
// A long roll, now near, now far
const thunder = () => { const d = Math.random(); play([['noise', [420 - d * 200, 160, 220, 90], 2.6 + d, 2.2 - d, 0, null, 9], ['noise', [1800, 500, 200], .5, 1.1 * (1 - d), 0], ['sine', [62, 40, 52, 30], 2.8 + d, .8]]); };
const fire = () => play([
  ['noise', [300, 1600, 900, 350], 2.4, 2.4, 0, null, 13],
  ['noise', [2500, 5200, 3000], 2, .8, .1, null, 29],
  ['triangle', [80, 60, 40], 2.4, .9],
]);

const CRIES = {
  fire:  { wave: 'sawtooth', hz: 430, bend: [1, 1.7, .8], secs: .16, pulses: 2, am: 55, noise: [2400, 1.2] },      // crackly bark
  water: { wave: 'sine', hz: 520, bend: [.7, 1.3, .8, 1.5, 1], secs: .5, pulses: 1, vib: [13, .18] },              // bubbly warble
  leaf:  { wave: 'triangle', hz: 330, bend: [1, .8, 1.15, .7], secs: .42, pulses: 1, am: 24, noise: [5200, .8] },  // creaky rustle
  storm: { wave: 'square', hz: 1150, bend: [.8, 1.8, 1.2], secs: .09, pulses: 3, vib: [70, .12] },                 // electric chirp
  beetle: { wave: 'square', hz: 260, bend: [1, .9, 1.1, .85], secs: .3, pulses: 2, am: 38, noise: [3200, .6] },    // clicking buzz
  newt:  { wave: 'sine', hz: 380, bend: [1, .8, 1.2, .9], secs: .38, pulses: 2, vib: [9, .1] },                     // gulping croak
  owl:   { wave: 'triangle', hz: 700, bend: [1.2, .9, 1, .8], secs: .3, pulses: 2, vib: [6, .04], noise: [4200, .4] }, // hooting chirp
  ignarok: { wave: 'sawtooth', hz: 90, bend: [1, 1.6, 1.2, .6], secs: .9, pulses: 1, vib: [7, .08], am: 23, noise: [700, 2.2] }, // a deep roar
  gecko: { wave: 'triangle', hz: 900, bend: [1, 1.4, 1.1, 1.6], secs: .14, pulses: 3, vib: [22, .08] },             // crystal chirp
  stone: { wave: 'sawtooth', hz: 120, bend: [1, 1.25, .75], secs: .55, pulses: 1, vib: [9, .05], am: 19, noise: [300, 1.8] }, // gravelly rumble
};

// Later stages are lower, longer and have more voices; fainting droops away.
function cry(line, stage, faint = false) {
  const c = CRIES[line], secs = c.secs * (1 + .28 * stage) * (faint ? 1.5 : 1);
  const voices = [1, .5, 1.012, .75].slice(0, stage + 1), vol = .6 / Math.sqrt(voices.length);
  const bend = (faint ? [...c.bend, .4] : c.bend).map(b => b * c.hz * .82 ** stage);
  const notes = [];
  for (let p = 0; p < c.pulses; p++) {
    const at = p * secs * 1.2;
    for (const v of voices) notes.push([c.wave, bend.map(f => f * v), secs, vol, at, c.vib, c.am]);
    if (c.noise) notes.push(['noise', [c.noise[0] * .9 ** stage, c.noise[0] * .6], secs, c.noise[1] * .6, at, null, c.am]);
  }
  play(notes);
}


// Music: 16-bit style tunes, one per scene and zone. Pulse-wave lead, triangle bass, chord arpeggios, noise drums.
// mel: 8 bars of 8 eighth notes. 1-7 = scale degree, + octave up, _ octave down, - hold, . rest.
// chords: the scale degree each bar's chord is built on. bass: 8 eighths, 1 root, 5 fifth, 8 octave, . rest.
// drums: k kick, s snare, h hat, t timpani, one letter per eighth, . silence.
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], harm: [0, 2, 3, 5, 7, 8, 11] };
const TRACKS = {
  // title: bright and heroic
  title: { bpm: 132, root: 62, scale: 'major', chords: [1, 5, 6, 4, 1, 5, 4, 5], lead: 'pulse25', echo: .15,
    mel: '1 - 3 5 1+ - - -|7 - 6 5 2 - - -|3+ - 2+ 1+ 6 - 1+ -|2+ - - 1+ 6 - 4 -|5 - 1+ - 3+ - 1+ -|2+ - 7 - 5 - 7 -|1+ - 6 - 4 6 1+ 2+|2+ - - - 5 . 5 7',
    bass: '1.5.8.5.', arp: true, drums: 'khshkksh' },
  // the cinematic: slow, dark and huge, timpani and low brass
  opening: { bpm: 72, root: 50, scale: 'harm', chords: [1, 1, 6, 5, 1, 6, 4, 5], lead: 'sawtooth', echo: .4, leadCut: 1400,
    mel: '1 - - - - - 5_ -|1 - 2 - 3 - - -|1 - - - 6_ - - -|7_ - 1 - 2 - - -|5 - - - 4 - 3 -|3 - - - 1 - - -|4 - - - 6 - 5 4|7_ - - - 2 - - -',
    bass: '1-------', pad: true, drums: 't...t.t.' },
  // the Professor: warm and full of wonder
  professor: { bpm: 92, root: 65, scale: 'major', chords: [1, 3, 4, 5, 6, 4, 1, 5], lead: 'triangle', echo: .3,
    mel: '3 - - 2 1 - 5_ -|7_ - 1 - 3 - - -|4 - - 3 2 - 1 -|2 - - - . . 5_ -|1 - - 7_ 6_ - 1 -|4 - - 3 4 - 6 -|5 - 3 - 1 - 3 -|2 - - - - - . .',
    bass: '1...5...', arp: true, drums: '' },
  // Fernhollow: a cosy home town
  town: { bpm: 104, root: 67, scale: 'major', chords: [1, 4, 1, 5, 1, 4, 5, 1], lead: 'pulse25', echo: .1, leadCut: 3000,
    mel: '5 - 3 - 1 - 3 5|6 - 4 - 6 - 1+ -|5 - 3 - 5 4 3 2|2 - - - 5_ - - -|5 - 3 - 1 - 3 5|6 - 1+ - 2+ 1+ 6 -|5 - 7_ - 2 - 4 -|3 - 1 - 1 - . .',
    bass: '1.5.1.5.', arp: true, drums: 'khshkhsh' },
  // Route 1: out on the road, adventurous
  route: { bpm: 144, root: 57, scale: 'major', chords: [1, 3, 4, 5, 6, 5, 4, 5], lead: 'pulse25', echo: .12,
    mel: '1 . 1 3 5 - 3 -|7 - 5 - 3 - 5 -|6 - 4 6 1+ - 6 -|5 - - - 2 3 4 5|6 - 1+ - 3+ - 1+ -|7 - 5 - 2+ - 7 -|1+ - 6 - 4 - 6 -|5 - - - 7_ 1 2 -',
    bass: '1.1.5.8.', arp: true, drums: 'khshkksh' },
  // Echo Cave: slow, hollow and dripping
  cave: { bpm: 72, root: 52, scale: 'minor', chords: [1, 6, 4, 5, 1, 6, 4, 5], lead: 'triangle', echo: .5, drips: true,
    mel: '1 - - - 5 - - -|3 - - - - - 2 -|1 - - - 6_ - - -|7_ - - - - - . .|5 - - 6 5 - 3 -|1 - - - 3 - - -|4 - 3 - 1 - 6_ -|7_ - - - - - - -',
    bass: '1---5---', pad: true, drums: '' },
  // the Gym: tense and determined
  gym: { bpm: 132, root: 60, scale: 'minor', chords: [1, 1, 6, 7, 1, 1, 6, 7], lead: 'pulse25', echo: .15,
    mel: '1 - 1 - 5 - 3 -|4 - 3 - 2 - 7_ -|1 - 1 - 6 - 5 -|4 - - - 2 - - -|5 - 5 - 1+ - 7 -|6 - 5 - 4 - 3 -|3 - 4 - 5 - 6 -|7 - - - 5 - - -',
    bass: '1.1.1.5.', arp: true, drums: 'khshkkss' },
  // the Lab, Rest House, Home and the hut: calm and safe
  indoor: { bpm: 88, root: 60, scale: 'major', chords: [1, 6, 4, 5, 1, 6, 2, 1], lead: 'triangle', echo: .2,
    mel: '3 - 5 - 1+ - 5 -|6 - 5 - 3 - 1 -|4 - 6 - 1+ - 6 -|7 - - - 5 - - -|3 - 5 - 1+ - 2+ -|1+ - 6 - 5 - 3 -|4 - 3 - 2 - 4 -|3 - - - 1 - - -',
    bass: '1...5...', arp: true, drums: '' },
  // a wild Runekin: fast and urgent
  wild: { bpm: 168, root: 57, scale: 'minor', chords: [1, 6, 7, 1, 4, 6, 7, 7], lead: 'pulse25', echo: .08,
    mel: '1 2 3 1 5 - 3 -|6_ 1 3 6_ 1 - 3 -|7_ 2 4 2 5 - 4 -|3 - 2 - 1 - 5_ -|4 5 6 4 1+ - 6 -|6 5 3 1 3 - 1 -|2 - 4 - 7 - 5 -|2+ - 1+ - 7 - 5 -',
    bass: '18181818', arp: true, drums: 'khshkksh' },
  // a trainer battle: faster and more heroic
  trainer: { bpm: 176, root: 62, scale: 'minor', chords: [1, 7, 6, 7, 1, 7, 6, 7], lead: 'pulse25', echo: .08,
    mel: '5 - 5 6 5 - 3 -|4 - 4 5 4 - 2 -|3 - 3 4 3 - 1 -|2 - 7_ - 2 - 4 -|5 - 1+ - 7 - 5 -|4 - 7 - 6 - 4 -|3 - 6 - 5 - 3 -|2 - 4 - 7 - 2+ -',
    bass: '11581158', arp: true, drums: 'khshkkss' },
  // Leader Brann: heavy, the Living Mountain
  leader: { bpm: 152, root: 52, scale: 'minor', chords: [1, 1, 6, 6, 4, 4, 7, 7], lead: 'sawtooth', echo: .12, leadCut: 2400,
    mel: '1 - - 1 5 - 4 -|3 - 2 - 1 - 7_ -|1 - - 1 6 - 5 -|3 - - - . . 3 -|4 - - 4 1+ - 7 -|6 - 4 - 1 - 4 -|2+ - 1+ - 7 - 5 -|2 - 4 - 5 - 7 -',
    bass: '11111158', arp: true, drums: 'kkshkkst' },
};
Object.assign(TRACKS, {
  // Ignarok arrives: fast, pounding timpani, low brass and a screaming lead
  ignarok: { bpm: 152, root: 50, scale: 'harm', chords: [1, 1, 6, 5, 1, 1, 4, 5], lead: 'sawtooth', echo: .25, leadCut: 2800,
    mel: '1+ - - 7 1+ - 5 -|6 - 5 - 3 - 5 -|1+ - - 7 1+ - 3+ -|2+ - - - 7 - - -|5+ - 4+ 3+ 2+ - 1+ -|7 - 6 - 5 - 3 -|4 - 6 - 1+ - 3+ -|2+ - 7 - 5 - 7 -',
    bass: '11111111', pad: true, arp: true, drums: 'tkskttsk' },
  // evolution, before: a heartbeat under a slow climb, holding its breath
  evolve: { bpm: 96, root: 57, scale: 'harm', chords: [1, 1, 4, 4, 6, 6, 5, 5], lead: 'triangle', echo: .45,
    mel: '1 - - - 2 - - -|3 - - - 4 - - -|4 - - - 5 - - -|6 - - - 7 - - -|1+ - - - 7 - - -|6 - - - 5 - - -|5 - 6 - 7 - 1+ -|2+ - - - 7 - - -',
    bass: '11111111', pad: true, drums: 'k..k....' },
  // evolution, after: a bright fanfare
  evolved: { bpm: 140, root: 62, scale: 'major', chords: [1, 4, 5, 1, 6, 4, 5, 1], lead: 'pulse25', echo: .2,
    mel: '5 . 5 . 5 - 1+ -|1+ - 2+ - 3+ - - -|4+ - 3+ - 2+ - 1+ -|2+ - - - 5 - - -|6 - 5 - 4 - 6 -|1+ - 7 - 6 - 4 -|5 - 7 - 2+ - 4+ -|3+ - - - 1+ - - -',
    bass: '1.5.8.5.', arp: true, pad: true, drums: 'kshskshs' },
});
// the moment it evolves: a big bright chord over a deep boom
SFX.fanfare = [[262, 'triangle', .9], [523, 'sawtooth', .45], [659, 'sawtooth', .38], [784, 'sawtooth', .38], [1047, 'pulse', .25], [131, 'triangle', .9]]
  .map(([f, wave, vol]) => [wave === 'pulse' ? 'square' : wave, [f, f * 1.003], 1.8, vol, 0]);
for (const t of Object.values(TRACKS)) t.bars ||= t.mel.split('|').map(b => b.trim().split(/\s+/));
const ZONE_TRACK = { town: 'town', route: 'route', cave: 'cave', gym: 'gym', mistmarsh: 'cave', cinderpeak: 'route', skyreach: 'route', hollow: 'ignarok', forgegym: 'gym' }; // other maps are indoors

let musicScene = 'title'; // set by game.js for the scenes that are not the world or a battle
let band = null, echoSend = null, pulses = {}, playing = '', step8 = 0, nextAt = 0;

function currentTrack() {
  if (view === drawBattle && B) return !B.trainer ? (B.foe.mon.line === 'ignarok' ? 'ignarok' : 'wild')
    : B.trainer.id.startsWith('sable') ? 'rival' : look(S.map) === 'gym' ? 'gymfight' : 'trainer';
  if (view === drawWorld && S) return ZONE_TRACK[S.map] || 'indoor';
  return musicScene;
}

const hz = m => 440 * 2 ** ((m - 69) / 12);
const degree = (t, d, octave = 0) => { const s = SCALES[t.scale], i = d - 1; return t.root + s[((i % 7) + 7) % 7] + 12 * (Math.floor(i / 7) + octave); };
function voice(wave, midi, t, secs, vol, { cut = 6000, echo = 0, vib = 0 } = {}) {
  const o = audio.createOscillator(), f = audio.createBiquadFilter(), g = audio.createGain();
  if (pulses[wave]) o.setPeriodicWave(pulses[wave]); else o.type = wave;
  o.frequency.value = hz(midi);
  if (vib) { const l = audio.createOscillator(), d = audio.createGain(); l.frequency.value = 5.5; d.gain.value = hz(midi) * vib; l.connect(d).connect(o.frequency); l.start(t + .12); l.stop(t + secs); }
  f.type = 'lowpass'; f.frequency.value = cut;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.setValueAtTime(vol, t + secs * .7); g.gain.linearRampToValueAtTime(0, t + secs);
  o.connect(f).connect(g).connect(band);
  if (echo) { const e = audio.createGain(); e.gain.value = echo; g.connect(e).connect(echoSend); }
  o.start(t); o.stop(t + secs + .02);
}
function drum(kind, t) {
  if (kind === 'k' || kind === 't') {
    const o = audio.createOscillator(), g = audio.createGain(), big = kind === 't';
    o.type = big ? 'triangle' : 'sine';
    o.frequency.setValueAtTime(big ? 110 : 150, t); o.frequency.exponentialRampToValueAtTime(big ? 48 : 40, t + (big ? .5 : .12));
    g.gain.setValueAtTime(big ? .9 : .7, t); g.gain.exponentialRampToValueAtTime(.001, t + (big ? 1.1 : .16));
    o.connect(g).connect(band); o.start(t); o.stop(t + 1.2);
  }
  if (kind === 's' || kind === 'h' || kind === 't') {
    const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), len = { s: .14, h: .035, t: .6 }[kind];
    s.buffer = hiss; f.type = kind === 'h' ? 'highpass' : 'bandpass'; f.frequency.value = { s: 1800, h: 7500, t: 300 }[kind];
    g.gain.setValueAtTime({ s: .45, h: .12, t: .35 }[kind], t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    s.connect(f).connect(g).connect(band); s.start(t, Math.random() * .5); s.stop(t + len);
  }
}

// Plays eighth note n of track t at time `at`.
function eighth(t, n, at, len) {
  const bar = (n >> 3) % t.bars.length, pos = n & 7, chord = t.chords[bar], notes = t.bars[bar];
  const tok = notes[pos];
  if (tok && /\d/.test(tok)) {
    let hold = 1;
    while (notes[pos + hold] === '-') hold++;
    voice(t.lead, degree(t, +tok.match(/\d/)[0], tok.includes('+') ? 1 : tok.includes('_') ? -1 : 0) + 12, at, len * hold * .95, .2,
      { cut: t.leadCut || 5000, echo: t.echo, vib: hold > 2 ? .012 : 0 });
  }
  const b = t.bass[pos];
  if (b && /\d/.test(b)) {
    let hold = 1;
    while (t.bass[pos + hold] === '-') hold++;
    voice('triangle', degree(t, chord + (b === '5' ? 4 : 0), b === '8' ? -1 : -2), at, len * hold * .9, .5, { cut: 900 });
  }
  if (t.arp) voice('pulse12', degree(t, chord + [0, 2, 4, 2][pos % 4], 0), at, len * .8, .06, { cut: 3500 });
  if (t.pad && pos === 0) for (const k of [0, 2, 4]) voice('sawtooth', degree(t, chord + k, 0), at, len * 8, .045, { cut: 900, echo: .3 });
  const k = t.drums[pos];
  if (k && k !== '.') drum(k, at);
  if (t.drips && Math.random() < .07) voice('sine', degree(t, 1 + Math.floor(Math.random() * 7), 2), at + Math.random() * len, .08, .07, { echo: .6 });
}

// Recorded piano pieces: [file, bpm, loop start bar, loop end bar]. After the intro each one loops
// through its main sections and skips its closing run, so it lasts as long as the scene does.
const PIANO_TRACKS = { title: ['runebreaker', 168, 2, 26], gymfight: ['cinder-duel', 152, 2, 26], rival: ['last-light', 138, 2, 34] };
const pianoBuffers = {};
let piano = null; // { name, src, gain } while a recording plays
function pianoBuffer(file) {
  if (!(file in pianoBuffers) && typeof PIANO !== 'undefined' && PIANO[file]) {
    pianoBuffers[file] = null;
    const bytes = Uint8Array.from(atob(PIANO[file]), c => c.charCodeAt(0));
    audio.decodeAudioData(bytes.buffer).then(b => { pianoBuffers[file] = b; }, () => {});
  }
  return pianoBuffers[file];
}
function pianoFor(name) {
  if (piano && piano.name !== name) { // fade out, never cut
    piano.gain.gain.setTargetAtTime(0, audio.currentTime, .12);
    piano.src.stop(audio.currentTime + .8);
    piano = null;
  }
  const p = PIANO_TRACKS[name];
  if (!p || piano) return !!p;
  const buf = pianoBuffer(p[0]);
  if (!buf) return true; // still decoding: stay quiet a moment rather than play the chiptune
  const bar = 240 / p[1], src = audio.createBufferSource(), gain = audio.createGain();
  src.buffer = buf; src.loop = true; src.loopStart = p[2] * bar; src.loopEnd = Math.min(p[3] * bar, buf.duration);
  gain.gain.value = .8;
  src.connect(gain).connect(master);
  src.start();
  piano = { name, src, gain };
  return true;
}

function playMusic() {
  if (!audio) return;
  if (document.hidden) { if (piano) pianoFor(null); return; } // quiet in a hidden tab, like the chiptune
  if (!band) {
    band = audio.createGain(); band.gain.value = .35; band.connect(master);
    const delay = audio.createDelay(1), back = audio.createGain();
    echoSend = audio.createGain(); delay.delayTime.value = .33; back.gain.value = .38;
    echoSend.connect(delay).connect(back).connect(delay); back.connect(band);
    const pulse = duty => { const n = 32, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k++) im[k] = 2 * Math.sin(Math.PI * k * duty) / (Math.PI * k); return audio.createPeriodicWave(re, im); };
    pulses = { pulse25: pulse(.25), pulse12: pulse(.125) };
  }
  const name = currentTrack();
  if (pianoFor(name)) { playing = name; return; }
  if (name !== playing) { playing = name; step8 = 0; nextAt = audio.currentTime + .08; }
  if (nextAt < audio.currentTime) nextAt = audio.currentTime + .05; // back from a hidden tab
  const t = TRACKS[name];
  if (!t) return;
  const len = 30 / t.bpm;
  while (nextAt < audio.currentTime + .25) { eighth(t, step8++, nextAt, len); nextAt += len; }
}
setInterval(() => { try { playMusic(); } catch { /* music must never stop the game */ } }, 60);
