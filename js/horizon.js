/* Horizon: where your current pace takes you.
   Every milestone is worked out from logged records and one set of paces. The
   sliders are a question, not a plan. Nothing here changes a record until you
   choose to make the pace your target. */
const ROUND_MARKS = [10, 25, 50, 75, 100, 125, 150, 175, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000];
const HOUR_MARKS = [10, 25, 50, 75, 100, 125, 150, 175, 200, 250, 300, 400, 500, 750, 1000];
const nextMark = (marks, n) => marks.find(m => m > n) ?? null;
const PACES = {
  gym:      { label: 'Gym', long: 'Gym sessions a week', room: 'gym', unit: 'a week', step: .5, max: 7 },
  bjj:      { label: 'BJJ', long: 'BJJ sessions a week', room: 'bjj', unit: 'a week', step: .5, max: 7 },
  meetings: { label: 'Meetings', long: 'Gartner meetings a month', room: 'career', unit: 'a month', step: 1, max: 24 },
  save:     { label: 'Saving', long: 'Money put aside a month', room: 'money', unit: 'a month', step: 25, max: 1500, money: true },
};

// What has actually been happening, over the last eight weeks or three months.
function realPace() {
  const today = localMidnight(Date.now(), 1);
  const weekly = items => {
    if (!items.length) return 0;
    const first = items.reduce((min, x) => Math.min(min, x.date), Infinity);
    const weeks = Math.max(1, Math.min(8, Math.ceil((today - first) / (7 * DAY))));
    return trailingRate(items, weeks);
  };
  const months = [1, 2, 3].map(i => addMonthsMk(monthKey(Date.now()), -i)).filter(validMeetingMonth).map(meetingsInMonth).filter(n => n > 0);
  return {
    gym: weekly(state.gym.sessions), bjj: weekly(bjjSessionsAll()),
    meetings: months.length ? sum(months) / months.length : gartnerNow().monthCount,
    save: state.money.monthlySave || 0,
  };
}
function paceNow() { return { ...realPace(), ...ui.pace }; }

function horizon(pace = paceNow()) {
  const now = Date.now(), items = [], stuck = [], G = state.career.gartner;
  const inWeeks = (left, rate) => left <= 0 ? now : rate > 0 ? localMidnight(now, Math.ceil(left / rate * 7 - 1e-9)) : null;
  const add = item => {
    if (item.date == null) stuck.push(item);
    else if (item.date < localMidnight(now) || item.date > now + 3660 * DAY) { if (item.date > now) stuck.push({ ...item, need: 'More than ten years away.' }); }
    else items.push(item);
  };
  const rate = n => +n.toFixed(1);

  // Gym and mats
  const gymTotal = state.gym.sessions.length, gymMark = nextMark(ROUND_MARKS, gymTotal);
  if (gymTotal && gymMark) add({ id: 'gym' + gymMark, room: 'gym', title: `${gymMark} gym sessions`, date: inWeeks(gymMark - gymTotal, pace.gym), line: `${gymMark - gymTotal} to go at ${rate(pace.gym)} a week`, need: 'Needs a weekly gym pace.', act: 'goto:train:gym' });
  const be = beltEstimate(), hoursWeek = pace.bjj * be.projection.avgSessionHours, hourMark = nextMark(HOUR_MARKS.filter(h => h !== be.hoursTarget), be.hours);
  if (be.sessions && hourMark) add({ id: 'mat' + hourMark, room: 'bjj', title: `${hourMark} mat hours`, date: inWeeks(hourMark - be.hours, hoursWeek), line: `${+(hourMark - be.hours).toFixed(1)} hours to go at ${rate(pace.bjj)} sessions a week`, need: 'Needs a weekly BJJ pace.', act: 'goto:train:bjj' });
  if (be.sessions && be.projection.hoursLeft > 0) add({ id: 'blue', room: 'bjj', title: 'Blue belt mat time', date: inWeeks(be.projection.hoursLeft, hoursWeek), line: `${be.hoursTarget} hours by the Mat Log estimate. Your coach decides promotion`, need: 'Needs a weekly BJJ pace.', act: 'goto:train:bjj', month: true });
  if (state.bjj.compDate && state.bjj.compDate >= todayIso()) add({ id: 'comp', room: 'bjj', title: 'Competition day', date: localMidnight(dateInputToTs(state.bjj.compDate)), line: `About ${plural(Math.round(pace.bjj * (dateInputToTs(state.bjj.compDate) - now) / (7 * DAY)), 'session')} before then at this pace`, act: 'goto:train:bjj', fixed: true });

  // Gartner: the next payout step this quarter, then the money when it lands
  const g = gartnerNow(), end = quarterBounds(g.key).end, daysLeft = Math.max(0, calendarIndex(end) - calendarIndex(now) - 1), perDay = pace.meetings / 30.44;
  const booked = sum(g.monthly.filter(m => m.future), m => m.count), finish = g.count + Math.max(booked, Math.floor(perDay * daysLeft + .5));
  if (G && g.onTarget > 0 && (g.count || pace.meetings > 0)) {
    for (const step of g.steps.filter(s => s.meetings > g.count)) {
      const left = step.meetings - g.count, date = perDay > 0 ? localMidnight(now, Math.ceil(left / perDay)) : null, gain = meetingScenario(g, left).net;
      if (date && date < end) add({ id: g.key + step.pay, room: 'career', title: `${step.pay}% Gartner payout`, date, line: `${plural(left, 'more meeting')} this quarter, ${gbp(gain, true)} after deductions`, act: 'goto:money:gartner' });
      else {
        const need = daysLeft ? Math.ceil(left / (daysLeft / 30.44)) : null;
        stuck.push({ id: g.key + step.pay, room: 'career', title: `${step.pay}% Gartner payout this quarter`, need: left > daysLeft ? `${plural(left, 'more meeting')} in ${plural(daysLeft, 'day')}, more than one a day.` : `${plural(left, 'more meeting')} in ${plural(daysLeft, 'day')}, a pace of ${need} a month.`, act: 'goto:money:gartner' });
        break;
      }
    }
    const pay = meetingScenario(g, finish - g.count);
    if (pay.net > 0) add({ id: 'pay' + g.key, room: 'money', title: `${g.label} bonus lands`, date: monthBounds(g.payMonth).end - DAY, line: `About ${gbp(pay.net, true)} if you finish on ${finish}`, act: 'goto:money:gartner', month: true });
    for (let i = 0; i < 3; i++) {
      const mk = addMonthsMk(monthKey(now), i), q = bonusInPayMonth(mk);
      if (q && q.key !== g.key && q.takeHome > 0 && !incomeFor(mk)) add({ id: 'pay' + q.key, room: 'money', title: `${q.label} bonus lands`, date: monthBounds(mk).end - DAY, line: `About ${gbp(q.takeHome, true)}, already earned`, act: 'goto:money:gartner', month: true, fixed: true });
    }
  }
  const met = creditedMeetings().length, metMark = nextMark(ROUND_MARKS, met);
  if (met && metMark) add({ id: 'met' + metMark, room: 'career', title: `${metMark} Gartner meetings`, date: inWeeks(metMark - met, pace.meetings * 12 / 52.18), line: `${metMark - met} to go at ${rate(pace.meetings)} a month`, need: 'Needs a monthly meeting pace.', act: 'goto:money:gartner' });

  // Savings: contributions only
  const value = state.money.portfolio || 0;
  for (const [i, m] of portfolioPath(pace.save).slice(0, 2).entries()) {
    if (!value && !pace.save) break;
    if (m.months == null) { if (!i) stuck.push({ id: 'pf' + m.amount, room: 'money', title: `${gbp(m.amount, true)} portfolio`, need: 'Set a monthly amount to put a date on it.', act: 'goto:money:overview' }); }
    else add({ id: 'pf' + m.amount, room: 'money', title: `${gbp(m.amount, true)} portfolio`, date: monthBounds(addMonthsMk(monthKey(now), m.months)).end - DAY, line: `${gbp(m.amount - value, true)} to go at ${gbp(pace.save, true)} a month, no growth assumed`, act: 'goto:money:overview', month: true });
  }

  // Your own goals, landing against their finish date
  for (const { g: goal, f } of measuredOutcomes()) {
    const o = goal.outcome;
    if (f.reached || f.past || f.pending || salesMetricPaused(o.metric)) continue;
    const due = localMidnight(dateInputToTs(f.due));
    const lands = { gym: () => inWeeks(f.remaining, pace.gym), bjj: () => inWeeks(f.remaining, pace.bjj), hours: () => inWeeks(f.remaining, hoursWeek),
      meetings: () => inWeeks(f.remaining, pace.meetings * 12 / 52.18), portfolio: () => pace.save > 0 ? monthBounds(addMonthsMk(monthKey(now), Math.ceil(f.remaining / pace.save))).end - DAY : null }[o.metric]?.();
    const left = outcomeAmount(o, f.remaining) + ' to go';
    if (lands === undefined || lands === null) add({ id: 'goal' + goal.id, room: GOAL_ROOMS[o.metric], title: goal.name, date: due, line: `${left}, due then`, act: 'goal-edit', ref: goal.id, fixed: true, goal: true });
    else {
      const late = calendarIndex(lands) - calendarIndex(due);
      add({ id: 'goal' + goal.id, room: GOAL_ROOMS[o.metric], title: goal.name, date: lands, line: late > 0 ? `${spanText(late)} after your finish date` : late < 0 ? `${spanText(-late)} before your finish date` : 'Right on your finish date', late: late > 0, act: 'goal-edit', ref: goal.id, goal: true });
    }
  }
  items.sort((a, b) => a.date - b.date || a.id.localeCompare(b.id));
  return { items, stuck };
}
function spanText(days) {
  return days < 14 ? plural(days, 'day') : days < 70 ? plural(Math.round(days / 7), 'week') : days < 700 ? plural(Math.round(days / 30.44), 'month') : +(days / 365.25).toFixed(1) + ' years';
}
function horizonDate(item) {
  const d = new Date(item.date), year = d.getFullYear() === yearNow() ? undefined : 'numeric';
  return item.month || item.date > Date.now() + 200 * DAY ? d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year });
}
function awayText(item) {
  const days = calendarIndex(item.date) - calendarIndex(Date.now());
  return days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + spanText(days);
}

/* ---------- the screen ---------- */
const HZ_ROW = 92;
function horizonList() {
  const { items, stuck } = horizon(), base = new Map(ui.pace ? horizon(realPace()).items.map(x => [x.id, x.date]) : []);
  const shown = ui.expand.horizon ? items : items.slice(0, 7);
  if (!shown.length) return '<p class="note hz-empty">Log a few sessions or meetings and your next milestones appear here with dates.</p>' + horizonStuck(stuck);
  const weave = i => i % 2 ? .12 : .88, pad = HZ_ROW / 2;
  const tint = x => {
    const t = Math.max(0, Math.min(shown.length - 1, (x - pad) / HZ_ROW)), i = Math.min(shown.length - 2, Math.floor(t));
    if (shown.length < 2) return [ROOM_TINT[shown[0].room]];
    const k = Math.max(0, Math.min(1, (t - i - .28) / .44));
    return [ROOM_TINT[shown[i].room], ROOM_TINT[shown[i + 1].room], k * k * (3 - 2 * k)];
  };
  const spine = ribbonBox('horizon', { cls: 'spine', upright: true, values: shown.map((_, i) => weave(i)), max: 1, min: 0, left: pad, right: pad, top: 17, bottom: 17, thick: 25, gain: 1.6, floor: .22, tint });
  return `<div class="hz" style="--rows:${shown.length};--row:${HZ_ROW}px">${spine}<ol>${shown.map((x, i) => {
    const moved = base.has(x.id) ? calendarIndex(base.get(x.id)) - calendarIndex(x.date) : 0;
    return `<li data-room="${x.room}"><i class="hz-pin" style="left:${(17 + 34 * (1 - weave(i))).toFixed(1)}px"></i><button data-act="${x.act}"${x.ref != null ? ` data-id="${esc(x.ref)}"` : ''}>
      <span class="hz-when">${horizonDate(x)}${Math.abs(moved) > 1 ? `<em class="${moved > 0 ? 'good' : 'warn'}">${spanText(Math.abs(moved))} ${moved > 0 ? 'sooner' : 'later'}</em>` : `<em>${awayText(x)}</em>`}</span>
      <b>${esc(x.title)}</b><small${x.late ? ' class="warn"' : ''}>${esc(x.line)}</small></button></li>`;
  }).join('')}</ol></div>${items.length > 7 ? `<button class="more-btn" data-act="expand" data-key="horizon">${ui.expand.horizon ? 'Show fewer' : `Show all ${items.length}`}</button>` : ''}${horizonStuck(stuck)}`;
}
function horizonStuck(stuck) {
  return stuck.length ? card('Not at this pace', stuck.map(x => `<button class="line" data-act="${x.act}" data-room="${x.room}"><i class="dot"></i><span class="line-main"><b>${esc(x.title)}</b><small>${esc(x.need)}</small></span></button>`).join('')) : '';
}
function paceText2(key, n) { return PACES[key].money ? gbp(n, true) : key === 'meetings' ? String(Math.round(n)) : String(+n.toFixed(1)); }
function paceControl() {
  const pace = paceNow(), open = ui.paceKey || 'gym', p = PACES[open], real = realPace(), max = Math.max(p.max, Math.ceil(pace[open] / p.step) * p.step);
  return `<div class="card pace" data-pace-box><div class="pace-tabs" role="group" aria-label="Choose a pace">${Object.entries(PACES).map(([k, x]) =>
    `<button data-act="pace-key" data-key="${k}" data-room="${x.room}" aria-pressed="${k === open}"><span>${x.label}</span><b data-pace-out="${k}">${paceText2(k, pace[k])}</b></button>`).join('')}</div>
    <label class="slide" data-room="${p.room}"><span class="sr-only">${p.long}</span><input type="range" min="0" max="${max}" step="${p.step}" value="${pace[open]}" data-pace="${open}" style="--fill:${(100 * pace[open] / max).toFixed(1)}%"></label>
    <div class="pace-foot"><span data-pace-real>${p.long}. Lately ${paceText2(open, real[open])}.</span>${ui.pace ? '<span class="pace-acts"><button data-act="pace-reset">Reset</button><button data-act="pace-keep">Make it my target</button></span>' : ''}</div></div>`;
}
function horizonHead() {
  const { items } = horizon(paceNow()), next = items[0], days = next ? Math.max(0, calendarIndex(next.date) - calendarIndex(Date.now())) : 0;
  return reading(next ? { label: 'Your next milestone', value: days || 'Today', unit: days ? days === 1 ? 'day away' : 'days away' : '', line: `${esc(next.title)}, around ${horizonDate(next)}.` } : { label: 'Horizon', value: 'Soon', line: 'Milestones get dates once there is a pace to work from.' });
}
function horizonView() {
  return `<div class="hero plain"><div class="read" data-horizon-head>${horizonHead()}</div></div><div class="content">${paceControl()}<div data-horizon aria-live="off">${horizonList()}</div>
    <p class="note hz-note">Dates assume the pace above holds. Training uses your last eight weeks, meetings your last three full months.</p></div>`;
}
function refreshHorizon(whole = false) {
  const box = document.querySelector('.screen.active [data-pace-box]'), list = document.querySelector('.screen.active [data-horizon]');
  if (!box || !list) return;
  if (whole) box.outerHTML = paceControl();
  else for (const out of box.querySelectorAll('[data-pace-out]')) out.textContent = paceText2(out.dataset.paceOut, paceNow()[out.dataset.paceOut]);
  document.querySelector('.screen.active [data-horizon-head]').innerHTML = horizonHead();
  list.innerHTML = horizonList();
  mountRibbons(list, !whole);
}

/* ---------- within reach ----------
   Records and steps that are close enough to finish soon. Training nudges
   stay quiet while an injury is open or a check-in says to ease off. */
function withinReach() {
  const now = Date.now(), mk = monthKey(now), monthEnd = monthBounds(mk).end, daysLeft = calendarIndex(monthEnd - 1) - calendarIndex(now) + 1, out = [];
  const { injuries, low } = trainingContext(), calm = injuries.length || low, week = weekStartTs(), weekDays = 8 - (new Date().getDay() || 7);
  const add = (key, room, title, line, have, need, act, label, extra = '') => out.push({ key, room, title, line, share: clamp01(have / need), act, label, extra });
  const monthName = m => mkLong(m).split(' ')[0];
  if (!calm) for (const [kind, name, items] of [['gym', 'gym', state.gym.sessions], ['bjj', 'BJJ', bjjSessionsAll()]]) {
    const counts = tally(items.filter(s => s.date <= localMidnight(now, 1)), s => monthKey(s.date)), cur = counts[mk] || 0;
    const best = Object.entries(counts).filter(([m]) => m < mk).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
    if (best && Object.keys(counts).length > 2 && cur && best[1] + 1 > cur) {
      const left = best[1] + 1 - cur;
      if (left <= 4 && left <= daysLeft) add(kind + '-month', kind, `Best ${name} month yet`, `${left} more by ${new Date(monthEnd - 1).getDate()} ${monthName(mk)} beats ${best[1]} in ${monthName(best[0])}.`, cur, best[1] + 1, 'log:' + kind, 'Log ' + name);
    }
    const streak = kind === 'gym' ? gymStreak() : bjjStreak(), target = targetsFor(week)[kind], n = inRange(items, week, addWeeks(week, 1)).length, short = target - n;
    if (target && streak.current >= 2 && short > 0 && short <= weekDays) add(kind + '-streak', kind, `Keep a ${streak.current}-week ${name} streak`, `${left(short, 'session')} by Sunday.`, n || .3, target, 'log:' + kind, 'Log ' + name);
    const total = items.length, mark = nextMark(ROUND_MARKS, total);
    if (kind === 'gym' && total >= 10 && mark - total <= 5) add('gym-total', 'gym', `${mark} gym sessions`, `${left(mark - total, 'session')}, all time.`, total, mark, 'log:gym', 'Log gym');
  }
  const be = beltEstimate(), hour = nextMark(HOUR_MARKS, be.hours);
  if (!calm && be.sessions && hour && hour - be.hours <= 6) add('mat', 'bjj', `${hour} mat hours`, `${+(hour - be.hours).toFixed(1)} hours to go, about ${plural(Math.max(1, Math.ceil((hour - be.hours) / be.projection.avgSessionHours)), 'session')}.`, be.hours, hour, 'log:bjj', 'Log BJJ');
  const q = capitalQuarter();
  if (q.g.next && q.g.count && q.needed <= 6 && q.needed <= q.days) add('tier', 'career', `${q.g.next.pay}% Gartner payout`, `${left(q.needed, 'meeting')} by ${fmtDay(quarterBounds(q.g.key).end - 1)}, worth ${gbp(q.netGain, true)} more.`, q.g.count, q.goal, 'quick-meeting', 'Add a meeting');
  const due = state.career.target - q.g.monthCount;
  if (q.g.monthCount && due > 0 && due <= 3 && q.needed > 6) add('month-meet', 'career', `${monthName(mk)} meeting target`, `${left(due, 'meeting')} this month.`, q.g.monthCount, state.career.target, 'quick-meeting', 'Add a meeting');
  for (const p of yearPace(yearNow()) || []) {
    if (p.status === 'done' || p.key === 'income' || p.left > 6 || calm && p.key !== 'meetings') continue;
    add('year-' + p.key, p.room, `${yearNow()} ${p.short.toLowerCase().replace('bjj', 'BJJ')} target`, `${p.left} of ${p.target} to go.`, p.actual, p.target, { gym: 'log:gym', bjj: 'log:bjj', meetings: 'quick-meeting' }[p.key], 'Log it');
  }
  const M = state.money, mark = portfolioPath(1)[0];
  if (mark && M.portfolio >= mark.amount * .85) add('pf', 'money', `${gbp(mark.amount, true)} portfolio`, `${gbp(mark.amount - M.portfolio, true)} to go.`, M.portfolio, mark.amount, 'portfolio', 'Update');
  const best = bestIncome(), step = best && incomeMilestones().find(m => !m.hit);
  if (step && incomeTotal(best) >= step.amount * .88) add('pay', 'money', `First ${gbp(step.amount, true)} month`, `Your best is ${gbp(incomeTotal(best), true)}.`, incomeTotal(best), step.amount, 'goto:money:overview', 'See pay');
  const lv = levelFromXP(totalXP()), xp = lv.xpNeeded - lv.xpInLevel;
  if (xp <= Math.max(60, lv.xpNeeded * .12)) add('level', 'life', `Level ${lv.level + 1}`, `${xp} XP to go.`, lv.xpInLevel, lv.xpNeeded, 'goto-wins', 'See XP');
  return out.sort((a, b) => b.share - a.share);
  function left(n, word) { return n === 1 ? `1 more ${word}` : `${n} more ${word}s`; }
}
function reachCard() {
  const rows = withinReach();
  if (!rows.length) return '';
  return card('Within reach', `<div class="reach-list">${moreList('reach', rows, 3, r => `<div class="reach-row" data-room="${r.room}"><div class="reach-main"><b>${esc(r.title)}</b><small>${esc(r.line)}</small>
    <div class="part-bar"><i style="width:${Math.max(3, 100 * r.share).toFixed(1)}%"></i></div></div>
    <button class="round" data-act="${r.act}" aria-label="${esc(r.label)}, ${esc(r.title)}">${icon(/^(log:|quick-)/.test(r.act) ? 'plus' : 'right')}</button></div>`)}</div>`,
    { right: sectionLink('goto-horizon', 'Horizon') });
}

function registerHorizon() {
  Object.assign(ACTIONS, {
    'goto-horizon': () => { ui.goals = 'horizon'; goTo('goals'); },
    'goto-wins': () => { ui.goals = 'wins'; goTo('goals'); },
    'pace-key': el => { ui.paceKey = el.dataset.key; refreshHorizon(true); document.querySelector(`[data-act="pace-key"][data-key="${el.dataset.key}"]`)?.focus({ preventScroll: true }); },
    'pace-reset': () => { ui.pace = null; refreshHorizon(true); },
    'pace-keep': () => {
      const p = ui.pace;
      if (!p) return;
      const done = commit('Targets updated', () => {
        if (p.gym != null) state.gym.target = Math.max(0, Math.round(p.gym));
        if (p.bjj != null) state.bjj.perWeek = Math.max(0, Math.round(p.bjj));
        if (p.meetings != null) state.career.target = Math.max(1, Math.round(p.meetings));
        if (p.save != null) state.money.monthlySave = p.save;
      });
      if (done) { ui.pace = null; render(); }
    },
  });
  document.addEventListener('input', e => {
    const key = e.target.dataset?.pace;
    if (!key) return;
    const had = !!ui.pace;
    ui.pace = { ...ui.pace, [key]: Number(e.target.value) };
    if (!had) e.target.closest('[data-pace-box]').querySelector('.pace-foot').insertAdjacentHTML('beforeend', '<span class="pace-acts"><button data-act="pace-reset">Reset</button><button data-act="pace-keep">Make it my target</button></span>');
    refreshHorizon();
  });
}
