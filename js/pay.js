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
  return card(null,`<div class="toggle sales-toggle"><div><b>Remote sales</b><small>${on?'Counts closes, commission and a weekly target.':'Off. Your closes are saved, and sales stays out of your score, reviews, goals and charts.'}</small></div>
    ${draftSwitch('sales','Remote sales',on,'toggle-sales')}</div>`,{cls:'sales-card'});
}

function meetingStep(mk, n = meetingsInMonth(mk)) {
  const button = delta=>`<button data-act="step-meeting" data-month="${mk}" data-d="${delta}" aria-label="${delta<0?'Subtract':'Add'} one meeting for ${mkLabel(mk)}" ${delta<0&&!n?'disabled':''}>${icon(delta<0?'minus':'plus')}</button>`;
  return `<div class="meeting-step">${button(-1)}<output aria-label="Meetings for ${mkLabel(mk)}">${n}</output>${button(1)}</div>`;
}

/* The ribbon climbs where the payout steps up. Past today it turns to glass,
   so dragging along it answers "what if I book more?" */
function gartnerLadder(g) {
  const n = Math.max(g.maxMeetings, g.count), days = capitalWorkdays(Date.now(), quarterBounds(g.key).end);
  const steps = Object.fromEntries(g.steps.map(s => [s.meetings, s]));
  const items = Array.from({length:n}, (_, i) => {
    const at = i+1, q = meetingScenario(g, at-g.count), step = steps[at];
    const net = at <= g.count ? g.onTarget * payoutPct(at*100/g.qTarget) / 100 * (state.career.gartner.takeHome ?? 100) / 100 : q.net;
    const pay = payoutPct(at*100/g.qTarget), more = at-g.count;
    const line = more <= 0 ? `You are past this. ${pay ? pay+'% payout from here.' : 'No bonus below 100%.'}` :
      `${pay ? pay+'% payout' : 'No bonus yet'}, ${q.netGain > 0 ? gbp2(q.netGain)+' more than now' : 'same as now'}. ${more} more ${more===1?'meeting':'meetings'} in ${plural(days,'weekday')}.`;
    return {value: pay, hit: at <= g.count, ghost: at > g.count, flag: step ? step.pay+'%' : '', name: at+' meetings', text: gbp2(net)+'. '+line,
      read:{label:`If you finish on ${at}`, value:gbp2(net), line}};
  });
  return skyline('ladder', items, {now: Math.max(0, g.count-1), kind:'ladder', max:150, thick:34, top:52, bottom:38, label:'What a different number of meetings would pay'});
}
function gartnerView() {
  const g = gartnerNow(), mk = monthKey(Date.now()), q = capitalQuarter();
  const line = g.next ? `${g.count} of ${g.qTarget} meetings. ${g.next.meetings-g.count} more lifts it to ${g.next.pay}%, worth ${gbp2(q.netGain)}${g.pay?' extra':''}.` : `${g.count} meetings. You are at the 150% cap.`;
  let h = roomField({
    top: moneyPivot(),
    read: {label:`${g.label} bonus, paid ${mkLong(g.payMonth)}`, value:gbp2(g.takeHome), line},
    picture: gartnerLadder(g), axis:`<p class="field-note">Each dot is a meeting. Drag along to see what more would pay.</p>`,
  });
  h += '<div class="content">' + card('Meetings',g.monthly.map(m=>`<div class="meeting-line">
    <button data-act="open-month" data-month="${m.mk}"><b>${mkLong(m.mk).split(' ')[0]}</b>
    <small>${m.future?'Booked ahead':m.count>=g.target?'Target met':plural(g.target-m.count,'meeting')+' short of '+g.target}</small></button>
    ${meetingStep(m.mk,m.count)}</div>`).join(''),{cls:'meeting-card',right:sectionLink('log:meeting','All months')});
  h += capitalPanel('gartner');
  const hist = gartnerHistory().filter(q=>q.key!==g.key);
  if (hist.length) h+=card('Past quarters',hist.map(q=>lineItem(`data-act="open-month" data-month="${q.months[2]}"`,q.label,`${q.count} of ${q.qTarget} meetings, ${q.pay}% payout`,cashLabel(q.takeHome),mkLabel(q.payMonth))).join(''));
  h += card('How it pays',`<div class="tiers">${g.steps.map(t=>`<div class="tier ${t.pay<=g.pay?'met':''}"><b>${t.pay}%</b><span>${t.meetings} meetings</span><small>${gbp(g.onTarget*t.pay/100*(state.career.gartner.takeHome??100)/100,true)} kept</small></div>`).join('')}</div>
    <p class="note">On target pays ${gbp2(g.onTarget)} before deductions, and the estimate keeps ${state.career.gartner.takeHome}%. Nothing is paid below 100%. Change the numbers in Settings.</p>`);
  return h + '</div>';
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
