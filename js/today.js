function recentLogs() {
  const activity=[], synced=bjjSessionsAll().filter(s=>s.source==='matlog'), syncDates=new Set(synced.map(s=>dayKey(s.date)));
  function add(items,kind,area,describe){
    for(const r of items){
      const [title,sub]=describe(r);
      activity.push({date:r.date || r.updated || r.started,area,title,sub,kind,id:r.id});
    }
  }
  add(state.gym.sessions,'gym','gym',x=>['Gym session',x.muscles.map(cap).join(' · ')||x.notes]);
  add(synced,'matlog','bjj',x=>['BJJ · Mat Log',x.minutes+' min']);
  add(state.bjj.sessions.filter(x=>!syncDates.has(dayKey(x.date))),'bjj','bjj',x=>['BJJ session',(x.minutes||state.bjj.sessionMinutes)+' min'+(x.rounds?' · '+plural(x.rounds,'round'):'')]);
  add(state.money.incomes,'income','money',x=>['Income · '+mkLabel(x.monthKey),gbp(incomeTotal(x),true)]);
  if(state.sales.active) add(state.sales.closes,'close','sales',x=>['Sales close',usd(x.cash,true)+' collected']);
  add(state.gym.pbs,'pb','gym',x=>['Personal best',x.name]);
  add(state.injuries,'injury','gym',x=>['Injury',x.name]);
  add(state.wins,'win','life',x=>['Win',x.title]);
  const meetings=new Map();
  for(const r of creditedMeetings()){
    const day=tsToDateInput(r.date);
    const item=meetings.get(day)||{date:r.date,n:0};
    item.n++; item.date=Math.max(item.date,r.date);
    meetings.set(day,item);
  }
  for(const {date,n} of meetings.values())activity.push({date,area:'career',title:plural(n,'Gartner meeting'),sub:mkLabel(monthKey(date))+' total · '+meetingsInMonth(monthKey(date)),kind:'meeting'});
  for(const [date,c] of Object.entries(state.checkins))activity.push({date:dateInputToTs(date),area:'rest',title:'Check-in',sub:checkSummary(c),kind:'checkin'});
  return activity.sort((a,b)=>b.date-a.date);
}
function activityRow(a){
  const action = a.kind==='matlog'?'goto:train:bjj':a.kind==='meeting'? 'activity-meeting' : a.kind==='checkin'?'checkin':'edit';
  return `<button class="log-row" data-act="${action}" data-kind="${a.kind}" data-date="${tsToDateInput(a.date)}" data-id="${esc(a.id)}">
    ${liIcon(a.area)}<span class="li-main"><b class="li-title">${esc(a.title)}</b><span class="li-sub">${esc(a.sub)}</span></span>
    <span class="faint small">${fmtDay(a.date)}</span></button>`;
}
function historyCard() {
  const logs=recentLogs();
  return logs.length?card('Lately',logs.slice(0,4).map(activityRow).join(''),{cls:'activity',right:sectionLink('activity','All')}):'';
}
function checkSummary(c) {
  return [c.sleep!=null?c.sleep+'h sleep':'',c.energy?'Energy '+c.energy+'/5':'',c.note].filter(Boolean).join(' · ');
}
function openCheckin(day=todayIso()) {
  const data = state.checkins[day];
  openDraft({kind:'checkin',date:day,sleep:data?.sleep??'',energy:data?.energy||null,note:data?.note||''});
}
function checkinSheet() {
  const d=draft;
  return sheetHead('Daily check-in')+field('Day',fInput('date',d.date,'type="date" min="1900-01-01" max="'+todayIso()+'"'))+
    field('Hours slept',fNum('sleep',d.sleep,'min="0" max="24" step="any" placeholder="e.g. 7.5"'))+
    field('Energy today',quality('energy',d.energy,'var(--accent)'))+'<div class="row between small faint mt8"><span>Low</span><span>High</span></div>'+
    field('Reflection',fText('note',d.note,'What helped or got in the way?'))+
    `<div class="sheet-foot"><button class="btn block" data-act="checkin-save">Save check-in</button>${state.checkins[d.date]?'<button class="btn block danger mt8" data-act="checkin-delete">Delete check-in</button>':''}</div>`;
}
function saveCheckin(){
  const input=document.querySelector('#sheet [data-f=sleep]');
  if(input && (input.validity.badInput||input.validity.rangeUnderflow||input.validity.rangeOverflow))return input.reportValidity();
  const d=draft, sleep=d.sleep===''?null:+d.sleep;
  if(!isDateKey(d.date)||d.date>todayIso())return toast('Select today or a past date');
  if(sleep!=null&&(!Number.isFinite(sleep)||sleep<0||sleep>24))return toast('Sleep must be between 0 and 24 hours');
  if(sleep==null&&!d.energy&&!d.note.trim())return toast('Add sleep, energy or a note');
  if(commit('Check-in saved',()=>{state.checkins[d.date]={sleep,energy:d.energy,note:d.note.trim()};}))closeSheet();
}



/* ---------- the call ----------
   One suggestion at a time, on glass in front of the ribbon. Swiping moves
   through the rest. */
let briefIndex=0, briefItems=[], callSleep=null;
function callRoom(a){
  const act=String(a.action||'');
  if(act.includes(':bjj')||(act==='pace-detail'&&a.id==='bjj'))return 'bjj';
  if(act.includes('gartner')||act.includes('meeting'))return 'career';
  return {training:'gym',money:'money',goals:'life',review:'review',recovery:'rest'}[a.category]||'review';
}
function callControls(a){
  if(a.key==='checkin'){
    const step=(d,ic,label)=>`<button data-act="call-sleep" data-d="${d}" aria-label="${label}">${icon(ic)}</button>`;
    return `<div class="call-check"><div class="call-step">${step(-1,'minus','Less sleep')}<output aria-live="polite">${callSleep}<small> h</small></output>${step(1,'plus','More sleep')}</div>
      <div class="call-scale" role="group" aria-label="Energy today">${[1,2,3,4,5].map(n=>`<button data-act="call-energy" data-v="${n}" aria-label="Energy ${n} of 5">${n}</button>`).join('')}</div>
      <p class="call-hint"><span>Low energy</span><span>High. Tap to save.</span></p></div>`;
  }
  if(a.action==='lab-rate'){
    return `<div class="call-check"><div class="call-scale" role="group" aria-label="Rate today’s session">${[1,2,3,4,5].map(n=>`<button data-act="call-rate" data-v="${n}" aria-label="${n} of 5">${n}</button>`).join('')}</div>
      <p class="call-hint"><span>Rough</span><span>Best. Tap to save.</span></p></div>`;
  }
  return '';
}
function callHTML(){
  const count=briefItems.length, a=briefItems[briefIndex%count];
  const inline=callControls(a), later=!a.persistent&&!['welcome','recap'].includes(a.key);
  return `<div class="call-body" aria-live="polite"><div class="call-topic"><i></i>${esc(a.topic)}
    ${count>1?`<span class="call-nav"><button aria-label="Previous suggestion" data-act="brief-move" data-dir="-1">${icon('left')}</button><span aria-label="Suggestion ${briefIndex+1} of ${count}">${briefIndex+1} of ${count}</span><button aria-label="Next suggestion" data-act="brief-move" data-dir="1">${icon('right')}</button></span>`:''}</div>
    <h1>${esc(a.title)}</h1><p>${esc(a.detail)}</p></div>
    ${inline||`<button class="btn block" data-act="${esc(a.action)}" data-id="${esc(a.id)}">${esc(a.label)}</button>`}
    ${later||a.key!=='welcome'?`<div class="call-foot">${later?'<button data-act="brief-skip">Not today</button>':''}${a.key==='welcome'?'':'<button data-act="brief-why">Why this?</button>'}</div>`:''}`;
}
function showCall(){
  const a=briefItems[briefIndex%briefItems.length], el=document.getElementById('call');
  if(el){el.dataset.room=callRoom(a);el.innerHTML=callHTML();}
}
function briefPrefs(){
  const pref=state.settings.brief||{mode:'auto'};
  return sheetHead('What Today puts first')+'<p class="note">Active injuries and low energy always come first.</p>'+
    Object.entries(BRIEF_MODES).map(([key,name])=>`<button class="menu-line" data-act="brief-mode" data-id="${key}"><span>${name}</span>${icon(key===pref.mode?'circle-check':'circle')}</button>`).join('')+
    (pref.hold===todayIso()&&pref.skipped?.length?'<button class="btn line block mt16" data-act="brief-reset">Bring back what I skipped today</button>':'');
}
function briefWhy(){
  const a=briefItems[briefIndex];
  return sheetHead('Why this?')+`<h3>${esc(a.title)}</h3><p class="note mt8">${esc(a.why)}</p>
     <p class="note mt8">Suggestions update as you log. Priority: <b>${BRIEF_MODES[state.settings.brief?.mode||'auto']}</b>.</p>
     <button class="btn line block mt16" data-act="brief-prefs">Change what comes first</button>`;
}
function setBrief(change){
  const prev=state.settings.brief||{mode:'auto'};
  briefIndex=0;
  if(commit('Today updated',()=>state.settings.brief={...prev,...change}))closeSheet();
}
function paceReport(key){
  const r=weekRunway().find(r=>r.key===key);
  if(!r)return '';
  const max=Math.max(1,r.goal,...r.past,r.actual), number=r.actual+r.typical;
  const text=!r.goal?'This target is paused.':!r.missing?'Target reached. Further entries stay in your history.':
    !r.days?`${r.missing} still needed today. Review this target before the next week starts.`:
    r.comparable?`After ${new Date().toLocaleDateString('en-GB',{weekday:'long'})}, you logged at least ${r.missing} more in <b>${r.hits} of ${r.trials}</b> recent weeks. Adding the average remaining logs to today’s count gives <b>${number.toFixed(1)}</b> for this week.`:
    'Four weeks of history are needed to compare how you usually finish the week.';
  return sheetHead(r.name+' pace')+`<div class="big-num">${r.actual}<small>/ ${r.goal||'Paused'} this week</small></div>
    <div class="pace-bars">${[...r.past,r.actual].map((n,i)=>`<div><span style="height:${(n||0)*86/max}%"><b>${n??'–'}</b></span></div>`).join('')}</div>
    <div class="row between faint small"><span>8 weeks ago</span><span>This week</span></div>
    <p class="mt16">${text}</p><p class="note mt12">Only full days after today count towards this estimate. Unlogged days count as zero from the first week on record. This describes past behaviour, not what you should fit in.</p>
    <button class="btn block mt16" data-act="${key==='closes'?'goto:money:sales':'goto:train:'+key}">See ${r.name.toLowerCase()} ${icon('arrow-right')}</button>`;
}

/* ---------- the week board ----------
   One grid shows the week and logs it. A filled square opens its record.
   An empty one opens the right form with that date already set. */
function boardDays(){
  const ws=weekStartTs(), today=todayIso();
  return Array.from({length:7},(_,i)=>{
    const start=localMidnight(ws,i), key=dayKey(start);
    return {key,start,end:localMidnight(ws,i+1),today:key===today,future:key>today,name:new Date(start).toLocaleDateString('en-GB',{weekday:'long'})};
  });
}
function boardRow(kind,label,days,goal){
  const items=kind==='gym'?state.gym.sessions:bjjSessionsAll();
  let n=0;
  const cells=days.map(d=>{
    const found=inRange(items,d.start,d.end), word=kind==='gym'?'gym':'BJJ';
    n+=found.length;
    if(found.length){
      const own=found.filter(s=>s.source!=='matlog'), rating=own.length===1&&own[0].quality;
      const text=found.length>1?'×'+found.length:rating||icon('check');
      const go=found.length===1&&own.length?`data-act="edit" data-kind="${kind}" data-id="${esc(own[0].id)}"`:`data-act="calendar" data-day="${d.key}"`;
      return `<button class="cell done" ${go} aria-label="${d.name}: ${found.length} ${word}${rating?', rated '+rating:''}. Open">${text}</button>`;
    }
    if(d.future)return `<span class="cell" aria-hidden="true"></span>`;
    return `<button class="cell ${d.today?'now':'open'}" data-act="board-log" data-kind="${kind}" data-day="${d.key}" aria-label="Log ${word} on ${d.name}">${d.today?icon('plus'):''}</button>`;
  }).join('');
  return `<div class="board-row" data-room="${kind}"><button class="board-name" data-act="goto:train:${kind}">${label}</button>${cells}
    <button class="board-count ${goal&&n>=goal?'met':''}" data-act="pace-detail" data-id="${kind}" aria-label="${n} of ${goal||'no target'} this week. See pace"><b>${n}</b>${goal?'/'+goal:''}</button></div>`;
}
function pipRow({room,label,go,n,goal,act,name}){
  const shown=Math.max(goal,Math.min(n,14));
  const pips=Array.from({length:shown},(_,i)=>i<n?'<i class="on"></i>':i===n?'':'<i></i>');
  const add=`<button data-act="${act}" aria-label="${name}">${icon('plus')}</button>`;
  if(n<shown)pips[n]=add; else pips.push(add);
  return `<div class="board-row pips" data-room="${room}"><button class="board-name" data-act="${go}">${label}</button><div class="pip-line" style="--n:${pips.length}">${pips.join('')}</div>
    <span class="board-count ${goal&&n>=goal?'met':''}"><b>${n}</b>${goal?'/'+goal:''}</span></div>`;
}
function weekBoard(){
  const days=boardDays(), ws=weekStartTs(), t=targetsFor(ws), g=gartnerNow(), closes=weekCounts(ws).closes;
  const sleepy=days.some(d=>state.checkins[d.key]?.sleep!=null)||Object.keys(state.checkins).some(d=>d>=dayKey(localMidnight(Date.now(),-30)));
  const sleep=sleepy?`<div class="board-row" data-room="rest"><button class="board-name" data-act="debrief">Sleep</button>${days.map(d=>{
    const c=state.checkins[d.key];
    if(c)return `<button class="cell soft" data-act="checkin" data-date="${d.key}" aria-label="${d.name}: ${esc(checkSummary({...c,note:''}))}. Edit check-in">${c.sleep!=null?+c.sleep.toFixed(1):icon('check')}</button>`;
    return d.future?'<span class="cell" aria-hidden="true"></span>':`<button class="cell ${d.today?'now':'open'}" data-act="checkin" data-date="${d.key}" aria-label="Check in for ${d.name}">${d.today?icon('plus'):''}</button>`;
  }).join('')}<span class="board-count">${(()=>{const xs=days.map(d=>state.checkins[d.key]?.sleep).filter(Number.isFinite);return xs.length?'<b>'+(sum(xs)/xs.length).toFixed(1)+'</b>h':'';})()}</span></div>`:'';
  const focus=t.focus?`<p class="board-focus"><b>Focus</b> ${esc(t.focus)}</p>`:'';
  return card('This week',`${focus}<div class="board"><div class="board-row head" aria-hidden="true"><span></span>${days.map(d=>`<span class="${d.today?'today':''}">${d.name[0]}</span>`).join('')}<span></span></div>
    ${boardRow('gym','Gym',days,t.gym)}${boardRow('bjj','BJJ',days,t.bjj)}${sleep}
    ${pipRow({room:'career',label:'Meetings<small>'+MONTHS[new Date().getMonth()]+'</small>',go:'goto:money:gartner',n:g.monthCount,goal:g.target,act:'quick-meeting',name:'Add one meeting this month'})}
    ${state.sales.active?pipRow({room:'money',label:'Closes',go:'goto:money:sales',n:closes,goal:t.closes??1,act:'log:close',name:'Log a close'}):''}</div>`,
    {cls:'board-card',right:sectionLink('calendar','Calendar')});
}
function totalsCard(){
  const kind=ui.totals, year=yearNow(), title={week:weekLabel(weekStartTs()),month:mkLong(monthKey(Date.now())).split(' ')[0],year:String(year)}[kind];
  const right=kind!=='year'?sectionLink('totals-open','Review'):planFor(year)||recapSeason()?sectionLink('totals-open','Review'):sectionLink('plan','Set targets',`data-year="${year}"`);
  return card(title,pivot('totals',kind,TOTALS)+(kind==='year'?yearTiles(year):periodTiles(kind)),{right,cls:'totals'});
}
function handoffSheet(){
  return sheetHead('Summary for Notion')+`<p class="note">Preview the text, copy it and paste it into your page. Nothing is sent to Notion automatically.</p>
    <div class="toggle mt16"><span>Include financial amounts</span>${draftSwitch('amounts','Include financial amounts',!!draft.amounts)}</div>
    <textarea id="summary" class="textarea mt12" readonly rows="10" aria-label="Weekly summary">${esc(summaryText(draft.amounts))}</textarea>
    <button class="btn block mt16" data-act="copy-week">Copy summary</button>`;
}

/* ---------- the week score ----------
   Every week is measured at the same weekday as today, so a Tuesday is
   compared with other Tuesdays and the line never drops just because a new
   week began. */
function paceSky(n=14){
  const ws=weekStartTs(), day=new Date().getDay()||7, name=new Date().toLocaleDateString('en-GB',{weekday:'long'});
  const first=weekStartTs(monthBounds(firstDataMonth()).start), count=Math.max(6,Math.min(n,Math.round((ws-first)/(7*DAY))+1));
  return Array.from({length:count},(_,i)=>{
    const at=addWeeks(ws,i-count+1), then=weekScore(at,day), full=weekScore(at), c=full.counts, now=at===ws;
    const did=[c.gym&&c.gym+' gym',c.bjj&&c.bjj+' BJJ',c.closes&&plural(c.closes,'close')].filter(Boolean).join(', ')||'nothing logged';
    return {ws:at,home:now,value:then.score,tick:weekTick(at),name:weekName(at),text:`${then.score} of 100 by ${name}`,
      read:{label:`${weekName(at)}, by ${name}`,value:then.score,unit:'/ 100',line:day===7?`Finished with ${did}.`:`Finished on ${full.score} with ${did}.`}};
  });
}
function todayHero(){
  const items=paceSky(), now=items.at(-1).value, past=items.slice(0,-1).slice(-8).map(x=>x.value), usual=past.length>=3?Math.round(sum(past)/past.length):null;
  const name=new Date().toLocaleDateString('en-GB',{weekday:'long'}), gap=usual==null?0:now-usual;
  const empty=!now&&!past.some(Boolean);
  const line=empty?'Log a session or a meeting and your week starts here.':usual==null?'Your score builds as you log.':Math.abs(gap)<=2?`Right on your usual pace for a ${name}.`:`${Math.abs(gap)} ${gap>0?'ahead of':'behind'} your usual ${name}.`;
  return roomField({cls:'today-hero',
    read:{label:'This week so far',value:now,unit:'/ 100',line,act:'<button class="read-act" data-act="score-info">Breakdown</button>'},
    picture:skyline('pace',items,{label:'Week score at this point in the week',max:Math.max(50,...items.map(x=>x.value))*1.04,tint:'ice',thick:42,top:26,bottom:42,foot:12}),axis:skyAxis(items),
  });
}

/* ---------- arranging Today ---------- */
const TODAY_PARTS={reach:'Within reach',board:'This week',year:'Your totals',lately:'Lately'};
function todayLayout(){
  const p=state.settings.today||{}, known=Object.keys(TODAY_PARTS);
  const order=[...new Set([...(p.order||[]).filter(k=>known.includes(k)),...known])];
  return {order,hidden:new Set((p.hidden||[]).filter(k=>known.includes(k)))};
}
function saveLayout(order,hidden){
  state.settings.today={order,hidden:[...hidden]};
  if(saveState()){render();rerenderSheet();}
}
function arrangeSheet(){
  const {order,hidden}=todayLayout();
  return sheetHead('Arrange Today')+`<p class="note">Your score and the suggestion stay at the top. Hide what you don’t use and move the rest.</p>
    <div class="arrange mt12">${order.map((k,i)=>`<div class="arrange-row ${hidden.has(k)?'off':''}"><span class="grow"><b>${TODAY_PARTS[k]}</b></span>
      <button data-act="arrange-move" data-id="${k}" data-d="-1" aria-label="Move ${TODAY_PARTS[k]} up" ${i?'':'disabled'}>${icon('chevron-up')}</button>
      <button data-act="arrange-move" data-id="${k}" data-d="1" aria-label="Move ${TODAY_PARTS[k]} down" ${i<order.length-1?'':'disabled'}>${icon('chevron-down')}</button>
      ${draftSwitch(k,'Show '+TODAY_PARTS[k],!hidden.has(k),'arrange-show')}</div>`).join('')}</div>
    <button class="btn block mt16" data-act="sheet-close">Done</button>`;
}

function renderToday(){
  briefItems=rankedBrief(); briefIndex=0;
  const past=Object.entries(state.checkins).sort((a,b)=>b[0].localeCompare(a[0])).map(([,c])=>c.sleep).filter(Number.isFinite).slice(0,7).sort((a,b)=>a-b);
  callSleep=past.length?Math.round(past[Math.floor(past.length/2)]*2)/2:7.5;
  setRoom('review');
  const empty=isEmptyState(), {order,hidden}=todayLayout();
  const parts={board:weekBoard,reach:()=>empty?'':reachCard(),year:()=>empty?'':totalsCard(),lately:()=>empty?'':historyCard()};
  document.getElementById('screen-today').innerHTML=`${todayHero()}
    <div class="content"><section class="card call" id="call" data-room="${callRoom(briefItems[0])}">${callHTML()}</section>
    ${empty?`<section class="card start"><h2>Bring your records across</h2><p class="note">Restore a backup once and everything appears: training, meetings, pay and goals.</p>
      <button class="btn line block mt12" data-act="restore">${icon('upload')}Restore backup</button></section>`:''}
    ${recapBanner()}${order.filter(k=>!hidden.has(k)).map(k=>parts[k]()).join('')}
    ${empty?'':`<button class="quiet-btn" data-act="arrange">${icon('settings-2')}Arrange Today</button>`}</div>`;
}
function openBoardLog(kind,day){
  const d=newDraft(kind);
  d.date=day;
  if(kind==='gym'&&day===todayIso()&&!labContext('gym').caution)d.muscles=labExposure().selected.slice();
  if(kind==='bjj')d.minutes=labBjjMinutes().minutes;
  openDraft(d);
}
function registerToday(){
  Object.assign(SHEETS,{checkin:checkinSheet,arrange:arrangeSheet,briefPrefs,briefWhy,handoff:handoffSheet,
    pace:()=>paceReport(draft.id),score:scoreInfo,
    activity:()=>sheetHead('Everything logged')+recentLogs().slice(0,120).map(activityRow).join('')});
  Object.assign(ACTIONS,{
    'review-week':el=>{ui.reviewKind='week';goTo('review');ui.reviewAnchor=+el.dataset.ws;render();},
    arrange:()=>openDraft({kind:'arrange'}),
    'arrange-move':el=>{
      const {order,hidden}=todayLayout(), i=order.indexOf(el.dataset.id), j=i+Number(el.dataset.d);
      if(i<0||j<0||j>=order.length)return;
      [order[i],order[j]]=[order[j],order[i]];saveLayout(order,hidden);
    },
    'arrange-show':el=>{
      const {order,hidden}=todayLayout(), k=el.dataset.k;
      hidden.has(k)?hidden.delete(k):hidden.add(k);saveLayout(order,hidden);
    },
    // Today is always about now, even early in the week when Review opens on the last one.
    'totals-open':()=>{ui.reviewKind=ui.totals;goTo('review');ui.reviewAnchor=Date.now();render();},
    'score-info':()=>openDraft({kind:'score'}),
    'pace-detail':el=>openDraft({kind:'pace',id:el.dataset.id}),
    'brief-move':el=>moveBrief(+el.dataset.dir),
    'brief-prefs':()=>openDraft({kind:'briefPrefs'}),
    'brief-why':()=>openDraft({kind:'briefWhy'}),
    'brief-mode':el=>setBrief({mode:el.dataset.id}),
    'brief-reset':()=>setBrief({skipped:[]}),
    'brief-skip':()=>{
      const p=state.settings.brief, key=briefItems[briefIndex].key;
      setBrief({hold:todayIso(),skipped:[...(p?.hold===todayIso()?p.skipped||[]:[]),key]});
    },
    'call-sleep':el=>{callSleep=Math.min(14,Math.max(0,callSleep+.5*Number(el.dataset.d)));el.parentElement.querySelector('output').innerHTML=callSleep+'<small> h</small>';},
    'call-energy':el=>{
      const prev=state.checkins[todayIso()];
      commit('Checked in · '+callSleep+' h, energy '+el.dataset.v+'/5',()=>{state.checkins[todayIso()]={...prev,sleep:callSleep,energy:Number(el.dataset.v),note:prev?.note||''};});
    },
    'call-rate':el=>{
      const open=['gym','bjj'].map(k=>state[k].sessions.find(s=>!s.quality&&sameDay(s.date,Date.now()))).find(Boolean);
      if(open)commit('Rated '+el.dataset.v+'/5',()=>{open.quality=Number(el.dataset.v);});
    },
    'board-log':el=>openBoardLog(el.dataset.kind,el.dataset.day),
    'log-split':()=>openBoardLog('gym',todayIso()),
    'handoff':()=>openDraft({kind:'handoff',amounts:false}),
    'copy-week':async()=>{
      const field=document.getElementById('summary');
      try{ await navigator.clipboard.writeText(field.value);toast('Summary copied'); }
      catch{field.focus();field.select();toast('Select Copy to save the highlighted text');}
    },
    checkin:el=>openCheckin(el?.dataset.date||todayIso()),
    'checkin-save':saveCheckin,
    'checkin-delete':()=>{const key=draft.date;if(commit('Check-in deleted',()=>delete state.checkins[key]))closeSheet();},
    activity:()=>openDraft({kind:'activity'}),
    'activity-meeting':el=>openDraft({...newDraft('meeting'),month:el.dataset.date.slice(0,7)}),
  });
  function moveBrief(n){
    briefIndex=(briefIndex+n+briefItems.length)%briefItems.length;
    const current=document.activeElement?.dataset.dir;
    const el=document.getElementById('call');
    el.classList.remove('from-left','from-right');
    showCall();
    void el.offsetWidth;
    el.classList.add(n>0?'from-right':'from-left');
    if(current)document.querySelector('#call [data-dir="'+current+'"]')?.focus({preventScroll:true});
  }
  let start;
  document.addEventListener('touchstart',e=>{start=e.target.closest('#call')&&e.touches[0];},{passive:true});
  document.addEventListener('touchend',e=>{
    if(start&&briefItems.length>1){
      const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
      if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)moveBrief(dx>0?-1:1);
    }
    start=null;
  });
}
function scoreInfo(){
  const date=draft.ws??weekStartTs(), w=weekScore(date);
  const names={gym:'Gym sessions',bjj:'BJJ sessions',sales:'Sales closes',career:'Gartner month pace',review:'Last week reviewed'};
  const rooms={gym:'gym',bjj:'bjj',sales:'money',career:'career',review:'review'};
  const total=sum(Object.keys(w.parts),k=>SCORE_WEIGHTS[k]);
  return sheetHead(weekLabel(date)) + `<div class="big-num">${w.score}<small>/ 100</small></div>
    <p class="note mt8">${date===weekStartTs()?'Builds through the week. ':''}At this point last week you were on ${previousWeekScore(date).score}.</p>` +
    Object.entries(w.parts).map(([k,v])=>`<div class="part" data-room="${rooms[k]}"><div class="row between"><b>${names[k]}</b><span>${Math.round(100*SCORE_WEIGHTS[k]*v/total)} of ${Math.round(100*SCORE_WEIGHTS[k]/total)}</span></div><div class="part-bar"><i style="width:${v*100}%"></i></div></div>`).join('') +
    `<p class="note mt12">Paused targets drop out and the rest rescale to 100. Meetings use the whole month’s pace, so late entries can move earlier weeks.</p>
     <button class="btn line block mt16" data-act="review-week" data-ws="${date}">Open this week’s review</button>`;
}
