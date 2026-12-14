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

// Ignarok: long, layered and far deeper than any cry.
const roar = () => play([
  ['sawtooth', [70, 135, 150, 120, 48], 3, .8, 0, [7, .06], 31],
  ['sawtooth', [47, 91, 100, 78, 33], 3.2, .8, 0, [5, .05], 23],
  ['square', [210, 420, 390, 260, 90], 2.5, .22, .1, [11, .09], 47],
  ['noise', [350, 900, 700, 250], 3, 2.2, 0, null, 37],
  ['noise', [1500, 2800, 1200], 2.2, .9, .15, null, 61],
  ['sine', [42, 58, 30], 3.4, 1],
]);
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
