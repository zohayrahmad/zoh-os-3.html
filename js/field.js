/* Rooms and skylines.
   Each area of the app is a room with one colour. Its field holds a single
   reading and one picture of the records behind it. Dragging along the
   picture changes the reading. Nothing here writes a record. */
const ROOM_HEX = {
  gym:'#cf3a10', bjj:'#5b35d5', career:'#1450e0', money:'#0a7a52',
  life:'#b01e5f', rest:'#262b52', review:'#0b6b7a',
};
function setRoom(name) {
  const key = Object.hasOwn(ROOM_HEX, name) ? name : 'review';
  document.documentElement.dataset.room = key;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = ROOM_HEX[key];
}

function reading({ label = '', value, unit = '', line = '', act = '' }) {
  return `<div class="read-top"><span class="read-label">${label}</span>${act}</div>
    <div class="read-value">${value}${unit ? `<small>${unit}</small>` : ''}</div>
    <p class="read-line">${line}</p>`;
}
function pivot(name, current, options, tool = '') {
  return `<div class="pivot"><div role="group" aria-label="View">${options.map(([id, label]) =>
    `<button data-act="seg" data-seg="${name}" data-val="${id}" aria-pressed="${id === current}">${esc(label)}</button>`).join('')}</div>${tool}</div>`;
}
function roomField({ top = '', read, picture = '', axis = '' }) {
  return `<section class="room" data-reads>${top}<div class="read" data-read aria-live="polite">${reading(read)}</div>${picture}</section>${axis}`;
}
function facts(rows) {
  return `<dl class="facts">${rows.filter(Boolean).map(([label, value, unit, note]) =>
    `<div><dt>${label}</dt><dd>${value}${unit ? `<small>${unit}</small>` : ''}</dd>${note ? `<small>${note}</small>` : ''}</div>`).join('')}</dl>`;
}

/* A skyline is a slider over dated bars. Items carry their own reading, so a
   screen reader and a finger get the same words. */
const skies = new Map();
function skyline(id, items, { now = items.length - 1, label = '', pick = null, kind = '', max = null, quiet = false } = {}) {
  const top = max ?? Math.max(1, ...items.map(i => i.value || 0));
  skies.set(id, { items, now, pick, home: null, quiet });
  const bars = items.map((item, i) => {
    const height = item.value > 0 ? Math.max(5, 100 * Math.min(1, item.value / top)) : 0;
    const cls = [item.hit && 'hit', item.ghost && 'ghost', item.flag && 'step', !item.value && 'none', !quiet && i === now && 'sel'].filter(Boolean).join(' ');
    return `<i class="${cls}" style="--h:${height.toFixed(1)}%"${item.flag ? ` data-flag="${esc(item.flag)}"` : ''}></i>`;
  }).join('');
  return `<div class="sky ${kind}" data-sky="${esc(id)}" role="slider" tabindex="0" aria-label="${esc(label)}"
    aria-valuemin="0" aria-valuemax="${items.length - 1}" aria-valuenow="${now}" aria-valuetext="${esc(skyText(items[now]))}" style="--n:${items.length}">${bars}</div>`;
}
function skyText(item) {
  return item ? [item.name, item.text].filter(Boolean).join(', ') : '';
}
// Month names sit under the first bar of each month. The last bar is always today.
function skyAxis(items, now = 'Now') {
  const n = items.length;
  return `<div class="sky-axis" aria-hidden="true">${items.map((item, i) => item.tick && (!now || i < n - 2.6 * n / 24)
    ? `<span style="left:${(100 * i / n).toFixed(2)}%">${esc(n > 44 ? item.tick[0] : item.tick)}</span>` : '').join('')}${now ? `<span class="end">${now}</span>` : ''}</div>`;
}
function skySelect(el, index) {
  const sky = skies.get(el.dataset.sky);
  if (!sky) return;
  const i = Math.max(0, Math.min(sky.items.length - 1, index));
  if (el.dataset.moved === String(i)) return;
  el.dataset.moved = i;
  const host = el.closest('[data-reads]')?.querySelector('[data-read]');
  if (host && sky.home == null) sky.home = host.innerHTML;
  el.querySelector('.sel')?.classList.remove('sel');
  el.children[i].classList.add('sel');
  el.setAttribute('aria-valuenow', i);
  el.setAttribute('aria-valuetext', skyText(sky.items[i]));
  if (!host) return;
  const { read, home } = sky.items[i];
  const back = `<button class="read-act" data-act="sky-home" data-id="${esc(el.dataset.sky)}">Back to now</button>`;
  host.innerHTML = home ? sky.home : reading({ ...read, act: (read.act || '') + (sky.pick ? '' : back) });
}
// Return to the opening reading, which can say more than the last bar does.
function skyHome(el) {
  const sky = skies.get(el?.dataset.sky), host = el?.closest('[data-reads]')?.querySelector('[data-read]');
  if (!sky || !host || sky.home == null) return;
  el.querySelector('.sel')?.classList.remove('sel');
  if (!sky.quiet) el.children[sky.now]?.classList.add('sel');
  el.setAttribute('aria-valuenow', sky.now);
  delete el.dataset.moved;
  host.innerHTML = sky.home;
}
function bindSkies() {
  let live = null;
  const at = (el, x) => {
    const box = el.getBoundingClientRect();
    return Math.floor((x - box.left) / box.width * skies.get(el.dataset.sky).items.length);
  };
  const settle = el => {
    const sky = skies.get(el.dataset.sky), i = Number(el.getAttribute('aria-valuenow'));
    if (sky.pick && i !== sky.now) sky.pick(sky.items[i], i);
  };
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('.sky');
    if (!el || e.button > 0) return;
    live = el;
    try { el.setPointerCapture(e.pointerId); } catch { /* A synthetic pointer has nothing to capture. */ }
    skySelect(el, at(el, e.clientX));
  });
  document.addEventListener('pointermove', e => { if (live) skySelect(live, at(live, e.clientX)); }, { passive: true });
  document.addEventListener('pointerup', () => { const el = live; live = null; if (el?.isConnected) settle(el); });
  // A vertical scroll takes the pointer away. Put the reading back.
  document.addEventListener('pointercancel', () => {
    const el = live; live = null;
    if (el?.isConnected) skyHome(el);
  });
  document.addEventListener('keydown', e => {
    if (!e.target.matches?.('.sky')) return;
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -4, PageUp: 4 }[e.key];
    const now = Number(e.target.getAttribute('aria-valuenow'));
    if (by) skySelect(e.target, now + by);
    else if (e.key === 'Home') skySelect(e.target, 0);
    else if (e.key === 'End') skySelect(e.target, Infinity);
    else if (e.key === 'Enter') settle(e.target);
    else return;
    e.preventDefault();
  });
  ACTIONS['sky-home'] = el => skyHome(document.querySelector(`.screen.active [data-sky="${el.dataset.id}"]`));
}

/* Weeks from the first record, between a quarter and a full year of them. */
function skyWeeks(include = null) {
  const first = weekStartTs(monthBounds(firstDataMonth()).start);
  const n = Math.max(16, Math.min(52, Math.round((weekStartTs() - first) / (7 * DAY)) + 1));
  // Reviewing something older than the window moves the window back to it.
  const from = addWeeks(weekStartTs(), 1 - n), last = include != null && include < from ? addWeeks(weekStartTs(include), n - 5) : weekStartTs();
  return Array.from({ length: n }, (_, i) => addWeeks(last, i - n + 1));
}
// A month label belongs to the first week that starts inside the month.
function weekTick(ws) {
  const d = new Date(ws);
  return d.getDate() <= 7 ? MONTHS[d.getMonth()] : '';
}
function weekName(ws) { return ws === weekStartTs() ? 'This week' : ws === addWeeks(weekStartTs(), -1) ? 'Last week' : weekLabel(ws); }
function sessionSky(pillar) {
  const count = pillar === 'gym' ? gymIn : bjjIn, word = 'session';
  return skyWeeks().map(ws => {
    const n = count(ws, addWeeks(ws, 1)).length, target = targetsFor(ws)[pillar];
    const line = !target ? 'Target paused that week.' : n >= target ? `Target of ${target} hit.` : `${target - n} short of ${target}.`;
    return { ws, home: ws === weekStartTs(), value: n, hit: target > 0 && n >= target, tick: weekTick(ws), name: weekName(ws), text: plural(n, word) + '. ' + line,
      read: { label: weekName(ws), value: n, unit: n === 1 ? word : word + 's', line } };
  });
}

/* Months: received or collected amounts, with pay that is still to come. */
function monthSpan(first, ahead = 0, least = 6, most = 12) {
  const now = mkIndex(monthKey(Date.now()));
  const from = Math.max(now - most + 1, Math.min(now - least + 1, mkIndex(first)));
  return Array.from({ length: now + ahead - from + 1 }, (_, i) => indexToMk(from + i));
}
function mkLong(mk) { return new Date(...mk.split('-').map((n, i) => i ? n - 1 : Number(n)), 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }
