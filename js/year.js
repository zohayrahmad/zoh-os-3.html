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
// Money is shown with everything else only when asked for.
function yearTiles(year) {
  const s = yearStats(year), pace = yearPace(year);
  const values = { gym: s.gym, bjj: s.bjj, meetings: s.meetings, income: s.income };
  return `<div class="year-tiles">${Object.entries(YEAR_KEYS).map(([key, meta]) => {
    const p = pace?.find(x => x.key === key);
    return `<div data-room="${meta.room}"><span>${meta.short}</span><b>${meta.money ? gbp(values[key]) : values[key]}</b>
      ${p ? `<div class="year-bar"><i style="width:${100 * clamp01(p.actual / p.target)}%"></i><em style="left:${100 * clamp01(p.expected / p.target)}%"></em></div><small class="${p.status}">${paceText(p)}</small>` :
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
  return `<section class="recap-banner"><div class="recap-bands" aria-hidden="true"><i data-room="gym"></i><i data-room="bjj"></i><i data-room="career"></i><i data-room="money"></i><i data-room="life"></i></div>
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
function storyBars(values, flags = {}) {
  const top = Math.max(1, ...values);
  return `<div class="sky story-sky" aria-hidden="true" style="--n:${values.length}">${values.map((v, i) =>
    `<i class="${v ? '' : 'none'} ${v === top ? 'sel' : ''}" style="--h:${v ? Math.max(5, 100 * v / top).toFixed(1) : 0}%;--d:${i}"${flags[i] ? ` data-flag="${esc(flags[i])}"` : ''}></i>`).join('')}</div>`;
}
const WEEKDAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function storySlides(year) {
  const s = yearStats(year), slides = [];
  const add = (room, label, value, unit, line, picture = '') => slides.push({ room, label, value, unit, line, picture });
  const months = Object.fromEntries(MONTHS.map((m, i) => [i, m[0]]));
  const did = [s.days && `trained on ${s.days} days`, s.meetings && `booked ${plural(s.meetings, 'meeting')}`, s.wins.length && `banked ${plural(s.wins.length, 'win')}`].filter(Boolean);
  add('review', userName() + '’s year', year, '', `You ${did.length > 1 ? did.slice(0, -1).join(', ') + ' and ' + did.at(-1) : did[0] || 'made a start'}.`,
    `<div class="story-bands" aria-hidden="true">${['gym', 'bjj', 'career', 'money', 'life'].map((r, i) => `<i data-room="${r}" style="--d:${i * 6}"></i>`).join('')}</div>`);
  if (s.gym) add('gym', 'In the gym', s.gym, s.gym === 1 ? 'session' : 'sessions', [s.muscle && `${cap(s.muscle[0])} came up most, ${s.muscle[1]} times.`, s.gymMonth && `${mkLong(s.gymMonth[0]).split(' ')[0]} was your biggest month with ${s.gymMonth[1]}.`].filter(Boolean).join(' '), storyBars(yearWeekSky(year, gymIn)));
  if (s.bjj) add('bjj', 'On the mats', Math.round(s.hours), 'hours', `${plural(s.bjj, 'session')} logged. Vector puts you at ${beltEstimate().pct}% of the way to blue.`, beltBar(beltEstimate()));
  if (s.meetings) add('career', 'At Gartner', s.meetings, 'meetings', [s.quarters.length && `${s.quarters.filter(q => q.pay >= 100).length} of ${plural(s.quarters.length, 'quarter')} hit target.`, s.bestMeetings?.n && `${mkLong(s.bestMeetings.mk).split(' ')[0]} was the peak with ${s.bestMeetings.n}.`].filter(Boolean).join(' '),
    storyBars(s.months.map(mk => s.byMeetings.find(m => m.mk === mk)?.n || 0), months));
  if (s.incomes.length) add('money', 'Take-home', gbp(s.income, true), '', `${plural(s.incomes.length, 'month')} logged, ${gbp(s.income / s.incomes.length, true)} on average. Best was ${mkLong(s.bestIncome.mk).split(' ')[0]} at ${gbp(s.bestIncome.amount, true)}.`,
    storyBars(s.months.map(mk => s.incomes.find(m => m.mk === mk)?.amount || 0), months));
  if (state.sales.active && s.closes) add('money', 'Remote sales', usd(s.cash, true), 'collected', `${plural(s.closes, 'close')}. The biggest was ${usd(s.biggest.cash, true)} on ${fmtDate(s.biggest.date).replace(' ' + year, '')}.`,
    storyBars(s.months.map(mk => mk <= monthKey(Date.now()) ? cashInMonth(mk) : 0), months));
  if (s.best && s.weeks > 3) add('review', 'Best week', s.best.score, '/ 100', `${weekLabel(s.best.ws)}. ${[s.best.gym && s.best.gym + ' gym', s.best.bjj && s.best.bjj + ' BJJ', s.best.closes && plural(s.best.closes, 'close')].filter(Boolean).join(', ')}. Your longest run was ${plural(s.streak, 'week')} without missing training.`,
    storyBars(s.scores));
  if (s.sleepDays >= 10) add('rest', 'Sleep', s.sleep.toFixed(1), 'hours a night', `Across ${plural(s.sleepDays, 'check-in')}.`, storyBars(s.nights));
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
      <div class="story-value" style="--fit:${Math.min(40, 178 / String(s.value).length).toFixed(1)}vw">${esc(s.value)}${s.unit ? `<small>${esc(s.unit)}</small>` : ''}</div>
      ${s.line ? `<p>${esc(s.line)}</p>` : ''}${s.last ? last : ''}</div>${s.picture}`;
}

/* The shared image is drawn on this device from totals only. */
async function shareYear(year, withMoney) {
  const s = yearStats(year);
  await document.fonts?.load?.('condensed 700 120px "Mona Sans"').catch(() => {});
  const bands = [
    s.gym && ['gym', s.gym, 'gym sessions'], s.bjj && ['bjj', Math.round(s.hours), 'hours on the mats'],
    s.meetings && ['career', s.meetings, 'Gartner meetings'], withMoney && s.incomes.length && ['money', gbp(s.income, true), 'take-home'],
    s.wins.length && ['life', s.wins.length, 'wins banked'],
  ].filter(Boolean);
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1920;
  const c = canvas.getContext('2d'), top = 470, each = (1920 - top) / Math.max(1, bands.length);
  c.fillStyle = '#14161c'; c.fillRect(0, 0, 1080, 1920);
  c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
  c.font = '600 40px "Mona Sans", sans-serif'; c.fillText(userName() + '’s year', 72, 150);
  c.font = 'condensed 760 270px "Mona Sans", sans-serif'; c.fillText(String(year), 60, 390);
  bands.forEach(([room, value, label], i) => {
    const y = top + i * each;
    c.fillStyle = ROOM_HEX[room]; c.fillRect(0, y, 1080, each + 1);
    c.fillStyle = '#fff';
    const size = Math.min(230, each * .72);
    c.font = `condensed 740 ${size}px "Mona Sans", sans-serif`;
    c.fillText(String(value), 66, y + each / 2 + size * .36);
    const w = c.measureText(String(value)).width;
    c.font = '560 46px "Mona Sans", sans-serif'; c.globalAlpha = .82;
    c.fillText(label, Math.min(66 + w + 30, 1040 - c.measureText(label).width), y + each / 2 + size * .36);
    c.globalAlpha = 1;
  });
  const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
  const name = 'my-' + year + '.png';
  try {
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'My ' + year }); return; }
  } catch (e) { if (e?.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Image saved');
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
