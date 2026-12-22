/* =========================================================
   Zoh OS: analytics. Pure functions over `state`; everything is
   recalculated live, so backfilled data always shows up.
   ========================================================= */

/* ---------- money helpers ---------- */
function fx() { return state.money.usdToGbp || 0.74; }
function usdToGbp(n) { return n * fx(); }
function gbpToUsd(n) { return fx() > 0 ? n / fx() : n; }
function sum(list, f = x => x) { return list.reduce((a, x) => a + (Number(f(x)) || 0), 0); }
function inRange(list, start, end) { return list.filter(x => x.date >= start && x.date < end); }
function clamp01(v) { return Math.max(0, Math.min(1, v)); }

function localMidnight(ts, offset = 0) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}

/* ---------- targets ----------
   Weekly targets come from last week's review when one set them. */
function reviewKey(ts = Date.now()) { return tsToDateInput(weekStartTs(ts)); }
function targetsFor(ws) {
  const prev = state.reviews[reviewKey(addWeeks(ws, -1))];
  const t = (prev && prev.next) || {};
  return {
    gym: t.gym != null ? t.gym : state.gym.target,
    bjj: t.bjj != null ? t.bjj : state.bjj.perWeek,
    closes: state.sales.active && t.closes != null ? t.closes : null,
    focus: t.focus || '',
    fromReview: !!(prev && prev.next),
  };
}

/* ---------- counts ---------- */
function gymIn(start, end) { return inRange(state.gym.sessions, start, end); }
function bjjIn(start, end) { return bjjSessionsAll().filter(s => s.date >= start && s.date < end); }
// Sales switched off is not a focus. The closes stay saved, but nothing counts
// them: no score, review, comparison, recap or goal, in this week or a past one.
function closesIn(start, end) { return state.sales.active ? inRange(state.sales.closes, start, end) : []; }
// Meetings are logged in the right month but not always on the right day,
// so they are only ever counted by month or quarter.
const GARTNER_JOIN = '2026-03';
function validMeetingMonth(mk) { return isMonthKey(mk) && mk >= GARTNER_JOIN; }
function creditedMeetings() {
  const now = monthKey(Date.now());
  return state.career.meetings.filter(m => monthKey(m.date) <= now);
}
function meetingsInMonth(mk) { return state.career.meetings.filter(m => monthKey(m.date) === mk).length; }
function meetingsInQuarter(qKey) { const b = quarterBounds(qKey); return creditedMeetings().filter(m => m.date >= b.start && m.date < b.end).length; }
function closesInMonth(mk) { const b = monthBounds(mk); return closesIn(b.start, b.end); }
function cashInMonth(mk) { return sum(closesInMonth(mk), c => c.cash); }
function commissionUSD(mk) { return sum(closesInMonth(mk), c => c.earnings); }

function weekCounts(ws, we = addWeeks(ws, 1)) {
  const closes = closesIn(ws, we);
  return { gym: gymIn(ws, we).length, bjj: bjjIn(ws, we).length, closes: closes.length, cash: sum(closes, c => c.cash) };
}

// Consecutive weeks hitting a target. An unfinished current week never breaks it.
function targetStreak(countFn, targetFn) {
  let ws = weekStartTs(), streak = 0;
  if (targetFn(ws) > 0 && countFn(ws) >= targetFn(ws)) streak++;
  ws = addWeeks(ws, -1);
  for (let i = 0; i < 260; i++) {
    if (countFn(ws) >= targetFn(ws) && targetFn(ws) > 0) { streak++; ws = addWeeks(ws, -1); } else break;
  }
  let best = 0, run = 0;
  for (let i = 104; i >= 0; i--) {
    const w = addWeeks(weekStartTs(), -i);
    if (countFn(w) >= targetFn(w) && targetFn(w) > 0) { run++; best = Math.max(best, run); } else if (i > 0) run = 0;
  }
  return { current: streak, best: Math.max(best, streak) };
}
function gymStreak() { return targetStreak(ws => gymIn(ws, addWeeks(ws, 1)).length, ws => targetsFor(ws).gym); }
function bjjStreak() { return targetStreak(ws => bjjIn(ws, addWeeks(ws, 1)).length, ws => targetsFor(ws).bjj); }
function trailingRate(items, weeks = 4) {
  const end = localMidnight(Date.now(), 1);
  return inRange(items, addWeeks(end, -weeks), end).length / weeks;
}
function lastDate(items) { return items.reduce((last, x) => last == null || x.date > last ? x.date : last, null); }

/* ---------- gym ---------- */
function muscleCoverage(weeks = 4) {
  const end = localMidnight(Date.now(), 1);
  const counts = {}; MUSCLES.forEach(m => { counts[m] = 0; });
  gymIn(addWeeks(end, -weeks), end).forEach(s => new Set(s.muscles).forEach(m => { if (Object.hasOwn(counts, m)) counts[m]++; }));
  return { counts, hit: MUSCLES.filter(m => counts[m] > 0).length, total: MUSCLES.length, missing: MUSCLES.filter(m => counts[m] === 0) };
}
function latestPhysiqueRating() {
  const r = state.physique.ratings;
  return r.length ? r.slice().sort((a, b) => b.date - a.date)[0] : null;
}
function physiqueScore() {
  const consistency = Math.min(1, trailingRate(state.gym.sessions) / (state.gym.target || 4));
  const cov = muscleCoverage();
  const balance = cov.hit / cov.total;
  const r = latestPhysiqueRating();
  const rating = r ? r.value / 10 : null;
  const score = Math.round((rating === null ? consistency * 0.65 + balance * 0.35 : consistency * 0.5 + balance * 0.3 + rating * 0.2) * 100);
  return { score, consistency, balance, rating, ratedThisWeek: r ? r.week === weekKey() : false };
}
// The muscle combos you actually train, most common first: one-tap templates.
function gymTemplates() {
  const counts = Object.create(null);
  state.gym.sessions.slice().sort((a, b) => b.date - a.date).slice(0, 30).forEach(s => {
    if (!s.muscles.length) return;
    const k = s.muscles.slice().sort((a, b) => MUSCLES.indexOf(a) - MUSCLES.indexOf(b)).join('+');
    counts[k] = (counts[k] || 0) + 1;
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k.split('+'));
}

/* ---------- income ---------- */
const INCOME_SOURCES = [
  { id: 'base', label: 'Gartner base' },
  { id: 'commission', label: 'Commission' },
  { id: 'bonus', label: 'Gartner bonus' },
  { id: 'other', label: 'Other' },
];
function incomeTotal(i) { return i.sources ? sum(Object.values(i.sources)) : (i.amount || 0); }
function incomesSorted() { return state.money.incomes.slice().sort((a, b) => mkIndex(a.monthKey) - mkIndex(b.monthKey)); }
function incomeFor(mk) { return state.money.incomes.find(i => i.monthKey === mk) || null; }
function latestIncome() { const l = incomesSorted(); return l.length ? l[l.length - 1] : null; }
function bestIncome() { return state.money.incomes.reduce((b, i) => (!b || incomeTotal(i) > incomeTotal(b) ? i : b), null); }
// Suggested split for a month: base from settings, commission from logged closes.
function suggestedSources(mk) {
  return {
    base: state.money.baseMonthly || 0,
    commission: state.sales.active ? Math.round(usdToGbp(commissionUSD(mk))) : 0,
    bonus: 0, other: 0,
  };
}
function incomeTrend() {
  const inc = incomesSorted().filter(i => i.monthKey <= monthKey(Date.now())).slice(-6);
  const pts = inc.map(i => ({ x: mkIndex(i.monthKey), y: incomeTotal(i) }));
  let slope = null;
  if (pts.length >= 3) {
    const n = pts.length, mx = sum(pts, p => p.x) / n, my = sum(pts, p => p.y) / n;
    let num = 0, den = 0;
    pts.forEach(p => { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; });
    slope = den ? num / den : null;
  }
  const last3 = inc.slice(-3);
  const avg3 = last3.length ? sum(last3, incomeTotal) / last3.length : 0;
  const best = bestIncome();
  const lastMk = inc.length ? inc.at(-1).monthKey : null;
  const span = inc.length ? mkIndex(lastMk) - mkIndex(inc[0].monthKey) + 1 : 0;
  return { slope, avg3, best: best ? incomeTotal(best) : 0, bestMk: best ? best.monthKey : null, months: inc.length, lastMk, span };
}
// Use receipt months, including unsplit take-home amounts, once each.
// Forecasts, sales records and bonus estimates never enter this total.
function receivedInYear(year) {
  const now = monthKey(Date.now());
  const entries = incomesSorted().filter(i => i.monthKey.startsWith(year + '-') && i.monthKey <= now);
  return {year, months:entries.length, total:sum(entries, i => Math.round(incomeTotal(i)*100))/100};
}
function monthProjection() {
  const now = new Date(), mk = monthKey(now.getTime());
  const d = now.getDate(), D = daysInMonth(mk);
  const commSoFar = state.sales.active ? usdToGbp(commissionUSD(mk)) : 0;
  // Avoid multiplying one early close by the length of an entire month.
  const projComm = d < 7 ? commSoFar : (commSoFar / d) * D;
  const base = state.money.baseMonthly || 0;
  const logged = incomeFor(mk);
  const bonus = bonusInPayMonth(mk)?.takeHome ?? 0;
  return { mk, d, D, commSoFar, projComm, bonus, cashSoFar: cashInMonth(mk), projected: logged ? incomeTotal(logged) : Math.round((base + projComm + bonus)*100)/100, logged: logged ? incomeTotal(logged) : null, base };
}
function moneyPath() {
  const M = state.money, target = M.target || 10000;
  const tr = incomeTrend();
  const ref = tr.months ? tr.avg3 : M.baseMonthly || 0;
  const gap = Math.max(0, target - ref);
  const current = tr.lastMk && mkIndex(monthKey(Date.now())) - mkIndex(tr.lastMk) <= 1;
  const monthsAtTrend = current && tr.span === tr.months && tr.slope > 10 ? Math.ceil(gap / tr.slope) : null;
  const etaMk = monthsAtTrend != null ? addMonthsMk(monthKey(Date.now()), monthsAtTrend) : null;
  const bonusMonthly = bonusInPayMonth(monthKey(Date.now()))?.takeHome ?? 0;
  const commNeeded = Math.max(0, target - (M.baseMonthly || 0) - bonusMonthly);
  const setterRate = M.lanes.setter.rate / 100, closerRate = M.lanes.closer.rate / 100;
  const setterCash = setterRate ? gbpToUsd(commNeeded / setterRate) : null;
  const closerCash = closerRate ? gbpToUsd(commNeeded / closerRate) : null;
  let deadline = null;
  if (M.targetDate) {
    const monthsLeft = mkIndex(M.targetDate) - mkIndex(monthKey(Date.now()));
    const growthPerMonth = monthsLeft > 0 ? gap / monthsLeft : null;
    deadline = { mk: M.targetDate, monthsLeft, growthPerMonth, onPace: !!current && tr.slope != null && monthsLeft > 0 && tr.slope >= growthPerMonth };
  }
  return {
    target, ref, gap, trend: tr, monthsAtTrend, etaMk, bonusMonthly, commNeeded, deadline,
    setterCash, closerCash,
    setterDeals: setterRate && M.lanes.setter.avgDeal ? setterCash / M.lanes.setter.avgDeal : null,
    closerDeals: closerRate && M.lanes.closer.avgDeal ? closerCash / M.lanes.closer.avgDeal : null,
  };
}
function incomeMilestones() {
  const inc = incomesSorted();
  return state.money.milestonesIncome.map(m => {
    const hit = inc.find(i => incomeTotal(i) >= m.amount);
    return { amount: m.amount, hit: !!hit, mk: hit ? hit.monthKey : null };
  });
}
function portfolioMilestones() {
  const maxVal = Math.max(state.money.portfolio || 0, ...state.money.portfolioHistory.map(h => h.value || 0), 0);
  return state.money.milestonesPortfolio.map(m => {
    const h = state.money.portfolioHistory.find(x => x.value >= m.amount);
    return { amount: m.amount, hit: maxVal >= m.amount, date: h ? h.date : null };
  });
}
function nextIncomeMilestone(ref) {
  const m = state.money.milestonesIncome.map(x => x.amount).sort((a, b) => a - b).find(a => a > ref);
  return m || state.money.target || 10000;
}

/* Gartner pays a stepped quarterly award, two payroll months later. */
const BONUS_STEPS = [{at:100, pay:100}, {at:140, pay:125}, {at:170, pay:150}];
function quarterIndex(key) { const [y, q] = key.split('-Q').map(Number); return y * 4 + q - 1; }
function onTargetBonus(qKey) {
  const G = state.career.gartner;
  const promoted = G.level >= 2 && G.promotedFrom && quarterIndex(qKey) >= quarterIndex(G.promotedFrom);
  return (G.l1Bonus || 0) * (promoted ? 1 + (G.uplift || 0) / 100 : 1);
}
function payoutPct(att) {
  return BONUS_STEPS.reduce((pay, step) => att >= step.at ? step.pay : pay, 0);
}
function bonusPayMonth(key) { return addMonthsMk(quarterBounds(key).months[2], 2); }
function bonusInPayMonth(mk) {
  const key = quarterOfMk(addMonthsMk(mk, -2));
  return bonusPayMonth(key) === mk ? quarterBonus(key) : null;
}
function quarterBonus(qKey) {
  const qTarget = (state.career.target || 8) * 3;
  const count = meetingsInQuarter(qKey);
  const att = (count * 100) / qTarget;
  const pay = payoutPct(att);
  const otb = onTargetBonus(qKey);
  const b = quarterBounds(qKey);
  const steps = BONUS_STEPS.map(s => ({...s, meetings:Math.ceil(qTarget * s.at / 100)}));
  const next = steps.find(s => s.meetings > count) || null;
  return {
    key:qKey, label:b.label, months:b.months, count, qTarget, att, pay, onTarget:otb,
    amount:otb * pay / 100, max:otb * 1.5, maxMeetings:steps.at(-1).meetings,
    takeHome:otb * pay / 100 * (state.career.gartner.takeHome ?? 100) / 100,
    payMonth:bonusPayMonth(qKey), steps, next,
  };
}
function gartnerNow() {
  const q = quarterOf().key, b = quarterBounds(q);
  const qb = quarterBonus(q);
  const t = state.career.target || 8;
  const mk = monthKey(Date.now());
  const monthInQ = b.months.indexOf(mk) + 1;
  const elapsed = clamp01((calendarIndex(Date.now()) - calendarIndex(b.start) + 1) / (calendarIndex(b.end) - calendarIndex(b.start)));
  const dueSoFar = t * monthInQ;
  return Object.assign(qb, {
    monthCount: meetingsInMonth(mk), monthInQ, target: t, elapsed,
    catchUp: Math.max(0, dueSoFar - qb.count), toTarget: Math.max(0, qb.qTarget - qb.count), toMax: Math.max(0, qb.maxMeetings - qb.count),
    monthly: b.months.filter(validMeetingMonth).map(m => ({ mk: m, count: meetingsInMonth(m), future: mkIndex(m) > mkIndex(mk) })),
  });
}
function gartnerHistory() {
  if (!state.career.meetings.length) return [];
  const first = quarterOf(Math.max(monthBounds(GARTNER_JOIN).start, Math.min(...state.career.meetings.map(m => m.date)))).key;
  const out = [];
  for (let k = first; quarterIndex(k) <= quarterIndex(quarterOf().key); k = addQuarters(k, 1)) out.push(quarterBonus(k));
  return out.reverse();
}

// Hypothetical additions never touch the meeting log. Use the piecewise
// formula for both sides so that crossing a boundary pays only the difference.
function meetingScenario(g, extra = 1) {
  const add = Math.min(g.toMax, Math.max(0, Math.floor(Number(extra) || 0)));
  const count = g.count + add;
  const attainment = count * 100 / g.qTarget;
  const gross = g.onTarget * payoutPct(attainment) / 100;
  const gain = Math.max(0, gross - g.amount);
  const fraction = (state.career.gartner.takeHome ?? 100) / 100;
  return { add, count, attainment, gross, gain, net: gross * fraction, netGain: gain * fraction };
}

// Scenarios use the net award in the selected pay month only.
function incomeScenario(role, quantity, includeBonus = true, mk = monthKey(Date.now())) {
  const money = state.money;
  const lane = money.lanes[role];
  const typical = role === 'setter' ? lane.perWeek * daysInMonth(mk) / 7 : lane.perMonth;
  const deals = state.sales.active ? Math.max(0, Math.round(quantity ?? typical)) : 0;
  const base = money.baseMonthly, bonus = includeBonus ? bonusInPayMonth(mk)?.takeHome ?? 0 : 0;
  const dealValue = state.sales.active ? usdToGbp(lane.avgDeal * lane.rate / 100) : 0;
  const required = Math.max(0, money.target - base - bonus);
  const needed = required === 0 ? 0 : dealValue > 0 ? Math.ceil(required / dealValue - 1e-10) : null;
  const commission = dealValue * deals;
  const total = base + bonus + commission;
  return { deals, needed, dealValue, base, bonus, commission, total, gap: money.target - total };
}

/* ---------- drift ---------- */
function driftFlags() {
  const flags = [];
  const check = (key, name, items, days) => {
    const last = lastDate(items);
    if (last === null) return;
    const d = daysAgo(last);
    if (d >= days) flags.push({ key, name, days: d, severity: d >= days * 2 ? 'risk' : 'warn' });
  };
  check('gym', 'Gym', state.gym.sessions, 5);
  check('bjj', 'BJJ', bjjSessionsAll(), 10);
  if (state.sales.active) check('sales', 'Sales', state.sales.closes, 21);
  state.injuries.filter(i => !i.resolved && daysAgo(i.started) >= 14).forEach(i => flags.push({ key: 'injury', name: i.name, days: daysAgo(i.started), severity: 'warn', injury: i }));
  return flags.sort((a, b) => b.days - a.days);
}

/* ---------- weekly score (0-100) ----------
   Behaviour you control in a week, against the targets you set. */
const SCORE_WEIGHTS = { gym: 30, bjj: 20, career: 20, sales: 15, review: 15 };
function weekScore(ws, throughDays = 7) {
  const we = localMidnight(ws, throughDays);
  const now = Date.now();
  const t = targetsFor(ws);
  const c = weekCounts(ws, Math.min(we, localMidnight(now, 1)));
  const parts = {};
  if (t.gym > 0) parts.gym = clamp01(c.gym / t.gym);
  if (t.bjj > 0) parts.bjj = clamp01(c.bjj / t.bjj);
  // Meeting records may be backfilled by month. Use the month containing
  // the end date, never compare its full total against a single week's quota.
  const asOf = Math.min(we - 1, now);
  const mk = monthKey(asOf);
  const frac = mk === monthKey(now) ? new Date(now).getDate() / daysInMonth(mk) : 1;
  const due = (state.career.target || 8) * frac;
  if (validMeetingMonth(mk)) parts.career = due ? clamp01(meetingsInMonth(mk) / due) : 1;
  if (state.sales.active && t.closes !== 0) parts.sales = clamp01(c.closes / (t.closes || 1));
  const rv = state.reviews[reviewKey(addWeeks(ws, -1))];
  parts.review = rv && rv.completedAt ? 1 : 0;
  let wSum = 0, total = 0;
  Object.entries(parts).forEach(([k, v]) => { wSum += SCORE_WEIGHTS[k]; total += v * SCORE_WEIGHTS[k]; });
  return { ws, score: Math.round(total / wSum * 100), parts, counts: c, targets: t };
}
function previousWeekScore(ws = weekStartTs()) {
  const days = ws === weekStartTs() ? new Date().getDay() || 7 : 7;
  return weekScore(addWeeks(ws, -1), days);
}
function weekScoreSeries(n = 12, anchor = weekStartTs()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(weekScore(addWeeks(weekStartTs(anchor), -i)));
  return out;
}

/* ---------- report cards (always live) ---------- */
function gradeFromRatio(r) { return r >= 1 ? 'A' : r >= 0.8 ? 'B' : r >= 0.6 ? 'C' : r >= 0.4 ? 'D' : 'F'; }
const GPA = { A: 4, B: 3, C: 2, D: 1, F: 0 };
// Pro-rate each week's reviewed targets by the calendar days inside the range.
function plannedSessions(start, end) {
  const planned = { gym: 0, bjj: 0 };
  for (let ws = weekStartTs(start); ws < end; ws = addWeeks(ws, 1)) {
    const t = targetsFor(ws), days = calendarIndex(Math.min(addWeeks(ws, 1), end)) - calendarIndex(Math.max(ws, start));
    planned.gym += t.gym * days;
    planned.bjj += t.bjj * days;
  }
  return { gym: planned.gym / 7, bjj: planned.bjj / 7 };
}
function monthReport(mk) {
  const b = monthBounds(mk);
  const isCurrent = mk === monthKey(Date.now());
  const elapsedDays = isCurrent ? new Date().getDate() : daysInMonth(mk);
  const weeks = elapsedDays / 7;
  const end = isCurrent ? localMidnight(Date.now(), 1) : b.end;
  const gymN = gymIn(b.start, end).length, bjjN = bjjIn(b.start, end).length;
  const meetN = meetingsInMonth(mk);
  const closes = closesIn(b.start, end), cash = sum(closes, c => c.cash);
  const meetDue = (state.career.target || 8) * (isCurrent ? new Date().getDate() / daysInMonth(mk) : 1);
  const planned = plannedSessions(b.start, end);
  const trainingGrade = (pillar, name, n) => {
    const target = planned[pillar];
    return { pillar, name, grade: target > 0 ? gradeFromRatio(n / target) : null, value: n,
      note: n + ' sessions' + (target ? ' vs ' + Number(target.toFixed(1)) + ' planned' : ' · paused') };
  };
  const grades = [
    trainingGrade('gym', 'Gym', gymN), trainingGrade('bjj', 'BJJ', bjjN),
    ...validMeetingMonth(mk) ? [{ pillar: 'career', name: 'Gartner', grade: gradeFromRatio(meetN / meetDue), value: meetN, note: meetN + ' meetings vs ' + state.career.target + '/mo' }] : [],
  ];
  if (state.sales.active) {
    const lane = state.money.lanes[state.sales.role];
    const deals = state.sales.role === 'setter' ? lane.perWeek * weeks : lane.perMonth * elapsedDays / daysInMonth(mk);
    const cashTarget = deals * lane.avgDeal;
    const grade = cashTarget > 0 ? gradeFromRatio(cash / cashTarget) : null;
    grades.push({ pillar: 'sales', name: 'Sales', grade, value: cash,
      note: '$' + Math.round(cash).toLocaleString() + ' collected' + (cashTarget > 0 ? ' vs $' + Math.round(cashTarget).toLocaleString() + ' at ' + state.sales.role + ' pace' : ' · no target') });
  }
  const inc = incomeFor(mk);
  if (inc) {
    const prev = incomesSorted().filter(i => mkIndex(i.monthKey) < mkIndex(mk)).slice(-3);
    const prevAvg = prev.length ? sum(prev, incomeTotal) / prev.length : null;
    const v = incomeTotal(inc);
    const ch = prevAvg ? (v - prevAvg) / prevAvg * 100 : null;
    const grade = ch == null ? null : ch >= 15 ? 'A' : ch >= 5 ? 'B' : ch >= -5 ? 'C' : ch >= -20 ? 'D' : 'F';
    grades.push({ pillar: 'money', name: 'Income', grade, value: v, note: '£' + Math.round(v).toLocaleString() + (ch != null ? ' · ' + (ch >= 0 ? '+' : '') + ch.toFixed(0) + '% vs prior ' + prev.length + ' logged' : ' · no baseline') });
  } else if (!isCurrent) {
    grades.push({ pillar: 'money', name: 'Income', grade: null, value: null, note: 'Not logged yet' });
  }
  const graded = grades.filter(g => g.grade);
  const avg = graded.length ? sum(graded, g => GPA[g.grade]) / graded.length : 0;
  const overall = avg >= 3.5 ? 'A' : avg >= 2.5 ? 'B' : avg >= 1.5 ? 'C' : avg >= 0.8 ? 'D' : 'F';
  return { mk, grades, overall, gpa: avg, isCurrent };
}
function firstDataMonth() {
  const dates = [...state.gym.sessions, ...bjjSessionsAll(), ...state.sales.active ? state.sales.closes : [], ...state.career.meetings].map(x => x.date);
  const mks = state.money.incomes.map(i => i.monthKey);
  const idx = [...dates.map(d => mkIndex(monthKey(d))), ...mks.map(mkIndex)];
  return idx.length ? indexToMk(Math.min(...idx)) : monthKey(Date.now());
}
function monthReports() {
  const out = [];
  const first = mkIndex(firstDataMonth());
  for (let i = mkIndex(monthKey(Date.now())); i >= first; i--) out.push(monthReport(indexToMk(i)));
  return out;
}

/* ---------- period summaries for the review ---------- */
function periodRange(kind, anchor) {
  if (kind === 'week') { const s = weekStartTs(anchor); return { start: s, end: addWeeks(s, 1), label: weekLabel(s) }; }
  if (kind === 'month') { const mk = monthKey(anchor); const b = monthBounds(mk); return Object.assign(b, { label: mkLabel(mk), mk }); }
  const q = quarterBounds(quarterOf(anchor).key); return Object.assign({}, q);
}
function shiftAnchor(kind, anchor, n) {
  if (kind === 'week') return addWeeks(anchor, n);
  const d = new Date(anchor); d.setDate(1); d.setMonth(d.getMonth() + (kind === 'month' ? n : 3 * n)); return d.getTime();
}
function weekLabel(ws) {
  const s = new Date(ws), e = new Date(addWeeks(ws, 1) - 1);
  return s.getDate() + ' ' + MONTHS[s.getMonth()] + ' – ' + e.getDate() + ' ' + MONTHS[e.getMonth()];
}
function periodStats(kind, anchor, throughDays = null) {
  const r = periodRange(kind, anchor);
  const end = Math.min(r.end, localMidnight(Date.now(), 1), throughDays === null ? r.end : localMidnight(r.start, throughDays));
  const weeks = Math.max(1, calendarIndex(end) - calendarIndex(r.start)) / 7;
  const closes = closesIn(r.start, end);
  const gymS = gymIn(r.start, end), bjjS = bjjIn(r.start, end);
  const months = kind === 'week' ? [] : kind === 'month' ? [r.mk] : r.months;
  const meetings = kind === 'week' ? null : sum(months.filter(m=>m<=monthKey(Date.now())), meetingsInMonth);
  const income = kind === 'week' ? null : sum(months.map(incomeFor).filter(Boolean), incomeTotal);
  const incomeMonths = months.filter(incomeFor).length;
  const injuries = state.injuries.filter(i => i.started < end && (!i.resolved || i.resolved >= r.start));
  return {
    kind, range: r, weeks,
    gym: gymS.length, gymQ: avgOf(gymS.map(s => s.quality)), bjj: bjjS.length, bjjHours: sum(bjjS, s => s.minutes) / 60,
    closes: closes.length, cash: sum(closes, c => c.cash), earned: sum(closes, c => c.earnings),
    meetings, income, incomeMonths,
    muscles: MUSCLES.map(m => ({ m, n: gymS.filter(s => s.muscles.includes(m)).length })),
    wins: allWins().filter(w => w.date >= r.start && w.date < end),
    injuries,
  };
}

function comparisonStats(kind, anchor) {
  const selected = periodRange(kind, anchor);
  const elapsed = calendarIndex(Date.now()) - calendarIndex(selected.start) + 1;
  const duration = calendarIndex(selected.end) - calendarIndex(selected.start);
  const aligned = elapsed > 0 && elapsed < duration;
  const prior = periodStats(kind, shiftAnchor(kind, anchor, -1), aligned ? elapsed : null);
  let note = 'Compared with ' + prior.range.label + '.';
  if (aligned) {
    const days = Math.round(prior.weeks * 7);
    note = 'Through day ' + days + ' of ' + prior.range.label + '.';
    if (days < elapsed) note += ' The previous period was shorter.';
    if (kind !== 'week') {
      prior.meetings = prior.income = null;
      prior.incomeMonths = 0;
      note += ' Monthly totals are compared at the end of the period.';
    }
  } else if (kind === 'quarter' && (prior.incomeMonths < 3 || !selected.months.every(incomeFor))) {
    prior.income = null;
    note += ' Income needs three logged months per quarter for comparison.';
  }
  return Object.assign(prior, { aligned, note });
}
function avgOf(list) { const v = list.filter(x => x); return v.length ? sum(v) / v.length : null; }

/* ---------- weekly review accountability ---------- */
function reviewFor(ws) { return state.reviews[reviewKey(ws)] || null; }
function lastWeekPlanCheck() {
  // Targets set in last week's review vs what happened this week (or the most recent completed week).
  const ws = weekStartTs();
  const plan = targetsFor(ws);
  const c = weekCounts(ws);
  const rows = [
    { key: 'gym', label: 'Gym sessions', target: plan.gym, actual: c.gym },
    { key: 'bjj', label: 'BJJ sessions', target: plan.bjj, actual: c.bjj },
  ];
  if (state.sales.active && plan.closes) rows.push({ key: 'closes', label: 'Closes', target: plan.closes, actual: c.closes });
  return { rows, focus: plan.focus, fromReview: plan.fromReview };
}
function planHitHistory(n = 8) {
  // For each past week whose targets came from a review: share of targets hit.
  const out = [];
  for (let i = n; i >= 1; i--) {
    const ws = addWeeks(weekStartTs(), -i);
    const t = targetsFor(ws);
    if (!t.fromReview) continue;
    const c = weekCounts(ws);
    const items = [[c.gym, t.gym], [c.bjj, t.bjj]].filter(([, target]) => target > 0);
    if (state.sales.active && t.closes) items.push([c.closes, t.closes]);
    if (!items.length) continue;
    const hit = items.filter(([a, b]) => a >= b).length;
    out.push({ ws, hit, total: items.length });
  }
  return out;
}
function reviewStreak() {
  let n = 0, ws = addWeeks(weekStartTs(), -1);
  if (reviewFor(weekStartTs()) && reviewFor(weekStartTs()).completedAt) n++;
  for (let i = 0; i < 260; i++) { const r = reviewFor(ws); if (r && r.completedAt) { n++; ws = addWeeks(ws, -1); } else break; }
  return n;
}
// The review is due from Friday; the previous week's is still open until done.
function reviewDue() {
  const now = new Date(), dow = now.getDay() || 7;
  const thisWeek = reviewFor(weekStartTs());
  if (dow >= 5 && !(thisWeek && thisWeek.completedAt)) return { ws: weekStartTs(), label: 'this week' };
  const lastWs = addWeeks(weekStartTs(), -1);
  const last = reviewFor(lastWs);
  if (dow <= 2 && !(last && last.completedAt)) return { ws: lastWs, label: 'last week' };
  return null;
}

/* ---------- insights ---------- */
// Aggregate within the day before matching check-ins. This keeps double
// sessions from counting twice. BJJ only uses explicit Zoh OS ratings,
// never auto-converts the three-point Mat Log scale into five points.
function ratingDays(pillar, end) {
  const start = localMidnight(end, -120);
  const sessions = inRange(state[pillar].sessions, start, end).filter(s => s.quality > 0);
  const days = new Map();
  for (const session of sessions) {
    const day = dayKey(session.date);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(session.quality);
  }
  return [...days].map(([day, values]) => ({
    day, rating: avgOf(values), checkin: state.checkins[day] || {},
  }));
}

function correlationInsights(pillar = 'gym', through = Date.now()) {
  const end = localMidnight(Math.min(through, Date.now()), 1);
  const days = ratingDays(pillar, end);
  const split = (key, threshold, labels) => {
    const values = [[], []];
    for (const d of days) {
      const logged = d.checkin[key];
      if (!Number.isFinite(logged)) continue;
      values[logged < threshold ? 0 : 1].push(d.rating);
    }
    const ready = values.every(v => v.length >= 4);
    const groups = values.map((v, i) => ({ label: labels[i], n: v.length, mean: ready ? avgOf(v) : null }));
    return { key, ready, groups };
  };
  const comparisons = [
    split('sleep', 7, ['Sleep under 7h', 'Sleep 7h+']),
    split('energy', 4, ['Energy 1–3', 'Energy 4–5']),
  ];
  // Only compare full weeks with at least one logged gym visit. Days with
  // no BJJ entry are counted as zero logged sessions, not zero training.
  const byGym = [[], []];
  for (let i = 12; i > 0; i--) {
    const ws = addWeeks(weekStartTs(end), -i);
    const target = targetsFor(ws).gym;
    const { gym, bjj } = weekCounts(ws);
    if (target > 0 && gym) byGym[gym >= target ? 1 : 0].push(bjj);
  }
  const linked = byGym.every(group => group.length >= 3) ?
    byGym.map(g => ({ n: g.length, mean: sum(g) / g.length })) : null;
  return { comparisons, linked, rated: days.length, end };
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

/* ---------- automatic wins ---------- */
function autoWins() {
  const w = [];
  const add = (date, title, pillar, key) => w.push({ id: 'auto_' + key, date, title, pillar, auto: true });
  // income milestones and record months
  const inc = incomesSorted();
  const monthEnd = mk => Math.min(monthBounds(mk).end - DAY / 2, Date.now());
  incomeMilestones().forEach(m => { if (m.hit) add(monthEnd(m.mk), 'First £' + m.amount.toLocaleString() + ' month (' + mkLabel(m.mk) + ')', 'money', 'inc' + m.amount); });
  let best = 0;
  inc.forEach((i, idx) => {
    const v = incomeTotal(i);
    if (idx >= 2 && v > best) add(monthEnd(i.monthKey), 'Record income month: £' + Math.round(v).toLocaleString(), 'money', 'rec' + i.monthKey);
    best = Math.max(best, v);
  });
  portfolioMilestones().forEach(m => { if (m.hit) add(m.date || Date.now(), 'Portfolio passed £' + m.amount.toLocaleString(), 'money', 'pf' + m.amount); });
  // Gartner quarters
  gartnerHistory().forEach(q => {
    if (q.att < 100) return;
    const bounds = quarterBounds(q.key);
    const meetings = inRange(creditedMeetings(), bounds.start, bounds.end).sort((a, b) => a.date - b.date);
    const hit = n => Math.min(meetings[n - 1].date, Date.now());
    if (q.att >= 170) add(hit(q.maxMeetings), q.label + ': maxed the bonus (' + Math.round(q.att) + '%)', 'career', 'q170' + q.key);
    else add(hit(q.qTarget), q.label + ': quarter target hit (' + q.count + '/' + q.qTarget + ')', 'career', 'q100' + q.key);
  });
  // session counts
  const gymSorted = state.gym.sessions.slice().sort((a, b) => a.date - b.date);
  [25, 50, 75, 100, 150, 200, 300].forEach(n => { if (gymSorted[n - 1]) add(gymSorted[n - 1].date, n + ' gym sessions logged', 'gym', 'g' + n); });
  // best gym month
  const byMonth = {};
  gymSorted.forEach(s => { const k = monthKey(s.date); byMonth[k] = (byMonth[k] || 0) + 1; });
  let bestM = 0;
  Object.keys(byMonth).sort((a, b) => mkIndex(a) - mkIndex(b)).forEach((k, idx) => {
    if (idx >= 2 && byMonth[k] > bestM && mkIndex(k) < mkIndex(monthKey(Date.now()))) add(monthEnd(k), 'Best gym month: ' + byMonth[k] + ' sessions (' + mkLabel(k) + ')', 'gym', 'gm' + k);
    bestM = Math.max(bestM, byMonth[k]);
  });
  // mat hours
  const be = beltEstimate();
  const bjjSorted = bjjSessionsAll().slice().reverse();
  let hrs = be.priorHours;
  const marks = [50, 100, 150, 200, 225];
  bjjSorted.forEach(s => {
    const before = hrs; hrs += s.minutes / 60;
    marks.forEach(m => { if (before < m && hrs >= m) add(s.date, m + ' mat hours', 'bjj', 'h' + m); });
  });
  state.bjj.instructionals.filter(i => i.done && i.completed).forEach(i => add(i.completed, 'Finished ' + i.name.split(' - ')[0], 'bjj', 'inst' + i.id));
  // sales: biggest deal
  let big = 0;
  if (state.sales.active) state.sales.closes.slice().sort((a, b) => a.date - b.date).forEach((c, idx) => {
    if (idx >= 2 && c.cash > big) add(c.date, 'Biggest deal yet: $' + c.cash.toLocaleString() + ' collected', 'sales', 'deal' + c.id);
    big = Math.max(big, c.cash);
  });
  state.injuries.filter(i => i.resolved).forEach(i => add(i.resolved, 'Back from injury: ' + i.name, 'gym', 'inj' + i.id));
  state.legacy.items.filter(l => l.done && l.hitDate).forEach(l => add(l.hitDate, 'Goal · ' + l.name, 'life', 'leg' + l.id));
  return w;
}
function allWins() {
  return memo('wins', () => [...state.wins, ...autoWins()].sort((a, b) => b.date - a.date));
}

/* ---------- XP: rewards hitting targets, not tapping ---------- */
const XP_RULES = {
  gymSession: 10, gymWeek: 40, bjjSession: 15, bjjWeek: 40,
  meeting: 8, meetingMonth: 80, quarter100: 150, quarter170: 250,
  close: 20, per500Cash: 5, incomeMilestone: 200, portfolioMilestone: 150, recordMonth: 75,
  review: 60, planTargetHit: 20, win: 10, legacy: 300, physique: 5, instructional: 20,
};
function xpBreakdown() {
  const R = XP_RULES, rows = [];
  const hitWeeks = (sessions, key) => {
    const counts = new Map(), end = localMidnight(Date.now(), 1);
    for (const s of sessions) {
      if (s.date >= end) continue;
      const ws = weekStartTs(s.date);
      counts.set(ws, (counts.get(ws) || 0) + 1);
    }
    return [...counts].filter(([ws, n]) => {
      const target = targetsFor(ws)[key];
      return target > 0 && n >= target;
    }).length;
  };
  const gymWeeks = hitWeeks(state.gym.sessions, 'gym');
  const bjjWeeks = hitWeeks(bjjSessionsAll(), 'bjj');
  rows.push({ pillar: 'gym', label: 'Gym', xp: state.gym.sessions.length * R.gymSession + gymWeeks * R.gymWeek, note: state.gym.sessions.length + ' sessions · ' + gymWeeks + ' target weeks' });
  rows.push({ pillar: 'bjj', label: 'BJJ', xp: bjjSessionsAll().length * R.bjjSession + bjjWeeks * R.bjjWeek + state.bjj.instructionals.filter(i => i.done).length * R.instructional, note: bjjSessionsAll().length + ' sessions · ' + bjjWeeks + ' target weeks' });
  const months = {};
  creditedMeetings().forEach(m => { const k = monthKey(m.date); months[k] = (months[k] || 0) + 1; });
  const tMonths = Object.values(months).filter(n => n >= (state.career.target || 8)).length;
  const hist = gartnerHistory();
  const q100 = hist.filter(q => q.att >= 100).length, q170 = hist.filter(q => q.att >= 170).length;
  rows.push({ pillar: 'career', label: 'Gartner', xp: creditedMeetings().length * R.meeting + tMonths * R.meetingMonth + q100 * R.quarter100 + q170 * R.quarter170, note: tMonths + ' target months · ' + q100 + ' target quarters' });
  if (state.sales.active && state.sales.closes.length) rows.push({ pillar: 'sales', label: 'Sales', xp: state.sales.closes.length * R.close + Math.floor(sum(state.sales.closes, c => c.cash) / 500) * R.per500Cash, note: state.sales.closes.length + ' closes' });
  const im = incomeMilestones().filter(m => m.hit).length, pm = portfolioMilestones().filter(m => m.hit).length;
  const records = allWins().filter(w => w.auto && w.id.startsWith('auto_rec')).length;
  rows.push({ pillar: 'money', label: 'Money', xp: im * R.incomeMilestone + pm * R.portfolioMilestone + records * R.recordMonth, note: im + ' income milestones · ' + records + ' record months' });
  const reviews = Object.values(state.reviews).filter(r => r.completedAt).length;
  const hits = sum(planHitHistory(260), h => h.hit);
  rows.push({ pillar: 'review', label: 'Reviews', xp: reviews * R.review + hits * R.planTargetHit, note: reviews + ' reviews · ' + hits + ' targets hit' });
  rows.push({ pillar: 'life', label: 'Wins & goals', xp: state.wins.length * R.win + state.legacy.items.filter(l => l.done).length * R.legacy + state.physique.ratings.length * R.physique, note: state.wins.length + ' wins banked' });
  return rows;
}
function totalXP() { return sum(xpBreakdown(), r => r.xp); }
function xpForLevel(level) { return Math.floor(100 * Math.pow(level, 1.35)); }
function levelFromXP(xp) {
  let lvl = 1, total = 0;
  for (;;) {
    const need = xpForLevel(lvl);
    if (total + need > xp || lvl >= 200) return { level: lvl, xpInLevel: xp - total, xpNeeded: need };
    total += need; lvl++;
  }
}
const RANKS = [
  { min: 1, name: 'Architect' }, { min: 6, name: 'Builder' }, { min: 12, name: 'Operator' },
  { min: 20, name: 'Craftsman' }, { min: 30, name: 'Closer' }, { min: 45, name: 'Authority' }, { min: 65, name: 'Sovereign' },
];
function rankFor(level) { return RANKS.filter(r => level >= r.min).pop(); }

/* ---------- the next action ---------- */
function trainingContext() {
  const checkin = state.checkins[dayKey(Date.now())];
  const low = checkin && (checkin.energy > 0 && checkin.energy <= 2 || checkin.sleep != null && checkin.sleep < 6);
  const injuries = state.injuries.filter(i => !i.resolved);
  const doneToday = [...state.gym.sessions, ...bjjSessionsAll()].some(s => sameDay(s.date, Date.now()));
  return { low: !!low, injuries, doneToday };
}

function nextActions() {
  const out = [];
  const now = new Date(), dow = now.getDay() || 7, daysLeft = 8 - dow;
  const ws = weekStartTs(), t = targetsFor(ws), c = weekCounts(ws);
  const due = reviewDue();
  const { low, injuries, doneToday } = trainingContext();
  const suggest = (act, button, pillar, title, why, urgency) =>
    out.push({ act, button, pillar, title, why, urgency });

  if (due) suggest('review', 'Review', 'review', 'Review ' + due.label,
    due.ws === ws ? 'Set next week’s targets while the week is fresh.' : 'Set this week’s targets and one focus.', dow === 5 ? 0.85 : 1.25);

  const g = gartnerNow(), mk = monthKey(Date.now());
  const weekdays = Array.from({ length: daysInMonth(mk) - now.getDate() + 1 },
    (_, i) => new Date(localMidnight(Date.now(), i)).getDay()).filter(d => d > 0 && d < 6).length;
  const gap = g.catchUp;
  const bookedToday = state.career.meetings.some(m => sameDay(m.date, Date.now()));
  if (gap > 0 && dow < 6 && !bookedToday) {
    const reason = weekdays + ' weekday' + (weekdays === 1 ? '' : 's') + ' left this month.';
    suggest('log:meeting', 'Log', 'career', gap + ' more meeting' + (gap === 1 ? '' : 's') + ' for quarter pace',
      reason, Math.min(1.15, gap / Math.max(1, weekdays)) + 0.15);
  }

  if (injuries.length) {
    suggest('goto:train:gym', 'Review', 'gym', 'Review active injuries',
      injuries.length + ' flagged. Adjust training plans before adding sessions.', 1.15);
  }
  if (!low && !injuries.length && !doneToday) {
    // Don't prompt for a second physical session or add pressure to make
    // up several missed sessions at once.
    const choices = ['gym', 'bjj'].filter(area => c[area] < t[area]).map(area => {
      const last = lastDate(area === 'gym' ? state.gym.sessions : bjjSessionsAll());
      const recent = last && calendarIndex(now) - calendarIndex(last) === 1;
      const urgency = (t[area] - c[area]) / daysLeft * (recent ? 0.5 : 1);
      return { area, urgency };
    }).sort((a, b) => b.urgency - a.urgency);
    if (choices.length) {
      const { area, urgency } = choices[0];
      const label = area === 'gym' ? 'gym' : 'BJJ';
      const why = c[area] + ' of ' + t[area] + ' this week · ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + ' left.';
      suggest('log:' + area, 'Log', area, 'Make time for a ' + label + ' session', why, Math.min(urgency, 1));
    }
  }
  if (now.getDate() === daysInMonth(mk) && !incomeFor(mk)) {
    suggest('log:income', 'Log', 'money', 'Close out ' + MONTHS[now.getMonth()],
      'Confirm monthly income against your payslip and commissions.', 1.1);
  }
  if (dow >= 5 && state.gym.sessions.length && !physiqueScore().ratedThisWeek) {
    suggest('physique', 'Rate', 'gym', 'Rate your physique', 'Add this week’s self-rating alongside your gym logs.', 0.2);
  }
  if (!state.checkins[dayKey(Date.now())]) {
    suggest('checkin', 'Check in', 'life', 'Check in for today', 'Connect sleep and energy with your training ratings.', 0.32);
  }
  if (!out.length) suggest('log:win', 'Log', 'life', 'Capture a win', 'Record one thing that worked today.', 0.1);
  return out.sort((a, b) => b.urgency - a.urgency).slice(0, 4);
}

/* ---------- recent activity (from the records themselves) ---------- */
function recentActivity(n = 8) {
  const items = [];
  state.gym.sessions.forEach(s => items.push({ date: s.date, pillar: 'gym', title: 'Gym', sub: s.muscles.map(cap).join(', ') || 'Session' }));
  bjjSessionsAll().forEach(s => items.push({ date: s.date, pillar: 'bjj', title: 'BJJ', sub: (s.notes || (Math.round(s.minutes) + ' min')).split('\n')[0] }));
  if (state.sales.active) state.sales.closes.forEach(c => items.push({ date: c.date, pillar: 'sales', title: 'Close', sub: '$' + c.cash.toLocaleString() + ' collected' }));
  const mDays = {};
  creditedMeetings().forEach(m => { const k = dayKey(m.date); mDays[k] = mDays[k] || { date: m.date, n: 0 }; mDays[k].n++; });
  Object.values(mDays).forEach(d => items.push({ date: d.date, pillar: 'career', title: 'Gartner', sub: d.n + ' meeting' + (d.n > 1 ? 's' : '') }));
  state.money.incomes.forEach(i => items.push({ date: i.updated, pillar: 'money', title: 'Income', sub: mkLabel(i.monthKey) + ' · £' + Math.round(incomeTotal(i)).toLocaleString() }));
  state.wins.forEach(w => items.push({ date: w.date, pillar: 'life', title: 'Win', sub: w.title }));
  return items.sort((a, b) => b.date - a.date).slice(0, n);
}

/* ---------- backups ---------- */
function backupStatus() {
  const last = state.settings.lastBackupAt;
  const every = state.settings.backupEveryDays || 7;
  const age = last ? daysAgo(last) : null;
  return { last, age, overdue: age == null || age >= every };
}
