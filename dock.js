// The control dock: camera distance, time of day and weather for the player to choose, and the numbers the pictures are drawn with.
// Choices live in the browser, not in the save. Battle weather (B.weather in game.js) keeps its own rules and always shows over the chosen sky.
const DOCK = (() => {
const MAX = 1.7, MIN = .55, KEYS = { time: 'wildrune-time', sky: 'wildrune-sky', zoom: 'wildrune-zoom' };
const keep = (key, value) => { try { localStorage.setItem(key, String(value)); } catch { /* remembered for this visit only */ } };
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };

// Times: the hour each one stands for. 'clock' lets the day run on.
const TIMES = { clock: ['Clock runs', null], sunrise: ['Sunrise', 6.5], morning: ['Morning', 9], noon: ['Noon', 12], afternoon: ['Afternoon', 15], sunset: ['Sunset', 18.1], midnight: ['Midnight', 0] };
// sun: sunlight left, grey: how far the sky turns dull, pale: brightness of that dull sky, cloud: the lower, the more clouds,
// rain and snow: how much falls, wind: 1 is a breeze, fog: 1 is clear air, bolt: lightning now and then
const CLEAR = { sun: 1, grey: 0, pale: 1, cloud: .5, rain: 0, snow: 0, wind: 1, fog: 1, bolt: 0 };
const SKIES = {
  clear: ['Clear', {}],
  sunny: ['Sunny', { sun: 1.18, cloud: .64, wind: .7, fog: .8 }],
  cloudy: ['Cloudy', { sun: .66, grey: .34, pale: 1.15, cloud: .42, wind: 1.3 }],
  overcast: ['Overcast', { sun: .2, grey: .85, pale: 1.05, cloud: .3, wind: 1.1, fog: 1.5 }],
  drizzle: ['Light rain', { sun: .24, grey: .8, pale: .95, cloud: .32, rain: .55, wind: 1.2, fog: 1.9 }],
  rain: ['Heavy rain', { sun: .1, grey: 1, pale: .74, cloud: .28, rain: 1.25, wind: 1.7, fog: 2.8 }],
  thunder: ['Thunderstorm', { sun: .05, grey: 1, pale: .5, cloud: .26, rain: 1.35, wind: 2.2, fog: 2.6, bolt: 1 }],
  windy: ['Windy', { sun: .92, grey: .08, cloud: .46, wind: 2.8 }],
  storm: ['Storm', { sun: .06, grey: 1, pale: .56, cloud: .26, rain: 1.7, wind: 3.4, fog: 2.6, bolt: .5 }],
  fog: ['Fog', { sun: .2, grey: .9, pale: 1.2, cloud: .3, wind: .45, fog: 7 }],
  snow: ['Snow', { sun: .36, grey: .72, pale: 1.3, cloud: .32, snow: 1, wind: .8, fog: 2.2 }],
};
const BATTLE = { rain: 'rain', storm: 'thunder', sun: 'sunny' };
let time = TIMES[read(KEYS.time)] ? read(KEYS.time) : 'clock', sky = SKIES[read(KEYS.sky)] ? read(KEYS.sky) : 'clear';
let goal = Math.min(MAX, Math.max(MIN, +read(KEYS.zoom) || 1)), zoom = goal, glide = null, bolt = 0, next = 400, late = [], dock = null, shown = '';
const air = { ...CLEAR, ...SKIES[sky][1] };
const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

// One game step (60 a second). state: S; battle: the battle's weather, or null
function step(state, battle) {
  zoom = Math.abs(goal - zoom) < .001 ? goal : zoom + (goal - zoom) * (still.matches ? 1 : .12);
  const want = { ...CLEAR, ...SKIES[BATTLE[battle] ?? sky][1] };
  for (const k in air) air[k] += (want[k] - air[k]) * .03;
  if (state && TIMES[time][1] !== null) { // the clock always turns forward, then stands still
    const day = 24 * HOUR, now = state.time ?? START_HOUR * HOUR, left = ((TIMES[time][1] * HOUR - now) % day + day) % day;
    if (left > 8 && left < day - 8) { glide ??= { from: now, left, t: 0 }; glide.t = Math.min(1, glide.t + (still.matches ? 1 : 1 / 170)); state.time = glide.from + glide.left * glide.t * glide.t * (3 - 2 * glide.t); }
    else { glide = null; state.time = now + (left < day / 2 ? left : left - day); }
  } else glide = null;
  bolt *= .86;
  if (air.bolt > .3 && !still.matches && --next <= 0) { bolt = 1; next = Math.round((240 + Math.random() * 520) / air.bolt); late = [5 + Math.random() * 6, 24 + Math.random() * 80]; }
  late = late.map(t => t - 1).filter((t, i, all) => { if (t > 0) return true; if (all.length === 2) bolt = .8; else if (typeof thunder === 'function') thunder(); return false; });
}

// The dock itself -------------------------------------------------------------------------------
const svg = body => `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const CLOUD = y => `<path d="M5.5 ${y + 6}h9a3 3 0 0 0 .3-6 4.6 4.6 0 0 0-8.8-.6A3.4 3.4 0 0 0 5.5 ${y + 6}z"/>`;
const rays = (cx, cy, r) => [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); return `M${(cx + c * r).toFixed(1)} ${(cy + s * r).toFixed(1)}L${(cx + c * (r + 2)).toFixed(1)} ${(cy + s * (r + 2)).toFixed(1)}`; }).join('');
const half = (y, mark) => `<path d="M2.5 14.5h15M6 14.5a4 4 0 0 1 8 0M${y}"/>${mark}`;
const ICON = {
  clock: svg('<circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.6 1.8"/>'),
  sunrise: svg(half('10 3v4.5M7.8 5.2 10 3l2.2 2.2', '')), sunset: svg(half('10 7.5V3M7.8 5.3 10 7.5l2.2-2.2', '')),
  morning: svg(half('10 5v2.5M4.5 7.5l1.6 1.6M15.5 7.5l-1.6 1.6', '')),
  noon: svg(`<circle cx="10" cy="10" r="3.6" fill="currentColor"/><path d="${rays(10, 10, 5.8)}"/>`),
  afternoon: svg(`<circle cx="10" cy="10" r="3.4"/><path d="${rays(10, 10, 5.6)}"/>`),
  midnight: svg('<path d="M15.8 12.4A6.6 6.6 0 0 1 7.6 4.2a6.6 6.6 0 1 0 8.2 8.2z"/>'),
  clear: svg(`<circle cx="7.5" cy="7.5" r="3"/><path d="M7.5 2v1M2 7.5h1M3.6 3.6l.7.7M11.4 3.6l-.7.7"/>${CLOUD(10.5)}`),
  sunny: svg(`<circle cx="10" cy="10" r="3.6" fill="currentColor"/><path d="${rays(10, 10, 5.8)}"/>`),
  cloudy: svg(CLOUD(7)), overcast: svg(CLOUD(4.5) + '<path d="M4 14h12M6.5 17h7"/>'),
  drizzle: svg(CLOUD(4) + '<path d="M8 13.5l-.8 2M12.5 13.5l-.8 2"/>'), rain: svg(CLOUD(4) + '<path d="M6.5 13l-1.4 4M10.3 13l-1.4 4M14 13l-1.4 4"/>'),
  thunder: svg(CLOUD(4) + '<path d="M10.8 11.5 8.6 14.6h3L9.4 18"/>'), windy: svg('<path d="M3 8h8.5a2.2 2.2 0 1 0-2-3M3 11.5h12a2.2 2.2 0 1 1-2 3M3 15h5"/>'),
  storm: svg(CLOUD(3) + '<path d="M9.8 10.5 8 13h2.4l-1.6 2.6M3 14h2.5M13 13.5h4M12 17h3.5"/>'), fog: svg('<path d="M4 6h12M2.5 9.5h12M5.5 13h12M4 16.5h9"/>'),
  snow: svg('<path d="M10 3v14M4 6.5l12 7M16 6.5l-12 7M8.2 4.2 10 6l1.8-1.8M8.2 15.8 10 14l1.8 1.8"/>'),
  minus: svg('<path d="M5 10h10"/>'), plus: svg('<path d="M5 10h10M10 5v10"/>'), help: svg('<rect x="2.5" y="5.5" width="15" height="9" rx="1"/><path d="M5.5 8.5h.1M8.5 8.5h.1M11.5 8.5h.1M14.5 8.5h.1M7 11.7h6"/>'),
};
const setZoom = z => { goal = Math.min(MAX, Math.max(MIN, Math.round(z * 100) / 100)); keep(KEYS.zoom, goal); paint(); };
const nearer = () => setZoom(goal / 1.14), further = () => setZoom(goal * 1.14), reset = () => setZoom(1);
function setTime(id) { time = id; glide = null; keep(KEYS.time, id); paint(); }
function setSky(id) { sky = id; next = 60; keep(KEYS.sky, id); paint(); }
const inDock = e => !!e.target?.closest?.('#dock');

function build() {
  dock = document.getElementById('dock');
  if (!dock) return;
  const menu = (id, name, list, set) => `<button id="dock-${id}" popovertarget="list-${id}" aria-label="${name}"></button>
    <div id="list-${id}" class="list" popover role="group" aria-label="${name}"><h2>${name}</h2>${Object.entries(list).map(([k, [label]]) => `<button data-${id}="${k}">${ICON[k]}<span>${label}</span></button>`).join('')}</div>`;
  dock.innerHTML = `<div id="dock-camera" role="group" aria-label="Camera"><button data-zoom="out" aria-label="Zoom out" title="Zoom out ( - )">${ICON.minus}</button><button data-zoom="reset" id="dock-reset" title="Reset camera ( 0 )"></button><button data-zoom="in" aria-label="Zoom in" title="Zoom in ( + )">${ICON.plus}</button></div>
    ${menu('time', 'Time of day', TIMES)}${menu('sky', 'Weather', SKIES)}
    <button id="dock-help" popovertarget="help" aria-label="Controls" title="Controls">${ICON.help}</button>`;
  dock.append(document.getElementById('help')); // the list of controls opens from the dock
  dock.addEventListener('click', e => {
    const b = e.target.closest('button'), d = b?.dataset ?? {};
    if (d.zoom) ({ in: nearer, out: further, reset })[d.zoom]();
    if (d.time) setTime(d.time);
    if (d.sky) setSky(d.sky);
    if (d.time || d.sky) b.closest('.list').hidePopover();
    if (b && e.detail && !b.hasAttribute('popovertarget')) document.activeElement.blur(); // after a mouse click the keys belong to the game again
  });
  addEventListener('keydown', e => {
    if (inDock(e) || typing !== null || e.ctrlKey || e.metaKey || e.altKey || !wide()) return;
    const go = { '+': nearer, '=': nearer, '-': further, 0: reset }[e.key];
    if (go) { e.preventDefault(); go(); }
  });
  addEventListener('wheel', e => { // lists use the wheel themselves
    if (layers.length || inDock(e) || !wide() || !e.deltaY || e.ctrlKey) return;
    e.preventDefault();
    setZoom(goal * Math.exp(Math.sign(e.deltaY) * Math.min(120, Math.abs(e.deltaY)) * .0011));
  }, { passive: false });
  paint();
}
const wide = () => deep && view === drawWorld; // the battle camera stands still: every move is aimed for it
function paint() {
  if (!dock) return;
  const put = (id, icon, label) => { const b = document.getElementById(id); b.innerHTML = ICON[icon]; b.title = label; };
  put('dock-time', time, `Time of day: ${TIMES[time][0]}`); put('dock-sky', sky, `Weather: ${SKIES[sky][0]}`);
  const r = document.getElementById('dock-reset'); r.textContent = `${Math.round(100 / goal)}%`; r.setAttribute('aria-label', `Camera at ${Math.round(100 / goal)}%, reset`);
  for (const b of dock.querySelectorAll('[data-time],[data-sky]')) b.setAttribute('aria-pressed', String(b.dataset.time === time || b.dataset.sky === sky));
}
function show(playing, bars) { // once a frame: which parts of the dock make sense now
  if (!dock) return;
  const now = bars ? 'none' : playing ? wide() ? 'all' : 'sky' : 'help';
  if (now !== shown) dock.dataset.show = shown = now;
}
return { build, step, show, setTime, setSky, setZoom, inDock, air, get zoom() { return zoom; }, get bolt() { return bolt; }, get time() { return time; }, get sky() { return sky; }, TIMES, SKIES };
})();
