/* The year: totals, targets with pace, and a recap you can play or share.
   Totals come from the same records as every other screen. Targets are an
   optional field, so older copies of the app simply ignore them. */
const YEAR_KEYS = {
  gym:      { label: 'Gym sessions', short: 'Gym', room: 'gym', step: 5, max: 1000 },
  bjj:      { label: 'BJJ sessions', short: 'BJJ', room: 'bjj', step: 5, max: 1000 },
  meetings: { label: 'Gartner meetings', short: 'Meetings', room: 'career', step: 4, max: 5000 },
  income:   { label: 'Take-home', short: 'Take-home', room: 'money', step: 1000, max: 1e9, money: true },
};
function validatePlans(s) {
  if (s.plans == null) return;
  requireValid(isRecord(s.plans), 'year targets');
  for (const [year, plan] of Object.entries(s.plans)) {
    requireValid(/^20\d\d$/.test(year) && isRecord(plan)
      && Object.entries(plan).every(([key, v]) => !Object.hasOwn(YEAR_KEYS, key) || isValue(v, 0, YEAR_KEYS[key].max)), 'year targets');
  }
}
function yearNow() { return new Date().getFullYear(); }
function yearBounds(year) { return { start: new Date(year, 0, 1).getTime(), end: new Date(year + 1, 0, 1).getTime() }; }
function planFor(year) {
  const plan = state.plans?.[year];
  return plan && Object.keys(YEAR_KEYS).some(k => plan[k] > 0) ? plan : null;
}
function yearsLogged() {
  const first = Number(firstDataMonth().slice(0, 4));
  return Array.from({ length: Math.max(1, yearNow() - first + 1) }, (_, i) => yearNow() - i);
}
function topOf(counts) {
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || null;
}
function tally(list, key) {
  const out = {};
  for (const x of list) for (const k of [].concat(key(x))) out[k] = (out[k] || 0) + 1;
  return out;
}

function yearStats(year) { return memo('year' + year, () => countYear(year)); }
function countYear(year) {
  const { start, end } = yearBounds(year), until = Math.min(end, localMidnight(Date.now(), 1));
  const gym = gymIn(start, until), bjj = bjjIn(start, until), closes = closesIn(start, until);
  const months = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0'));
  const open = months.filter(mk => mk <= monthKey(Date.now()));
  const byMeetings = open.map(mk => ({ mk, n: validMeetingMonth(mk) ? meetingsInMonth(mk) : 0 }));
  const incomes = open.map(mk => ({ mk, entry: incomeFor(mk) })).filter(x => x.entry).map(x => ({ mk: x.mk, amount: incomeTotal(x.entry) }));
  const quarters = gartnerHistory().filter(q => q.key.startsWith(year + '-') && q.count);
  const days = new Set([...gym, ...bjj].map(s => dayKey(s.date)));
  const sorted = [...days].sort();
  let gap = 0;
  for (let i = 1; i < sorted.length; i++) gap = Math.max(gap, calendarIndex(isoToTs(sorted[i])) - calendarIndex(isoToTs(sorted[i - 1])) - 1);
  const weeks = [];
  for (let ws = weekStartTs(start); ws < until; ws = addWeeks(ws, 1)) {
    if (addWeeks(ws, 1) <= start) continue;
    const c = weekCounts(ws);
    if (c.gym || c.bjj || c.closes) weeks.push({ ws, ...c, score: weekScore(ws).score });
  }
  // A week in progress cannot be the best week yet.
  const full = weeks.filter(w => addWeeks(w.ws, 1) <= Date.now());
  const best = full.slice().sort((a, b) => b.score - a.score || (b.gym + b.bjj) - (a.gym + a.bjj) || b.ws - a.ws)[0] || null;
  let run = 0, streak = 0;
  for (let ws = weekStartTs(start); ws < until; ws = addWeeks(ws, 1)) {
    const c = weekCounts(ws);
    run = c.gym + c.bjj ? run + 1 : 0;
    streak = Math.max(streak, run);
  }
  const checks = Object.entries(state.checkins).filter(([d, c]) => d.startsWith(year + '-') && c.sleep != null);
  const cash = sum(closes, c => c.cash);
  return {
    year, months, gym: gym.length, bjj: bjj.length, hours: sum(bjj, s => s.minutes) / 60, days: days.size, gap, streak, weeks: weeks.length, best, scores: full.map(w => w.score), nights: checks.sort((a, b) => a[0].localeCompare(b[0])).slice(-60).map(([, c]) => c.sleep),
    muscle: topOf(tally(gym, s => s.muscles)), weekday: topOf(tally([...gym, ...bjj], s => (new Date(s.date).getDay() || 7))),
    gymMonth: topOf(tally(gym, s => monthKey(s.date))),
    meetings: sum(byMeetings, m => m.n), byMeetings, bestMeetings: byMeetings.slice().sort((a, b) => b.n - a.n)[0] || null, quarters,
    income: Math.round(sum(incomes, i => Math.round(i.amount * 100))) / 100, incomes, bestIncome: incomes.slice().sort((a, b) => b.amount - a.amount)[0] || null,
    closes: closes.length, cash, biggest: closes.slice().sort((a, b) => b.cash - a.cash)[0] || null,
    wins: allWins().filter(w => w.date >= start && w.date < until),
    reviews: Object.entries(state.reviews).filter(([d, r]) => d.startsWith(year + '-') && r.completedAt).length,
    sleep: checks.length ? sum(checks, ([, c]) => c.sleep) / checks.length : null, sleepDays: checks.length,
  };
}

/* Pace is a straight line through the year. Income only counts months that
   have ended, because pay arrives once a month. */
function yearPace(year) {
  const plan = planFor(year);
  if (!plan) return null;
  const s = yearStats(year), { start, end } = yearBounds(year);
  const span = calendarIndex(end) - calendarIndex(start);
  const elapsed = clamp01((calendarIndex(Date.now()) - calendarIndex(start) + 1) / span);
  const now = monthKey(Date.now());
  const closed = s.months.filter(mk => mk < now).length;
  return Object.entries(YEAR_KEYS).filter(([key]) => plan[key] > 0).map(([key, meta]) => {
    const actual = s[key], target = plan[key];
    const share = key === 'income' ? closed / 12 : elapsed;
    const expected = target * share, delta = actual - expected;
    const slack = key === 'income' ? target / 24 : Math.max(1, target * 0.02);
    const status = actual >= target ? 'done' : share === 0 || Math.abs(delta) <= slack ? 'on' : delta > 0 ? 'ahead' : 'behind';
    const weeksLeft = Math.max(1, (calendarIndex(end) - calendarIndex(Date.now())) / 7);
    return { key, ...meta, actual, target, expected, delta, status, left: Math.max(0, target - actual), perWeek: Math.max(0, target - actual) / weeksLeft };
  });
}
function planSuggestion(year) {
  const round = (n, step) => Math.max(step, Math.round(n / step) * step);
  const recent = incomeTrend().avg3 || state.money.baseMonthly;
  return {
    gym: round((state.gym.target || 3) * 50, 5), bjj: round((state.bjj.perWeek || 2) * 48, 5),
    meetings: (state.career.target || 8) * 12, income: round(recent * 12 * 1.1, 1000), ...planFor(year),
  };
}
function yearAmount(key, n) { return YEAR_KEYS[key].money ? gbp(n, true) : Math.round(n).toLocaleString('en-GB'); }
function paceText(p) {
  const by = yearAmount(p.key, Math.abs(p.delta));
  return p.status === 'done' ? 'Done' : p.status === 'on' ? 'On pace' : by + (p.status === 'ahead' ? ' ahead' : ' behind');
}
// The recap belongs to December and January. After that it lives in Review.
function recapSeason() {
  const d = new Date(), month = d.getMonth();
  if (month === 11 && d.getDate() >= 10) return { year: d.getFullYear(), next: d.getFullYear() + 1 };
  if (month === 0) return { year: d.getFullYear() - 1, next: d.getFullYear() };
  return null;
}

/* ---------- year targets ---------- */
function planSheet() {
  const d = draft;
  const row = ([key, meta]) => {
    const v = d.plan[key] || 0;
    const hint = key === 'income' ? gbp(v / 12, true) + ' a month' : key === 'meetings' ? +(v / 12).toFixed(1) + ' a month' : +(v / 52).toFixed(1) + ' a week';
    const last = d.last?.[key];
    return `<div class="plan-row" data-room="${meta.room}"><div><b>${meta.label}</b><small>${v ? 'About ' + hint : 'Not tracked'}${last ? ` · ${yearAmount(key, last)} in ${d.year - 1}` : ''}</small></div>
      <div class="plan-step"><button data-act="plan-step" data-key="${key}" data-d="-1" aria-label="Lower ${meta.label}" ${v ? '' : 'disabled'}>${icon('minus')}</button>
      <output>${yearAmount(key, v)}</output><button data-act="plan-step" data-key="${key}" data-d="1" aria-label="Raise ${meta.label}">${icon('plus')}</button></div></div>`;
  };
  return sheetHead(d.year + ' targets') + `<p class="note">Vector tracks your pace against these all year. Take one to zero to leave it out.</p>
    <div class="plan">${Object.entries(YEAR_KEYS).map(row).join('')}</div>
    <div class="sheet-foot"><button class="btn block" data-act="plan-save">Save ${d.year} targets</button></div>`;
}
function openPlan(year) {
  const last = yearStats(year - 1);
  openDraft({ kind: 'plan', year, plan: planSuggestion(year), last });
}
/* The same four boxes for this week and this month. Meetings and pay are only
   dated to a month, so the week shows them for the month it is in. */
const TOTALS = [['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
function periodPace(kind) {
  const now = Date.now(), mk = monthKey(now), month = monthBounds(mk), today = localMidnight(now, 1), week = weekStartTs(now), t = targetsFor(week);
  const start = kind === 'week' ? week : month.start, full = kind === 'week' ? t : plannedSessions(month.start, month.end);
  const so = kind === 'week' ? { gym: t.gym * (new Date(now).getDay() || 7) / 7, bjj: t.bjj * (new Date(now).getDay() || 7) / 7 } : plannedSessions(month.start, today);
  const meetTarget = state.career.target || 8;
  const rows = [
    ['gym', gymIn(start, today).length, Math.round(full.gym), so.gym], ['bjj', bjjIn(start, today).length, Math.round(full.bjj), so.bjj],
    ['meetings', meetingsInMonth(mk), meetTarget, meetTarget * new Date(now).getDate() / daysInMonth(mk)],
  ];
  return rows.map(([key, actual, target, expected]) => {
    const delta = actual - expected, left = Math.max(0, target - actual);
    const status = !target ? 'off' : !left ? 'done' : Math.abs(delta) < 1 ? 'on' : delta > 0 ? 'ahead' : 'behind';
    return { key, actual, target, expected, delta, left, status };
  });
}
function periodTiles(kind) {
  const mk = monthKey(Date.now()), week = kind === 'week', inMonth = week ? ' in ' + mkLabel(mk).split(' ')[0] : '', pay = monthProjection(), before = incomesSorted().filter(i => i.monthKey < mk).at(-1);
  const tile = (key, value, below, cls = '') => `<div data-room="${YEAR_KEYS[key].room}"${cls ? ` class="${cls}"` : ''}><span>${YEAR_KEYS[key].short}</span><b>${value}</b>${below}</div>`;
  const tiles = periodPace(kind).map(p => {
    if (!p.target) return tile(p.key, p.actual, '<small>No target set</small>');
    const text = (p.status === 'done' ? 'Target hit' : week || p.status === 'on' ? `${p.left} to go` : `${p.left} to go, ${p.status}`) + (p.key === 'meetings' ? inMonth : '');
    return tile(p.key, `${p.actual}<em>/${p.target}</em>`, `<div class="year-bar"><i style="width:${100 * clamp01(p.actual / p.target)}%"></i><u style="left:${100 * clamp01(p.expected / p.target)}%"></u></div><small class="${week && p.status !== 'done' ? '' : p.status}">${text}</small>`);
  });
  const change = pay.logged != null && before ? Math.round(pay.logged - incomeTotal(before)) : 0;
  tiles.push(pay.logged == null ? tile('income', gbp(pay.projected), `<small>Expected${inMonth || ' pay'}</small>`, 'ghost')
    : tile('income', gbp(pay.logged), `<small>${week ? 'Received' + inMonth : change ? `${gbp(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than ${mkLabel(before.monthKey).split(' ')[0]}` : 'Received'}</small>`));
  return `<div class="year-tiles">${tiles.join('')}</div>`;
}
// Money is shown with everything else only when asked for.
function yearTiles(year) {
  const s = yearStats(year), pace = yearPace(year);
  const values = { gym: s.gym, bjj: s.bjj, meetings: s.meetings, income: s.income };
  return `<div class="year-tiles">${Object.entries(YEAR_KEYS).map(([key, meta]) => {
    const p = pace?.find(x => x.key === key);
    return `<div data-room="${meta.room}"><span>${meta.short}</span><b>${meta.money ? gbp(values[key]) : values[key]}</b>
      ${p ? `<div class="year-bar"><i style="width:${100 * clamp01(p.actual / p.target)}%"></i><u style="left:${100 * clamp01(p.expected / p.target)}%"></u></div><small class="${p.status}">${paceText(p)}</small>` :
        `<small>${key === 'income' ? plural(s.incomes.length, 'month') : key === 'bjj' ? Math.round(s.hours) + ' h on the mats' : key === 'gym' ? s.days + ' training days' : plural(s.quarters.filter(q => q.pay >= 100).length, 'quarter') + ' on target'}</small>`}</div>`;
  }).join('')}</div>`;
}
function recapBanner() {
  const season = recapSeason();
  if (!season || isEmptyState()) return '';
  const s = yearStats(season.year);
  if (!(s.gym + s.bjj + s.meetings + s.incomes.length)) return '';
  // Once next year is set this has done its job. The recap stays in Review.
  if (planFor(season.next)) return '';
  return `<section class="recap-banner">${acrossRibbon('recap')}
    <h2>Your ${season.year}</h2><p>${plural(s.gym + s.bjj, 'session')}, ${plural(s.meetings, 'meeting')}, ${plural(s.wins.length, 'win')}. See it back, then set ${season.next}.</p>
    <div class="recap-act"><button class="btn" data-act="story" data-year="${season.year}">${icon('play')}Play the recap</button>
    <button class="btn line" data-act="plan" data-year="${season.next}">Set ${season.next}</button></div></section>`;
}

/* ---------- the recap ---------- */
function yearWeekSky(year, count) {
  const { start, end } = yearBounds(year), out = [];
  for (let ws = weekStartTs(start); ws < end; ws = addWeeks(ws, 1)) out.push(ws > Date.now() ? 0 : count(ws, addWeeks(ws, 1)).length);
  return out;
}
const ACROSS = [.34, .7, .4, .74, .3, .66, .5];
function acrossRibbon(id, cls = 'recap-ribbon', thick = 40) {
  return ribbonBox(id, { cls, values: ACROSS, max: 1, min: 0, top: 20, bottom: 20, thick, tint: acrossAreas });
}
function storyRibbon(id, values, tint, { smooth = false, flags = [] } = {}) {
  const n = values.length;
  const labels = flags.length ? `<div class="story-axis" aria-hidden="true">${flags.map((f, i) => `<span style="left:${spot(i, n, 28)}">${esc(f)}</span>`).join('')}</div>` : '';
  return `<div class="story-art">${ribbonBox('story-' + id, { cls: 'story-ribbon', values: smooth ? rolling(values) : values, tint, thick: 84, top: 60, bottom: 60, left: 28, right: 28 })}${labels}</div>`;
}
const WEEKDAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function storySlides(year) {
  const s = yearStats(year), slides = [];
  const add = (room, label, value, unit, line, picture = '') => slides.push({ room, label, value, unit, line, picture });
  const upTo = year === yearNow() ? new Date().getMonth() + 1 : 12, flags = MONTHS.slice(0, upTo).map(m => m[0]), monthly = list => list.slice(0, upTo);
  const weekly = count => { const all = yearWeekSky(year, count); return year === yearNow() ? all.slice(0, Math.max(6, Math.round((Date.now() - yearBounds(year).start) / (7 * DAY)))) : all; };
  const did = [s.days && `trained on ${s.days} days`, s.meetings && `booked ${plural(s.meetings, 'meeting')}`, s.wins.length && `banked ${plural(s.wins.length, 'win')}`].filter(Boolean);
  add('review', userName() + '’s year', year, '', `You ${did.length > 1 ? did.slice(0, -1).join(', ') + ' and ' + did.at(-1) : did[0] || 'made a start'}.`,
    `<div class="story-art">${acrossRibbon('story-cover', 'story-ribbon', 96)}</div>`);
  if (s.gym) add('gym', 'In the gym', s.gym, s.gym === 1 ? 'session' : 'sessions', [s.muscle && `${cap(s.muscle[0])} came up most, ${s.muscle[1]} times.`, s.gymMonth && `${mkLong(s.gymMonth[0]).split(' ')[0]} was your biggest month with ${s.gymMonth[1]}.`].filter(Boolean).join(' '), storyRibbon('gym', weekly(gymIn), 'ember', { smooth: true }));
  if (s.bjj) add('bjj', 'On the mats', Math.round(s.hours), 'hours', `${plural(s.bjj, 'session')} logged. Vector puts you at ${beltEstimate().pct}% of the way to blue.`, `<div class="story-art">${beltBar(beltEstimate(), 'story-belt')}</div>`);
  if (s.meetings) add('career', 'At Gartner', s.meetings, 'meetings', [s.quarters.length && `${s.quarters.filter(q => q.pay >= 100).length} of ${plural(s.quarters.length, 'quarter')} hit target.`, s.bestMeetings?.n && `${mkLong(s.bestMeetings.mk).split(' ')[0]} was the peak with ${s.bestMeetings.n}.`].filter(Boolean).join(' '),
    storyRibbon('career', monthly(s.months.map(mk => s.byMeetings.find(m => m.mk === mk)?.n || 0)), 'ice', { flags }));
  if (s.incomes.length) add('money', 'Take-home', gbp(s.income, true), '', `${plural(s.incomes.length, 'month')} logged, ${gbp(s.income / s.incomes.length, true)} on average. Best was ${mkLong(s.bestIncome.mk).split(' ')[0]} at ${gbp(s.bestIncome.amount, true)}.`,
    storyRibbon('money', monthly(s.months.map(mk => s.incomes.find(m => m.mk === mk)?.amount || 0)), 'jade', { flags }));
  if (state.sales.active && s.closes) add('money', 'Remote sales', usd(s.cash, true), 'collected', `${plural(s.closes, 'close')}. The biggest was ${usd(s.biggest.cash, true)} on ${fmtDate(s.biggest.date).replace(' ' + year, '')}.`,
    storyRibbon('sales', monthly(s.months.map(mk => cashInMonth(mk))), 'jade', { flags }));
  if (s.best && s.weeks > 3) add('review', 'Best week', s.best.score, '/ 100', `${weekLabel(s.best.ws)}. ${[s.best.gym && s.best.gym + ' gym', s.best.bjj && s.best.bjj + ' BJJ', s.best.closes && plural(s.best.closes, 'close')].filter(Boolean).join(', ')}. Your longest run was ${plural(s.streak, 'week')} without missing training.`,
    storyRibbon('best', s.scores, 'ice', { smooth: true }));
  if (s.sleepDays >= 10) add('rest', 'Sleep', s.sleep.toFixed(1), 'hours a night', `Across ${plural(s.sleepDays, 'check-in')}.`, storyRibbon('sleep', s.nights, 'mist', { smooth: true }));
  if (s.wins.length) add('life', 'Win vault', s.wins.length, s.wins.length === 1 ? 'win' : 'wins', '', `<ul class="story-wins">${s.wins.filter((w, i, all) => !w.auto || all.length < 6 || !/^(Finished|Back from)/.test(w.title)).slice(0, 5).map(w => `<li>${esc(w.title)}</li>`).join('')}</ul>`);
  slides.push({ room: 'review', last: true, label: 'Next', value: year + 1, unit: '', line: planFor(year + 1) ? 'Your targets are set. Change them any time from Today or Review.' : 'Set four numbers and Vector will track your pace all year.', picture: '' });
  return slides;
}
let story = null;
function openStory(year) {
  story = { year, at: 0, slides: storySlides(year), focus: document.activeElement };
  document.getElementById('toast').classList.remove('show');
  document.getElementById('workspace').inert = true;
  document.body.style.overflow = 'hidden';
  const el = document.getElementById('story');
  el.hidden = false;
  drawStory();
  el.focus({ preventScroll: true });
}
function closeStory() {
  if (!story) return;
  const { focus } = story;
  story = null;
  const el = document.getElementById('story');
  el.hidden = true;
  el.replaceChildren();
  document.getElementById('workspace').inert = false;
  document.body.style.overflow = '';
  if (focus?.isConnected) focus.focus({ preventScroll: true });
}
function moveStory(by) {
  if (!story) return;
  const next = story.at + by;
  if (next < 0 || next >= story.slides.length) return;
  story.at = next;
  drawStory();
}
function drawStory() {
  const { slides, at, year } = story, s = slides[at], el = document.getElementById('story');
  el.dataset.room = s.room;
  el.setAttribute('aria-label', `${year} recap, ${at + 1} of ${slides.length}`);
  const last = `<div class="story-end"><button class="btn" data-act="story-plan" data-year="${year + 1}">${planFor(year + 1) ? 'Edit' : 'Set'} ${year + 1} targets</button>
    <button class="btn line" data-act="share-year" data-year="${year}">${icon('upload')}Share ${year}</button>
    <label class="story-check"><input type="checkbox" id="share-money"> Include take-home on the image</label></div>`;
  el.innerHTML = `<div class="story-bars" aria-hidden="true">${slides.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</div>
    <button class="story-close" data-act="story-close" aria-label="Close recap">${icon('close')}</button>
    <button class="story-zone back" data-act="story-back" aria-label="Previous" ${at ? '' : 'disabled'}></button>
    <button class="story-zone next" data-act="story-next" aria-label="Next" ${s.last ? 'disabled' : ''}></button>
    <div class="story-page" aria-live="polite"><div class="read-label">${esc(s.label)}</div>
      <div class="story-value" style="--fit:${Math.min(34, 142 / String(s.value).length).toFixed(1)}vw">${esc(s.value)}${s.unit ? `<small>${esc(s.unit)}</small>` : ''}</div>
      ${s.line ? `<p>${esc(s.line)}</p>` : ''}${s.last ? last : ''}</div>${s.picture}`;
  mountRibbons(el);
}

/* Shared images are drawn on this device from totals only. */
function shareCanvas(w, h, glow) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d'), g = c.createRadialGradient(w * .85, -80, 0, w * .85, -80, h * .8);
  c.fillStyle = '#05070f'; c.fillRect(0, 0, w, h);
  g.addColorStop(0, glow); g.addColorStop(1, 'rgba(5,7,15,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.textBaseline = 'alphabetic';
  return { canvas, c, text(value, x, y, size, { weight = 400, color = '#eef2ff', align = 'left', wide = false } = {}) {
    // A browser that cannot widen canvas text ignores the second line.
    c.font = `${weight} ${size}px "Mona Sans", sans-serif`;
    if (wide) c.font = `semi-expanded ${weight} ${size}px "Mona Sans", sans-serif`;
    c.fillStyle = color; c.textAlign = align; c.fillText(String(value), x, y);
    return c.measureText(String(value)).width;
  } };
}
/* Blurs a small canvas by hand, because not every phone can filter one. */
function softened(el, r = 6) {
  const { width: w, height: h } = el, x = el.getContext('2d'), image = x.getImageData(0, 0, w, h), px = image.data, n = w * h;
  const plane = [0, 1, 2, 3].map(k => Float32Array.from({ length: n }, (_, i) => k === 3 ? px[i * 4 + 3] : px[i * 4 + k] * px[i * 4 + 3] / 255));
  const line = (p, start, step, count) => {
    const out = rbBlur(rbBlur(Float32Array.from({ length: count }, (_, i) => p[start + i * step]), r), r);
    for (let i = 0; i < count; i++) p[start + i * step] = out[i];
  };
  for (const p of plane) {
    for (let y = 0; y < h; y++) line(p, y * w, 1, w);
    for (let i = 0; i < w; i++) line(p, i, w, h);
  }
  for (let i = 0; i < n; i++) {
    const a = plane[3][i];
    for (let k = 0; k < 3; k++) px[i * 4 + k] = a ? plane[k][i] * 255 / a : 0;
    px[i * 4 + 3] = a;
  }
  x.putImageData(image, 0, 0);
  return el;
}
function shareRibbon(c, values, { x = 0, y, w, h, tint, thick = 90, left = 0, right = 0 }) {
  const shape = ribbonShape(values, { w: w / 2, h: h / 2, top: thick / 4 + 4, bottom: thick / 4 + 4, thick: thick / 2, left: left / 2, right: right / 2 });
  c.save(); c.translate(x, y);
  const layer = (scale, room = 0) => {
    const el = document.createElement('canvas');
    el.width = w / 2 * scale; el.height = (h / 2 + room * 2) * scale;
    paintRibbon(el.getContext('2d'), shape, { scale, tint, dy: room });
    return el;
  };
  c.imageSmoothingQuality = 'high'; c.globalAlpha = .55;
  c.drawImage(softened(layer(.2, 70)), 0, 40 - 140, w, h + 280);
  c.globalAlpha = 1;
  c.drawImage(layer(4), 0, 0, w, h);
  c.restore();
}
async function sendImage(canvas, name, title) {
  const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
  try {
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title }); return; }
  } catch (e) { if (e?.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Image saved');
}
const shareFonts = () => Promise.all([400, 560].map(w => document.fonts?.load?.(`semi-expanded ${w} 80px "Mona Sans"`))).catch(() => {});
async function shareYear(year, withMoney) {
  const s = yearStats(year);
  await shareFonts();
  const rows = [
    s.gym && [s.gym, 'gym sessions', 'gym'], s.bjj && [Math.round(s.hours), 'hours on the mats', 'bjj'],
    s.meetings && [s.meetings, 'Gartner meetings', 'career'], withMoney && s.incomes.length && [gbp(s.income, true), 'take-home', 'money'],
    s.wins.length && [s.wins.length, 'wins', 'life'],
  ].filter(Boolean);
  const { canvas, c, text } = shareCanvas(1080, 1920, '#1b2a66');
  text(userName() + '’s year', 84, 190, 44, { weight: 560, color: '#aab5d6' });
  text(year, 72, 430, 260, { wide: true });
  shareRibbon(c, ACROSS, { y: 480, w: 1080, h: 480, tint: acrossAreas, thick: 170 });
  const each = Math.min(190, 760 / Math.max(1, rows.length)), top = 1800 - each * (rows.length - 1);
  rows.forEach(([value, label, room], i) => {
    const y = top + i * each;
    c.fillStyle = 'rgba(170,190,255,.14)'; if (i) c.fillRect(84, y - each * .62, 912, 2);
    c.fillStyle = TINTS[ROOM_TINT[room]][2]; c.beginPath(); c.arc(96, y - 14, 11, 0, 7); c.fill();
    text(label, 136, y, 42, { weight: 460, color: '#aab5d6' });
    text(value, 996, y + 12, 92, { wide: true, align: 'right' });
  });
  await sendImage(canvas, 'my-' + year + '.png', 'My ' + year);
}
async function shareWeek(ws) {
  const w = weekScore(ws), run = Array.from({ length: 12 }, (_, i) => weekScore(addWeeks(ws, i - 11)).score), t = w.targets;
  await shareFonts();
  const days = Array.from({ length: 7 }, (_, i) => { const a = localMidnight(ws, i), b = localMidnight(ws, i + 1); return { gym: gymIn(a, b).length, bjj: bjjIn(a, b).length }; });
  const { canvas, c, text } = shareCanvas(1080, 1350, '#1b2a66');
  text(weekLabel(ws), 84, 160, 44, { weight: 560, color: '#aab5d6' });
  const wide = text(w.score, 74, 400, 260, { wide: true });
  text('/ 100', 74 + wide + 28, 400, 52, { weight: 460, color: '#aab5d6' });
  shareRibbon(c, run, { y: 440, w: 1080, h: 360, tint: 'ice', thick: 110, left: 60, right: 60 });
  days.forEach((d, i) => {
    const x = 84 + i * 132, fill = d.gym && d.bjj ? ['ember', 'violet'] : d.gym ? ['ember', 'ember'] : d.bjj ? ['violet', 'violet'] : null;
    c.beginPath(); c.roundRect(x, 870, 120, 120, 34);
    if (fill) { const g = c.createLinearGradient(x, 870, x + 120, 990); g.addColorStop(0, TINTS[fill[0]][3]); g.addColorStop(fill[0] === fill[1] ? 1 : .5, TINTS[fill[0]][2]); if (fill[0] !== fill[1]) { g.addColorStop(.5, TINTS[fill[1]][2]); g.addColorStop(1, TINTS[fill[1]][3]); } c.fillStyle = g; }
    else c.fillStyle = 'rgba(160,180,255,.1)';
    c.fill();
    text('MTWTFSS'[i], x + 60, 1040, 32, { weight: 520, color: '#7f8bb0', align: 'center' });
  });
  const cells = [['Gym', w.counts.gym + (t.gym ? '/' + t.gym : '')], ['BJJ', w.counts.bjj + (t.bjj ? '/' + t.bjj : '')], ['Week score', w.score]].slice(0, 2);
  cells.push(['Training days', days.filter(d => d.gym || d.bjj).length]);
  cells.forEach(([label, value], i) => { text(label, 84 + i * 310, 1150, 36, { weight: 460, color: '#aab5d6' }); text(value, 80 + i * 310, 1248, 96, { wide: true }); });
  await sendImage(canvas, 'week-' + dayKey(ws) + '.png', 'My week');
}

function registerYear() {
  SHEETS.plan = planSheet;
  Object.assign(ACTIONS, {
    plan: el => openPlan(Number(el?.dataset?.year) || yearNow()),
    'plan-step': el => {
      const { key, d } = el.dataset, meta = YEAR_KEYS[key];
      const step = meta.step * Number(d), now = draft.plan[key] || 0;
      draft.plan[key] = Math.max(0, Math.min(meta.max, Math.round((now + step) / meta.step) * meta.step));
      rerenderSheet();
    },
    'plan-save': () => {
      const { year, plan } = draft;
      const clean = Object.fromEntries(Object.keys(YEAR_KEYS).map(k => [k, plan[k] || 0]));
      if (commit(year + ' targets saved', () => { state.plans = { ...state.plans, [year]: { ...state.plans?.[year], ...clean } }; })) closeSheet();
    },
    story: el => { closeSheet(); openStory(Number(el?.dataset?.year) || recapSeason()?.year || yearNow()); },
    'story-close': closeStory,
    'story-next': () => moveStory(1),
    'story-back': () => moveStory(-1),
    'story-plan': el => { const year = Number(el.dataset.year); closeStory(); openPlan(year); },
    'share-week': el => shareWeek(Number(el.dataset.ws)),
    'share-year': el => shareYear(Number(el.dataset.year), !!document.getElementById('share-money')?.checked),
  });
  let from = null;
  const el = document.getElementById('story');
  el.addEventListener('touchstart', e => { from = e.touches[0]; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from.clientX;
    from = null;
    if (Math.abs(dx) > 50) moveStory(dx < 0 ? 1 : -1);
  });
}
