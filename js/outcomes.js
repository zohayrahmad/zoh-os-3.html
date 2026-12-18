function openGoal(id, updating=false) {
  const g=id==null ? null : outcomeFor(id), o=g?.outcome;
  if (id!=null&&!g) return toast('Goal unavailable');
  const mk = monthKey(Date.now());
  const current = o?.metric==='manual' ? outcomeFacts(o).current : 0;
  openDraft({kind:'goal',id:g?.id,name:g?.name||'',locked:!!g?.locked,metric:o?.metric||'',
    start:o?.start||mk+'-01',due:o?.due||dayKey(monthBounds(mk).end-1),
    target:o?.target??'',current,unit:o?.unit||'',updating:updating && o?.metric==='manual'});
}
function outcomeInput(d) {
  return field('Current total'+(d.unit?' ('+esc(d.unit)+')':''),
    fNum('current',d.current,'required min="0" step="0.01" max="1000000000000"'));
}
function outcomeEditor() {
  const d=draft, g=outcomeFor(d.id), m=OUTCOME_METRICS[d.metric];
  const locked=!!(g?.locked&&d.locked&&!d.linkOnly);
  if (d.updating) return sheetHead('Update total')+
    '<div class="note">'+esc(g.name)+'</div>'+outcomeInput(d)+
    '<p class="note">Enter the full total. A second update today replaces today’s reading.</p>'+
    '<div class="sheet-foot"><button class="btn block" data-act="goal-save">Save total</button></div>';
  let form=sheetHead(g?'Edit goal':'Add goal');
  if(!m&&g?.previousOutcome&&!locked) form+='<button class="btn ghost block" data-act="goal-reconnect">'+icon('link')+' Reconnect '+OUTCOME_METRICS[g.previousOutcome.metric].label.toLowerCase()+'</button>';
  form+=field('Goal',fInput('name',d.name,'required maxlength="240" placeholder="e.g. Reach 50 mat hours"'+(locked||d.linkOnly?' readonly':'')));
  const options = [['','Personal milestone'],...Object.entries(OUTCOME_METRICS).filter(([k])=>!salesMetricPaused(k)||d.metric===k).map(([key,m])=>[key,m.label+(m.currency?' ('+m.currency+')':'')])];
  form+=field('Measure with',`<select class="select" data-f="metric" ${locked?'disabled':''}>${options.map(([key,label])=>
    `<option value="${key}" ${d.metric===key?'selected':''}>${label}</option>`).join('')}</select>`);
  if (m) {
    const attr=locked?' readonly':'';
    if (d.metric==='manual') form+=field('Unit',fInput('unit',d.unit,'maxlength="30" placeholder="e.g. chapters"'+attr));
    form+=field('Target'+(m.currency?' ('+m.currency+')':''),
      fNum('target',d.target,`required min="${m.count?1:0.01}" step="${m.count?1:0.01}" max="1000000000000"${attr}`));
    if (d.metric==='manual') form+=outcomeInput(d);
    const dates=m.monthly?'month':'date';
    const periodInput=(k,text)=>field(text,fInput(k,m.monthly?d[k].slice(0,7):d[k],`type="${dates}" min="1900-01${m.monthly?'':'-01'}" max="2100-12${m.monthly?'':'-31'}" required${attr}`));
    form+=`<div class="oc-period">${periodInput('start','From')}${periodInput('due','Through')}</div>`;
    form+=`<p class="note">${m.monthly?'Includes every calendar month selected.':d.metric==='manual'?'Record the full total for today, including any earlier progress.':'Updates automatically from your logs. Both dates are included.'}</p>`;
    if (!locked) form+=`<div class="oc-presets">${[['month','This month'],['quarter','This quarter'],['year','This year']].map(([v,label])=>
      `<button class="chip" data-act="goal-window" data-v="${v}">${label}</button>`).join('')}</div>`;
  } else form+='<p class="note">Choose a metric to count your progress automatically, or mark a milestone when you reach it.</p>';
  if(d.linkOnly) form+='<p class="note mt12">Suggested from the goal name. Check the target and choose your own deadline. Saving leaves the goal’s lock unchanged.</p>';
  else form+=`<div class="toggle"><span>Lock goal</span>${draftSwitch('locked','Lock goal',d.locked)}</div>`;
  if (locked) form+='<p class="note">Unlock to edit the measure or delete this goal.</p>';
  form+=`<div class="sheet-foot"><button class="btn block" data-act="goal-save">${g?'Save changes':'Add goal'}</button></div>`;
  if (g) form+=`<button class="btn block ghost mt8" data-act="goal-toggle" data-id="${esc(g.id)}">${g.done?'Reopen goal':'Mark achieved'}</button>`;
  if (g&&!d.locked&&!g.locked) form+=`<button class="btn block danger mt8" data-act="goal-delete" data-id="${esc(g.id)}">Delete goal</button>`;
  return form;
}
function outcomeWindow(period) {
  const now=Date.now(), quarter=quarterBounds(quarterOf(now).key);
  const {start,end}=period==='quarter'?quarter:period==='year'?
    {start:new Date(new Date(now).getFullYear(),0,1).getTime(),end:new Date(new Date(now).getFullYear()+1,0,1).getTime()}:monthBounds(monthKey(now));
  draft.start=dayKey(start); draft.due=dayKey(end-1); rerenderSheet();
}
function saveOutcome() {
  const d=draft, g=outcomeFor(d.id), m=OUTCOME_METRICS[d.metric];
  if (d.id!=null&&!g) return toast('Goal unavailable');
  if (!d.name.trim()) return draftIssue('Enter a goal.','name');
  const locked=g?.locked&&d.locked&&!d.linkOnly;
  if(locked&&g.outcome?.metric==='manual'){
    Object.assign(d,{metric:'manual',name:g.name,target:g.outcome.target,start:g.outcome.start,due:g.outcome.due,unit:g.outcome.unit||''});
  }
  let measure = d.reconnect ? g?.previousOutcome : g?.outcome;
  if ((!locked || d.metric==='manual') && m) {
    const bounds=m.monthly ? {start:d.start.slice(0,7)+'-01',due:isMonthKey(d.due.slice(0,7))?dayKey(monthBounds(d.due.slice(0,7)).end-1):''} : d;
    if (!isDateKey(bounds.start)) return draftIssue('Choose a start date.','start');
    if (!isDateKey(bounds.due) || bounds.due<bounds.start) return draftIssue('Choose an end on or after the start.','due');
    if (!isFormNumber(d.target,m.count?1:0.01,1e12,m.count?1:0.01)) return draftIssue(m.count?'Enter a positive whole target.':'Enter a positive target with up to two decimals.','target');
    measure={...measure,metric:d.metric,target:Number(d.target),start:bounds.start,due:bounds.due};
    if (d.metric==='manual') {
      if (!isFormNumber(d.current,0,1e12,0.01)) return draftIssue('Enter a total of zero or more.','current');
      const previous=d.reconnect?g?.previousOutcome:g?.outcome;
      const oldValue=previous?.metric==='manual'?outcomeFacts(previous).current:0;
      const changed=Number(d.current)!==oldValue || d.updating;
      if (changed && (measure.start>todayIso() || measure.due<todayIso())) return draftIssue('Include today in the dates to record a new total.','due');
      measure.unit=d.unit.trim();
      if (changed) measure.readings={...measure.readings,[todayIso()]:Number(d.current)};
    }
  } else if (!locked && !m) {
    if (g?.outcome && !confirm('Disconnect this measure? You can reconnect it later.')) return;
    measure=null;
  }
  const result=commit(d.updating?'Total updated':g?'Goal updated':'Goal added',()=>{
    const item=g||{id:uid('goal'),done:false,hitDate:null};
    if (!locked && !d.linkOnly) item.name=d.name.trim();
    item.locked=d.locked;
    if (measure) {
      item.outcome=measure;
      if (d.reconnect) delete item.previousOutcome;
    }
    else if (item.outcome) { item.previousOutcome=item.outcome; delete item.outcome; }
    if (!g) state.legacy.items.push(item);
  });
  if (result!==false) closeSheet();
}
function toggleOutcome(el) {
  const g=outcomeFor(el.dataset.id);
  if (!g || (draft?.kind==='goal'&&!mayDiscardForm())) return;
  if (!g.done && g.outcome && !outcomeFacts(g.outcome).reached && !confirm('Mark achieved before the measured target has been reached?')) return;
  const result=commit(g.done?'Goal reopened':'Goal achieved',()=>{
    g.done=!g.done;
    g.hitDate=g.done?Date.now():null;
  });
  if (result!==false && draft?.kind==='goal') closeSheet();
}
function deleteOutcome(el) {
  const g=outcomeFor(el.dataset.id);
  if (!g) return;
  if (g.locked) return toast('Unlock before deleting');
  if (!confirm('Delete this goal? Other logs will be kept.')) return;
  if (commit('Goal deleted',()=>{state.legacy.items=state.legacy.items.filter(item=>item!==g);})!==false) closeSheet();
}
function registerOutcomes() {
  SHEETS.goal=outcomeEditor;
  Object.assign(ACTIONS,{
    'goal-add':()=>openGoal(),'add-legacy':()=>openGoal(),
    'goal-edit':el=>openGoal(el.dataset.id),
    'goal-update':el=>openGoal(el.dataset.id,true),
    'goal-measure':el=>openGoal(el.dataset.id),
    'goal-suggest':el=>{
      const g=outcomeFor(el.dataset.id), hint=goalHint(g);
      if(!hint || !hint.metric || g.outcome)return;
      if(g.locked&&!confirm('Configure a measure for this locked goal? The name stays locked. Review the target and dates before saving.'))return;
      openGoal(g.id);
      Object.assign(draft,{metric:hint.metric,target:hint.target,unit:hint.unit||'',linkOnly:true,
        start:hint.metric==='income'?(incomesSorted()[0]?.monthKey||monthKey(Date.now()))+'-01':todayIso(),
        due:dayKey(monthBounds(addMonthsMk(monthKey(Date.now()),3)).end-1)});
      rerenderSheet();
    },
    'goal-reconnect':()=>{
      const o=outcomeFor(draft.id)?.previousOutcome;
      if (!o) return;
      Object.assign(draft,{reconnect:true,metric:o.metric,target:o.target,start:o.start,due:o.due,
        current:o.metric==='manual'?outcomeFacts(o).current:0,unit:o.unit||''});
      rerenderSheet();
    },
    'goal-window':el=>outcomeWindow(el.dataset.v),
    'goal-save':saveOutcome,'goal-delete':deleteOutcome,'goal-toggle':toggleOutcome,
  });
  document.addEventListener('change',e=>{
    if (draft?.kind!=='goal'||e.target.dataset.f!=='metric') return;
    const existing=outcomeFor(draft.id)?.outcome;
    if(draft.start.length===7) draft.start+='-01';
    if(isMonthKey(draft.due)) draft.due=dayKey(monthBounds(draft.due).end-1);
    draft.target=existing?.metric===draft.metric?existing.target:'';
    rerenderSheet();
  });
}

/* Measures derive from the original log records, never copied counters. */
const OUTCOME_METRICS = {
  gym:       {label:'Gym sessions',unit:'sessions',count:true,action:'log:gym',cta:'Log gym'},
  bjj:       {label:'BJJ sessions',unit:'sessions',count:true,action:'log:bjj',cta:'Log BJJ'},
  hours:     {label:'BJJ mat hours',unit:'hours',action:'log:bjj',cta:'Log BJJ'},
  meetings:  {label:'Gartner meetings',unit:'meetings',count:true,monthly:true,action:'log:meeting',cta:'Log meeting'},
  sales:     {label:'Sales closed',unit:'closes',count:true,action:'log:close',cta:'Log close'},
  cash:      {label:'Cash collected',currency:'$',action:'log:close',cta:'Log close'},
  portfolio: {label:'Portfolio value',currency:'£',action:'portfolio',cta:'Update value'},
  income:    {label:'Best monthly income',currency:'£',monthly:true,action:'log:income',cta:'Log income'},
  manual:    {label:'Custom total',action:'goal-update',cta:'Update total'},
};
function validateOutcomes(s) {
  for (const g of s.legacy.items) {
    for (const o of [g.outcome,g.previousOutcome]) {
      if (o==null) continue;
      requireValid(isRecord(o) && isText(o.metric) && Object.hasOwn(OUTCOME_METRICS,o.metric)
        && isDateKey(o.start) && isDateKey(o.due) && o.start<=o.due
        && isValue(o.target,0.01) && Math.round(o.target*100)/100===o.target && (!OUTCOME_METRICS[o.metric].count||Number.isInteger(o.target))
        && optional(o.unit,x=>isText(x)&&x.length<=30),'goal measure');
      if (o.readings!=null) {
        requireValid(isRecord(o.readings),'manual totals');
        for (const [day,v] of Object.entries(o.readings)) requireValid(isDateKey(day)&&isValue(v),'manual total');
      }
    }
  }
}
function outcomeFor(id) { return id==null ? null : state.legacy.items.find(g=>String(g.id)===String(id)); }
function outcomeAmount(o,n,short=false) {
  const m=OUTCOME_METRICS[o.metric],unit=o.metric==='manual'?o.unit:m.unit,v=Math.round(n*100)/100;
  return (m.currency||'')+v.toLocaleString('en-GB',{maximumFractionDigits:2})+
    (!short&&unit?' '+(v===1&&m.unit?unit.slice(0,-1):unit):'');
}
function outcomeDay(d) { return calendarIndex(dateInputToTs(d)); }
function outcomeFacts(o,now=Date.now()) {
  const m=OUTCOME_METRICS[o.metric], today=dayKey(now);
  const start=m.monthly?o.start.slice(0,7)+'-01':o.start;
  const due=m.monthly?dayKey(monthBounds(o.due.slice(0,7)).end-1):o.due;
  const until=due<today?due:today;
  const from=localMidnight(dateInputToTs(start)),to=localMidnight(dateInputToTs(until),1);
  const span=outcomeDay(due)-outcomeDay(start)+1, days=outcomeDay(due)-outcomeDay(today)+1;
  const elapsed=Math.max(0,Math.min(span,span-days));
  let observations=[],amount=0,latest=null,estimated=0,source='',factor=()=>1;
  if (today>=start) switch(o.metric) {
    case 'gym': observations=gymIn(from,to); break;
    case 'bjj':
    case 'hours':
      observations=bjjIn(from,to);
      if(o.metric==='hours') {
        factor=s=>s.minutes/60;
        estimated=observations.filter(s=>s.estimated).length;
      }
      break;
    case 'sales':
    case 'cash':
      observations=closesIn(from,to);
      if(o.metric==='cash') factor=s=>s.cash;
      break;
    case 'meetings':
      observations=state.career.meetings.filter(r=>monthKey(r.date)>=start.slice(0,7)&&monthKey(r.date)<=until.slice(0,7));
      break;
    case 'income': {
      const entries=state.money.incomes.filter(i=>i.monthKey>=start.slice(0,7)&&i.monthKey<=until.slice(0,7));
      const best=entries.sort((a,b)=>incomeTotal(b)-incomeTotal(a))[0];
      if(best) {amount=incomeTotal(best);source=mkLabel(best.monthKey);}
      break;
    }
    case 'portfolio': {
      const record=state.money.portfolioHistory.filter(r=>r.date<to).sort((a,b)=>a.date-b.date).at(-1);
      if(record){latest=dayKey(record.date); amount=record.value;}
      if(days>0){amount=state.money.portfolio;source='Current value';}
      break;
    }
    case 'manual': {
      latest=Object.keys(o.readings||{}).filter(d=>d>=start&&d<=until).sort().at(-1);
      if(latest)amount=o.readings[latest];
      break;
    }
  }
  if(observations.length) amount=sum(observations,factor);
  const current=Math.round(amount*1e8)/1e8, remaining=Math.max(0,Math.round((o.target-current)*1e8)/1e8);
  const cumulative=!['portfolio','income'].includes(o.metric),share=clamp01(current/o.target),pace=elapsed/span;
  const past=days<1,pending=today<start,reached=remaining===0;
  const expected=cumulative&&!pending?(m.count?Math.floor(o.target*pace):Math.round(o.target*pace*100)/100):null;
  const behind=!reached&&(past||(expected>current&&elapsed>=Math.min(3,span)&&(expected-current)/o.target>=.025));
  // Use complete calendar days only. Backfilled monthly data and isolated
  // balances are not suitable evidence for estimating a daily rate.
  const windowDays=Math.min(28,elapsed);
  let recent=null,projection=null;
  if(!m.monthly&&!past&&windowDays>=14&&observations.length){
    const sample=inRange(observations,localMidnight(now,-windowDays),localMidnight(now));
    const dates=[...new Set(sample.map(s=>dayKey(s.date)))].sort();
    if(dates.length>=4&&outcomeDay(dates.at(-1))-outcomeDay(dates[0])>=7&&outcomeDay(today)-outcomeDay(dates.at(-1))<=14){
      recent=sum(sample,factor)/windowDays;
      const needed=recent>0?Math.ceil(remaining/recent):Infinity;
      if(!reached&&needed<=3650)projection=dayKey(localMidnight(now,needed-1));
    }
  }
  const scale=m.count?1:100;
  const next=past||pending||!cumulative?null:Math.ceil(remaining/days*Math.min(7,days)*scale-1e-8)/scale;
  const slipping=!!(projection&&projection>due);
  const status=reached?'Target reached':past?'Period ended':pending?'Upcoming':days===1?'Due today':behind?'Behind pace':slipping?'Pace slowing':cumulative&&elapsed>=3?'On pace':'Tracking';
  return {m,start,due,days,span,today,current,source,remaining,latest,estimated,share,expected,behind,pace,reached,pending,past,windowDays,recent,projection,slipping,next,status};
}
function outcomeDirection(o,f) {
  const hours=n=>{
    const minutes=Math.ceil(n*60-1e-6);
    return [Math.floor(minutes/60)?Math.floor(minutes/60)+'h':'',minutes%60?minutes%60+' min':''].filter(Boolean).join(' ');
  };
  const gap=o.metric==='hours'?hours(f.remaining):outcomeAmount(o,f.remaining);
  if(f.reached)return 'Confirm the result to add it to your wins.';
  if(f.pending)return 'Starts '+fmtDate(dateInputToTs(f.start))+'.';
  if(f.past)return 'The deadline has passed. Review the window or adjust the target.';
  if(o.metric==='income')return f.source?gap+' above your best recorded month ('+f.source+').':'Log a monthly total to measure the gap.';
  if(o.metric==='portfolio')return gap+' to reach your target portfolio value.';
  if(['gym','bjj','hours'].includes(o.metric)){
    const {injuries,low}=trainingContext();
    if(injuries.length||low)return 'Review your recovery before trying to close the gap. Adjust the dates if needed.';
    if(['gym','bjj'].includes(o.metric)&&f.remaining>f.days)
      return gap+' left in '+plural(f.days,'day')+'. Consider extending the deadline instead of stacking sessions.';
  }
  if(f.days<=7)return gap+' left '+(f.days===1?'today.':'in '+f.days+' days.');
  if(f.m.count&&f.remaining/(f.days/7)<1)return gap+' in '+f.days+' days. That’s one every '+Math.floor(f.days/f.remaining)+' days.';
  const next=o.metric==='hours'?hours(f.remaining*7/f.days):outcomeAmount(o,f.next);
  return 'At a steady pace, aim for '+next+' over the next 7 days.';
}
function salesMetricPaused(key){
  return !state.sales.active && ['cash','sales'].includes(key);
}
function measuredOutcomes(){
  const rank=f=>f.reached?0:f.past?2:f.behind||f.slipping||f.days<=7?1:3;
  return state.legacy.items.filter(g=>!g.done&&g.outcome).map(g=>({g,f:outcomeFacts(g.outcome)}))
    .sort((a,b)=>rank(a.f)-rank(b.f)||a.f.days-b.f.days);
}
function outcomeSignal(){
  const {injuries,low}=trainingContext();
  const chosen=measuredOutcomes().find(({f,g})=>!salesMetricPaused(g.outcome.metric)&&!f.pending&&(
    f.reached||((f.behind||f.slipping||f.days<=7)&&(!['gym','bjj','hours'].includes(g.outcome.metric)||(!injuries.length&&!low)))
  ));
  if(!chosen)return null;
  const {g,f}=chosen;
  const progress=outcomeAmount(g.outcome,f.current,true)+' of '+outcomeAmount(g.outcome,g.outcome.target);
  return {title:g.name,detail:progress+'. '+outcomeDirection(g.outcome,f),action:'goal-edit',id:String(g.id),label:'Review goal'};
}

/* Each graduation marks a fraction of the target. The solid rule shows
   actual progress and the contrasting tick shows elapsed time. Stock values
   and monthly bests have no straight-line assumption. */
function outcomeScale(o,f) {
  const n=f.m.count&&o.target<=24 ? o.target : 32;
  const marker=f.expected!=null && f.pace>0 && f.pace<1;
  return `<div class="oc-scale" aria-hidden="true">
    <div style="width:${f.share*100}%"></div>
    ${Array.from({length:n-1},(_,i)=>`<i style="left:${(i+1)*100/n}%"></i>`).join('')}
    ${marker?`<b style="left:${f.pace*100}%"></b>`:''}
  </div>
  <div class="oc-meta"><span>${f.reached?100:Math.min(99,Math.round(f.share*100))}% reached</span>
    <span>${marker?'<i></i>'+Math.round(f.pace*100)+'% of time used':f.past?'Ended ':f.pending?'Starts ':'Due '}${marker?'':fmtDate(dateInputToTs(f.pending?f.start:f.due))}</span>
  </div>`;
}
function outcomeDetails(o,f) {
  const facts=[fmtDate(dateInputToTs(f.start))+' – '+fmtDate(dateInputToTs(f.due))];
  if(f.expected!=null&&!f.past) facts.push('A steady pace through yesterday would give '+outcomeAmount(o,f.expected)+'.');
  if(f.m.monthly) facts.push('Includes the selected calendar months in full. Entries may be backfilled.');
  if(o.metric==='income') facts.push(f.source?'Best month recorded in this period · '+f.source+'.':'No monthly income logged in this period.');
  if(o.metric==='portfolio') facts.push('Uses the latest recorded portfolio value available by the end of the period.');
  if(f.latest) facts.push('Last reading · '+fmtDate(dateInputToTs(f.latest)));
  if(o.metric==='hours'&&f.estimated) facts.push(plural(f.estimated,'session')+' at your default duration of '+state.bjj.sessionMinutes+' minutes.');
  if(f.projection) facts.push('At the average over the last '+f.windowDays+' complete days, you could reach the target around '+fmtDate(dateInputToTs(f.projection))+'. This assumes the same logging rate continues.');
  else if(!f.m.monthly&&!f.past&&!f.pending&&!f.reached&&o.metric!=='portfolio'&&o.metric!=='manual')
    facts.push('An estimate needs 14 complete days and activity on four days spanning at least a week, including one in the past fortnight.');
  const readings=o.metric==='manual'?Object.entries(o.readings||{}).filter(([d])=>d>=f.start&&d<=f.due&&d<=f.today).sort(([a],[b])=>b.localeCompare(a)):[];
  return `<details class="oc-extra"><summary>${icon('chart-spline')}${f.projection?'Estimate · '+fmtDate(dateInputToTs(f.projection)):readings.length?'Recent totals':'How it’s measured'}${icon('chevron-down')}</summary>
    ${facts.map(text=>`<p class="note">${esc(text)}</p>`).join('')}
    ${readings.slice(0,6).map(([date,value])=>`<div class="row between small"><span>${fmtDate(dateInputToTs(date))}</span><b>${esc(outcomeAmount(o,value))}</b></div>`).join('')}
    </details>`;
}
function outcomeButton(g,action,text,cls='') {
  return `<button class="${cls}" data-act="${action}" data-id="${esc(g.id)}">${text}</button>`;
}
function outcomeRow(g) {
  const edit=`<span>${esc(g.name)}${g.locked?icon('lock'):''}</span><small>${g.done?'Achieved'+(g.hitDate?' · '+fmtDate(g.hitDate):''):g.previousOutcome?'Reconnect measure':'Link a measure'}</small>`;
  return `<div class="oc-row"><button class="oc-check" data-act="goal-toggle" data-id="${esc(g.id)}" aria-label="${g.done?'Reopen':'Complete'} ${esc(g.name)}" aria-pressed="${g.done}"><span>${g.done?icon('check'):''}</span></button>
    ${outcomeButton(g,'goal-edit',edit,'oc-row-title')}
    <button class="icon-btn" data-act="goal-edit" data-id="${esc(g.id)}" aria-label="Edit ${esc(g.name)}">${icon('pencil')}</button></div>`;
}
function outcomeCard({g,f}) {
  const o=g.outcome;
  if(salesMetricPaused(o.metric)) {
    return `<article class="oc-measure"><div class="row between"><h2>${esc(g.name)}</h2>
      ${outcomeButton(g,'goal-edit','Edit','btn sm ghost')}</div>
      <p class="note mt8">Remote sales paused. Resume in Money → Overview.</p></article>`;
  }
  const status=f.reached?'good':f.behind||f.slipping||f.past?'warn':'accent';
  const btn=f.reached ? outcomeButton(g,'goal-toggle',icon('check')+' Confirm achievement','btn sm') :
    f.pending||f.past ? outcomeButton(g,'goal-edit','Edit dates','btn sm ghost') :
    outcomeButton(g,f.m.action,icon('plus')+' '+f.m.cta,'btn sm ghost');
  const amount=esc(outcomeAmount(o,f.current,true)), target=esc(outcomeAmount(o,o.target));
  const name=esc(g.name);
  return `<article class="oc-measure">
    <div class="row between"><span class="oc-kicker">${f.m.label}</span>
      <span class="oc-state" style="color:var(--${status})">${f.status}</span></div>
    <div class="row between oc-title"><h2>${name} ${g.locked?icon('lock'):''}</h2>
      <button class="icon-btn" data-act="goal-edit" data-id="${esc(g.id)}" aria-label="Edit ${name}">${icon('pencil')}</button></div>
    <div class="oc-value"><b>${amount}</b> <span>of ${target}</span></div>
    ${outcomeScale(o,f)}
    <p class="oc-pace">${esc(outcomeDirection(o,f))}</p>
    ${btn}
    ${outcomeDetails(o,f)}
  </article>`;
}
function outcomeWins(){
  const wins=allWins();
  const filtered=ui.winFilter==='auto'?wins.filter(w=>w.auto):ui.winFilter==='banked'?wins.filter(w=>!w.auto):wins;
  const row=w=>{
    const tag=w.auto?'div':'button';
    return `<${tag} ${w.auto?'':'data-act="edit" data-kind="win" data-id="'+esc(w.id)+'"'} class="list-item${w.auto?'':' tap'}">
      ${liIcon(w.pillar,'win')}<span class="li-main"><span class="li-title wrap">${esc(w.title)}</span>
      <span class="li-sub">${fmtDate(w.date)}${w.auto?' · Automatic':''}</span></span></${tag}>`;
  };
  const filter=seg('wins',ui.winFilter,[['all','All'],['auto','Automatic'],['banked','Banked']]);
  return card('Win vault <small>'+wins.length+'</small>',filter+
    (filtered.length?moreList('wins',filtered,6,row):'<p class="note">No wins in this view yet.</p>'),
    {cls:'oc-wins',right:'<button class="card-link" data-act="log:win">'+icon('plus')+' Bank a win</button>'});
}
function outcomeXp(){
  const xp=totalXP(),lv=levelFromXP(xp),rank=rankFor(lv.level);
  return card(null,`<details class="oc-extra"><summary>${icon('trophy')} ${rank.name} · Level ${lv.level}
    <span>${xp.toLocaleString('en-GB')} XP</span>${icon('chevron-down')}</summary>
    ${xpBreakdown().map(r=>`<div class="row between small"><span>${r.label}<span class="note"> · ${esc(r.note)}</span></span><b>${r.xp.toLocaleString('en-GB')}</b></div>`).join('')}
    <p class="note">${lv.xpNeeded-lv.xpInLevel} XP to level ${lv.level+1}. You earn XP from logs, reviews, milestones and meeting targets.</p>
  </details>`,{cls:'oc-xp'});
}
function renderGoals(){
  const measured=measuredOutcomes();
  const items=state.legacy.items,open=items.filter(g=>!g.done&&!g.outcome);
  const done=items.filter(g=>g.done).sort((a,b)=>(b.hitDate||0)-(a.hitDate||0));
  const add='<button class="btn sm" data-act="goal-add">'+icon('plus')+' Add goal</button>';
  const empty='<p class="note">Pick a result you want to reach. Link it to a log so progress updates as you go.</p>';
  let left=card('Active goals <small>'+(measured.length+open.length)+'</small>',
    measured.map(outcomeCard).join('')+(measured.length?'':open.length?'<p class="note oc-helper">Link a goal to existing logs for automatic progress and a pace check.</p>':empty)+
    open.map(g=>outcomeRow(g)+goalContext(g)).join(''),{right:add,cls:'oc-goals'});
  if(done.length)left+=card('Achieved',moreList('achieved',done,3,outcomeRow));
  document.getElementById('screen-goals').innerHTML=pageHead('Goals','Goals & wins')+splitPanels(left+SIDE+outcomeWins()+outcomeXp());
}

/* Suggestions explain the possible source. They never silently rewrite
   personal milestones, choose a deadline, or grant an achievement. */
function goalHint(g){
  if(!g||g.outcome||g.done||g.previousOutcome)return null;
  const text=g.name.toLowerCase().replace(/(\d),(?=\d{3}\b)/g,'$1');
  if(/\bblue belt\b/.test(text))return {belt:true};
  const amount=text.match(/(?:£\s*|\b)(\d+(?:\.\d+)?)\s*(k|m)?\b/);
  if(!amount)return null;
  const n=+amount[1],target=/\b[4-7][- ]figures?\b/.test(text)?10**(n-1):n*(amount[2]==='k'?1000:amount[2]==='m'?1e6:1);
  if(!(target>=1&&target<=1e12))return null;
  if(/\b(books?|followers?|chapters?|pages?)\b/.test(text)){
    const unit=text.match(/\b(books?|followers?|chapters?|pages?)\b/)[1];
    return {metric:'manual',target,unit};
  }
  if(text.includes('$')||text.includes('€'))return null;
  if(/\b(portfolio|investments?|invested)\b/.test(text)&&target>=100)return {metric:'portfolio',target};
  if(/\b(income|month|monthly)\b/.test(text)&&target>=100)return {metric:'income',target};
  return null;
}
function goalHintDetail(h){
  if(h.belt){
    const be=beltEstimate();
    return 'Blue belt estimate · '+be.pct+'% readiness. Your coach decides promotion.';
  }
  if(h.metric==='manual')return 'Track '+h.target.toLocaleString('en-GB')+' '+h.unit+' with a running total.';
  const isIncome=h.metric==='income',best=bestIncome();
  const value=isIncome?(best?incomeTotal(best):null):state.money.portfolio;
  const description=isIncome?'Best logged month':'Portfolio';
  return value==null||(!isIncome&&!value&&!state.money.portfolioHistory.length)?
    'Connect '+description.toLowerCase()+' to the suggested '+gbp(h.target,true)+' target.':
    description+' · '+gbp(value,true)+' of '+gbp(h.target,true)+'. '+(value<h.target?gbp(h.target-value,true)+' gap.':'Check whether you reached it.');
}
function linkedGoalSignal(){
  const items=state.legacy.items.map(g=>({g,h:goalHint(g)})).filter(x=>x.h?.metric);
  const item=items.find(x=>x.h.metric==='income')||items[0];
  return item&&{title:item.g.name,detail:goalHintDetail(item.h),action:'goal-suggest',id:String(item.g.id),label:'Set up tracking',urgency:.51};
}
function goalContext(g){
  const h=goalHint(g);
  if(!h)return '';
  return `<div class="oc-suggest"><span>${esc(goalHintDetail(h))}</span>${outcomeButton(g,h.belt?'goto:train:bjj':'goal-suggest',h.belt?'BJJ details':'Connect','card-link')}</div>`;
}
