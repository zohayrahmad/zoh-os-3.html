/* Receipt history, milestone pay and fast editing of monthly meeting counts. */
function cashLabel(value) {
  return capitalPence(value) % 100 ? gbp2(value) : gbp(value,true);
}
function yearReceipt() {
  const now = new Date().getFullYear();
  const r = receivedInYear(ui.receiptYear ?? now);
  return `<div class="receipt">
    <div aria-live="polite"><small>Take-home received</small>
      <b>${r.months ? cashLabel(r.total) : 'No entries'}</b>${r.months?`<small> ${r.months}/12 months</small>`:''}</div>
    <div class="pay-nav">
      <button data-act="receipt-year" data-d="-1" aria-label="Previous year" ${r.year<=1900?'disabled':''}>${icon('left')}</button>
      <b>${r.year}</b>
      <button data-act="receipt-year" data-d="1" aria-label="Next year" ${r.year>=now?'disabled':''}>${icon('right')}</button>
    </div></div>`;
}

function salesPreference() {
  const on = state.sales.active;
  return card(null,`<div class="sales-toggle"><div>${icon('sales')}</div>
    <div><b>Remote sales</b><small>${on?'On · tracking closes and commission':'Off · saved closes kept'}</small></div>
    ${draftSwitch('sales','Remote sales',on,'toggle-sales')}</div>`,{cls:'sales-card'});
}

function payOutlook() {
  const mk = monthKey(Date.now());
  // The last completed quarter can still be waiting for its pay month.
  const quarters = [-1,0].map(d=>quarterBonus(addQuarters(quarterOf().key,d)))
    .filter(q=>q.payMonth>=mk && !incomeFor(q.payMonth));
  if (!quarters.length) return '';
  const first = quarters.find(q=>q.pay>0) || quarters[0];
  const rows = quarters.map(q=>`<div class="pay-line"><span>${q.label}<small>${q.pay}% payout</small></span>
    <span>${mkLabel(q.payMonth)}<small>${q.count} meetings</small></span>
    <b>${cashLabel(q.takeHome)}</b></div>`).join('');
  return `<details class="phone-info outlook"><summary>${icon('calendar')}${mkLabel(first.payMonth)} bonus <b>${cashLabel(first.takeHome)} est.</b></summary>
    ${rows}<p>Estimated pay with base · ${quarters.map(q=>mkLabel(q.payMonth)+' '+cashLabel(state.money.baseMonthly+q.takeHome)).join(' · ')}</p><p>Based on meetings logged so far and ${state.career.gartner.takeHome}% take-home. Paid two months after quarter end. Add the actual payment to Income when it arrives.</p>
    <button class="card-link" data-act="goto:money:gartner">See Gartner milestones ${icon('right')}</button></details>`;
}

function meetingStep(mk, n = meetingsInMonth(mk)) {
  const button = delta=>`<button data-act="step-meeting" data-month="${mk}" data-d="${delta}" aria-label="${delta<0?'Subtract':'Add'} one meeting for ${mkLabel(mk)}" ${delta<0&&!n?'disabled':''}>${icon(delta<0?'minus':'plus')}</button>`;
  return `<div class="meeting-step">${button(-1)}<output aria-label="Meetings for ${mkLabel(mk)}">${n}</output>${button(1)}</div>`;
}

function gartnerView() {
  const g = gartnerNow(), mk = monthKey(Date.now());
  const steps = g.steps.map(t=>{
    const hit = t.pay<=g.pay;
    return `<div class="tier ${hit?'met':g.next===t?'upcoming':''}">
      <span>${t.at}% target</span><b>${t.meetings} <small>mtgs</small></b>
      <div>${hit?icon('check'):''}${t.pay}% pay</div></div>`;
  }).join('');
  let h = card(null,`<div class="pay-header"><span>${g.label} · est. take-home</span><span>${icon('calendar')}${mkLabel(g.payMonth)}</span></div>
    <strong>${gbp2(g.takeHome)}</strong><div class="pay-gross">${gbp2(g.amount)} gross · ${state.career.gartner.takeHome}% kept</div>
    <div class="tier-header"><b>${g.count} / ${g.qTarget} meetings</b><span>${+(g.att.toFixed(1))}% attained</span></div>
    <div class="tiers">${steps}</div>
    <div class="tier-foot">${g.pay ? `${g.pay}% payout${g.next?' until you reach '+g.next.meetings+' meetings':' · maximum reached'}` : 'No bonus below 100% of target'}</div>`,{cls:'pay-hero'});
  h += card('Meetings',g.monthly.map(m=>`<div class="meeting-line">
    <button data-act="open-month" data-month="${m.mk}"><b>${mkLabel(m.mk)}</b>
    <small>${m.future?'Booked ahead':m.mk===mk?'This month':m.count>=g.target?'Target met':plural(g.target-m.count,'meeting')+' short'}</small></button>
    ${meetingStep(m.mk,m.count)}</div>`).join(''),{cls:'meeting-card',
    right:`<button class="btn sm ghost" data-act="log:meeting">${icon('calendar-days')} All months</button>`});
  h += capitalPanel('gartner') + SIDE + insightPanel('gartner');
  const hist = gartnerHistory().filter(q=>q.key!==g.key);
  if (hist.length) h+=card('Past quarters',hist.map(q=>`<button class="pay-line pay-history" data-act="open-month" data-month="${q.months[2]}">
    <span>${q.label}<small>${q.count} / ${q.qTarget} meetings</small></span>
    <span>${q.pay}%<small>payout</small></span>
    <b>${cashLabel(q.takeHome)}<small>${mkLabel(q.payMonth)}</small></b></button>`).join('')+
    '<p class="note small mt8">Estimated take-home by pay month. Tap a quarter to edit meetings.</p>');
  return h;
}

function meetingSheet() {
  if (!validMeetingMonth(draft.month)) draft.month=GARTNER_JOIN;
  const mk = draft.month, now = monthKey(Date.now()), year = Number(mk.slice(0,4));
  const changeYear = n=>`<button data-act="meeting-year" data-d="${n}" aria-label="${n<0?'Previous':'Next'} year" ${n<0?year<=2026?'disabled':'':year>=2100?'disabled':''}>${icon(n<0?'left':'right')}</button>`;
  const options = MONTHS.map((label,i)=>{
    const key=year+'-'+String(i+1).padStart(2,'0');
    if (!validMeetingMonth(key)) return '';
    const n = meetingsInMonth(key);
    return `<button data-act="choose-month" data-v="${key}" aria-pressed="${mk===key}" aria-label="${label} ${plural(n,'meeting')} in ${year}">
      ${label} <small>${n||'–'}</small></button>`;
  }).join('');
  const batch = draft.batch || draft.count>1;
  return sheetHead('Gartner meetings','log-menu') + `<div class="meeting-menu">
    <div class="pay-nav">${changeYear(-1)}<b>${year}</b>${changeYear(1)}
    <button class="jump-now" data-act="choose-month" data-v="${now}" ${now===mk?'disabled':''}>This month</button></div>
    <div class="month-grid">${options}</div>
    <div class="meeting-line"><div><b>${mkLabel(mk)}</b><small>${mk>now?'Booked ahead':'Target · '+state.career.target}</small></div>${meetingStep(mk)}</div>
    <p class="note">${mk>now?'Bookings count towards your bonus when this month begins.':'Each tap saves immediately. Use Undo to reverse it.'}</p>
    ${batch ? draftStepper('count','Meetings to add','var(--career)',1,50)+foot('Add '+plural(draft.count,'meeting')) : `<div class="meeting-actions"><button class="btn line" data-act="meeting-batch">Add several</button><button class="btn" data-act="sheet-close">Done</button></div>`}</div>`;
}

function addMeetings(mk,count) {
  const date = mk===monthKey(Date.now()) ? Date.now() : monthBounds(mk).start+DAY/2;
  for (let i=0;i<count;i++) state.career.meetings.push({id:uid('mtg'), date, notes:''});
}
function adjustMeeting(mk,delta) {
  if (!validMeetingMonth(mk) || ![-1,1].includes(delta)) return;
  const records = state.career.meetings.filter(m=>monthKey(m.date)===mk);
  if (!records.length && delta<0) return;
  if (commit(mkLabel(mk)+' · '+plural(records.length+delta,'meeting'),()=>{
    if (delta>0) addMeetings(mk,1);
    else {
      const last=records.reduce((a,b)=>b.date>=a.date?b:a);
      state.career.meetings.splice(state.career.meetings.indexOf(last),1);
    }
  })) {
    if (draft?.kind==='meeting') rerenderSheet();
    else document.querySelector(`.screen.active [data-act="step-meeting"][data-month="${mk}"][data-d="${delta}"]:enabled`)?.focus({preventScroll:true});
  }
}

function registerPay() {
  function selectMonth(mk) {
    if (!validMeetingMonth(mk)) return;
    draft.month=mk;
    rerenderSheet();
  }
  Object.assign(ACTIONS,{
    'open-month':el=>openDraft({...newDraft('meeting'),month:el.dataset.month}),
    'choose-month':el=>selectMonth(el.dataset.v),
    'meeting-year':el=>{
      const next=addMonthsMk(draft.month,12*Number(el.dataset.d));
      selectMonth(next<GARTNER_JOIN?GARTNER_JOIN:next);
    },
    'meeting-batch':()=>{draft.batch=true;rerenderSheet();},
    'step-meeting':el=>adjustMeeting(el.dataset.month,Number(el.dataset.d)),
    'receipt-year':el=>{
      const now=new Date().getFullYear();
      ui.receiptYear=Math.min(now,Math.max(1900,(ui.receiptYear??now)+Number(el.dataset.d)));
      const row=el.closest('.receipt');
      row.outerHTML=yearReceipt();
    },
  });
}
