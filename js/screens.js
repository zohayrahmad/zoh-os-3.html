/* =========================================================
   Zoh OS: screens
   ========================================================= */

const ui = { tab: 'today', train: 'gym', money: 'overview', reviewKind: 'week', reviewAnchor: Date.now(), expand: {}, winFilter: 'all' };

function card(title, body, opts = {}) {
  const head = title != null ? '<div class="card-head"><div class="card-title">' + (opts.dot ? '<span class="pdot" style="--c:' + opts.dot + '"></span>' : '') + title + '</div>' + (opts.right || '') + '</div>' : '';
  return '<section class="card ' + (opts.cls || '') + '"' + (opts.id ? ' id="' + opts.id + '"' : '') + '>' + head + body + '</section>';
}
function pageHead(kicker,title) {
  const calendar = kicker==='Train'||kicker==='Review' ?
    `<button class="tc-jump" data-act="tc-jump" aria-label="Training calendar">${icon('calendar-days')}<span>Calendar</span></button>` : '';
  return `<div class="page-head"><h1 class="page-title">${title}</h1>${calendar}<button class="quick-add desktop" data-act="log-menu">${icon('plus')} Quick log</button></div>`;
}
function splitPanels(h) { return '<div class="panels"><div>'+h+'</div></div>'; }
const SIDE = '</div><div>';

function seg(name, current, options) {
  return '<div class="seg" role="group" aria-label="View">' + options.map(([id, label]) =>
    '<button class="' + (id === current ? 'on' : '') + '" aria-pressed="' + (id === current) + '" data-act="seg"  data-seg="' + name + '" data-val="' + id + '">' + esc(label) + '</button>').join('') + '</div>';
}
function stat(label, val, sub) { return '<div class="stat"><div class="label">' + label + '</div><div class="stat-val">' + val + '</div>' + (sub ? '<div class="stat-sub">' + sub + '</div>' : '') + '</div>'; }
function moreList(key, items, n, renderItem) {
  const open = ui.expand[key];
  const shown = open ? items : items.slice(0, n);
  return shown.map(renderItem).join('') + (items.length > n ? '<button class="more-btn" data-act="expand" data-key="' + key + '">' + (open ? 'Show less' : 'Show all ' + items.length) + '</button>' : '');
}
/* ======================= TRAIN ======================= */
function renderTrain() {
  const el = document.getElementById('screen-train');
  let h = pageHead('Train', ui.train === 'gym' ? 'Gym' : 'Jiu-jitsu') + seg('train', ui.train, [['gym', 'Gym'], ['bjj', 'BJJ']]);
  h += splitPanels(ui.train === 'gym' ? gymView() : bjjView());
  el.innerHTML = h;
}
function weeklyColumns(countFn, targetFn, color, n = 12) {
  const bars = [];
  for (let i = n - 1; i >= 0; i--) {
    const ws = addWeeks(weekStartTs(), -i), v = countFn(ws), t = targetFn(ws);
    const d = new Date(ws);
    bars.push({ label: i % 2 === 0 ? d.getDate() + '/' + (d.getMonth() + 1) : '', value: v, color, dim: i === 0, showValue: false,
      tip: tipRows('Week of ' + d.getDate() + ' ' + MONTHS[d.getMonth()], [{ label: 'Sessions', value: v + ' / ' + t }]) });
  }
  return bars;
}
function gymView() {
  const G = state.gym, ws = weekStartTs(), t = targetsFor(ws);
  const thisWeek = gymIn(ws, addWeeks(ws, 1)).length, str = gymStreak();
  let h = '<div class="stats">' + stat('This week', thisWeek + '<small>/' + t.gym + '</small>', t.fromReview ? 'your target' : 'default target') +
    stat('4-wk rate', trailingRate(G.sessions).toFixed(1) + '<small>/wk</small>', 'target ' + G.target) +
    stat('On-target', str.current + '<small>wk</small>', 'best ' + str.best + ' wk') + '</div>';
  h += trainingLab('gym');
  h += card('Sessions per week', columnChart(weeklyColumns(w => gymIn(w, addWeeks(w, 1)).length, w => targetsFor(w).gym, 'var(--gym)'),
    { target: G.target, targetLabel: 'target ' + G.target, aria: 'Gym sessions per week, last 12 weeks' }) + '<div class="note small faint">Last 12 weeks · current week faded</div>',
    { dot: 'var(--gym)', right: '<button class="btn sm ghost" data-act="log:gym">Log</button>' });

  h+=SIDE;
  const ps = physiqueScore(), cur = latestPhysiqueRating();
  const curVal = cur && cur.week === weekKey() ? cur.value : null;
  let chips = '';
  for (let i = 1; i <= 10; i++) chips += '<button class="chip' + (curVal === i ? ' on' : '') + '" style="--c:var(--gym);min-width:42px" data-act="rate-physique" aria-pressed="' + (curVal===i) + '" data-v="' + i + '">' + i + '</button>';
  const ratings = state.physique.ratings.slice().sort((a, b) => a.date - b.date).slice(-10);
  h += card('Physique', '<div class="row between"><div><div class="mid-num">' + ps.score + '<small>/ 100</small></div><div class="note">Consistency ' + Math.round(ps.consistency * 100) + '% · coverage ' + Math.round(ps.balance * 100) + '%' + (ps.rating != null ? ' · rating ' + Math.round(ps.rating * 10) + '/10' : '') + '</div></div>' +
    '<span class="pill ' + (ps.score >= 75 ? 'good' : ps.score >= 50 ? 'warn' : 'bad') + '">' + (ps.score >= 75 ? 'On track' : ps.score >= 50 ? 'Drifting' : 'Behind') + '</span></div>' +
    (ratings.length > 2 ? '<div class="mt12">' + columnChart(ratings.map((r, i) => ({ label: '', value: r.value, color: 'var(--gym)', dim: i < ratings.length - 1, tip: tipRows(fmtDate(r.date), [{ label: 'Rating', value: r.value + '/10' }]) })), { height: 70, aria: 'Recent physique ratings' }) + '</div>' : '') +
    '<div class="flabel mt12">Rate this week' + (curVal ? ' · rated ' + curVal : '') + '</div><div class="rating-scale">' + chips + '</div>');

  const active = state.injuries.filter(i => !i.resolved);
  h += card('Injuries', (active.length ? active.map(i => '<div class="list-item">' + liIcon('gym', 'injury') + '<button class="li-main" data-act="edit" data-kind="injury" data-id="'+esc(i.id)+'"><div class="li-title">' + esc(i.name) + '</div><div class="li-sub">Flagged ' + fmtDay(i.started) + ' · ' + Math.max(0,daysAgo(i.started)) + ' days</div></button><button class="btn sm ghost" data-act="resolve-injury" data-id="' + esc(i.id) + '">Cleared</button></div>').join('') : '<div class="empty">No active injuries</div>') +
    '<button class="more-btn" data-act="log:injury">+ Flag an injury</button>', { cls: 'flush' });

  const pbs = G.pbs.slice().sort((a, b) => b.date - a.date);
  h += card('Personal bests', (pbs.length ? moreList('pbs', pbs, 4, p => '<button class="list-item tap" style="width:100%;text-align:left" data-act="edit" data-kind="pb" data-id="' + esc(p.id) + '">' + liIcon('gym', 'pb') + '<div class="li-main"><div class="li-title">' + esc(p.name) + '</div></div><div class="li-side faint">' + fmtDay(p.date) + '</div></button>') : '<div class="empty">No PBs yet</div>') +
    '<button class="more-btn" data-act="log:pb">+ Add a PB</button>', { cls: 'flush' });

  h += trainingCalendar('train',Date.now());
  const sess = G.sessions.slice().sort((a, b) => b.date - a.date);
  h += card('Session log', sess.length ? moreList('gymlog', sess, 8, s => '<button class="list-item tap" style="width:100%;text-align:left" data-act="edit" data-kind="gym" data-id="' + esc(s.id) + '">' +
    '<div class="li-main"><div class="li-title">' + (s.muscles.length ? s.muscles.map(cap).join(' · ') : 'Session') + '</div>' + (s.notes ? '<div class="li-sub">' + esc(s.notes) + '</div>' : '') + '</div>' +
    '<div class="li-side">' + fmtDay(s.date) + (s.quality ? '<div class="faint small">' + s.quality + '/5</div>' : '') + '</div></button>') : '<div class="empty">No sessions yet</div>', { cls: 'flush' });
  return h;
}

function bjjView() {
  const B = state.bjj, be = beltEstimate(), ws = weekStartTs(), t = targetsFor(ws);
  const thisWeek = bjjIn(ws, addWeeks(ws, 1)).length;
  const p = be.projection;
  const proj = (label, ts, sub) => '<div class="row between" style="padding:8px 0;border-top:1px solid var(--line)"><div><div style="font-size:14px;font-weight:600">' + label + '</div><div class="faint small">' + sub + '</div></div><b>' + (ts ? fmtMonthYear(ts) : '—') + '</b></div>';
  const stripes = [0, 1, 2, 3].map(i => '<i class="' + (i < be.predictedStripes ? '' : 'off') + '"></i>').join('');
  let h = card('Blue belt estimate',
    '<div class="row between"><div><div class="big-num">' + be.pct + '<small>%</small></div><div class="note mt8"><b>' + be.stage.label + '</b> · predicts ' + plural(be.predictedStripes, 'stripe') + '</div></div>' +
    '<div class="belt-vis" role="img" aria-label="White belt, ' + be.predictedStripes + ' stripes"><div class="bar-black">' + stripes + '</div></div></div>' +
    '<div class="mt16">' + be.pillars.map(pl => '<div class="target-row"><div class="target-top"><span>' + pl.label + ' <span class="faint small">' + Math.round(pl.weight * 100) + '%</span></span><b>' + (pl.score == null ? '<span class="faint">' + (pl.id === 'skill' ? 'from Mat Log' : 'needs data') + '</span>' : Math.round(pl.score * 100) + '%') + '</b></div>' + bar(pl.score || 0, 'var(--bjj)', 'thin') + '</div>').join('') + '</div>' +
    '<div class="mt16"><div class="row between"><span class="label">Mat time</span><span class="small muted">' + Math.round(be.hours) + ' / ' + be.hoursTarget + ' h</span></div><div class="mt8">' + bar(be.hours / be.hoursTarget, 'var(--bjj)') + '</div></div>' +
    '<div class="mt12">' + proj('At your recent pace', p.atRecent, p.recentHoursPerWeek.toFixed(1) + ' h/week over 8 weeks') +
    proj('At ' + p.perWeekGoal + ' sessions a week', p.atTarget, 'your weekly target') + proj('At ' + p.rampTo + ' sessions a week', p.atRamp, 'if you ramp up') + '</div>' +
    '<p class="note small mt8">Dates estimate the hours benchmark. Your coach decides promotions.</p><details class="more"><summary>Blue belt checklist (' + be.checklist.filter(c => c.status === 2).length + '/' + be.checklist.length + ')</summary><div class="mt8">' +
    be.checklist.map(c => '<div class="check"><div class="ci s' + c.status + '">' + (c.status ? icon('check') : '') + '</div><div>' + esc(c.label) + '<small>' + esc(c.group) + '</small></div></div>').join('') + '</div></details>' +
    '<div class="note mt12 small">' + (be.linked ? 'Skill and roll results come from Mat Log (synced ' + fmtDay(B.matlog.importedAt) + ').' : 'Same model as Mat Log. Link Mat Log to add technical skill and roll results.') +
    (be.prior ? ' Includes ' + be.prior + ' sessions before tracking (~' + Math.round(be.priorHours) + ' h).' : '') + (be.estimatedMinutes ? ' ' + be.estimatedMinutes + ' sessions use your typical length of ' + B.sessionMinutes + ' min.' : '') + '</div>' +
    '<button class="btn block line mt12" data-act="link-matlog">' + icon('link') + (be.linked ? 'Update from Mat Log backup' : 'Link Mat Log backup') + '</button>',
    { dot: 'var(--bjj)' });

  const belt=h; h='';
  h += '<div class="stats">' + stat('This week', thisWeek + '<small>/' + t.bjj + '</small>', 'target') + stat('12-wk rate', be.perWeek12.toFixed(1) + '<small>/wk</small>', '12-week average') + stat('Sessions', be.sessions + be.prior, Math.round(be.hours) + ' h total') + '</div>';
  h += trainingLab('bjj') + trainingCalendar('train',Date.now());
  h += card('Sessions per week', columnChart(weeklyColumns(w => bjjIn(w, addWeeks(w, 1)).length, w => targetsFor(w).bjj, 'var(--bjj)'),
    { target: B.perWeek, targetLabel: 'target ' + B.perWeek, aria: 'BJJ sessions per week, last 12 weeks' }), { dot: 'var(--bjj)', right: '<button class="btn sm ghost" data-act="log:bjj">Log</button>' });

  if (B.compDate && B.compDate >= todayIso()) {
    const dd = calendarIndex(dateInputToTs(B.compDate)) - calendarIndex(Date.now());
    h += card('Competition', '<div class="mid-num">' + dd + '<small>days</small></div><div class="note">' + fmtDate(dateInputToTs(B.compDate)) + '</div>');
  }
  const insts = B.instructionals;
  h += card('Instructionals', (insts.length ? insts.map(i => '<div class="list-item"><button class="ci" aria-label="Complete ' + esc(i.name) + '" aria-pressed="' + !!i.done + '" data-act="toggle-inst"  data-id="' + esc(i.id) + '" style="width:24px;height:24px;border-radius:50%;display:grid;place-items:center;' + (i.done ? 'background:var(--bjj)' : 'box-shadow:inset 0 0 0 1.5px var(--line-2)') + '">' + (i.done ? '<svg viewBox="0 0 24 24" style="width:13px;height:13px;stroke:#fff;stroke-width:3;fill:none">' + ICONS.check + '</svg>' : '') + '</button>' +
    '<button class="li-main" data-act="edit" data-kind="inst" data-id="' + esc(i.id) + '"><div class="li-title" style="' + (i.done ? 'color:var(--text-3);text-decoration:line-through' : '') + '">' + esc(i.name) + '</div></button><button class="faint" data-act="delete-inst" data-id="' + esc(i.id) + '" aria-label="Remove">×</button></div>').join('') : '<div class="empty">Add your study queue</div>') +
    '<button class="more-btn" data-act="add-inst">+ Add instructional</button>', { cls: 'flush' });

  const info=h;
  h='';
  const sess = B.sessions.slice().sort((a, b) => b.date - a.date);
  h += card('Logged here', sess.length ? moreList('bjjlog', sess, 6, s => '<button class="list-item tap" style="width:100%;text-align:left" data-act="edit" data-kind="bjj" data-id="' + esc(s.id) + '">' +
    '<div class="li-main"><div class="li-title">' + (s.minutes || B.sessionMinutes) + ' min' + (s.rounds ? ' · ' + s.rounds + ' rounds' : '') + '</div>' + (s.notes ? '<div class="li-sub">' + esc(s.notes) + '</div>' : '') + '</div>' +
    '<div class="li-side">' + fmtDay(s.date) + (s.quality ? '<div class="faint small">' + s.quality + '/5</div>' : '') + '</div></button>') : '<div class="empty">No local sessions logged</div>', { cls: 'flush' });
  return info+SIDE+belt+h;
}

/* ======================= MONEY ======================= */
function renderMoney() {
  const el = document.getElementById('screen-money');
  const opts = [['overview', 'Overview'], ['income', 'Income'], ['gartner', 'Gartner']];
  if (state.sales.active) opts.push(['sales', 'Sales']);
  if (!opts.find(o => o[0] === ui.money)) ui.money = 'overview';
  const titles = { overview: 'Path to ' + gbp(state.money.target), income: 'Income', gartner: 'Gartner bonus', sales: 'Sales' };
  let h = pageHead('Money', esc(titles[ui.money])) + seg('money', ui.money, opts);
  h += splitPanels({ overview: moneyOverview, income: incomeView, gartner: gartnerView, sales: salesView }[ui.money]());
  el.innerHTML = h;
}
function moneyOverview() {
  const M = state.money, mp = moneyPath(), tr = mp.trend, proj = monthProjection();
  const period = tr.months ? 'Average · last '+Math.min(3,tr.months)+' logged' : 'Monthly base';
  const logged=proj.logged!=null, mk=monthKey(Date.now());
  const observations=Array.from({length:6},(_,i)=>incomeFor(addMonthsMk(mk,i-5)));
  const level=Math.max(1,...observations.map(x=>x?incomeTotal(x):0));
  const bars=observations.map((item,i)=>{
    const val=item?incomeTotal(item):0, month=addMonthsMk(mk,i-5);
    return `<button data-act="capital-month" data-month="${month}" aria-label="${mkLabel(month)} · ${item?gbp(val,true):'Log income'}">
      <i style="height:${item?Math.max(4,100*val/level):4}%"></i></button>`;
  }).join('');
  const estimate = logged?'Received':'Estimated pay';
  let h = card(null,`<div class="income-top"><div><div class="label">${period}</div>
    <div class="big-num mt8">${gbp(mp.ref,true)}<small>/ mo</small></div></div>
    ${tr.months?`<div class="income-mini">${bars}</div>`:''}</div>
    <div class="mt16">${bar(mp.ref/mp.target,'#63dcc1','thin')}</div>
    <div class="row between mt8 small"><span>${Math.round(mp.ref/mp.target*100)}% of ${gbp(mp.target,true)}</span>
    ${tr.months?'<span>Best '+gbp(tr.best,true)+' · '+mkShort(tr.bestMk)+'</span>':''}</div>
    ${yearReceipt()}<div class="note">${incomePathSummary()}</div>`,{cls:'income-hero'});
  h += card(null, `<div class="row between"><div><div class="label">${estimate} · ${mkLabel(proj.mk)}</div>
    <div class="mid-num mt8">${cashLabel(logged?proj.logged:proj.projected)}</div>
    ${logged?'':`<div class="note mt8">${cashLabel(proj.base)} base${proj.bonus?' + '+cashLabel(proj.bonus)+' bonus':''}${state.sales.active?' + '+gbp(proj.projComm,true)+' commission '+(proj.d<7?'so far':'at this pace'):''}</div>`}</div>
    <button class="btn sm ghost" data-act="log:income">${logged?'Edit':'Log'}</button></div>${payOutlook()}`);
  h+=salesPreference();
  h+=capitalPanel('overview')+SIDE+insightPanel('overview');

  const ms = incomeMilestones(), nextIdx = ms.findIndex(m => !m.hit);
  h += card('Income milestones', '<div class="milestones">' + ms.map((m, i) => '<div class="ms ' + (m.hit ? 'hit' : i === nextIdx ? 'next' : '') + '"><div class="ms-dot">' + (m.hit ? icon('check') : '') + '</div><div class="ms-amt">' + gbp(m.amount, true) + ' month</div><div class="ms-when">' + (m.hit ? mkLabel(m.mk) : i === nextIdx ? gbp(m.amount - mp.ref, true) + ' above avg' : '') + '</div></div>').join('') + '</div>');

  const pms = portfolioMilestones();
  h += card('Portfolio', '<div class="row between"><div class="mid-num">' + gbp(M.portfolio || 0, true) + '</div><button class="btn sm ghost" data-act="portfolio">Update</button></div>' +
    '<div class="milestones mt8">' + pms.map(m => '<div class="ms ' + (m.hit ? 'hit' : '') + '"><div class="ms-dot">' + (m.hit ? icon('check') : '') + '</div><div class="ms-amt">' + gbp(m.amount, true) + '</div><div class="ms-when">' + (m.hit ? 'hit' : '') + '</div></div>').join('') + '</div>');
  return h;
}
const SOURCE_COLORS = { base: 'var(--career)', commission: 'var(--gym)', bonus: 'var(--bjj)', other: 'var(--money)', unsplit: 'var(--unsplit)' };
function incomeSeries() { return [...INCOME_SOURCES.map(s => ({ key: s.id, label: s.label, color: SOURCE_COLORS[s.id] })), { key: 'unsplit', label: 'Total (no split)', color: SOURCE_COLORS.unsplit }]; }
function incomeView() {
  const inc = incomesSorted();
  const nowMk = monthKey(Date.now());
  const start = inc.length ? Math.max(mkIndex(inc[0].monthKey), mkIndex(nowMk) - 11) : mkIndex(nowMk) - 5;
  const cols = [];
  for (let i = start; i <= mkIndex(nowMk); i++) {
    const mk = indexToMk(i), e = incomeFor(mk);
    const segs = !e ? [] : e.sources ? INCOME_SOURCES.map(s => ({ key: s.id, value: e.sources[s.id] || 0 })) : [{ key: 'unsplit', value: e.amount }];
    const rows = segs.filter(s => s.value).map(s => ({ label: (incomeSeries().find(x => x.key === s.key) || {}).label, value: gbp(s.value, true), color: SOURCE_COLORS[s.key] }));
    cols.push({ label: MONTHS[Number(mk.slice(5))-1], segs, showValue: i === mkIndex(nowMk) || i === mkIndex(nowMk) - 1, tip: tipRows(mkLabel(mk), rows.length ? rows.concat([{ label: 'Total', value: gbp(e ? incomeTotal(e) : 0, true) }]) : [{ label: 'Not logged', value: '' }]) });
  }
  let h = card(null,yearReceipt(),{cls:'receipt-card'}) + capitalPanel('income') + card('Income by source', stackedChart(cols, incomeSeries(), { target: state.money.target <= 1.6 * Math.max(...cols.map(c => sum(c.segs, s => s.value)), 1) ? state.money.target : null, targetLabel: gbp(state.money.target), fmt: v => '£' + compact(v), aria: 'Monthly income by source' }),
    { right: '<button class="btn sm ghost" data-act="log:income">Log month</button>' });
  const withSplit = inc.filter(i => i.sources);
  if (withSplit.length) {
    const totals = INCOME_SOURCES.map(s => ({ s, v: sum(withSplit, i => i.sources[s.id] || 0) }));
    const all = sum(totals, x => x.v) || 1;
    h += card('Mix', totals.filter(x => x.v).map(x => '<div class="target-row"><div class="target-top"><span><span class="pdot" style="--c:' + SOURCE_COLORS[x.s.id] + ';display:inline-block;margin-right:6px"></span>' + x.s.label + '</span><b>' + Math.round(x.v / all * 100) + '%</b></div>' + bar(x.v / all, SOURCE_COLORS[x.s.id], 'thin') + '</div>').join('') + '<div class="note small faint mt8">Across ' + plural(withSplit.length, 'month') + ' logged with a split.</div>');
  }
  h+=SIDE;
  h += card('Months', inc.slice().reverse().map(i => '<button class="list-item tap" style="width:100%;text-align:left" data-act="edit" data-kind="income" data-id="' + esc(i.id) + '">' + liIcon('money', 'income') +
    '<div class="li-main"><div class="li-title">' + mkLabel(i.monthKey) + '</div><div class="li-sub">' + (i.sources ? INCOME_SOURCES.filter(s => i.sources[s.id]).map(s => s.label + ' ' + gbp(i.sources[s.id], true)).join(' · ') : 'No split · tap to add one') + '</div></div>' +
    '<div class="li-side">' + gbp(incomeTotal(i), true) + '</div></button>').join('') || '<div class="empty">No months logged</div>', { cls: 'flush' });
  return h;
}
function salesView() {
  const S = state.sales, closes = S.closes.slice().sort((a, b) => b.date - a.date);
  const mk = monthKey(Date.now()), prev = addMonthsMk(mk, -1);
  let h = '<div class="stats">' + stat('This month', usd(cashInMonth(mk)), closesInMonth(mk).length + ' closes') + stat('Last month', usd(cashInMonth(prev)), closesInMonth(prev).length + ' closes') +
    stat('All time', usd(sum(S.closes, c => c.cash)), '≈ ' + gbp(usdToGbp(sum(S.closes, c => c.earnings))) + ' earned') + '</div>';
  const cols = [];
  for (let i = 11; i >= 0; i--) { const m = addMonthsMk(mk, -i), v = cashInMonth(m); cols.push({ label: MONTHS[Number(m.slice(5))-1], value: v, color: 'var(--money)', dim: i === 0, tip: tipRows(mkLabel(m), [{ label: 'Collected', value: usd(v, true) }, { label: 'Closes', value: String(closesInMonth(m).length) }]) }); }
  h += salesPreference() + capitalPanel('sales');
  h += card('Cash collected', columnChart(cols, { axis: true, fmt: v => '$' + compact(v), aria: 'Cash collected per month' }), { dot: 'var(--money)', right: '<button class="btn sm ghost" data-act="log:close">Log close</button>' });
  h+=SIDE;
  h += card('Closes', closes.length ? moreList('closes', closes, 8, c => '<button class="list-item tap" style="width:100%;text-align:left" data-act="edit" data-kind="close" data-id="' + esc(c.id) + '">' +
    '<div class="li-main"><div class="li-title">' + usd(c.cash, true) + ' collected</div><div class="li-sub">' + cap(c.role) + ' · ' + c.rate + '% · ' + fmtDate(c.date) + '</div></div><div class="li-side">+' + usd(c.earnings, true) + '</div></button>') : '<div class="empty">No closes yet</div>', { cls: 'flush' });
  return h;
}

/* ======================= GOALS ======================= */
function renderReview() {
  const el = document.getElementById('screen-review');
  const kind = ui.reviewKind, anchor = ui.reviewAnchor;
  const cur = periodStats(kind, anchor), prev = comparisonStats(kind,anchor);
  const isNow = periodRange(kind, Date.now()).start === cur.range.start;
  let h = pageHead('Review', 'Progress review') + seg('review', kind, [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter']]);
  h += '<div class="period-nav"><button data-act="period" data-dir="-1" aria-label="Previous">' + icon('left') + '</button><div class="pl"><b>' + esc(cur.range.label) + '</b><span>' + (isNow ? 'so far' : 'vs ' + esc(prev.range.label)) + '</span></div>' +
    '<button data-act="period" data-dir="1" aria-label="Next" ' + (isNow ? 'disabled' : '') + '>' + icon('right') + '</button></div>';

  const heading=h; h=reflectionPanel(cur.range);
  if (kind === 'week') {
    const due = reviewDue()?.ws===cur.range.start?reviewDue():null, rv = reviewFor(cur.range.start), streak = reviewStreak();
    h += card(null, '<div class="next"><div class="next-icon" style="--c:var(--text)">' + icon('review') + '</div><div class="grow"><div class="next-title">' + (rv && rv.completedAt ? 'Review done' : 'Weekly review') + '</div>' +
      '<div class="next-why">' + (rv && rv.completedAt ? 'Completed ' + fmtDay(rv.completedAt) + '. Tap to edit.' : due ? 'Due for ' + due.label + '. 3 steps: numbers, reflect, next week.' : 'Reflect and set next week’s targets.') + (streak ? ' · ' + streak + '-week streak' : '') + '</div></div>' +
      '<button class="btn sm ' + (rv && rv.completedAt ? 'ghost' : 'brand') + '" data-act="review" data-ws="' + (due && !(rv && rv.completedAt) && isNow ? due.ws : cur.range.start) + '">' + (rv && rv.completedAt ? 'Edit' : 'Start') + '</button></div>');
    const sc = weekScore(cur.range.start), scPrev = previousWeekScore(cur.range.start);
    h += card('Week score', '<div class="row between"><div class="mid-num">' + sc.score + '<small>/ 100</small></div>' + deltaHtml(sc.score, scPrev.score, v => v + ' pts') + '</div>' +
      '<div class="mt12">' + columnChart(weekScoreSeries(12,cur.range.start).map((w, i, a) => ({ label: i % 3 === 2 || i === a.length - 1 ? new Date(w.ws).getDate() + '/' + (new Date(w.ws).getMonth() + 1) : '', value: w.score, color: 'var(--accent)', dim: w.ws !== cur.range.start, showValue: w.ws === cur.range.start,
        tip: tipRows('Week of ' + fmtDate(w.ws), Object.entries(w.parts).map(([k, v]) => ({ label: k === 'career' ? 'Gartner' : cap(k), value: Math.round(v * 100) + '%' })).concat([{ label: 'Score', value: String(w.score) }])) })), { height: 120, aria: 'Week score, last 12 weeks' }) + '</div>' +
      '<div class="note small faint">Weights · Gym 30 · BJJ 20 · Gartner month pace 20' + (state.sales.active?' · Sales 15':'') + ' · Prior review 15. Paused targets excluded.</div>');
    if (!isNow) {
      const t = sc.targets;
      const rows = [['Gym', cur.gym, t.gym], ['BJJ', cur.bjj, t.bjj]].filter(r=>r[2]>0);
      if (state.sales.active && t.closes) rows.push(['Closes', cur.closes, t.closes]);
      h += card('Targets vs actual', rows.map(([l, a, tg]) => '<div class="score-row"><div>' + l + '</div><div class="faint small">' + a + ' / ' + tg + '</div>' + (a >= tg ? '<span class="pill good">' + icon('check') + 'Hit</span>' : '<span class="pill bad">Missed</span>') + '</div>').join('') + (t.focus ? '<div class="note mt12"><b>Focus was:</b> ' + esc(t.focus) + '</div>' : ''));
    }
  }

  // scorecard
  const rowsSC = [];
  rowsSC.push(['gym', 'Gym sessions', cur.gym, prev.gym, v => String(v), cur.gymQ ? 'avg ' + cur.gymQ.toFixed(1) + '/5' : '']);
  rowsSC.push(['bjj', 'BJJ sessions', cur.bjj, prev.bjj, v => String(v), cur.bjjHours ? cur.bjjHours.toFixed(1) + ' h' : '']);
  if (kind !== 'week') rowsSC.push(['career', 'Gartner meetings', cur.meetings, prev.meetings, v => String(v), 'target ' + (state.career.target * (kind === 'quarter' ? 3 : 1))]);
  if (state.sales.active) rowsSC.push(['sales', 'Cash collected', cur.cash, prev.cash, v => usd(v), plural(cur.closes, 'close')]);
  if (kind !== 'week') rowsSC.push(['money', 'Income logged', cur.incomeMonths ? cur.income : null, prev.incomeMonths && (kind!=="quarter"||prev.incomeMonths===3&&cur.incomeMonths===3) ? prev.income : null, v => gbp(v, true), cur.incomeMonths ? plural(cur.incomeMonths, 'month') : 'not logged']);
  rowsSC.push(['life', 'Wins', cur.wins.length, prev.wins.length, v => String(v), cur.wins.filter(w => w.auto).length + ' automatic']);
  h += card('Scorecard', rowsSC.map(([p, label, v, pv, f, sub]) => '<div class="score-row"><div class="row"><span class="pdot" style="--c:' + pm(p).color + '"></span><div><div style="font-weight:600">' + label + '</div><div class="faint small">' + esc(sub) + '</div></div></div>' +
    '<div class="li-side" style="font-size:16px;color:var(--text)">' + (v == null ? '–' : f(v)) + '</div>' + deltaHtml(v, pv, f) + '</div>').join('') +
    '<div class="note small faint mt8">' + esc(prev.note) + '</div>');

  if (kind === 'month') {
    const rep = monthReport(cur.range.mk);
    h += card('Report card', '<div class="row between" style="margin-bottom:6px"><span class="muted">Overall</span>' + gradeBadge(rep.overall) + '</div>' + rep.grades.map(g => '<div class="score-row"><div><b>' + g.name + '</b><div class="faint small">' + esc(g.note) + '</div></div><div></div>' + gradeBadge(g.grade, true) + '</div>').join('') +
      (rep.isCurrent ? '<div class="note small faint mt8">Month in progress: graded on pace so far.</div>' : ''));
  }
  if (kind === 'quarter') {
    const qb = quarterBonus(quarterOf(cur.range.start).key);
    h += card('Gartner', '<div class="row between"><div><div class="mid-num">' + Math.round(qb.att) + '%</div><div class="note">' + qb.count + ' / ' + qb.qTarget + ' meetings</div></div><div class="li-side"><div class="mid-num">' + cashLabel(qb.takeHome) + '</div><div class="faint small">est. net · ' + mkLabel(qb.payMonth) + '</div></div></div>', { dot: 'var(--career)' });
    h += card('Months', cur.range.months.filter(m => mkIndex(m) <= mkIndex(monthKey(Date.now()))).map(m => { const r = monthReport(m); return '<div class="score-row"><div><b>' + mkLabel(m) + '</b><div class="faint small">' + r.grades.filter(g => g.grade).map(g => g.name + ' ' + g.grade).join(' · ') + '</div></div><div></div>' + gradeBadge(r.overall, true) + '</div>'; }).join(''));
  }

  if (cur.muscles.some(m => m.n) && kind !== 'week') h += card('Muscle groups', '<div class="chips">' + cur.muscles.map(m => '<span class="chip ' + (m.n ? 'on' : '') + '" style="--c:var(--gym)">' + cap(m.m) + ' · ' + m.n + '</span>').join('') + '</div>');

  // calendar
  const scorePanel=h;
  h=reviewExecution(cur.range)+insightPanel('review');
  h += trainingCalendar('review',Math.min(cur.range.end-1, Date.now()));
  const insights=h;
  h=scorePanel;
  if (kind === 'week') {
    const hits = planHitHistory(8);
    if (hits.length) h += card('Target hit rate', '<div class="mid-num">' + Math.round(sum(hits, x => x.hit) / sum(hits, x => x.total) * 100) + '%</div><div class="note">of targets hit across ' + plural(hits.length, 'reviewed week') + '</div>');
    const past = Object.entries(state.reviews).filter(([, r]) => r.completedAt).sort((a, b) => b[0].localeCompare(a[0]));
    h += card('Past reviews', past.length ? moreList('reviews', past, 4, ([k, r]) => '<div class="review-entry"><div class="row between"><button class="card-link" data-act="review" data-ws="' + weekStartTs(isoToTs(k)) + '">Week of ' + fmtDate(isoToTs(k)) + icon('pencil') + '</button>' + (r.rating ? '<span class="pill">' + r.rating + '/5</span>' : '') + '</div><dl>' +
      (r.win ? '<dt>Win</dt><dd>' + esc(r.win) + '</dd>' : '') + (r.lesson ? '<dt>Lesson</dt><dd>' + esc(r.lesson) + '</dd>' : '') + (r.next && r.next.focus ? '<dt>Focus</dt><dd>' + esc(r.next.focus) + '</dd>' : '') +
      (r.next ? '<dt>Targets</dt><dd>Gym ' + r.next.gym + ' · BJJ ' + r.next.bjj + (state.sales.active && r.next.closes ? ' · closes ' + r.next.closes : '') + '</dd>' : '') + '</dl></div>') : '<div class="empty">Your reviews will collect here</div>', { cls: 'flush' });
  } else if (kind === 'month') {
    const reps = monthReports();
    h += card('All report cards', moreList('reports', reps, 6, r => '<button class="list-item tap" style="width:100%;text-align:left" data-act="goto-month" data-mk="' + r.mk + '"><div class="li-main"><div class="li-title">' + mkLabel(r.mk) + (r.isCurrent ? ' <span class="faint small">so far</span>' : '') + '</div><div class="li-sub">' + r.grades.filter(g => g.grade).map(g => g.name + ' ' + g.grade).join(' · ') + '</div></div>' + gradeBadge(r.overall, true) + '</button>'), { cls: 'flush' });
  }
  el.innerHTML=heading+splitPanels(h+SIDE+insights);
}

function reviewExecution(range) {
  const start=tsToDateInput(range.start), end=tsToDateInput(Math.min(range.end-1,Date.now()));
  const checks=Object.entries(state.checkins).filter(([d])=>d>=start&&d<=end).sort((a,b)=>b[0].localeCompare(a[0]));
  if(!checks.length)return '';
  const mean=k=>{
    const xs=checks.map(([,c])=>c[k]).filter(x=>x!=null);
    return xs.length?(sum(xs)/xs.length).toFixed(1)+(k==='energy'?'/5':' h')+' · '+plural(xs.length,'day'):'—';
  };
  const history=checks.length?`<div class="row between mt12">Average sleep <b>${mean('sleep')}</b></div>
    <div class="row between mt8">Average energy <b>${mean('energy')}</b></div>
    <details class="more"><summary>Daily check-ins</summary>${checks.map(([day,c])=>`<button class="menu-line" data-act="checkin" data-date="${day}"><span>${fmtDate(dateInputToTs(day))}<small>${esc(checkSummary(c))}</small></span>${icon('pencil')}</button>`).join('')}</details>`:'';
  return card('Check-ins',history,{right:sectionLink('checkin','Today')});
}
