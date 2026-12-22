/* All projections read saved entries and keep scenario changes inside the panel.
   Money is compared in pence after converting the relevant month's USD total. */
function capitalPence(value) { return Math.round((value + Number.EPSILON) * 100); }
function capitalMedian(values) {
  if (!values.length) return null;
  const ordered = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
}
function capitalMonths(n, through = monthKey(Date.now())) {
  return Array.from({ length: n }, (_, index) => addMonthsMk(through, index - n));
}
function capitalStep(reference) {
  const stops = [...state.money.milestonesIncome.filter(m => m.amount < state.money.target), {amount:state.money.target}];
  return stops.map(m => m.amount).sort((a,b) => a - b).find(v => capitalPence(v) > capitalPence(reference)) ?? state.money.target;
}

// No imputation of missing months, and only split months can support a
// bonus-free comparison. A recorded zero remains a real observation.
function capitalBaseline(mode = 'all') {
  const rows = capitalMonths(6).map(mk => {
    const entry = incomeFor(mk);
    const eligible = !!entry && (mode === 'all' || !!entry.sources);
    const amount = eligible ? incomeTotal(entry) - (mode === 'regular' ? entry.sources.bonus || 0 : 0) : null;
    return {mk, amount, missing: !entry};
  });
  const observed = rows.map(r => r.amount).filter(a => a !== null);
  const n = observed.length;
  const median = n >= 3 ? capitalMedian(observed) : null;
  const step = median == null ? null : capitalStep(median);
  const hits = step == null ? 0 : observed.filter(a => capitalPence(a) >= capitalPence(step)).length;
  return {rows, n, median, step, hits, low: n ? Math.min(...observed) : null, high: n ? Math.max(...observed) : null};
}

// Compare like months of receipts. An absent earnings log cannot establish
// that nothing was earned and an unallocated total cannot establish payment.
function capitalAudit(lag = 0) {
  const rows = capitalMonths(6).reverse().map(mk => {
    const sold = addMonthsMk(mk, -lag);
    const reported = incomeFor(mk);
    const closes = closesInMonth(sold);
    const received = reported?.sources?.commission ?? null;
    const expected = closes.length ? capitalPence(usdToGbp(sum(closes, c => c.earnings))) / 100 : null;
    const delta = received != null && expected != null ? (capitalPence(received) - capitalPence(expected)) / 100 : null;
    return {mk, sold, received, expected, delta, missing: !reported};
  });
  const matched = rows.filter(r => r.delta !== null);
  return { rows, paired: matched.length, delta: matched.length ? sum(matched, r => capitalPence(r.delta)) / 100 : null };
}

function capitalWorkdays(start, end) {
  let days = 0;
  for (const date = new Date(localMidnight(start)); date.getTime() < end; date.setDate(date.getDate()+1)) {
    if (date.getDay() !== 0 && date.getDay() !== 6) days++;
  }
  return days;
}
function capitalQuarter() {
  const g = gartnerNow();
  const boundary = quarterBounds(g.key).end;
  const days = capitalWorkdays(Date.now(), boundary);
  const goal = g.next?.meetings ?? g.maxMeetings;
  const needed = Math.max(0, goal - g.count);
  const netGain = meetingScenario(g, needed).netGain;
  const previous = capitalMonths(3).map(mk => {
    const bounds = monthBounds(mk);
    const count = meetingsInMonth(mk);
    return {mk, count, days: capitalWorkdays(bounds.start, bounds.end)};
  });
  // Meeting entries may be backfilled by month. Estimate future volume
  // only if each full month has evidence of logging. No daily extrapolation.
  const complete = previous.every(m => m.count > 0);
  const perDay = complete ? sum(previous, m => m.count) / sum(previous, m => m.days) : null;
  // A meeting booked ahead is part of that month's expected volume.
  const booked = sum(g.monthly.filter(m=>m.future), m=>m.count);
  const finish = !days ? g.count + booked : complete ? g.count + Math.max(booked, Math.round(perDay * days)) : null;
  const short = finish == null ? null : Math.max(0, goal - finish);
  return {g, previous, days, booked, goal, needed, netGain, finish, short, perDay};
}

// Existing income is authoritative. Never add closes on top of a recorded
// income month, even if that month has no breakdown. Keep roles separate.
function capitalBridge(role = state.sales.role) {
  const mk = monthKey(Date.now()), entry = incomeFor(mk);
  const current = entry ? incomeTotal(entry) : state.money.baseMonthly + (bonusInPayMonth(mk)?.takeHome || 0) + (state.sales.active ? usdToGbp(commissionUSD(mk)) : 0);
  const milestone = capitalStep(current);
  const gap = Math.max(0, capitalPence(milestone) - capitalPence(current)) / 100;
  const groups = capitalMonths(6).map(month => closesInMonth(month).filter(c => c.role === role));
  const deals = groups.flat();
  const lane = state.money.lanes[role];
  const actual = deals.length >= 4;
  const usdEarned = actual ? capitalMedian(deals.map(c => c.earnings)) : lane.avgDeal * lane.rate / 100;
  const typical = capitalPence(usdToGbp(usdEarned)) / 100;
  const needed = !gap ? 0 : typical ? Math.ceil(capitalPence(gap) / capitalPence(typical)) : null;
  const best = Math.max(...groups.map(a => a.length));
  const already = closesInMonth(mk).filter(c => c.role === role).length;
  return {mk, logged: !!entry, current, milestone, gap, actual, typical, needed, best, already, n: deals.length, role};
}

// The home page gets only time-sensitive decisions. Sparse history is never
// sufficient to manufacture a missed target or a missing payment.
function capitalSignal() {
  const q = capitalQuarter();
  if (q.g.count && q.needed && q.days && q.g.toTarget && (q.short > 0 || q.days <= 5)) {
    const verb = q.needed === 1 ? 'meeting' : 'meetings';
    return {
      title: `${q.needed} ${verb} to hit your quarterly target`,
      detail: `${plural(q.days, 'weekday')} left. ${q.netGain > 0 ? 'About ' + gbp(q.netGain, true) + ' extra take-home at target.' : 'Check the pace needed.'}`,
      action:'goto:money:gartner', label:'Check pace', urgency:q.days <= 5 ? 0.94 : 0.66,
    };
  }
  const mk = monthKey(Date.now());
  const pay = bonusInPayMonth(mk);
  if (pay?.takeHome && !incomeFor(mk)) {
    return {title:`Check your ${pay.label} bonus`,
      detail:`Expected in ${mkLabel(mk)} pay · about ${gbp2(pay.takeHome)} after deductions. Log the amount received.`,
      action:'log:income', label:'Log pay', urgency:0.57};
  }
  if (!state.sales.active) return null;
  const last = capitalAudit().rows[0];
  if (last.missing && last.expected > 0) {
    return {title:`Check ${mkLabel(last.mk)} income`,
      detail:`Closes imply ${gbp2(last.expected)} commission at your FX rate. Confirm what was paid.`,
      action:'last-income', label:'Log income', urgency:0.58};
  }
  return null;
}


// Mobile panels. Keep the controls in place when results change, so a
// keyboard or screen reader user can compare scenarios without losing focus.
function capitalChoices(options, active, label) {
  return `<div class="cp-choices" role="group" aria-label="${label}">${options.map(([value, text]) =>
    `<button data-act="capital-change" data-value="${value}" aria-pressed="${active === value}">${text}</button>`).join('')}</div>`;
}
function capitalAmount(v) { return v == null ? '—' : gbp(v, true); }
function capitalHeadline(value, caption) {
  return `<div class="cp-head"><b>${value}</b><span>${caption}</span></div>`;
}
function capitalMonthLabel(mk) { return MONTHS[Number(mk.slice(-2)) - 1]; }
function capitalOverviewHTML(mode) {
  const {rows, n, median, step, hits} = capitalBaseline(mode);
  const max = Math.max(1, ...rows.map(row => row.amount ?? 0));
  const bars = rows.map(row => {
    const label = row.missing ? 'Add income' : row.amount == null ? 'Add breakdown' : 'Edit income';
    const value = row.amount == null ? '+' : gbp(row.amount);
    return `<button data-act="capital-month" data-month="${row.mk}"
      aria-label="${value} ${capitalMonthLabel(row.mk)} · ${label} · ${mkLabel(row.mk)}${row.amount != null ? ' · ' + gbp2(row.amount) : ''}">
      <span>${value}</span>
      <i class="cp-slot"><i class="${row.amount == null ? 'cp-missing' : step && row.amount >= step ? 'cp-hit' : ''}"
        style="--height:${row.amount == null ? 100 : Math.max(3, 100 * row.amount / max)}%"></i></i>
      ${capitalMonthLabel(row.mk)}</button>`;
  }).join('');
  const note = !n || !step ?
    `${plural(3 - n, 'more month')} needed to show a median. Tap + to ${mode === 'all' ? 'log income' : 'add a breakdown'}.` :
    `${hits} of ${n} months reached ${capitalAmount(step)}. ${step > median ? 'A typical month falls ' + capitalAmount(step - median) + ' short.' : 'Your median meets your monthly target.'}`;
  return capitalHeadline(capitalAmount(median), `median · ${n} of 6 full months`) +
    `<div class="cp-bars">${bars}</div>
     <p class="note">${note}${mode === 'regular' ? ' Only months with a breakdown count.' : ''}</p>`;
}
function capitalAuditHTML(lag) {
  const {rows, paired, delta} = capitalAudit(lag);
  const label = delta == null ? 'No paired months' : delta === 0 ? 'Even overall' :
    gbp2(Math.abs(delta)) + (delta > 0 ? ' above' : ' below');
  const rowHTML = r => {
    const outcome = r.missing ? 'Add income' : r.received === null ? 'Add split' : gbp2(r.received);
    const offset = r.delta ? `<small class="cp-diff">${r.delta > 0 ? '+' : '−'}${gbp2(Math.abs(r.delta))}</small>` : '';
    return `<button class="cp-row" data-act="capital-month" data-month="${r.mk}" data-lag="${lag}">
      <span>${capitalMonthLabel(r.mk)}${lag ? '<small>' + capitalMonthLabel(r.sold) + ' sales</small>' : ''}</span>
      <span>${r.expected == null ? '—' : gbp2(r.expected)}</span><span>${outcome}${offset}</span></button>`;
  };
  return capitalHeadline(label, paired ? 'estimate · ' + plural(paired, 'matched month') : 'Log sales and split income') +
    `<div class="cp-row cp-key"><span>Pay month</span><span>Expected</span><span>Logged</span></div>
     ${rows.slice(0,3).map(rowHTML).join('')}
     <details class="cp-details"><summary>Earlier months</summary>${rows.slice(3).map(rowHTML).join('')}</details>
     <p class="note">Tap a month to check income. Differences may reflect timing, tax or exchange rates ($1 = £${fx()}). Missing records are excluded.</p>`;
}
function capitalQuarterHTML() {
  const q = capitalQuarter(), g = q.g;
  if (!g.next) return '<p class="pace-cap">150% payout reached · maximum bonus</p>';
  const projection = q.finish == null ? '' : `<div><small>At recent pace</small><strong>${q.finish}</strong><small>meetings</small></div>`;
  const plan = Math.max(0, q.needed-q.booked);
  const target = !plan ? 'Already booked' : q.days ? (q.days >= 5 ? Math.ceil(5*plan/q.days)+' / week' : plural(plan,'meeting')) : 'Check logs';
  return `<div class="pace-next"><div><strong>${q.needed} more</strong><span> for ${g.next.pay}% payout</span></div>
    <b>+${gbp2(q.netGain)} net</b></div>
    <div class="pace-metrics"><div><small>Next tier</small><strong>${q.goal}</strong><small>meetings</small></div>${projection}
      <div><small>Needed</small><strong>${target}</strong><small>${plural(q.days,'weekday')} left</small></div></div>
    ${q.booked?`<p class="note mt8">${q.booked} booked ahead · count towards payout in their month.</p>`:''}
    <details class="phone-info"><summary>How pace is calculated</summary>
      <p>${q.previous.map(p=>capitalMonthLabel(p.mk)+' '+(p.count||'—')).join(' · ')} meetings</p>
      <p>${q.finish==null?'A forecast needs entries in all three previous months.':'The forecast uses your meetings per weekday over the last three full months. Future bookings count towards that estimate.'} Weekly targets round up over five weekdays and include today if it’s a weekday.</p></details>`;
}
function capitalSalesHTML(role) {
  const s = capitalBridge(role);
  const available = s.best - s.already;
  const pace = s.needed == null ? (s.actual ? 'Median commission is zero. Check the rates on your closes.' : 'Set a commission rate and deal size first.') :
    s.needed === 0 ? 'Monthly target reached.' :
    s.best && s.actual && !s.logged && (s.already + s.needed > s.best) ?
      `That would take ${s.already + s.needed} ${role} closes this month. Your six-month best was ${s.best}.${available > 0 ? ' To stay at that volume, each remaining deal needs ' + gbp2(s.gap / available) + ' commission.' : ''}` :
      s.logged ? 'This uses recorded income only. Closes are never added on top.' :
      'Includes base pay, any estimated bonus due and this month’s commission. Payment may come later.';
  const source = s.actual ?
    `Median commission across ${s.n} ${role} deals in the last six full months.` :
    `Using your configured deal size and rate until you log four ${role} deals in six full months.`;
  const count = s.needed == null ? '—' : plural(s.needed, 'deal');
  return capitalHeadline(count, 'to ' + gbp(s.milestone, true) + ' this month') +
    `<p class="cp-copy">${gbp2(s.gap)} gap · ${gbp2(s.typical)} per ${role} deal</p>
    <p class="note">${pace}</p><p class="note">${source} $1 = £${fx()}.</p>`;
}

function capitalContent(section, value) {
  switch (section) {
    case 'overview': return capitalOverviewHTML(value);
    case 'income': return capitalAuditHTML(Number(value));
    case 'sales': return capitalSalesHTML(value);
    case 'gartner': return capitalQuarterHTML();
    default: return '';
  }
}
function capitalPanel(section) {
  let title, controls = '', value, action = '', label;
  if (section === 'overview') {
    title = 'A typical month';
    value = 'all';
    controls = capitalChoices([['all','All income'],['regular','Without bonus']], value, 'Income sources');
  } else if (section === 'income') {
    if (!state.sales.active || !state.sales.closes.length) return '';
    title = 'Commission check';
    value = '0';
    controls = capitalChoices([['0','Same month'],['1','Paid next month']], value, 'Commission paid');
  } else if (section === 'sales') {
    if (!state.sales.active) return '';
    title = 'To the next step';
    value = state.sales.role;
    controls = capitalChoices([['setter','Setter'],['closer','Closer']], value, 'Commission role');
    label = 'Log close';
    action = 'capital-sale';
  } else if (section === 'gartner') {
    title = 'Pace to the next step';
  } else return '';
  const right = action ? `<button class="cp-log" data-act="${action}">${icon('plus')}${label}</button>` : '';
  return card(title, `<div data-capital="${section}">${controls}
    <div data-cap-result aria-live="polite">${capitalContent(section, value)}</div></div>`, {cls:'cp-card', right});
}

function registerCapital() {
  ACTIONS['capital-change'] = el => {
    const panel = el.closest('[data-capital]');
    panel.querySelectorAll('[data-value]').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
    panel.querySelector('[data-cap-result]').innerHTML = capitalContent(panel.dataset.capital, el.dataset.value);
  };
  ACTIONS['capital-sale'] = el => {
    const role = el.closest('.cp-card').querySelector('[aria-pressed=true]').dataset.value;
    openDraft({...newDraft('close'), role, rate: defaultRate(role)});
  };
  ACTIONS['capital-month'] = el => {
    const {month, lag} = el.dataset;
    if (!isMonthKey(month)) return;
    const d = incomeDraft(month);
    // An audit comparison must not prefill this month's sale estimate.
    // Keep existing months intact and leave receipt amounts for the user.
    if (lag != null && !incomeFor(month)) d.sources.commission = '';
    openDraft(d);
  };
}
