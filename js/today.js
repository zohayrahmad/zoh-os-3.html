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
  for(const [date,c] of Object.entries(state.checkins))activity.push({date:dateInputToTs(date),area:'life',title:'Daily check-in',sub:checkSummary(c),kind:'checkin'});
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
  return card('Recent activity',logs.length?logs.slice(0,4).map(activityRow).join(''):'<div class="empty">Your logs will appear here.</div>',{cls:'activity',right:logs.length?sectionLink('activity','View all'):''});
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

function sectionLink(act,label){
  return `<button class="card-link" data-act="${act}">${esc(label)}${icon('arrow-up-right')}</button>`;
}
function homeHeading(){
  const d=new Date(),hour=d.getHours(),check=state.checkins[todayIso()];
  return `<div class="welcome"><div><div class="dateline">${d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})}</div>
    <h1><span class="full-greeting">Good </span>${hour<12?'morning':hour<18?'afternoon':'evening'}, ${esc(userName().split(/\s+/)[0])}<span>.</span></h1></div>
    <div class="home-tools"><button class="daily-btn" data-act="checkin">${icon(check?'circle-check':'heart-pulse')}${check?'Checked in':'Check in'}</button>
    <button class="quick-add desktop" aria-label="Quick log" data-act="log-menu">${icon('plus')}Quick log</button></div></div>`;
}
let briefIndex=0, briefItems=[];
function briefHTML(){
  const count=briefItems.length, a=briefItems[briefIndex%count], welcome=a.key==='welcome';
  return `<div class="brief-top"><button data-act="brief-prefs" aria-label="Personalise daily brief">${icon('focus')}<span>Daily brief</span>${icon('settings-2')}</button>
    ${count>1?`<div class="brief-nav"><button aria-label="Previous suggestion" data-act="brief-move" data-dir="-1">${icon('left')}</button><span>${briefIndex+1} / ${count}</span><button aria-label="Next suggestion" data-act="brief-move" data-dir="1">${icon('right')}</button></div>`:''}</div>
    <div class="brief-content" aria-live="polite"><div class="kicker">${icon(a.glyph)} ${esc(a.topic)}</div>
    <h2>${esc(a.title)}</h2><p>${esc(a.detail)}</p></div>
    <div class="brief-actions"><button class="ink-btn" data-act="${esc(a.action)}" data-id="${esc(a.id)}">${esc(a.label)}${icon('arrow-right')}</button>
    ${welcome?'':`<button class="why" data-act="brief-why">Why this?${icon('circle-help')}</button>`}</div>`;
}
function briefPrefs(){
  const pref=state.settings.brief||{mode:'auto'};
  return sheetHead('Daily brief')+'<p class="note">Choose which suggestions get more weight. Active injuries and low energy take priority.</p>'+
    Object.entries(BRIEF_MODES).map(([key,name])=>`<button class="menu-line" data-act="brief-mode" data-id="${key}"><span>${name}</span>${icon(key===pref.mode?'circle-check':'circle')}</button>`).join('')+
    (pref.hold===todayIso()&&pref.skipped?.length?'<button class="btn line block mt16" data-act="brief-reset">Show deferred suggestions</button>':'');
}
function briefWhy(){
  const a=briefItems[briefIndex];
  return sheetHead('Why this?')+`<h3>${esc(a.title)}</h3><p class="note mt8">${esc(a.why)}</p>
     <p class="note mt12">The brief updates when you log something. Your current preference is <b>${BRIEF_MODES[state.settings.brief?.mode||'auto']}</b>.</p>
     <button class="btn block mt16" data-act="brief-prefs">Personalise brief</button>
     ${a.persistent||a.key==='recap'?'':'<button class="btn ghost block mt8" data-act="brief-skip">Hide until tomorrow</button>'}`;
}
function setBrief(change){
  const prev=state.settings.brief||{mode:'auto'};
  briefIndex=0;
  if(commit('Brief updated',()=>state.settings.brief={...prev,...change}))closeSheet();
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
function tinyBars(past,value){
  const max=Math.max(1,...past,value);
  return `<span class="tiny-bars" aria-hidden="true">${[...past,value].map(n=>`<i style="height:${Math.max(6,100*(n||0)/max)}%"></i>`).join('')}</span>`;
}
function liveTargets(){
  const mk=monthKey(Date.now()), g=gartnerNow();
  const rows=weekRunway();
  rows.splice(2,0,{key:'meetings',name:'Gartner meetings',pillar:'career',goal:g.target,actual:g.monthCount,
    past:Array.from({length:8},(_,i)=>meetingsInMonth(addMonthsMk(mk,i-8)))});
  return card('Target pace',rows.map(r=>{
    const gap=r.goal-r.actual, monthly=r.key==='meetings';
    const status=!r.goal?'Paused':gap<=0?'Reached':gap+' to go';
    return `<button class="pace-row" style="--c:var(--${r.pillar})" data-act="${monthly?'goto:money:gartner':'pace-detail'}" data-id="${r.key}">
      <span class="v-icon">${icon(pm(r.pillar).icon)}</span>
      <span class="row-name">${r.name}<small>${monthly?'This month':'This week'}</small></span>
      ${tinyBars(r.past,r.actual)}<strong>${r.actual} <small>/ ${r.goal||'–'}</small></strong>
      <span class="pace-state ${r.goal&&gap<=0?'hit':''}">${status}</span>${icon('right')}</button>`;
  }).join(''),{cls:'pace-card',right:sectionLink('current-review','Review')});
}
function quickStrip(){
  const rows=[['log:gym','gym','Gym'],['log:bjj','bjj','BJJ'],['quick-meeting','career','+1 meeting'],
    ...(state.sales.active?[['log:close','sales','Close']]:[]),['log:income','money','Income']];
  return `<div class="fast-strip">${rows.map(([act,p,title])=>`<button data-act="${act}" style="--c:var(--${p})">${icon(pm(p).icon)}<span>${title}</span></button>`).join('')}</div>`;
}
function handoffSheet(){
  return sheetHead('Summary for Notion')+`<p class="note">Preview the text, copy it and paste it into your page. Nothing is sent to Notion automatically.</p>
    <div class="toggle mt16"><span>Include financial amounts</span>${draftSwitch('amounts','Include financial amounts',!!draft.amounts)}</div>
    <textarea id="summary" class="textarea mt12" readonly rows="10" aria-label="Weekly summary">${esc(summaryText(draft.amounts))}</textarea>
    <button class="btn block mt16" data-act="copy-week">Copy summary</button>`;
}
function renderToday(){
  briefItems=rankedBrief(); briefIndex=0;
  document.getElementById('screen-today').innerHTML=homeHeading()+`<div class="home-grid">
    ${flowCard()}<section class="card brief" id="brief">${briefHTML()}</section>
    ${quickStrip()}${liveTargets()}${historyCard()}
    <div class="recap-links">${menuRows([['debrief','notebook-pen','Daily recap','Review today’s logs together'],['experiment','moon','Sleep experiment',refActive()?'Check your results':'Compare sleep and energy'],['handoff','arrow-up-right','Copy for Notion','Preview this week’s summary']])}</div>
    </div>`;
}
function registerToday(){
  Object.assign(SHEETS,{checkin:checkinSheet,briefPrefs,briefWhy,handoff:handoffSheet,
    pace:()=>paceReport(draft.id),score:scoreInfo,flowMetrics,
    activity:()=>sheetHead('Activity log')+recentLogs().map(activityRow).join('')});
  Object.assign(ACTIONS,{
    'review-week':el=>{ui.reviewKind='week';goTo('review');ui.reviewAnchor=+el.dataset.ws;render();},
    'current-review':()=>{ui.reviewKind='week';goTo('review');ui.reviewAnchor=Date.now();render();},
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
    'flow-metrics':()=>openDraft({kind:'flowMetrics'}),
    'flow-change':el=>{
      ui.metric=el.dataset.metric;
      closeSheet();render();
      document.querySelector('[data-act="flow-metrics"]')?.focus({preventScroll:true});
    },
    'flow-span':el=>{ui.span=+el.dataset.weeks;render();document.querySelector('[data-weeks="'+ui.span+'"]').focus({preventScroll:true});},
    'flow-week':el=>openDraft({kind:'score',ws:+el.dataset.ws}),
  });
  function moveBrief(n){
    briefIndex=(briefIndex+n+briefItems.length)%briefItems.length;
    const current=document.activeElement?.dataset.dir;
    document.getElementById('brief').innerHTML=briefHTML();
    if(current)document.querySelector('#brief [data-dir="'+current+'"]')?.focus({preventScroll:true});
  }
  let start;
  document.addEventListener('touchstart',e=>{start=e.target.closest('#brief')&&e.touches[0];},{passive:true});
  document.addEventListener('touchend',e=>{
    if(start&&briefItems.length>1){
      const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
      if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)moveBrief(dx>0?-1:1);
    }
    start=null;
  });
  window.addEventListener('resize',()=>{if(ui.tab==='today')drawFlow()});
}
function scoreInfo(){
  const date=draft.ws??weekStartTs(), w=weekScore(date);
  if(ui.metric&&ui.metric!=='score'){
    const m=FLOW_METRICS[ui.metric], through=date===weekStartTs()?new Date().getDay()||7:7;
    const comparison=flowValue(weekScore(addWeeks(date,-1),through),ui.metric);
    return sheetHead(weekLabel(date))+`<div class="label">${m[0]}</div><div class="big-num mt8">${flowValue(w,ui.metric)}<small> ${m[1]}</small></div>
      <p class="note mt12">${comparison} in the same part of the preceding week. Counts reflect logged activity. Missing logs may lower this total.</p>
      <div class="hr"></div>${[['Gym',w.counts.gym],['BJJ',w.counts.bjj],...(state.sales.active?[['Closes',w.counts.closes]]:[])].map(([k,v])=>`<div class="row between mt8"><span>${k}</span><b>${v}</b></div>`).join('')}
      <button class="btn block mt16" data-act="review-week" data-ws="${date}">See full review</button>`;
  }
  const names={gym:'Gym sessions',bjj:'BJJ sessions',sales:'Sales closes',career:'Gartner monthly pace',review:'Previous review'};
  const total=sum(Object.keys(w.parts),k=>SCORE_WEIGHTS[k]);
  return sheetHead(weekLabel(date)) + `<div class="big-num">${w.score}<small>/ 100 points</small></div>` +
    Object.entries(w.parts).map(([k,v])=>`<div class="score-row"><b>${names[k]}</b><span class="small faint">${Math.round(v*100)}% met</span><span>${(100*SCORE_WEIGHTS[k]*v/total).toFixed(1)} pts</span></div>`).join('') +
    `<p class="note mt12">The change compares training and closes through the same weekday. Weights redistribute when targets are paused. The Gartner component uses monthly pace, shared across weeks in the same month. Late entries can change past scores.</p>
     <button class="btn block mt16" data-act="review-week" data-ws="${date}">See full review</button>`;
}


const FLOW_METRICS={
  score:['Week score','/ 100','activity'],training:['All training','sessions','layers-2'],
  gym:['Gym','sessions','gym'],bjj:['Jiu-jitsu','sessions','bjj'],closes:['Sales','closes','sales']
};
let flowWeeks=[],flowMax=100;
function flowValue(w,id){
  if(id==='score')return w.score;
  if(id==='training')return w.counts.gym+w.counts.bjj;
  return w.counts[id];
}
function flowMetrics(){
  return sheetHead('Compare weeks')+Object.entries(FLOW_METRICS)
    .filter(([k])=>k!=='closes'||state.sales.active)
    .map(([key,[name,,glyph]])=>`<button class="menu-line" data-act="flow-change" data-metric="${key}">${icon(glyph)}<span>${name}</span>${icon(ui.metric===key?'circle-check':'circle')}</button>`).join('')+
    '<p class="note mt12">Tap a point to see that week. The change compares the same weekdays so far. A week without entries counts as zero logged.</p>';
}
function flowCard(){
  if(isEmptyState())return `<section class="flow intro">
    <div class="intro-art" aria-hidden="true"><svg viewBox="0 0 250 200">${Array.from({length:58},(_,i)=>`<path d="M ${150-i*1.8} -60 L ${40+i*2.1} 175 L 290 ${70-i*2.4}" stroke="hsl(${197+i} 100% ${70-i*.28}%)" fill="none" stroke-width="1.6"/>`).join('')}</svg></div>
    <div class="kicker">${icon('activity')} ZOH VECTOR</div><h2>Start with<br>your numbers.</h2>
    <button class="intro-act" data-act="restore">${icon('upload')} Restore backup</button></section>`;
  const n=ui.span||8;
  if(!ui.metric||(ui.metric==='closes'&&!state.sales.active))ui.metric='score';
  const id=ui.metric, [metric,unit,glyph]=FLOW_METRICS[id];
  const first = [state.gym.sessions,state.career.meetings,state.sales.closes,bjjSessionsAll()].reduce(
    (earliest, logs)=>logs.reduce((a,row)=>Math.min(a,row.date),earliest),
    Object.keys(state.reviews).reduce((a,day)=>Math.min(a,dateInputToTs(day)),Infinity));
  flowWeeks=weekScoreSeries(n).filter(w=>addWeeks(w.ws,1)>first).map(w=>({ws:w.ws,score:flowValue(w,id)}));
  flowMax=id==='score'?100:Math.max(4,...flowWeeks.map(w=>w.score));
  const score=flowWeeks.at(-1)?.score,delta=score-flowValue(previousWeekScore(),id);
  const change=flowWeeks.length<2?'':`<span class="flow-diff ${delta<0?'down':''}">${icon(delta===0?'equal':delta>0?'trending-up':'trending-down')}${delta===0?'Even':(delta>0?'+':'')+delta+(id==='score'?' pts':'')}</span> vs last week`;
  return `<section class="flow">
    <div class="flow-top"><button data-act="flow-metrics">${icon(glyph)} ${metric} ${icon('chevron-down')}</button>
      <div class="span-pick">${[8,12,24].map(i=>`<button data-act="flow-span" data-weeks="${i}" aria-pressed="${i===n}">${i}W</button>`).join('')}</div></div>
    <div class="flow-numeric"><button data-act="score-info">${score??'–'}<small> ${score===1?unit.replace(/s$/,''):unit}</small></button><div>${change}</div></div>
    <div class="wave"><canvas aria-hidden="true"></canvas><div class="flow-marks">${flowWeeks.map((w,i)=>{
      const p=flowWeeks.length===1?0.5:i/(flowWeeks.length-1),today=i===flowWeeks.length-1;
      const label=today?'Now':new Date(w.ws).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
      return `<button style="--x:${100*p}%;--n:${Math.max(1,flowWeeks.length-1)}" aria-label="${w.score} ${label} · ${weekLabel(w.ws)}, ${metric}. View breakdown" data-act="flow-week" data-ws="${w.ws}">
      <span style="--y:${90-w.score/flowMax*79}%">${w.score}</span>
      <small class="${today||i%Math.ceil(flowWeeks.length/5)===0&&p<.86?'':'minor'}">${label}</small></button>`;
    }).join('')}</div></div>
    ${score==null?'<div class="no-flow">Log training or a meeting to start your trend.</div>':''}
  </section>`;
}
// The bright upper trace interpolates weekly scores. The fine contours are
// shading beneath that one trace. Their intersections are not extra readings.
function drawFlow(){
  const el=document.querySelector('.wave canvas');
  if(!el)return;
  const ratio=Math.min(3,window.devicePixelRatio||1), W=el.clientWidth,H=el.clientHeight;
  if(!W||!H)return;
  el.width=W*ratio;el.height=H*ratio;
  const ctx=el.getContext('2d');ctx.scale(ratio,ratio);
  const left=document.querySelector('.flow-marks').offsetLeft;
  const values=flowWeeks.map(w=>w.score), n=values.length;
  const x=i=>left+(W-left*2)*(n===1 ? .5 :i/(n-1));
  const y=k=>H*(.90-.79*k/flowMax);
  ctx.lineWidth=.7;
  for(let i=0;i<n;i++){
    ctx.strokeStyle='#ffffff20';ctx.setLineDash([2,5]);ctx.beginPath();ctx.moveTo(x(i),0);ctx.lineTo(x(i),H);ctx.stroke();
  }
  ctx.setLineDash([]);
  if(n>1){
    const score=t=>{
      const i=Math.max(0,Math.min(n-2,Math.floor(t))),f=Math.min(1,Math.max(0,t-i));
      return values[i]+(values[i+1]-values[i])*(f*f*(3-2*f));
    };
    const trace=(level)=>{
      const path=new Path2D();
      for(let u=-2;u<=W+3;u+=2){
        const v=u/W, t=(u-left)/(W-2*left)*(n-1);
        const top=y(score(t)), bottom=H*(1.12+.26*Math.sin(v*7+level*4));
        const ripple=H*(.13*Math.sin(v*10-level*4)+.12*Math.cos(v*6+level*4));
        path.lineTo(u,top+(bottom-top)*level+level*(1-level)*ripple*3.5);
      }
      return path;
    };
    const grad=ctx.createLinearGradient(0,H*.08,0,H*1.06);
    for(const [t,c] of [[0,'#54d4ff'],[.35,'#1662ff'],[.72,'#2531cd'],[1,'#1921af00']])grad.addColorStop(t,c);
    const fill=trace(0);fill.lineTo(W,H+2);fill.lineTo(0,H+2);fill.closePath();
    ctx.fillStyle=grad;ctx.fill(fill);
    ctx.save();ctx.clip(fill);ctx.globalCompositeOperation='screen';
    for(let j=0;j<=92;j++){
      const p=j/92;ctx.beginPath();ctx.lineWidth=.63;
      const alpha=(1-p)*(.24+.23*Math.pow(Math.cos(p*2*Math.PI),4));
      ctx.strokeStyle=`rgba(${Math.floor(32+95*p)},${Math.floor(135+115*(1-p))},255,${alpha})`;
      ctx.stroke(trace(p));
    }
    ctx.restore();
    ctx.shadowBlur=11;ctx.shadowColor='#2885ff';ctx.strokeStyle='#8eeaff';ctx.lineWidth=2;ctx.stroke(trace(0));ctx.shadowBlur=0;
  }
  values.forEach((v,i)=>{
    ctx.beginPath();ctx.arc(x(i),y(v),i===n-1?5:3.2,0,Math.PI*2);
    ctx.fillStyle=i===n-1?'white':'#142169';ctx.fill();ctx.strokeStyle='#a7efff';ctx.lineWidth=1.65;ctx.stroke();
    if(i===n-1){ctx.beginPath();ctx.arc(x(i),y(v),10,0,Math.PI*2);ctx.strokeStyle='#ffffff70';ctx.stroke();}
  });
}
