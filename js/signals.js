/* All suggestions are functions of local records. Each carries a source,
   explanation and explicit action. Passive suggestions never write records. */
const BRIEF_MODES = {auto:'Balanced',training:'Training',money:'Work & money',goals:'Goals',recovery:'Recovery'};
function validateBrief(s) {
  const prefs=s.settings.brief;
  if (prefs == null) return;
  requireValid(isRecord(prefs) && Object.hasOwn(BRIEF_MODES,prefs.mode)
    && (prefs.injuriesSeen==null || (isRecord(prefs.injuriesSeen) && isDateKey(prefs.injuriesSeen.week) && Array.isArray(prefs.injuriesSeen.ids) && prefs.injuriesSeen.ids.every(isText)))
    && (!prefs.hold || isDateKey(prefs.hold))
    && (!prefs.skipped || Array.isArray(prefs.skipped) && prefs.skipped.every(isText)),'daily brief');
}
function validateToday(s){
  const p=s.settings.today;
  if(p==null)return;
  requireValid(isRecord(p)&&[p.order,p.hidden].every(x=>x==null||Array.isArray(x)&&x.every(isText)),'Today layout');
}
// For each of the last eight complete weeks, replay exactly the part of the
// week remaining after today. Empty historical intervals count as zero logs.
// No dates are imputed for monthly meetings.
function weekRunway(){
  const ws=weekStartTs(),days=(new Date().getDay()||7),cutoff=localMidnight(ws,days);
  const t=targetsFor(ws), c=weekCounts(ws,cutoff);
  const rows=[];
  for(const [key,name,pillar,source] of [
    ['gym','Gym','gym',state.gym.sessions],
    ['bjj','Jiu-jitsu','bjj',bjjSessionsAll()],
    ['closes','Sales closes','sales',state.sales.closes]
  ]) {
    if(key==='closes'&&!state.sales.active) continue;
    const goal=t[key]??1;
    const first=source.reduce((d,x)=>Math.min(d,x.date),Infinity);
    const past=[], remaining=[];
    for(let i=8;i>=1;i--){
      const from=addWeeks(ws,-i),to=addWeeks(from,1);
      // No observations before the first week of this log.
      const n=inRange(source,from,to).length;
      past.push(to<=first?null:n);
      if(to<=first)continue;
      remaining.push(inRange(source,localMidnight(from,days),to).length);
    }
    const missing=Math.max(0,goal-c[key]), trials=remaining.length;
    rows.push({key,name,pillar,goal,actual:c[key],missing,trials,past,
      hits:remaining.filter(x=>x>=missing).length,days:7-days,
      typical:trials?sum(remaining)/trials:null,
      comparable:trials>=4&&days<7&&missing>0&&goal>0,
      priorHours:inRange(source,localMidnight(ws,days-1),cutoff).length});
  }
  return rows;
}
function rankedBrief() {
  const queue=[], date=todayIso(), now=new Date(), pref=state.settings.brief||{mode:'auto'};
  const add=(key,category,topic,glyph,s,why,defaultWeight=.5,persistent=false)=>{
    if(s&&queue.some(x=>x.action===s.action&&x.id===s.id))return;
    if(!s||!s.title||!s.action)return;
    if(!persistent && pref.hold===date && pref.skipped?.includes(key))return;
    const strength=(Number.isFinite(s.urgency)?s.urgency:defaultWeight)+(pref.mode===category ? .35 : 0);
    queue.push({...s,key,category,topic,glyph,why,persistent,strength});
  };
  const context=trainingContext();
  const due=reviewDue(),ws=weekStartTs();
  const check=state.checkins[date];
  const priorMk=addMonthsMk(monthKey(now),-1);
  if(isEmptyState()){
    return [{key:'welcome',topic:'Getting started',glyph:'arrow-down-to-line',
      title:'Start with your targets',detail:'Set how often you train, how many meetings you book and what you want to earn.',
      action:'settings',label:'Set targets',why:'Your records are stored locally.'}];
  }
  const latest=Math.max(...[lastDate(state.gym.sessions),lastDate(bjjSessionsAll()),lastDate(creditedMeetings()),
    state.sales.active && lastDate(state.sales.closes),latestIncome()?.updated,Object.keys(state.checkins).reduce((t,d)=>Math.max(t,dateInputToTs(d)),0)].filter(Boolean));
  const returning=Number.isFinite(latest)&&daysAgo(latest)>13;
  if(returning)add('restart','recovery','Fresh start','sunrise',{title:'Start from today',detail:`It’s been ${daysAgo(latest)} days since your last log. Check your energy and revisit any weekly targets that no longer fit.`,action:'checkin',label:'Check in'},'Past gaps can reflect missed logging. Old activity is a weak guide to your current routine.',1.4);
  const acknowledged = pref.injuriesSeen?.week===reviewKey() &&
    context.injuries.every(i=>pref.injuriesSeen.ids.includes(String(i.id)));
  if(!returning && (context.low || (context.injuries.length && !acknowledged))){
    const flags=acknowledged?0:context.injuries.length;
    add('recovery','recovery','Recovery','heart-pulse',{
      title:flags?'Check your limits before training':'Leave room for recovery',
      detail:flags?`${flags} ${flags===1?'injury is':'injuries are'} still marked active. Review restrictions before changing your training load.`:
      `Today’s check-in shows ${[check?.sleep!=null&&check.sleep<6?check.sleep+' hours of sleep':'',check?.energy&&check.energy<=2?'energy at '+check.energy+'/5':''].filter(Boolean).join(' and ')}. Reassess how you feel before a hard session.`,
      action:flags?'lab-injuries':'goto:train:gym',label:flags?'Review injuries':'Check training load'
    },'Active injuries, under six hours of sleep or energy at 2/5 or below take precedence over missed training targets. This is a prompt to reassess. Your clinician can advise on restrictions.',2,true);
  }
  if(!returning && !context.low && !context.injuries.length) {
    add('training','training','Training','gym',trainingSignal(),'Uses training logs, check-ins and open injury records. Missing sessions can change the suggestion.');
  }
  if(!returning) add('income','money','Earnings','wallet',capitalSignal(),'Uses recorded meetings, commissions and your configured targets. Projected pay is an estimate.');
  const loose=typeof connectable==='function'?connectable().length:0;
  const link=loose>1?{title:loose+' goals can track themselves',detail:'Vector already has the numbers. Connect them once and progress updates as you log.',action:'connect',label:'Connect them',urgency:.51}:linkedGoalSignal();
  add('goals','goals','Goals','target',outcomeSignal()||link,'Compares the linked records and time remaining with your goal. Off-pace outcomes come first.',.68);
  add('experiment','recovery','Experiment','moon',reflectionSignal(),'Your active experiment uses only days with relevant observations. Missing logs stay missing.',.6);
  if(due) add('review','review','Weekly review','review',{title:'Close out '+due.label, detail:'Compare your results with the targets you set and keep one lesson for the week ahead.',action:'review',label:'Begin review'},'Triggered by a due weekly review without a saved reflection.',now.getDay()===5 ? .52 : .87);
  if(state.money.incomes.length && !incomeFor(priorMk))add('income-gap','money','Missing income','income',{
    title:'Confirm '+mkLabel(priorMk)+' income',detail:'This month is missing from your earnings history. Check your statement before comparing your last three months.',action:'last-income',label:'Enter income'},'Skipped months are excluded from income averages.',.73);
  if(!check&&!returning){
    // A regular habit comes first in the morning. Otherwise it waits its turn.
    const recent=Object.keys(state.checkins).filter(d=>d>=dayKey(localMidnight(Date.now(),-14))).length;
    add('checkin','recovery','Check in','sun',{title:'How did you sleep?',detail:'Set the hours, then tap your energy.',action:'checkin',label:'Check in'},'Check-ins are matched to rated sessions on the same calendar day, so Vector can compare how you train on good and bad nights.',recent>=3&&now.getHours()<12?1.1:.34);
  }
  if(!returning && !context.low && !context.injuries.length && !context.doneToday){
    const gaps=weekRunway().filter(r=>r.comparable && r.hits<=r.trials*.25&&r.key!=='closes').sort((a,b)=>a.hits/a.trials-b.hits/b.trials);
    // The training call already covers a sport. Do not say it twice.
    const r=gaps.find(r=>!queue.some(x=>x.key==='training'&&(x.action==='log:bjj')===(r.key==='bjj')));
    if(r)add('pace','training','Weekly pace','chart-spline',{title:`${r.missing} ${r.key==='gym'?'gym':'BJJ'} ${r.missing===1?'session':'sessions'} to hit your target`,
      detail:`You logged that many after ${now.toLocaleDateString('en-GB',{weekday:'long'})} in ${r.hits} of ${r.trials} weeks. If the weekend is already full, revisit the target.`,
      action:'pace-detail',id:r.key,label:'See the pattern'},'Fewer than four weeks of records suppress this comparison. It only considers days after today.',.81);
  }
  // There is always a useful fallback, including when the user deferred every signal.
  const recap={key:'recap',topic:'Reflection',glyph:'notebook-pen',title:'Look back at today',detail:'See your logged results together and capture one thing worth repeating.',action:'debrief',label:'Daily recap',why:'You have no other active suggestions.'};
  return queue.length?queue.sort((a,b)=>b.strength-a.strength):[recap];
}
function summaryText(withMoney=false) {
  const ws=weekStartTs(), w=weekScore(ws), t=w.targets,c=w.counts;
  const q=gartnerNow(), entries=Object.entries(state.checkins).filter(([d])=>d>=tsToDateInput(ws)&&d<=todayIso());
  const sleep=entries.map(([,c])=>c.sleep).filter(Number.isFinite);
  return ['Zoh Vector · '+weekLabel(ws)+' · through '+fmtDate(Date.now()),
    'Week score '+w.score+'/100',
    'Gym '+c.gym+(t.gym?' / '+t.gym:'')+' · BJJ '+c.bjj+(t.bjj?' / '+t.bjj:''),
    'Monthly meetings '+q.monthCount+' / '+q.target+(state.sales.active?' · Weekly closes '+c.closes:''),
    sleep.length?'Sleep '+(sum(sleep)/sleep.length).toFixed(1)+'h across '+plural(sleep.length,'check-in'):'',
    withMoney?(state.sales.active?'Sales collected this week '+usd(c.cash,true)+' · ':'')+'Estimated net bonus '+gbp2(q.takeHome)+' · '+mkLabel(q.payMonth):'',
    t.focus?'Weekly focus · '+t.focus:'',
    'As recorded on '+todayIso()].filter(Boolean).join('\n');
}
