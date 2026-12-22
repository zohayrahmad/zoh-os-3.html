/* Days: everything logged on one date, and a map of the whole year.
   Both are read from the same records as every other screen. */
function dayEntries(key) {
  return recentLogs().filter(a => dayKey(a.date) === key && a.kind !== 'income');
}
function openDay(key) {
  if (isDateKey(key) && key <= todayIso()) openDraft({ kind: 'day', date: key });
}
function daySheet() {
  const key = draft.date, ts = localMidnight(dateInputToTs(key)), rows = dayEntries(key), check = state.checkins[key];
  const date = new Date(ts), ws = weekStartTs(ts), days = calendarIndex(Date.now()) - calendarIndex(ts);
  const away = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : plural(days, 'day') + ' ago';
  const step = (d, ic, label, off) => `<button data-act="day-step" data-d="${d}" aria-label="${label}" ${off ? 'disabled' : ''}>${icon(ic)}</button>`;
  const log = (kind, label, room) => `<button data-act="day-log" data-kind="${kind}" data-room="${room}">${icon('plus')}${label}</button>`;
  return sheetHead(date.toLocaleDateString('en-GB', { weekday: 'long' })) + `<div class="day-nav">${step(-1, 'left', 'Day before')}<div><b>${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</b><small>${away}. Week score ${weekScore(ws).score}.</small></div>${step(1, 'right', 'Day after', key >= todayIso())}</div>
    <div class="day-log">${log('gym', 'Gym', 'gym')}${log('bjj', 'BJJ', 'bjj')}${check ? '' : log('checkin', 'Check in', 'rest')}</div>
    ${rows.length ? rows.map(activityRow).join('') : '<p class="note mt16">Nothing was logged on this day.</p>'}
    <button class="btn line block mt16" data-act="day-week" data-ws="${ws}">See this week in Review</button>`;
}

/* ---------- the year map ---------- */
function yearMapDays(year) {
  const { start, end } = yearBounds(year), until = Math.min(end, localMidnight(Date.now(), 1)), days = new Map();
  const put = (list, kind) => { for (const s of list) { const k = dayKey(s.date); if (!days.has(k)) days.set(k, { gym: 0, bjj: 0 }); days.get(k)[kind]++; } };
  put(gymIn(start, until), 'gym'); put(bjjIn(start, until), 'bjj');
  return days;
}
function mapText(key, days) {
  const d = days.get(key), date = new Date(dateInputToTs(key)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' });
  const did = d ? [d.gym && plural(d.gym, 'gym session'), d.bjj && plural(d.bjj, 'BJJ session')].filter(Boolean).join(' and ') : key > todayIso() ? 'still to come' : state.checkins[key] ? 'check-in only' : 'no training';
  return [date, did];
}
function yearMap(year) {
  const days = yearMapDays(year), today = todayIso(), last = year === yearNow() ? today : year + '-12-31';
  const rows = MONTHS.map((name, m) => {
    const mk = year + '-' + String(m + 1).padStart(2, '0'), n = daysInMonth(mk);
    return `<b>${name}</b>` + Array.from({ length: 31 }, (_, i) => {
      if (i >= n) return '<u></u>';
      const key = mk + '-' + String(i + 1).padStart(2, '0'), d = days.get(key);
      return `<i class="${key > today ? 'later' : d ? d.gym && d.bjj ? 'both' : d.gym ? 'gym' : 'bjj' : ''}${key === last ? ' sel' : ''}"></i>`;
    }).join('');
  }).join('');
  const [date, did] = mapText(last, days), count = [...days.values()], only = k => count.filter(d => d[k]).length;
  return card('Every day of ' + year, `<div class="ymap" role="slider" tabindex="0" aria-label="Days of ${year}. Enter opens the day" aria-valuemin="1" aria-valuemax="${calendarIndex(dateInputToTs(last)) - calendarIndex(yearBounds(year).start) + 1}" aria-valuenow="${calendarIndex(dateInputToTs(last)) - calendarIndex(yearBounds(year).start) + 1}" aria-valuetext="${date}, ${did}" data-year="${year}" data-day="${last}">${rows}</div>
    <div class="ymap-read"><span data-map-read aria-live="off"><b>${date}</b> ${did}</span><button class="btn sm ghost" data-act="map-open">Open</button></div>
    <div class="ymap-key"><span data-room="gym"><i></i>Gym ${only('gym')}</span><span data-room="bjj"><i></i>BJJ ${only('bjj')}</span><span class="both"><i></i>Both ${count.filter(d => d.gym && d.bjj).length}</span></div>`, { cls: 'ymap-card' });
}
function mapSelect(el, key) {
  const year = el.dataset.year, last = Number(year) === yearNow() ? todayIso() : year + '-12-31';
  if (key < year + '-01-01') key = year + '-01-01';
  if (key > last) key = last;
  if (el.dataset.day === key) return;
  el.dataset.day = key;
  const [, m, d] = key.split('-').map(Number), [date, did] = mapText(key, yearMapDays(Number(year)));
  el.querySelector('.sel')?.classList.remove('sel');
  el.children[(m - 1) * 32 + d].classList.add('sel');
  el.setAttribute('aria-valuenow', calendarIndex(dateInputToTs(key)) - calendarIndex(yearBounds(Number(year)).start) + 1);
  el.setAttribute('aria-valuetext', date + ', ' + did);
  el.closest('.card').querySelector('[data-map-read]').innerHTML = `<b>${date}</b> ${did}`;
}
function mapAt(el, x, y) {
  const a = el.children[1].getBoundingClientRect(), box = el.getBoundingClientRect(), end = el.children[31].getBoundingClientRect();
  const m = Math.max(0, Math.min(11, Math.floor((y - box.top) / box.height * 12))), mk = el.dataset.year + '-' + String(m + 1).padStart(2, '0');
  const d = Math.max(1, Math.min(daysInMonth(mk), Math.ceil((x - a.left) / (end.right - a.left) * 31)));
  return mk + '-' + String(d).padStart(2, '0');
}

function registerDays() {
  SHEETS.day = daySheet;
  Object.assign(ACTIONS, {
    'open-day': el => openDay(el.dataset.day),
    'day-step': el => {
      const next = dayKey(localMidnight(dateInputToTs(draft.date), Number(el.dataset.d)));
      if (next <= todayIso()) { draft.date = next; rerenderSheet(); }
    },
    'day-log': el => {
      const { date } = draft, kind = el.dataset.kind;
      if (kind === 'checkin') openCheckin(date); else openDraft({ ...newDraft(kind), date });
    },
    'day-week': el => { ui.reviewKind = 'week'; closeSheet(); goTo('review'); ui.reviewAnchor = Math.min(Number(el.dataset.ws) + DAY, Date.now()); render(); },
    'map-open': el => openDay(el.closest('.card').querySelector('.ymap').dataset.day),
  });
  let live = null, from = null;
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('.ymap');
    if (!el || e.button > 0) return;
    live = el; from = { x: e.clientX, y: e.clientY };
    try { el.setPointerCapture(e.pointerId); } catch { /* Nothing to capture. */ }
    mapSelect(el, mapAt(el, e.clientX, e.clientY));
  });
  document.addEventListener('pointermove', e => { if (live) mapSelect(live, mapAt(live, e.clientX, e.clientY)); }, { passive: true });
  for (const done of ['pointerup', 'pointercancel']) document.addEventListener(done, () => { live = null; });
  document.addEventListener('keydown', e => {
    const el = e.target;
    if (!el.matches?.('.ymap')) return;
    if (e.key === 'Enter') { e.preventDefault(); openDay(el.dataset.day); return; }
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 7, ArrowDown: -7 }[e.key];
    if (!by && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    mapSelect(el, e.key === 'Home' ? el.dataset.year + '-01-01' : e.key === 'End' ? '9999-12-31' : dayKey(localMidnight(dateInputToTs(el.dataset.day), by)));
  });
}
