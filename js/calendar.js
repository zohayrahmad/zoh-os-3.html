/* The Train and Review calendars share session data, but browse independently. */
const trainingDates = new Map();

function trainingMonth(selected) {
  const mk = selected.slice(0, 7), today = dayKey(Date.now());
  const start = weekStartTs(monthBounds(mk).start);
  const last = weekStartTs(monthBounds(mk).end - 1);
  const sessions = new Map();
  function collect(kind, items) {
    for (const item of items) {
      const key = dayKey(item.date);
      if (key > today) continue;
      if (!sessions.has(key)) sessions.set(key, { gym: [], bjj: [] });
      sessions.get(key)[kind].push(item);
    }
  }
  collect('gym', state.gym.sessions);
  collect('bjj', bjjSessionsAll()); // Same per-day Mat Log reconciliation as belt progress.
  const month = { mk, gym: 0, bjj: 0, days: 0, weeks: [] };
  for (let ws = start; ws <= last; ws = addWeeks(ws, 1)) {
    const week = { dates: [], gym: 0, bjj: 0 };
    month.weeks.push(week);
    for (let i = 0; i < 7; i++) {
      const date = new Date(ws);
      date.setDate(date.getDate() + i); // local day, even across a clock change
      const key = dayKey(date), inMonth = monthKey(date) === mk;
      const { gym, bjj } = sessions.get(key) || { gym: [], bjj: [] };
      const day = { key, date, gym, bjj, inMonth, future: key > today };
      week.dates.push(day);
      week.gym += gym.length;
      week.bjj += bjj.length;
      if (inMonth && (gym.length || bjj.length)) {
        month.days++;
        month.gym += gym.length;
        month.bjj += bjj.length;
      }
      if (key === selected) {
        month.selection = day;
        month.week = week;
      }
    }
  }
  return month;
}

function trainingDayButton(day, selected) {
  const g = day.gym.length, b = day.bjj.length;
  const label = [fmtDate(day.date), g && g + ' gym', b && b + ' BJJ', !(g || b) && !day.future && 'no sessions'].filter(Boolean);
  const active = day.key === selected;
  const tint = g && b ? 'tc-both' : g ? 'tc-gym' : b ? 'tc-bjj' : '';
  return `<button class="tc-day ${tint} ${day.inMonth ? '' : 'tc-out'}" data-act="tc-select" data-day="${day.key}"
    aria-label="${label.join(', ')}" aria-pressed="${active}" tabindex="${active ? 0 : -1}"
    ${day.key === dayKey(Date.now()) ? 'aria-current="date"' : ''} ${day.future || !isDateKey(day.key) ? 'disabled' : ''}>
    ${day.date.getDate()}<span class="tc-marks">${g ? '<i class="tc-gym"></i>' : ''}${b ? '<i class="tc-bjj"></i>' : ''}</span></button>`;
}

function trainingSessionRow(kind, s) {
  const source = s.source === 'matlog';
  const name = kind === 'gym' ? 'Gym' : 'BJJ';
  const detail = kind === 'gym' ? s.muscles.map(cap).join(' + ') :
    [`${s.estimated ? '≈' : ''}${s.minutes} min`, s.rounds && plural(s.rounds, 'round')].filter(Boolean).join(' · ');
  const title = [name, detail].filter(Boolean).join(' · ');
  const body = `<i class="tc-${kind}"></i><span>${esc(title)}${s.notes ? '<small>' + esc(s.notes) + '</small>' : ''}</span>`;
  return source ? `<div class="tc-session">${body}<small>Mat Log</small></div>` :
    `<button class="tc-session" data-act="edit" data-kind="${kind}" data-id="${esc(s.id)}" aria-label="Edit ${esc(title)}">${body}${icon('pencil')}</button>`;
}

function trainingSelection(month) {
  const day = month.selection, week = month.week;
  const stamp = date => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const date = day.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const range = stamp(week.dates[0].date) + ' – ' + stamp(week.dates[6].date);
  const rows = day.gym.map(s => trainingSessionRow('gym', s)).join('') + day.bjj.map(s => trainingSessionRow('bjj', s)).join('');
  const add = kind => `<button data-act="tc-log" class="tc-${kind}" data-kind="${kind}" data-day="${day.key}" aria-label="Log ${kind === 'gym' ? 'Gym' : 'BJJ'} on ${date}">${icon('plus')} ${kind === 'gym' ? 'Gym' : 'BJJ'}</button>`;
  return `<div class="tc-summary" aria-live="polite">
    <div class="tc-week"><span>${range}</span><strong>${week.gym} Gym · ${week.bjj} BJJ</strong></div>
    <div class="tc-details"><strong>${date}</strong>${add('gym')}${add('bjj')}</div>
    ${rows || '<div class="note">' + (month.days ? 'No sessions on this day.' : 'No sessions this month. Pick a date to log one.') + '</div>'}
  </div>`;
}

function trainingMonthNav(mk) {
  const [year, month] = mk.split('-').map(Number), now = new Date();
  const option = (label, value, current) => `<option value="${value}" ${value === current ? 'selected' : ''}>${label}</option>`;
  const months = MONTHS.slice(0, year === now.getFullYear() ? now.getMonth() + 1 : 12);
  const years = Array.from({ length: now.getFullYear() - Math.max(1900, Math.min(year - 1, now.getFullYear() - 10)) + 1 }, (_, i) => now.getFullYear() - i);
  return `<div class="tc-nav">
    <button data-act="tc-prev" aria-label="Previous month" ${mk === '1900-01' ? 'disabled' : ''}>${icon('chevron-left')}</button>
    <label>${MONTHS[month - 1]}${icon('chevron-down')}<select aria-label="Month" data-tc="month">${months.map((m,i) => option(m, i + 1, month)).join('')}</select></label>
    <label>${year}${icon('chevron-down')}<select aria-label="Year" data-tc="year">${years.map(y => option(y, y, year)).join('')}</select></label>
    <button data-act="tc-next" aria-label="Next month" ${mk === monthKey(now) ? 'disabled' : ''}>${icon('chevron-right')}</button>
  </div>`;
}

function trainingCalendar(scope, anchorTs = Date.now()) {
  const anchor = dayKey(Math.min(anchorTs, Date.now()));
  if (trainingDates.get(scope)?.anchor !== anchor) trainingDates.set(scope, { anchor, selected: anchor });
  const { selected } = trainingDates.get(scope);
  const month = trainingMonth(selected);
  const grid = month.weeks.map(w => `<div class="tc-grid ${month.week === w ? 'tc-active' : ''}">${w.dates.map(d => trainingDayButton(d, selected)).join('')}</div>`).join('');
  const today = `<button class="card-link" data-act="tc-today" ${selected === dayKey(Date.now()) ? 'disabled' : ''}>Today</button>`;
  const body = `<div data-calendar="${scope}">
    ${trainingMonthNav(month.mk)}
    <div class="tc-total"><b>${month.days} active ${month.days === 1 ? 'day' : 'days'}</b>
      <span><i class="tc-gym"></i>${month.gym} Gym</span><span><i class="tc-bjj"></i>${month.bjj} BJJ</span>${today}</div>
    <div class="tc-dates" role="group" aria-label="${mkLabel(month.mk)} training days">
      <div class="tc-grid tc-labels" aria-hidden="true">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => '<span>' + d + '</span>').join('')}</div>
      ${grid}
    </div>${trainingSelection(month)}
  </div>`;
  return card(null, body, { cls: 'tc-card' });
}

function registerCalendar() {
  function select(el, key, focus = '.tc-day[aria-pressed="true"]') {
    const host = el.closest('.tc-card'), scope = host.querySelector('[data-calendar]').dataset.calendar;
    const view = trainingDates.get(scope);
    if (!isDateKey(key) || key > dayKey(Date.now())) return;
    view.selected = key;
    const temp = document.createElement('template');
    temp.innerHTML = trainingCalendar(scope, dateInputToTs(view.anchor));
    const replacement = temp.content.firstElementChild;
    host.replaceWith(replacement);
    const control = replacement.querySelector(focus);
    (control && !control.disabled ? control : replacement.querySelector('.tc-day[aria-pressed="true"]')).focus({ preventScroll: true });
  }
  function move(el, delta) {
    const host = el.closest('.tc-card');
    const current = host.querySelector('.tc-day[aria-pressed="true"]').dataset.day;
    const mk = delta ? addMonthsMk(current.slice(0,7), delta) :
      host.querySelector('[data-tc="year"]').value + '-' + host.querySelector('[data-tc="month"]').value.padStart(2, '0');
    const day = Math.min(daysInMonth(mk), Number(current.slice(-2)));
    const key = mk + '-' + String(day).padStart(2, '0');
    select(el, key > dayKey(Date.now()) ? dayKey(Date.now()) : key, delta ? `[data-act="${el.dataset.act}"]` : `[data-tc="${el.dataset.tc}"]`);
  }
  SHEETS.calendar = () => sheetHead('Training calendar') + trainingCalendar('train', Date.now());
  ACTIONS.calendar = el => {
    const day = el?.dataset?.day, anchor = dayKey(Date.now());
    if (isDateKey(day)) trainingDates.set('train', { anchor, selected: day });
    openDraft({ kind: 'calendar' });
  };
  ACTIONS['tc-select'] = el => select(el, el.dataset.day);
  ACTIONS['tc-today'] = el => select(el, dayKey(Date.now()));
  ACTIONS['tc-prev'] = el => move(el, -1);
  ACTIONS['tc-next'] = el => move(el, 1);
  ACTIONS['tc-log'] = el => openDraft({ ...newDraft(el.dataset.kind), date: el.dataset.day });
  document.addEventListener('change', e => {
    if (e.target.matches('.tc-nav select')) move(e.target, 0);
  });
  document.addEventListener('keydown', e => {
    if (!e.target.matches('.tc-day') || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!delta) return;
    e.preventDefault();
    const date = new Date(dateInputToTs(e.target.dataset.day));
    date.setDate(date.getDate() + delta);
    select(e.target, dayKey(date));
  });
}
