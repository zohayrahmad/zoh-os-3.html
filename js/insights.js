/* Decision tools. Scenario inputs are intentionally transient, so moving
   a slider can never create a meeting, a close or a financial record. */
function insightPanel(section) {
  if (section === 'gym' || section === 'bjj') return trainingLab(section);
  if (section === 'overview') return monthlyScenarioPanel();
  if (section === 'gartner') return bonusScenarioPanel();
  if (section === 'review') return patternsPanel();
  return '';
}

/* ---------- money ---------- */
function incomePathSummary() {
  const { trend: tr, gap, deadline, monthsAtTrend, etaMk } = moneyPath();
  const stale = tr.lastMk && mkIndex(monthKey(Date.now())) - mkIndex(tr.lastMk) > 1;
  const pieces = [];
  if (!gap) pieces.push(tr.months ? 'Your logged average meets your monthly target.' : 'Your base covers the target.');
  else if (deadline) {
    const label = mkLabel(deadline.mk);
    if (deadline.monthsLeft < 0) pieces.push('The ' + label + ' target date has passed. Set a new date in Settings.');
    else if (!deadline.monthsLeft) pieces.push(gbp(gap, true) + ' below the target for this month.');
    else pieces.push('To reach the target by ' + label + ', grow by ' + gbp(deadline.growthPerMonth, true) + ' a month.');
  } else if (tr.months) pieces.push(gbp(gap, true) + ' below your monthly target.');

  if (stale) pieces.push('Last entry in ' + mkLabel(tr.lastMk) + '. Log the missing months to update the estimate.');
  else if (tr.months < 3) pieces.push('Log ' + plural(3 - tr.months, 'more month') + ' for a trend.');
  else {
    const trend = Math.abs(tr.slope) < 0.5 ? 'Flat' : (tr.slope > 0 ? '+' : '') + gbp(tr.slope, true) + '/mo';
    pieces.push('Trend ' + trend + ' over ' + tr.span + ' months' + (tr.months<tr.span?' ('+tr.months+' logged)':'')+'.');
    if (!deadline && monthsAtTrend > 0 && monthsAtTrend <= 12) {
      pieces.push('If that pace holds, the average could reach target around ' + mkLabel(etaMk) + '.');
    }
  }
  return esc(pieces.join(' '));
}

function scenarioControls(label, value, max) {
  return `<div class="scenario-control">
    <button data-act="sim-step" data-step="-1" aria-label="Decrease ${label}" ${value <= 0 ? 'disabled' : ''}>${icon('minus')}</button>
    <input type="range" min="0" max="${max}" step="1" value="${value}" aria-label="${label}">
    <button data-act="sim-step" data-step="1" aria-label="Increase ${label}" ${value >= max ? 'disabled' : ''}>${icon('plus')}</button>
  </div>`;
}

function scenarioPair(a, x, b, y) {
  return `<div class="scenario-figures">
     <div><span>${a}</span><strong>${x}</strong></div><div><span>${b}</span><strong>${y}</strong></div>
  </div>`;
}

function bonusResult(g, n) {
  const q = meetingScenario(g, n);
  const pay = payoutPct(q.attainment);
  return scenarioPair('Estimated net', gbp2(q.net), 'Extra take-home', '+' + gbp2(q.netGain)) +
    `<p class="note">${q.count} meetings · ${pay}% payout · ${gbp2(q.gross)} gross</p>`;
}

function bonusScenarioPanel() {
  const g = gartnerNow();
  if (!g.next) return '';
  const n=g.next.meetings-g.count;
  return card('What if I book more?',
    `<div data-sim="bonus">
       <div class="scenario-caption">Extra meetings <b data-sim-count>${n}</b></div>
       ${scenarioControls('Extra meetings', n, g.toMax)}
       <div data-sim-result aria-live="polite">${bonusResult(g, n)}</div>
     </div>
     <details class="phone-info"><summary>Bonus rules</summary>
      <p>No payout below 100% of target. Payout only increases at 140% and 170% attainment. Counts round up to whole meetings.</p>
      <p>${g.label} pays in ${mkLabel(g.payMonth)}. Your take-home estimate is ${state.career.gartner.takeHome}% of gross.</p>
     </details>`, {cls:'insight-panel'});
}

function monthlyResult(role, qty, withBonus) {
  const s = incomeScenario(role, qty, withBonus);
  const lane = state.money.lanes[role];
  const gap = Math.round(s.gap);
  const figures = scenarioPair('Monthly estimate', gbp(s.total, true), gap >= 0 ? 'To target' : 'Above target', gbp(Math.abs(gap), true));
  const detail = [gbp(s.base, true) + ' base'];
  if (s.bonus) detail.push(gbp(s.bonus, true) + ' estimated net bonus');
  if (state.sales.active) detail.push(gbp(s.commission, true) + ' commission');
  const requirement = s.needed == null ? 'Set a deal size and rate to calculate the gap.' :
    s.needed === 0 ? 'Base and selected bonus cover your target.' :
      plural(s.needed, 'deal') + ' needed per month at ' + lane.rate + '% of ' + usd(lane.avgDeal, true) + ' per deal.';
  return figures + `<p class="note">${detail.join(' + ')}.</p>` +
    (state.sales.active ? `<p class="note mt8">${requirement} $1 = £${fx()}.</p>` : '');
}

function dealSliderMax(role) {
  // Accommodate high targets, retaining a usable physical step for realistic volumes.
  const { deals, needed } = incomeScenario(role, null, false);
  return Math.max(10, deals * 2, Math.min(needed || 0, 250));
}

function monthlyScenarioPanel() {
  const role = state.sales.role, active = state.sales.active;
  if (!active) return '';
  const s = incomeScenario(role);
  const buttons = active ? ['setter', 'closer'].map(key =>
    `<button data-act="sim-role" data-role="${key}" aria-pressed="${key === role}">${cap(key)}</button>`).join('') : '';
  return card('Sales · '+mkLabel(monthKey(Date.now())),
    `<div data-sim="income" data-role="${role}">
      ${active ? `<div class="scenario-heading">
        <div class="scenario-toggle">${buttons}</div>
        <div class="scenario-caption">Deals <b data-sim-count>${s.deals}</b></div>
      </div>${scenarioControls('Deals per month', s.deals, dealSliderMax(role))}` : ''}
      ${s.bonus?'<label class="scenario-check"><input type="checkbox" checked> Include estimated net bonus due this month</label>':''}
      <div data-sim-result aria-live="polite">${monthlyResult(role, s.deals, true)}</div>
    </div>`, { cls: 'insight-panel' });
}

function updateScenario(el) {
  const panel = el.closest('[data-sim]');
  const slider = panel.querySelector('input[type=range]');
  const value = slider ? Number(slider.value) : 0;
  if (slider) {
    panel.querySelector('[data-sim-count]').textContent = value;
    panel.querySelector('[data-step="-1"]').disabled = value <= 0;
    panel.querySelector('[data-step="1"]').disabled = value >= Number(slider.max);
  }
  panel.querySelector('[data-sim-result]').innerHTML = panel.dataset.sim === 'bonus' ?
    bonusResult(gartnerNow(), value) :
    monthlyResult(panel.dataset.role, value, panel.querySelector('[type=checkbox]')?.checked ?? true);
}

/* ---------- review ---------- */
function patternComparison(question, groups, captions, units='day') {
  const rating = units==='day';
  const delta = +(groups[1].mean-groups[0].mean).toFixed(1);
  const summary = Math.abs(delta) < .2 ? 'Very similar averages' :
    `${Math.abs(delta).toFixed(1)} ${rating?'points higher':'more sessions per week'} ${captions[delta>0?1:0]}`;
  return `<div class="pattern-comparison"><h3>${question}</h3>
    <div class="pattern-values">${groups.map(g=>`<div><span>${g.label}</span>
    <b>${g.mean.toFixed(1)}<small>${rating?' / 5':' / wk'}</small></b>
    <small>${plural(g.n,rating?'rated day':'week')}</small></div>`).join('')}</div>
    <div class="pattern-summary">${summary}</div></div>`;
}
function patternDetails(pillar, through) {
  const data = correlationInsights(pillar, through);
  const sport = pillar==='gym'?'gym':'BJJ';
  const spacing = labSpacing(pillar,data.end);
  const labels = ['After a gap','Back to back'];
  let html = `<div class="pattern-intro">${plural(data.rated,'rated '+sport+' day')} · 120 days to ${fmtDate(data.end-1)}</div>`;
  const spacingReady=spacing.every(g=>g.mean!=null);
  if (spacingReady) {
    html+=patternComparison('Do you rate '+sport+' higher after a day off?',
      spacing.map((g,i)=>({...g,label:labels[i]})),['after a day with no training logged','on consecutive training days']);
  } else {
    html+=`<div class="pattern-empty"><b>Compare back-to-back training</b><p>Rate ${sport} sessions to compare how they feel after a day off and after another training day.</p>
      ${spacing.map((g,i)=>`<div><span>${labels[i]}</span><b>${Math.min(g.n,4)} / 4</b></div>`).join('')}</div>`;
  }
  const pending=[];
  for (const c of data.comparisons) {
    const sleep=c.key==='sleep';
    if (c.ready) html+=patternComparison(`How did ${sleep?'sleep':'energy'} line up with your ${sport} ratings?`,
      c.groups,sleep?['with less than 7 hours','with at least 7 hours']:['on lower-energy days','on higher-energy days']);
    else pending.push(c);
  }
  if (data.linked) {
    html+=patternComparison('How much BJJ did you log each week?',
      data.linked.map((g,i)=>({...g,label:i?'Gym target met':'Below gym target'})),
      ['below your gym target','when you met your gym target'],'week');
  }
  if (pending.length) {
    const names=pending.map(c=>c.key).join(' and ');
    html+=`<div class="pattern-pending"><b>Compare ${names}</b>
      <p>Log ${names} on days you rate ${sport}. Each comparison needs four days on each side.</p>
      ${pending.map(c=>`<div class="pattern-progress">${c.groups.map(g=>`<span>${g.label} <b>${Math.min(g.n,4)}/4</b></span>`).join('')}</div>`).join('')}
      <button class="btn sm ghost" data-act="checkin">Today’s check-in ${icon('arrow-right')}</button></div>`;
  }
  const show = spacingReady || data.linked || data.comparisons.some(c=>c.ready);
  return html + `<details class="phone-info"><summary>How to read these comparisons</summary>
    <p>One daily average per sport. The previous day includes gym and BJJ. Missing logs can look like days off.</p>
    ${data.linked?'<p>The BJJ comparison uses the last 12 full weeks with at least one gym session in each included week.</p>':''}
    ${show?'<p>These comparisons cannot establish cause. Session difficulty and missing entries can affect the averages.</p>':''}</details>`;
}

function patternsPanel() {
  const through = Math.min(periodRange(ui.reviewKind, ui.reviewAnchor).end - 1, Date.now());
  const end = localMidnight(through, 1);
  const pillar = ui.patternArea || (ratingDays('bjj', end).length > ratingDays('gym', end).length ? 'bjj' : 'gym');
  const controls = ['gym', 'bjj'].map(area =>
    `<button data-act="insight-area" data-area="${area}" aria-pressed="${area === pillar}">${area === 'gym' ? 'Gym' : 'BJJ'}</button>`).join('');
  return card('Patterns', `<div data-patterns="${through}">${patternDetails(pillar, through)}</div>`,
    { cls: 'insight-panel patterns', right: '<div class="scenario-toggle">' + controls + '</div>' });
}

function registerInsights() {
  ACTIONS['sim-step'] = el => {
    const slider = el.parentElement.querySelector('input[type=range]');
    slider.value = Number(slider.value) + Number(el.dataset.step);
    updateScenario(el);
  };
  ACTIONS['sim-role'] = el => {
    const panel = el.closest('[data-sim]'), role = el.dataset.role;
    if (panel.dataset.role === role) return;
    panel.dataset.role = role;
    panel.querySelectorAll('button[data-role]').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
    const slider = panel.querySelector('input[type=range]');
    slider.max = dealSliderMax(role);
    slider.value = incomeScenario(role).deals;
    updateScenario(el);
  };
  ACTIONS['insight-area'] = el => {
    const card = el.closest('.insight-panel');
    card.querySelectorAll('[data-area]').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
    const panel = card.querySelector('[data-patterns]');
    ui.patternArea=el.dataset.area;
    panel.innerHTML = patternDetails(ui.patternArea, Number(panel.dataset.patterns));
  };
  document.addEventListener('input', e => {
    if (e.target.matches('[data-sim] input')) updateScenario(e.target);
  });
}
