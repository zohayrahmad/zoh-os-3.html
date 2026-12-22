/* Readings and ribbons.
   Each area opens on one reading and one ribbon of the records behind it.
   Dragging along the ribbon changes the reading. Nothing here writes a record. */
const ROOMS = ['gym', 'bjj', 'career', 'money', 'life', 'rest', 'review'];
let roomNow = 'review';
function setRoom(name) {
  const root = document.documentElement;
  root.dataset.room = roomNow = ROOMS.includes(name) ? name : 'review';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = root.dataset.theme === 'light' ? '#e9eefb' : '#070b1a';
}

function reading({ label = '', value, unit = '', line = '', act = '' }) {
  return `<div class="read-top"><span class="read-label">${label}</span>${act}</div>
    <div class="read-value">${value}${unit ? `<small>${unit}</small>` : ''}</div>
    <p class="read-line">${line}</p>`;
}
function pivot(name, current, options, tool = '') {
  const at = Math.max(0, options.findIndex(([id]) => id === current));
  return `<div class="pivot"><div role="group" aria-label="View" style="--n:${options.length};--at:${at}">${options.map(([id, label]) =>
    `<button data-act="seg" data-seg="${name}" data-val="${id}" aria-pressed="${id === current}">${esc(label)}</button>`).join('')}</div>${tool}</div>`;
}
function roomField({ top = '', read, picture = '', axis = '', cls = '' }) {
  return `${top}<section class="hero ${cls}" data-reads><div class="read" data-read aria-live="polite">${reading(read)}</div>${picture}${axis}</section>`;
}
function facts(rows) {
  return `<dl class="facts">${rows.filter(Boolean).map(([label, value, unit, note]) =>
    `<div><dt>${label}</dt><dd>${value}${unit ? `<small>${unit}</small>` : ''}</dd>${note ? `<small>${note}</small>` : ''}</div>`).join('')}</dl>`;
}

/* A ribbon is also a slider over dated records. Every record carries its own
   reading, so a screen reader and a finger get the same words. */
const skies = new Map(), RB_PAD = 24;
const spot = (i, n, pad = RB_PAD) => n > 1 ? `calc(${pad}px + (100% - ${2 * pad}px) * ${(i / (n - 1)).toFixed(4)})` : '50%';
function skyline(id, items, { now = items.length - 1, label = '', pick = null, kind = '', max = null, min = null, quiet = false, trend = null, tint = null, thick = 42, pad = RB_PAD, top = 26, bottom = 34, beads = true, foot = 30 } = {}) {
  const n = items.length, ghost = items.findIndex(i => i.ghost);
  const sky = { items, now, pick, home: null, quiet, foot, shape: null };
  skies.set(id, sky);
  const alpha = x => {
    const s = sky.shape, tail = Math.min(1, Math.max(0, (s.w - x) / pad));
    return tail * (ghost >= 0 && x > s.at(ghost - .5) ? Math.max(.3, 1 - (x - s.at(ghost - .5)) / 26) : 1);
  };
  const flags = items.map((item, i) => item.flag ? `<em class="rb-flag" data-i="${i}" style="left:${spot(i, n, pad)}">${esc(item.flag)}</em>` : '').join('');
  const dots = beads ? `<span class="beads" aria-hidden="true">${items.map((item, i) => `<i class="${[item.hit && 'hit', item.ghost && 'ghost', !quiet && i === now && 'sel'].filter(Boolean).join(' ')}" style="left:${spot(i, n, pad)}"></i>`).join('')}</span>` : '';
  const slider = `data-sky="${esc(id)}" role="slider" tabindex="0" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${n - 1}" aria-valuenow="${now}" aria-valuetext="${esc(skyText(items[now]))}"`;
  return ribbonBox(id, {
    values: trend || items.map(i => i.value || 0), cls: 'sky ' + kind, tint: tint || ROOM_TINT[roomNow] || 'ice',
    max, min, thick, left: pad, right: pad, top, bottom, alpha, shape: s => { sky.shape = s; },
  }, `<span class="rb-mark" aria-hidden="true"${quiet ? ' hidden' : ''}><i></i></span>${flags}${dots}`, slider);
}
function skyText(item) {
  return item ? [item.name, item.text].filter(Boolean).join(', ') : '';
}
function skyMark(el, i) {
  const sky = skies.get(el.dataset.sky), mark = el.querySelector('.rb-mark');
  if (!sky?.shape || !mark) return;
  const x = sky.shape.at(i);
  const y = sky.shape.yAt(x);
  mark.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  mark.style.setProperty('--drop', Math.max(0, sky.shape.h - y - sky.foot).toFixed(0) + 'px');
}
// The strip has a size now, so the marker and any labels can sit on it.
function skySettle(el, shape) {
  const sky = skies.get(el.dataset.sky);
  if (!sky) return;
  skyMark(el, Number(el.getAttribute('aria-valuenow')));
  for (const flag of el.querySelectorAll('.rb-flag')) flag.style.top = (shape.yAt(shape.at(Number(flag.dataset.i))) - shape.thick / 2 - 24).toFixed(1) + 'px';
}
// Month names sit under the first point of each month. The last point is today.
function skyAxis(items, now = 'Now', pad = RB_PAD) {
  const n = items.length;
  return `<div class="sky-axis" aria-hidden="true">${items.map((item, i) => item.tick && (!now || (n - 1 - i) / (n - 1) > .11)
    ? `<span style="left:${spot(i, n, pad)}">${esc(n > 44 ? item.tick[0] : item.tick)}</span>` : '').join('')}${now ? `<span class="end">${now}</span>` : ''}</div>`;
}
function skySelect(el, index) {
  const sky = skies.get(el.dataset.sky);
  if (!sky) return;
  const i = Math.max(0, Math.min(sky.items.length - 1, index));
  if (el.dataset.moved === String(i)) return;
  el.dataset.moved = i;
  const host = el.closest('[data-reads]')?.querySelector('[data-read]');
  if (host && sky.home == null) sky.home = host.innerHTML;
  skyBead(el, i);
  el.setAttribute('aria-valuenow', i);
  el.setAttribute('aria-valuetext', skyText(sky.items[i]));
  if (!host) return;
  const { read, home } = sky.items[i];
  const back = `<button class="read-act" data-act="sky-home" data-id="${esc(el.dataset.sky)}">Back to now</button>`;
  host.innerHTML = home ? sky.home : reading({ ...read, act: (read.act || '') + (sky.pick ? '' : back) });
}
function skyBead(el, i) {
  el.querySelector('.beads .sel')?.classList.remove('sel');
  const mark = el.querySelector('.rb-mark');
  if (mark) mark.hidden = i == null;
  if (i == null) return;
  el.querySelector('.beads')?.children[i]?.classList.add('sel');
  skyMark(el, i);
}
// Return to the opening reading, which can say more than the last point does.
function skyHome(el) {
  const sky = skies.get(el?.dataset.sky), host = el?.closest('[data-reads]')?.querySelector('[data-read]');
  if (!sky || !host || sky.home == null) return;
  skyBead(el, sky.quiet ? null : sky.now);
  el.setAttribute('aria-valuenow', sky.now);
  el.setAttribute('aria-valuetext', skyText(sky.items[sky.now]));
  delete el.dataset.moved;
  host.innerHTML = sky.home;
}
function bindSkies() {
  let live = null;
  const at = (el, x) => {
    const box = el.getBoundingClientRect(), { items, shape } = skies.get(el.dataset.sky), n = items.length;
    if (!shape || n < 2) return 0;
    return Math.round((x - box.left - shape.at(0)) / (shape.at(1) - shape.at(0)));
  };
  const settle = el => {
    const sky = skies.get(el.dataset.sky), i = Number(el.getAttribute('aria-valuenow'));
    if (sky.pick && (i !== sky.now || sky.always)) sky.pick(sky.items[i], i);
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
function skyWeeks(include = null, most = 26, least = 12) {
  const first = weekStartTs(monthBounds(firstDataMonth()).start);
  const n = Math.max(least, Math.min(most, Math.round((weekStartTs() - first) / (7 * DAY)) + 1));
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
/* Each point is the weekly rate over the 28 days ending there, so one quiet
   week bends the ribbon without breaking it. Today is one of the ends. */
function sessionTrend(pillar) {
  const count = pillar === 'gym' ? gymIn : bjjIn, today = localMidnight(Date.now(), 1);
  return skyWeeks().map(ws => {
    const end = Math.min(addWeeks(ws, 1), today);
    return count(addWeeks(end, -4), end).length / 4;
  });
}
function rolling(values, k = 4) {
  return values.map((_, i) => { const part = values.slice(Math.max(0, i - k + 1), i + 1); return sum(part) / part.length; });
}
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
