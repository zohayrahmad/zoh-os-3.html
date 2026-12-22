/* Screens. Each one opens on its ribbon, then keeps to the few things you
   would act on. Longer histories open in place. */

const ui = { tab: 'today', train: 'gym', money: 'overview', goals: 'horizon', totals: 'year', reviewKind: 'week', pace: null, paceKey: 'gym', reviewAnchor: Date.now(), expand: {}, winFilter: 'all' };

function card(title, body, opts = {}) {
  const head = title != null ? `<div class="card-head"><h2 class="card-title">${title}</h2>${opts.right || ''}</div>` : '';
  return `<section class="card ${opts.cls || ''}"${opts.id ? ` id="${opts.id}"` : ''}${opts.room ? ` data-room="${opts.room}"` : ''}>${head}${body}</section>`;
}
function seg(name, current, options) {
  return `<div class="seg" role="group" aria-label="View">${options.map(([id, label]) =>
    `<button class="${id === current ? 'on' : ''}" aria-pressed="${id === current}" data-act="seg" data-seg="${name}" data-val="${id}">${esc(label)}</button>`).join('')}</div>`;
}
function moreList(key, items, n, renderItem) {
  const open = ui.expand[key];
  const shown = open ? items : items.slice(0, n);
  return shown.map(renderItem).join('') + (items.length > n ? `<button class="more-btn" data-act="expand" data-key="${key}">${open ? 'Show fewer' : 'Show all ' + items.length}</button>` : '');
}
function lineItem(attrs, title, sub, side = '', note = '') {
  return `<button class="line" ${attrs}><span class="line-main"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="line-side">${side}${note ? `<small>${note}</small>` : ''}</span></button>`;
}
const calendarTool = () => `<button class="pivot-tool" data-act="calendar" aria-label="Training calendar">${icon('calendar-days')}</button>`;

/* ======================= TRAIN ======================= */
function renderTrain() {
  setRoom(ui.train);
  document.getElementById('screen-train').innerHTML = ui.train === 'gym' ? gymView() : bjjView();
}
const trendNote = () => '<p class="field-note">The ribbon is your four-week average. A lit dot is a week on target.</p>';
const TRAIN_TABS = [['gym', 'Gym'], ['bjj', 'Jiu-jitsu']];
function weekLine(n, target, word) {
  if (!target) return 'Target paused this week.';
  const left = target - n, days = 8 - (new Date().getDay() || 7);
  return left <= 0 ? `Target of ${target} hit. Anything more is extra.` : `${left} more ${left === 1 ? word : word + 's'} by Sunday to hit ${target}. ${plural(days, 'day')} left.`;
}
function gymView() {
  const G = state.gym, ws = weekStartTs(), t = targetsFor(ws), n = gymIn(ws, addWeeks(ws, 1)).length;
  const str = gymStreak(), year = yearNow(), total = gymIn(yearBounds(year).start, yearBounds(year).end).length;
  const sky = sessionSky('gym');
  let h = roomField({
    top: pivot('train', 'gym', TRAIN_TABS, calendarTool()),
    read: { label: 'This week', value: n, unit: 'of ' + (t.gym || '0') + ' sessions', line: weekLine(n, t.gym, 'session') },
    picture: skyline('gym', sky, { label: 'Gym sessions by week', trend: sessionTrend('gym') }), axis: skyAxis(sky) + trendNote(),
  });
  h += '<div class="content">' + facts([['Four-week rate', trailingRate(G.sessions).toFixed(1), '/wk'], ['Target streak', str.current, 'wk', str.best > str.current ? 'best ' + str.best : ''], ['In ' + year, total, '']]);
  h += trainingLab('gym');

  const ps = physiqueScore(), cur = latestPhysiqueRating();
  const curVal = cur && cur.week === weekKey() ? cur.value : null;
  const ratings = state.physique.ratings.slice().sort((a, b) => a.date - b.date).slice(-12);
  const scale = Array.from({ length: 10 }, (_, i) => `<button class="${curVal != null && i < curVal ? 'fill' : ''}" data-act="rate-physique" aria-pressed="${curVal === i + 1}" data-v="${i + 1}" aria-label="${i + 1} of 10">${i + 1}</button>`).join('');
  h += card('Physique', `<p class="note">${curVal ? `You gave this week ${curVal}.` : 'How do you look and feel this week?'} ${ps.score} / 100 with consistency and coverage counted in.</p>
    <div class="tens">${scale}</div>
    ${ratings.length > 2 ? `<div class="spark" role="img" aria-label="Ratings: ${ratings.map(r => r.value).join(', ')}">${ratings.map((r, i) => `<i class="${i === ratings.length - 1 ? 'on' : ''}" style="--h:${r.value * 10}%"><b>${i === 0 || i === ratings.length - 1 ? r.value : ''}</b></i>`).join('')}</div>` : ''}`);

  const pbs = G.pbs.slice().sort((a, b) => b.date - a.date);
  h += card('Personal bests', pbs.length ? moreList('pbs', pbs, 3, p => lineItem(`data-act="edit" data-kind="pb" data-id="${esc(p.id)}"`, esc(p.name), '', fmtDay(p.date))) : '<p class="note">Log one when it happens. It goes in your win vault too.</p>',
    { right: sectionLink('log:pb', 'Add') });

  const active = state.injuries.filter(i => !i.resolved);
  h += card('Injuries', active.length ? active.map(i => `<div class="line"><button class="line-main" data-act="edit" data-kind="injury" data-id="${esc(i.id)}"><b>${esc(i.name)}</b><small>Flagged ${fmtDay(i.started)}, ${plural(Math.max(0, daysAgo(i.started)), 'day')}</small></button>
    <button class="btn sm ghost" data-act="resolve-injury" data-id="${esc(i.id)}">Cleared</button></div>`).join('') : '<p class="note">Nothing active.</p>', { right: sectionLink('log:injury', 'Flag one') });

  const sess = G.sessions.slice().sort((a, b) => b.date - a.date);
  h += card('Session log', sess.length ? moreList('gymlog', sess, 5, s => lineItem(`data-act="edit" data-kind="gym" data-id="${esc(s.id)}"`, s.muscles.length ? s.muscles.map(cap).join(', ') : 'Session', esc(s.notes), fmtDay(s.date), s.quality ? s.quality + '/5' : 'Rate'))
    : '<p class="note">Your sessions will appear here.</p>', { right: sectionLink('calendar', 'Calendar') });
  return h + '</div>';
}

/* The belt takes on blue as the estimate rises. Stripes follow the model. */
function beltBar(be, id = 'belt') {
  const stripes = [0, 1, 2, 3].map(i => `<i class="${i < be.predictedStripes ? 'on' : ''}"></i>`).join('');
  // White satin that has taken on blue as far as the estimate, then the black bar.
  const tint = (x, w) => {
    const dyed = w * .97 * be.pct / 100, tip = w - 104;
    if (x > tip && x < tip + 78) return ['onyx'];
    return ['pearl', 'ice', Math.max(0, Math.min(1, (dyed - x) / 34 + .5))];
  };
  return ribbonBox(id, { cls: 'belt', values: [.62, .3, .66, .34, .6, .42], max: 1, min: 0, top: 34, bottom: 34, thick: 62, floor: .9, gain: .7, soft: 1.4, cloth: true, tint },
    `<span class="belt-tip" aria-hidden="true">${stripes}</span>`, `role="img" aria-label="White belt, ${be.pct}% of the way to blue, ${plural(be.predictedStripes, 'stripe')} predicted"`);
}
function beltDate(perWeek) {
  const { projection: p } = beltEstimate();
  if (!p.hoursLeft) return null;
  return perWeek > 0 ? localMidnight(Date.now(), Math.ceil(p.hoursLeft / (perWeek * p.avgSessionHours) * 7)) : null;
}
function beltPace(perWeek) {
  const be = beltEstimate(), ts = beltDate(perWeek);
  if (!be.projection.hoursLeft) return `<b>Mat hours done</b><span>The rest is your coach’s call.</span>`;
  const years = ts ? (ts - Date.now()) / (365.25 * DAY) : 0;
  return ts ? `<b>${new Date(ts).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><span>${years < 1 ? plural(Math.max(1, Math.round(years * 12)), 'month') : years.toFixed(1).replace('.0', '') + ' years'} at ${perWeek} a week</span>` : '<b>No date yet</b><span>Move the slider</span>';
}
function bjjView() {
  const B = state.bjj, be = beltEstimate(), ws = weekStartTs(), t = targetsFor(ws), p = be.projection;
  const n = bjjIn(ws, addWeeks(ws, 1)).length, sky = sessionSky('bjj');
  const sess = B.sessions.slice().sort((a, b) => b.date - a.date);
  let h = roomField({
    top: pivot('train', 'bjj', TRAIN_TABS, calendarTool()),
    read: { label: 'Ready for blue', value: be.pct, unit: '%', line: `${be.stage.label}. ${Math.round(be.hours)} of ${be.hoursTarget} mat hours.` },
    picture: beltBar(be),
  });
  h += '<div class="content">';
  h += card('Your blue belt date', `<div class="belt-pace" data-belt aria-live="polite">${beltPace(Math.max(1, p.perWeekGoal))}</div>
    <label class="slide"><span class="sr-only">Sessions a week</span><input type="range" min="1" max="6" step="1" value="${Math.max(1, Math.min(6, p.perWeekGoal))}" style="--fill:${(Math.max(1, Math.min(6, p.perWeekGoal)) - 1) * 20}%" data-belt-pace><span class="slide-ticks" aria-hidden="true">${[1, 2, 3, 4, 5, 6].map(i => `<i>${i}</i>`).join('')}</span></label>
    <p class="note">${p.atRecent ? `You have averaged ${(p.recentHoursPerWeek / p.avgSessionHours).toFixed(1)} a week lately, which lands in ${new Date(p.atRecent).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}.` : 'No sessions in the last eight weeks.'} Dates use mat hours only. Your coach decides promotion.</p>`);

  h += card('Week by week', `<div class="body-sky" data-reads><div class="read" data-read aria-live="polite">${reading({ label: 'This week', value: n, unit: 'of ' + (t.bjj || 0), line: weekLine(n, t.bjj, 'session') })}</div>${skyline('bjj', sky, { label: 'BJJ sessions by week', trend: sessionTrend('bjj'), thick: 34, top: 20 })}${skyAxis(sky)}</div>${trendNote()}`,
    { right: sectionLink('lab-log-bjj', 'Log') });

  h += card('What the estimate counts', be.pillars.map(pl => `<div class="part"><div class="row between"><b>${pl.label}</b><span>${pl.score == null ? (pl.id === 'skill' ? 'Needs Mat Log' : 'Needs ratings') : Math.round(pl.score * 100) + '%'}</span></div><div class="part-bar"><i style="width:${(pl.score || 0) * 100}%"></i></div></div>`).join('') +
    `<details class="more"><summary>Checklist, ${be.checklist.filter(c => c.status === 2).length} of ${be.checklist.length} done</summary>${be.checklist.map(c => `<div class="check"><span class="ci s${c.status}">${c.status ? icon('check') : ''}</span><span>${esc(c.label)}<small>${esc(c.group)}</small></span></div>`).join('')}</details>
    <p class="note">${be.linked ? 'Skill and roll results come from Mat Log, updated ' + fmtDay(B.matlog.importedAt) + '.' : 'Uses the same model as Mat Log. Link it to count technique and rolls.'}${be.prior ? ` Includes ${be.prior} sessions from before tracking.` : ''}${be.estimatedMinutes ? ` ${plural(be.estimatedMinutes, 'session')} without a length count as ${B.sessionMinutes} minutes.` : ''}</p>
    <button class="btn line block mt12" data-act="link-matlog">${icon('link')}${be.linked ? 'Update from Mat Log' : 'Link Mat Log'}</button>`);
  h += trainingLab('bjj');

  if (B.compDate && B.compDate >= todayIso()) {
    h += card('Competition', `<div class="big-num">${calendarIndex(dateInputToTs(B.compDate)) - calendarIndex(Date.now())}<small>days to go</small></div><p class="note">${fmtDate(dateInputToTs(B.compDate))}</p>`);
  }
  const insts = B.instructionals.slice().sort((a, b) => Number(a.done) - Number(b.done));
  h += card('Study queue', insts.length ? moreList('insts', insts, 4, i => `<div class="line"><button class="tick ${i.done ? 'on' : ''}" aria-label="${i.done ? 'Reopen' : 'Finish'} ${esc(i.name)}" aria-pressed="${!!i.done}" data-act="toggle-inst" data-id="${esc(i.id)}">${i.done ? icon('check') : ''}</button>
    <button class="line-main" data-act="edit" data-kind="inst" data-id="${esc(i.id)}"><b class="${i.done ? 'struck' : ''}">${esc(i.name.split(' - ')[0])}</b><small>${esc(i.name.split(' - ').slice(1).join(' - '))}</small></button></div>`) : '<p class="note">Add an instructional to work through.</p>', { right: sectionLink('add-inst', 'Add') });
  h += card('Session log', sess.length ? moreList('bjjlog', sess, 5, s => lineItem(`data-act="edit" data-kind="bjj" data-id="${esc(s.id)}"`, `${s.minutes || B.sessionMinutes} min${s.rounds ? ', ' + plural(s.rounds, 'round') : ''}`, esc(s.notes), fmtDay(s.date), s.quality ? s.quality + '/5' : 'Rate'))
    : '<p class="note">Sessions you log here will show up.</p>', { right: sectionLink('calendar', 'Calendar') });
  return h + '</div>';
}

/* ======================= MONEY ======================= */
function renderMoney() {
  if (ui.money === 'sales' && !state.sales.active) ui.money = 'overview';
  setRoom(ui.money === 'gartner' ? 'career' : 'money');
  document.getElementById('screen-money').innerHTML = { overview: moneyOverview, income: incomeView, gartner: gartnerView, sales: salesView }[ui.money]();
}
function moneyPivot() {
  return pivot('money', ui.money, [['overview', 'Path'], ['income', 'Income'], ['gartner', 'Gartner'], ...(state.sales.active ? [['sales', 'Sales']] : [])]);
}
function incomeSky(ahead = 3) {
  const now = monthKey(Date.now()), first = incomesSorted()[0]?.monthKey || now, proj = monthProjection();
  const months = monthSpan(first, ahead);
  const items = months.map(mk => {
    const e = incomeFor(mk), bonus = bonusInPayMonth(mk)?.takeHome || 0;
    const edit = `<button class="read-act" data-act="capital-month" data-month="${mk}">${e ? 'Edit' : 'Log it'}</button>`;
    const tick = MONTHS[Number(mk.slice(5)) - 1];
    if (e) {
      const parts = e.sources ? INCOME_SOURCES.filter(s => e.sources[s.id]).map(s => `${s.label} ${gbp(e.sources[s.id], true)}`).join(', ') : 'Logged as one total.';
      return { mk, tick, value: incomeTotal(e), hit: incomeTotal(e) >= state.money.target, name: mkLong(mk), text: gbp(incomeTotal(e), true), read: { label: mkLong(mk), value: gbp(incomeTotal(e), true), line: parts, act: edit } };
    }
    if (mk < now) return { mk, tick, value: 0, name: mkLong(mk), text: 'not logged', read: { label: mkLong(mk), value: '–', line: 'Nothing logged. Check your statement.', act: edit } };
    const value = mk === now ? proj.projected : state.money.baseMonthly + bonus;
    const line = [`${gbp(state.money.baseMonthly, true)} base`, bonus && `${gbp(bonus, true)} bonus`, mk === now && proj.projComm > 0 && `${gbp(proj.projComm, true)} commission`].filter(Boolean).join(' + ') + '.';
    return { mk, tick, value, ghost: true, name: mkLong(mk) + ', expected', text: gbp(value, true), read: { label: mkLong(mk) + ', expected', value: gbp(value, true), line, act: mk === now ? edit : '' } };
  });
  return { items, now: months.indexOf(now) };
}
function monthAxis(items) {
  const n = items.length;
  return `<div class="sky-axis" aria-hidden="true">${items.map((x, i) => `<span class="mid" style="left:${spot(i, n)}">${n > 9 ? x.tick[0] : x.tick}</span>`).join('')}</div>`;
}
function shortGbp(n) { return n >= 1000 ? '£' + +(n / 1000).toFixed(1) + 'k' : gbp(n, true); }
function moneyOverview() {
  const M = state.money, mp = moneyPath(), tr = mp.trend, { items, now } = incomeSky();
  const gap = mp.gap ? `${gbp(mp.gap, true)} short of ${gbp(mp.target, true)}.` : `At or above your ${gbp(mp.target, true)} target.`;
  let h = roomField({
    top: moneyPivot(),
    read: { label: tr.months ? `Average month, last ${Math.min(3, tr.months)} logged` : 'Monthly base', value: gbp(mp.ref, true), line: `${gap}${tr.best ? ` Best was ${gbp(tr.best, true)} in ${mkLong(tr.bestMk).split(' ')[0]}.` : ''}` },
    picture: skyline('income', items, { now, quiet: true, label: 'Take-home by month' }), axis: monthAxis(items),
  });
  h += '<div class="content">';
  h += card('Pay ahead', payAhead(), { right: sectionLink('log:income', incomeFor(monthKey(Date.now())) ? 'Edit month' : 'Log month') });
  h += card('Received', yearReceipt() + `<p class="note">${incomePathSummary()}</p>`);

  const ms = incomeMilestones(), nextIdx = ms.findIndex(m => !m.hit);
  h += card('Income steps', `<ol class="steps-up">${ms.map((m, i) => `<li class="${m.hit ? 'hit' : i === nextIdx ? 'next' : ''}" style="--i:${i};--n:${ms.length}"><b>${shortGbp(m.amount)}</b><small>${m.hit ? m.mk.startsWith(yearNow() + '-') ? mkLabel(m.mk).slice(0, 3) : mkLabel(m.mk).replace(' 20', ' ’') : i === nextIdx ? 'Next' : ''}</small></li>`).join('')}</ol>
    ${nextIdx >= 0 ? `<p class="note">Your best month is ${gbp(Math.max(0, ms[nextIdx].amount - tr.best), true)} away from a ${gbp(ms[nextIdx].amount, true)} month.</p>` : ''}`);
  h += portfolioPanel();
  if (!state.sales.active) h += salesPreference();
  return h + '</div>';
}

/* Pay already expected: base every month, the Gartner award in its pay month. */
function payAhead(n = 4) {
  const now = monthKey(Date.now()), proj = monthProjection();
  const rows = Array.from({ length: n }, (_, i) => {
    const mk = addMonthsMk(now, i), e = incomeFor(mk), bonus = bonusInPayMonth(mk);
    const value = e ? incomeTotal(e) : i === 0 ? proj.projected : state.money.baseMonthly + (bonus?.takeHome || 0);
    const why = e ? 'Received' : [bonus?.takeHome ? `${bonus.label} bonus ${gbp(bonus.takeHome, true)}` : 'Base', i === 0 && proj.projComm > 0 && `commission ${gbp(proj.projComm, true)}`].filter(Boolean).join(', ');
    return { mk, value, why, bonus: !!bonus?.takeHome && !e };
  });
  const top = Math.max(...rows.map(r => r.value), 1);
  return `<div class="ahead">${rows.map(r => `<div class="ahead-row ${r.bonus ? 'lift' : ''}"><span>${MONTHS[Number(r.mk.slice(5)) - 1]}</span><div class="ahead-bar"><i style="width:${Math.max(4, 100 * r.value / top)}%"></i><small>${r.why}</small></div><b>${gbp(r.value, true)}</b></div>`).join('')}</div>
    <p class="note">Before you log it, pay is an estimate from your base and meetings so far.</p>`;
}

/* What putting money aside does to the next milestones. No growth is assumed. */
function portfolioPath(monthly, value = state.money.portfolio || 0) {
  const marks = state.money.milestonesPortfolio.map(m => m.amount).filter(a => a > value).sort((a, b) => a - b).slice(0, 3);
  return marks.map(amount => ({ amount, months: monthly > 0 ? Math.ceil((amount - value) / monthly) : null }));
}
function portfolioDates(monthly) {
  const marks = portfolioPath(monthly);
  if (!marks.length) return '<p class="note">Every portfolio milestone is behind you. Add a bigger one in Settings.</p>';
  return `<dl class="reach">${marks.map(m => `<div><dt>${gbp(m.amount, true)}</dt><dd>${m.months == null ? 'Set an amount' : m.months > 600 ? '50+ years' : mkLong(addMonthsMk(monthKey(Date.now()), m.months))}</dd></div>`).join('')}</dl>`;
}
function portfolioPanel() {
  const M = state.money, monthly = M.monthlySave || 0;
  return card('Portfolio', `<div class="row between"><div class="big-num">${gbp(M.portfolio || 0, true)}</div><button class="btn sm ghost" data-act="portfolio">Update</button></div>
    <div class="slide-head"><span>If you put away</span><b data-save-amount>${gbp(monthly, true)}<small> a month</small></b></div>
    <label class="slide"><span class="sr-only">Monthly amount</span><input type="range" min="0" max="${Math.max(1500, Math.ceil(monthly / 500) * 500)}" step="25" value="${monthly}" style="--fill:${100 * monthly / Math.max(1500, Math.ceil(monthly / 500) * 500)}%" data-save></label>
    <div data-save-dates aria-live="polite">${portfolioDates(monthly)}</div><p class="note">Contributions only, with no growth assumed. Vector remembers the amount.</p>`);
}

const SOURCE_COLORS = { base: 'var(--career)', commission: 'var(--gym)', bonus: 'var(--bjj)', other: 'var(--money)', unsplit: 'var(--text-3)' };
function incomeSeries() { return [...INCOME_SOURCES.map(s => ({ key: s.id, label: s.label, color: SOURCE_COLORS[s.id] })), { key: 'unsplit', label: 'Not split', color: SOURCE_COLORS.unsplit }]; }
function incomeView() {
  const inc = incomesSorted(), { items, now } = incomeSky(0), last = inc.at(-1), year = yearNow(), total = receivedInYear(year);
  let h = roomField({
    top: moneyPivot(),
    read: { label: `Received in ${year}`, value: total.months ? gbp(total.total, true) : 'Nothing yet', line: total.months ? `${total.months} of 12 months logged. ${last ? `Latest is ${mkLong(last.monthKey).split(' ')[0]}.` : ''}` : 'Log what reached your bank each month.' },
    picture: skyline('income', items, { now, quiet: true, label: 'Take-home by month' }), axis: monthAxis(items),
  });
  h += '<div class="content">' + capitalPanel('overview');
  const withSplit = inc.filter(i => i.sources);
  if (withSplit.length) {
    const totals = INCOME_SOURCES.map(s => ({ s, v: sum(withSplit, i => i.sources[s.id] || 0) })).filter(x => x.v), all = sum(totals, x => x.v) || 1;
    h += card('Where it comes from', `<div class="mix" aria-hidden="true">${totals.map(x => `<i style="--c:${SOURCE_COLORS[x.s.id]};flex:${x.v}"></i>`).join('')}</div>${totals.map(x => `<div class="mix-row"><i style="--c:${SOURCE_COLORS[x.s.id]}"></i><span>${x.s.label}</span><b>${Math.round(x.v / all * 100)}%</b><span>${gbp(x.v, true)}</span></div>`).join('')}
      <p class="note">Across ${plural(withSplit.length, 'month')} logged with a split.</p>`);
  }
  h += card('Months', inc.slice().reverse().map(i => lineItem(`data-act="edit" data-kind="income" data-id="${esc(i.id)}"`, mkLong(i.monthKey), i.sources ? INCOME_SOURCES.filter(s => i.sources[s.id]).map(s => s.label.replace('Gartner ', '') + ' ' + gbp(i.sources[s.id], true)).join(', ') : 'Add a split', gbp(incomeTotal(i), true))).join('') || '<p class="note">Months you log will appear here.</p>',
    { right: sectionLink('log:income', 'Log month') });
  if (withSplit.length) h += capitalPanel('income');
  return h + '</div>';
}
function salesView() {
  const S = state.sales, closes = S.closes.slice().sort((a, b) => b.date - a.date), now = monthKey(Date.now());
  const months = monthSpan(closes.length ? monthKey(closes.at(-1).date) : now);
  const items = months.map(mk => {
    const list = closesInMonth(mk), cash = cashInMonth(mk);
    const line = list.length ? `${plural(list.length, 'close')}, ${usd(sum(list, c => c.earnings), true)} commission.` : 'No closes.';
    return { mk, home: mk === now, tick: MONTHS[Number(mk.slice(5)) - 1], value: cash, name: mkLong(mk), text: usd(cash, true) + '. ' + line, read: { label: mkLong(mk), value: usd(cash, true), unit: 'collected', line } };
  });
  const here = closesInMonth(now), last = closes[0];
  let h = roomField({
    top: moneyPivot(),
    read: { label: mkLong(now), value: usd(cashInMonth(now), true), unit: 'collected', line: here.length ? `${plural(here.length, 'close')}, ${usd(sum(here, c => c.earnings), true)} commission.` : last ? `No closes yet. The last was ${plural(daysAgo(last.date), 'day')} ago.` : 'Log your first close.' },
    picture: skyline('sales', items, { label: 'Cash collected by month' }), axis: monthAxis(items),
  });
  h += '<div class="content">' + facts([['All time', usd(sum(S.closes, c => c.cash)), ''], ['Commission', gbp(usdToGbp(sum(S.closes, c => c.earnings))), ''], ['Typical deal', closes.length ? usd(capitalMedian(closes.map(c => c.cash))) : '–', '']]);
  h += capitalPanel('sales') + insightPanel('overview');
  h += card('Closes', closes.length ? moreList('closes', closes, 6, c => lineItem(`data-act="edit" data-kind="close" data-id="${esc(c.id)}"`, usd(c.cash, true), `${cap(c.role)}, ${c.rate}%`, '+' + usd(c.earnings, true), fmtDay(c.date))) : '<p class="note">Closes you log will appear here.</p>', { right: sectionLink('log:close', 'Log close') });
  h += salesPreference();
  return h + '</div>';
}

/* ======================= REVIEW ======================= */
const REVIEW_TABS = [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
function periodStep(isNow) {
  return `<span class="read-step"><button data-act="period" data-dir="-1" aria-label="Previous">${icon('left')}</button><button data-act="period" data-dir="1" aria-label="Next" ${isNow ? 'disabled' : ''}>${icon('right')}</button></span>`;
}
function renderReview() {
  setRoom('review');
  const el = document.getElementById('screen-review'), kind = ui.reviewKind;
  if (kind === 'year') { el.innerHTML = yearView(); return; }
  const anchor = ui.reviewAnchor, range = periodRange(kind, anchor), isNow = periodRange(kind, Date.now()).start === range.start;
  const view = { week: weekSky, month: gradeSky, quarter: quarterSky }[kind](range.start);
  const at = Math.max(0, view.items.findIndex(x => x.start === range.start));
  const goTo = item => { ui.reviewAnchor = Math.min(item.start + DAY, Date.now()); render(); };
  el.innerHTML = roomField({
    top: pivot('review', kind, REVIEW_TABS), read: { ...view.items[at].read, act: periodStep(isNow) },
    picture: skyline('review', view.items, { now: at, max: view.max, label: 'Choose a ' + kind, pick: goTo, thick: 40 }), axis: kind === 'week' ? skyAxis(view.items, view.items.at(-1).start === weekStartTs() ? 'Now' : '') : monthAxis(view.items),
  }) + '<div class="content">' + { week: weekReview, month: monthReview, quarter: quarterReview }[kind](range, isNow) + '</div>';
}
function weekSky(at) {
  return { max: 100, items: skyWeeks(at, 16).map(ws => {
    const w = weekScore(ws), c = w.counts;
    const line = [c.gym && c.gym + ' gym', c.bjj && c.bjj + ' BJJ', c.closes && plural(c.closes, 'close')].filter(Boolean).join(', ') || 'Nothing logged';
    return { start: ws, value: w.score, hit: w.score >= 80, tick: weekTick(ws), name: weekName(ws), text: w.score + ' of 100. ' + line, read: { label: weekName(ws), value: w.score, unit: '/ 100', line: line + (ws === weekStartTs() ? ' so far.' : '.') } };
  }) };
}
function gradeSky(at) {
  const back = mkIndex(monthKey(Date.now())) - mkIndex(monthKey(at)) + 1, first = monthKey(at) < firstDataMonth() ? monthKey(at) : firstDataMonth();
  return { max: 4, items: monthSpan(first, 0, 6, Math.max(12, back)).map(mk => {
    const r = monthReport(mk), line = r.grades.filter(g => g.grade).map(g => `${g.name} ${g.grade}`).join(', ');
    return { start: monthBounds(mk).start, tick: MONTHS[Number(mk.slice(5)) - 1], value: Math.max(.2, r.gpa), hit: r.gpa >= 2.5, name: mkLong(mk), text: 'Grade ' + r.overall, read: { label: mkLong(mk) + (r.isCurrent ? ' so far' : ''), value: r.overall, unit: 'overall', line: line + '.' } };
  }) };
}
function quarterSky(at) {
  const first = Math.min(quarterIndex(quarterOfMk(firstDataMonth())), quarterIndex(quarterOf(at).key)), now = quarterIndex(quarterOf().key), n = Math.max(4, now - first + 1);
  return { max: null, items: Array.from({ length: n }, (_, i) => {
    const key = addQuarters(quarterOf().key, i - n + 1), q = quarterBonus(key), b = quarterBounds(key), s = periodStats('quarter', b.start + DAY);
    return { start: b.start, tick: 'Q' + key.slice(-1), value: s.gym + s.bjj, name: b.label, text: plural(s.gym + s.bjj, 'session'), read: { label: b.label + (key === quarterOf().key ? ' so far' : ''), value: s.gym + s.bjj, unit: 'sessions', line: `${q.count} of ${q.qTarget} meetings. ${s.incomeMonths ? gbp(s.income, true) + ' received.' : 'No income logged.'}` } };
  }) };
}

/* One table: what happened, against the plan where there was one, and the
   change since last time. */
function compareTable(kind, anchor) {
  const cur = periodStats(kind, anchor), prev = comparisonStats(kind, anchor), t = kind === 'week' ? targetsFor(cur.range.start) : {}, ended = cur.range.end <= Date.now();
  const rows = [['gym', 'Gym', cur.gym, prev.gym, String, t.gym, cur.gymQ ? 'rated ' + cur.gymQ.toFixed(1) : ''], ['bjj', 'BJJ', cur.bjj, prev.bjj, String, t.bjj, cur.bjjHours ? cur.bjjHours.toFixed(1) + ' h' : '']];
  if (kind !== 'week') rows.push(['career', 'Meetings', cur.meetings, prev.meetings, String, state.career.target * (kind === 'quarter' ? 3 : 1), '']);
  if (state.sales.active) rows.push(['money', 'Closes', cur.closes, prev.closes, String, t.closes || 0, usd(cur.cash) + ' collected']);
  if (kind !== 'week') rows.push(['money', 'Income', cur.incomeMonths ? cur.income : null, prev.incomeMonths && (kind !== 'quarter' || prev.incomeMonths === 3 && cur.incomeMonths === 3) ? prev.income : null, v => gbp(v), 0, cur.incomeMonths ? plural(cur.incomeMonths, 'month') : 'not logged']);
  rows.push(['life', 'Wins', cur.wins.length, prev.wins.length, String, 0, '']);
  return `<div class="compare">${rows.map(([room, label, v, pv, f, target, sub]) => {
    const mark = target ? v >= target ? 'hit' : ended ? 'miss' : '' : '';
    return `<div class="compare-row" data-room="${room}"><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><strong>${v == null ? '–' : f(v)}${target ? `<small>/${target}</small>` : ''}</strong><em class="${mark}">${mark === 'hit' ? icon('check') + 'Hit' : mark === 'miss' ? 'Missed' : ''}</em>${deltaHtml(v, pv, f)}</div>`;
  }).join('')}</div><p class="note">${esc(prev.note)}</p>`;
}
function weekReview(range, isNow) {
  const rv = reviewFor(range.start), done = rv?.completedAt, due = reviewDue(), streak = reviewStreak();
  const ws = !done && isNow && due ? due.ws : range.start;
  let h = `<section class="card cta ${done ? 'done' : ''}"><div><h2>${done ? 'Reviewed ' + fmtDay(rv.completedAt).toLowerCase() : isNow && due && due.ws !== range.start ? 'Last week needs a review' : isNow ? 'Review this week' : weekName(range.start) === 'Last week' ? 'Review last week' : 'Review ' + weekLabel(range.start)}</h2>
    <p class="note">${done ? [rv.win && 'Win: ' + esc(rv.win), rv.lesson && 'Next time: ' + esc(rv.lesson)].filter(Boolean).join('<br>') || 'Targets are set.' : 'Three short steps: the numbers, what happened, next week’s targets.'}${streak > 1 ? ` ${streak} weeks in a row.` : ''}</p></div>
    <button class="btn ${done ? 'line' : ''}" data-act="review" data-ws="${ws}">${done ? 'Edit' : 'Start review'}</button></section>`;
  h += card('Against your plan', compareTable('week', ui.reviewAnchor) + (targetsFor(range.start).focus ? `<p class="board-focus mt12"><b>Focus was</b> ${esc(targetsFor(range.start).focus)}</p>` : ''), { right: sectionLink('share-week', 'Share', `data-ws="${range.start}"`) });
  h += bestWeeksPanel(range) + reflectionPanel(range) + reviewExecution(range) + insightPanel('review');
  const past = Object.entries(state.reviews).filter(([, r]) => r.completedAt).sort((a, b) => b[0].localeCompare(a[0])), hits = planHitHistory(8);
  if (past.length) h += card('Past reviews', (hits.length ? `<p class="note">You hit ${Math.round(sum(hits, x => x.hit) / sum(hits, x => x.total) * 100)}% of the targets you set over ${plural(hits.length, 'reviewed week')}.</p>` : '') +
    moreList('reviews', past, 3, ([k, r]) => `<button class="past" data-act="review" data-ws="${weekStartTs(isoToTs(k))}"><span class="row between"><b>${weekLabel(weekStartTs(isoToTs(k)))}</b><small>${weekScore(weekStartTs(isoToTs(k))).score} / 100</small></span>${r.win ? `<span>${esc(r.win)}</span>` : ''}${r.lesson ? `<small>${esc(r.lesson)}</small>` : ''}</button>`));
  return h;
}
function monthReview(range) {
  const rep = monthReport(range.mk);
  let h = card('Report card', `<div class="grades">${rep.grades.map(g => `<div data-room="${g.pillar === 'sales' ? 'money' : g.pillar}"><b class="g${g.grade || 'none'}">${g.grade || '–'}</b><span>${g.name}</span><small>${esc(g.note)}</small></div>`).join('')}</div>${rep.isCurrent ? '<p class="note">Graded on pace so far.</p>' : ''}`);
  h += card('Compared', compareTable('month', ui.reviewAnchor));
  const cur = periodStats('month', ui.reviewAnchor);
  if (cur.muscles.some(m => m.n)) h += card('Muscle groups', `<div class="tally">${cur.muscles.map(m => `<div class="${m.n ? '' : 'none'}"><b>${m.n}</b><span>${cap(m.m)}</span></div>`).join('')}</div>`, { room: 'gym' });
  if (cur.wins.length) h += card('Wins', cur.wins.slice(0, 6).map(winRow).join(''), { room: 'life' });
  h += reflectionPanel(range) + reviewExecution(range) + insightPanel('review');
  return h;
}
function quarterReview(range) {
  const q = quarterBonus(quarterOf(range.start).key), months = range.months.filter(m => mkIndex(m) <= mkIndex(monthKey(Date.now())));
  let h = card('Gartner', `<div class="row between"><div class="big-num">${Math.round(q.att)}<small>% of target</small></div><div class="line-side">${cashLabel(q.takeHome)}<small>est. in ${mkLabel(q.payMonth)}</small></div></div>`, { room: 'career' });
  h += card('Compared', compareTable('quarter', ui.reviewAnchor));
  h += card('Month by month', months.map(m => { const r = monthReport(m); return lineItem(`data-act="goto-month" data-mk="${m}"`, mkLong(m).split(' ')[0], r.grades.filter(g => g.grade).map(g => g.name + ' ' + g.grade).join(', '), gradeBadge(r.overall)); }).join(''));
  const cur = periodStats('quarter', ui.reviewAnchor);
  if (cur.wins.length) h += card('Wins', moreList('qwins', cur.wins, 5, winRow), { room: 'life' });
  return h;
}
function yearView() {
  const years = yearsLogged(), year = years.includes(ui.reviewYear) ? ui.reviewYear : recapSeason()?.year ?? years[0], s = yearStats(year), next = yearNow() + 1;
  const nav = `<span class="read-step"><button data-act="review-year" data-year="${year - 1}" aria-label="Previous year" ${years.includes(year - 1) ? '' : 'disabled'}>${icon('left')}</button><button data-act="review-year" data-year="${year + 1}" aria-label="Next year" ${years.includes(year + 1) ? '' : 'disabled'}>${icon('right')}</button></span>`;
  const all = yearWeekSky(year, (a, b) => [...gymIn(a, b), ...bjjIn(a, b)]), weeks = year === yearNow() ? all.slice(0, Math.max(6, Math.floor((weekStartTs() - weekStartTs(yearBounds(year).start)) / (7 * DAY) + 1.5))) : all;
  const start = weekStartTs(yearBounds(year).start);
  const items = weeks.map((v, i) => { const ws = addWeeks(start, i); return { start: ws, value: v, tick: weekTick(ws), name: weekLabel(ws), text: plural(v, 'session'), read: { label: weekLabel(ws), value: v, unit: v === 1 ? 'session' : 'sessions', line: ws > Date.now() ? 'Still to come.' : `Week score ${weekScore(ws).score}.` } }; });
  let h = roomField({ top: pivot('review', 'year', REVIEW_TABS), read: { label: year === yearNow() ? year + ' so far' : String(year), value: s.gym + s.bjj, unit: 'sessions', line: `Trained on ${s.days} days across ${plural(s.weeks, 'week')}.`, act: nav },
    picture: skyline('year', items, { quiet: true, label: 'Training by week', trend: rolling(weeks), beads: false, tint: acrossAreas, bottom: 26 }), axis: skyAxis(items, '') });
  h += `<div class="content"><button class="btn block play" data-act="story" data-year="${year}">${icon('play')}Play your ${year}</button>`;
  h += card(planFor(year) ? 'Against your targets' : 'Totals', yearTiles(year), { right: sectionLink('plan', planFor(year) ? 'Edit' : 'Set targets', `data-year="${year}"`) });
  h += yearMap(year);
  if (recapSeason() || planFor(next)) h += card(String(next), planFor(next) ? `<div class="plan-chips">${Object.entries(YEAR_KEYS).filter(([k]) => planFor(next)[k]).map(([k, m]) => `<div data-room="${m.room}"><b>${m.money ? gbp(planFor(next)[k]) : planFor(next)[k]}</b><span>${m.money ? 'Pay' : m.short}</span></div>`).join('')}</div>` : `<p class="note">Give next year four numbers now. Vector tracks the pace from 1 January.</p>`, { right: sectionLink('plan', planFor(next) ? 'Edit' : 'Set targets', `data-year="${next}"`) });
  const high = [s.best && ['Best week', weekLabel(s.best.ws), s.best.score + ' / 100', `data-act="review-week" data-ws="${s.best.ws}"`], s.gymMonth && ['Biggest gym month', mkLong(s.gymMonth[0]), plural(s.gymMonth[1], 'session'), `data-act="goto-month" data-mk="${s.gymMonth[0]}"`],
    s.bestMeetings?.n && ['Most meetings', mkLong(s.bestMeetings.mk), s.bestMeetings.n, `data-act="goto-month" data-mk="${s.bestMeetings.mk}"`], s.bestIncome && ['Best pay', mkLong(s.bestIncome.mk), gbp(s.bestIncome.amount, true), `data-act="goto-month" data-mk="${s.bestIncome.mk}"`],
    s.weekday && ['Usual training day', WEEKDAYS[s.weekday[0]], plural(s.weekday[1], 'session'), 'data-act="calendar"'], s.streak > 1 && ['Longest run', 'Weeks in a row with training', s.streak, 'data-act="calendar"']].filter(Boolean);
  if (high.length) h += card('High points', high.map(([a, b, c, attrs]) => lineItem(attrs, a, b, c)).join(''));
  h += card('Report cards', monthReports().filter(r => r.mk.startsWith(year + '-')).map(r => lineItem(`data-act="goto-month" data-mk="${r.mk}"`, mkLong(r.mk).split(' ')[0] + (r.isCurrent ? ' so far' : ''), r.grades.filter(g => g.grade).map(g => g.name + ' ' + g.grade).join(', '), gradeBadge(r.overall))).join(''));
  return h + '</div>';
}
function reviewExecution(range) {
  const start = tsToDateInput(range.start), end = tsToDateInput(Math.min(range.end - 1, Date.now()));
  const checks = Object.entries(state.checkins).filter(([d]) => d >= start && d <= end).sort((a, b) => b[0].localeCompare(a[0]));
  if (!checks.length) return '';
  const mean = k => { const xs = checks.map(([, c]) => c[k]).filter(x => x != null); return xs.length ? (sum(xs) / xs.length).toFixed(1) : '–'; };
  return card('Sleep and energy', facts([['Average sleep', mean('sleep'), 'h'], ['Average energy', mean('energy'), '/5'], ['Check-ins', checks.length, '']]) +
    `<details class="more"><summary>Every check-in</summary>${checks.map(([day, c]) => lineItem(`data-act="checkin" data-date="${day}"`, fmtDate(dateInputToTs(day)), esc(checkSummary(c)))).join('')}</details>`, { room: 'rest' });
}
