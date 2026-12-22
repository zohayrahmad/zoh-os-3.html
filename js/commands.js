/* Shared navigation. Shortcuts and tab order stay consistent across devices. */
const PAGES = {
  today:['Today','house'],train:['Train','gym'],money:['Money','wallet'],
  goals:['Goals','target'],review:['Review','chart-no-axes-combined']
};
const brand = `<span class="brand-symbol"><svg viewBox="19 19 62 62" aria-hidden="true">
  <defs>
    <linearGradient id="zEdge">
      <stop stop-color="var(--z-edge)"/>
      <stop offset="1" stop-color="var(--z-shade)"/>
    </linearGradient>
    <linearGradient id="zFace" x1="0" y1="1" x2="1" y2="0">
      <stop stop-color="var(--z-tip)"/>
      <stop offset=".56" stop-color="var(--z-light)"/>
      <stop offset="1" stop-color="var(--z-tip)"/>
    </linearGradient>
  </defs>
  <path fill="url(#zEdge)" d="M21 35Q24 23 37 23H79L66 35Z"/>
  <path fill="url(#zEdge)" transform="rotate(180 50 50)" d="M21 35Q24 23 37 23H79L66 35Z"/>
  <path fill="url(#zFace)" d="M79 23C78 33 76 36 68 42L21 77C22 67 24 64 32 58Z"/>
</svg></span>`;
function userName(){return state.settings.name?.trim() || 'Zohayr';}
function shell(){
  const tab=id=>`<button data-act="tab" data-tab="${id}">${icon(PAGES[id][1])}<span>${PAGES[id][0]}</span></button>`;
  document.getElementById('header').innerHTML=`<div class="top-inner">
    <button class="brand" data-act="goto:today" aria-label="Zoh Vector home">${brand}</button>
    <span class="top-date"></span>
    <button class="icon-btn" data-act="search" aria-label="Search" title="Search (Ctrl or ⌘ K)">${icon('search')}</button>
    <button class="profile" data-act="more" aria-label="Profile, reminders, settings and backups"><span class="avatar"></span><i hidden></i></button>
  </div>`;
  document.getElementById('mobile-tabs').innerHTML=`<div>${Object.keys(PAGES).map(tab).join('')}</div>
    <button class="quick-add" data-act="log-menu" aria-label="Quick log">${icon('plus')}</button>`;
}
function updateShell(){
  document.title=PAGES[ui.tab][0]+' · Zoh Vector';
  document.querySelectorAll('[data-tab]').forEach(b=>{
    b.classList.toggle('on',b.dataset.tab===ui.tab);
    if(b.dataset.tab===ui.tab)b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  document.querySelector('.top-date').textContent=new Date().toLocaleDateString('en-GB',{weekday:window.innerWidth<360?'short':'long',day:'numeric',month:'long'});
  document.querySelector('.avatar').textContent=userName().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
  document.querySelector('.profile i').hidden=!reminders().length;
  document.getElementById('warning').innerHTML=storageStatus.error?`<div class="flag risk">${icon('alert')}<span class="grow">${esc(storageStatus.error)}</span><button class="btn sm ghost" data-act="backup-menu">Data</button></div>`:'';
}
function menuRows(list) {
  return list.map(([a,i,t,s])=>`<button class="menu-line" data-act="${a}">${icon(i)}<span>${esc(t)}${s?'<small>'+esc(s)+'</small>':''}</span>${icon('right')}</button>`).join('');
}
function reminders() {
  const rows = [], date = todayIso(), bs = backupStatus(), due = reviewDue();
  const check = state.checkins[date];
  if (!check) rows.push(['checkin','sun','Daily check-in','Record sleep, energy and a short reflection.']);
  const sales=driftFlags().find(x=>x.key==='sales');
  if(sales)rows.push(['settings','sales','Are sales targets still active?','Last close '+sales.days+' days ago. Pause sales in Money & sales if your role changed.']);
  const injuries = state.injuries.filter(i=>!i.resolved);
  if (injuries.length) rows.push(['lab-injuries','injury','Review active injuries', injuries.map(i=>i.name).join(' · ')]);
  if (!isEmptyState()) {
    if (due) rows.push(['review','review','Review '+due.label,'Reflect and set targets for next week.']);
    const prev = addMonthsMk(monthKey(Date.now()),-1);
    if (state.money.incomes.length && !incomeFor(prev)) rows.push(['last-income','income','Close out '+mkLabel(prev),'Record your income for the month.']);
    if (bs.overdue) rows.push(['backup-menu','cloud','Save a backup',bs.last ? 'Last copy requested '+bs.age+' days ago.' : 'Your records are stored only in this browser.']);
  }
  return rows;
}
function backupMenu() {
  const bs = backupStatus();
  return sheetHead('Backups') + `<p class="note">Records stay in this browser on this device. Keep a private JSON copy before changing browsers, clearing storage or moving devices.</p>` +
    menuRows([['backup','download','Download backup',bs.last ? 'Last requested '+fmtDate(bs.last) : 'No previous export on record'],
      ['restore','upload','Restore backup','Choose a Vector or Zoh OS backup. Review the counts before replacing data.'],
      ...(recoverySnapshot() ? [['recover','undo-2','Recover previous data','Review the most recent safety copy.']] : []),
      ['link-matlog','link','Import Mat Log','Link technique and rolling history to BJJ.']]);
}

/* Results have callable actions and escaped text. Search never leaves the device. */
let matches = [], selectedResult = 0;
function commandResults(query) {
  const rows = [], q = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const add = (icon, label, detail, run, keywords='') => {
    const key = [label,detail,keywords].join(' ').toLocaleLowerCase();
    if (q.every(w=>key.includes(w))) rows.push({ icon,label,detail,run,first:q.length && String(label).toLocaleLowerCase().startsWith(q[0]) });
  };
  add('activity','Daily recap','Review the day',()=>act('debrief'));
  add('repeat-2','Sleep experiment','Test a change',()=>act('experiment'));
  add('notebook-pen','Copy summary for Notion','Private export',()=>act('handoff'));
  add('settings-2','Personalise daily brief','Preferences',()=>act('brief-prefs'));
  add('sun','Daily check-in','Sleep and energy',()=>act('checkin'),'journal');
  add('calendar-days','Training calendar','Every session by day',()=>act('calendar'),'month history');
  add('milestone','Horizon','When you reach your next milestones',()=>act('goto-horizon'),'forecast future projection what if');
  add('list-collapse','Arrange Today','Show, hide and reorder',()=>act('arrange'),'layout home');
  add('upload','Share this week','Save an image of your week',()=>shareWeek(weekStartTs()),'image card');
  add('calendar-range','Every day of the year','Year map',()=>{ui.reviewKind='year';goTo('review');},'heatmap history');
  add('play','Year recap','Totals and highlights',()=>act('story'),'review wrapped');
  add('target','Year targets',String((recapSeason()?.next)||yearNow()),()=>openPlan(recapSeason()?.next||yearNow()),'plan pace annual');
  add('plus','Quick log','New entry',()=>act('log-menu'));
  for (const [id,[label,ic]] of Object.entries(PAGES)) add(ic,label,'Go to',()=>goTo(id),id==='train'?'training':'');
  add('target','Add goal','Goals',()=>openGoal(),'new');
  add('review','Weekly review','Reflect and plan',()=>act('review'));
  for (const [id,label,p,ic] of LOG_TYPES) {
    if (id!=='close'||state.sales.active) add(ic,'Log '+label,pm(p).name,()=>act('log:'+id),id);
  }
  [['train','bjj','Jiu-jitsu','bjj'],['train','gym','Gym','gym'],['money','gartner','Gartner bonus','career'],['money','income','Income','income'],['money','overview','Portfolio','money'],...(state.sales.active?[['money','sales','Remote sales','sales']]:[])].forEach(([t,k,n,i])=>add(i,n,'Go to',()=>goTo(t,k),k));
  add('settings','Settings','Preferences and targets',()=>act('settings'));
  add('cloud','Backups','Export or restore data',()=>act('backup-menu'),'import file');
  if (!q.length) return rows;
  const capture=parseCapture(query)||parseNatural(query,true);
  const day=searchDay(query);
  if(day)rows.unshift({icon:'calendar-days',label:new Date(dateInputToTs(day)).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),detail:'Everything logged that day',first:true,run:()=>openDay(day)});
  if(capture)rows.unshift({icon:'zap',label:capture.label,detail:'Review before saving',first:true,run:()=>openCapture(capture)});
  state.legacy.items.forEach(g=>add('target',g.name,'Goal',()=>openGoal(g.id)));
  for (const k of ['gym','bjj','win','pb','injury','inst','income','close']) {
    if (k==='close' && !state.sales.active) continue;
    const type = LOG_TYPES.find(t=>t[0]===k);
    (listFor(k)||[]).slice().reverse().forEach(x=>{
      const label = (k==='win'&&x.title) || (['pb','injury','inst'].includes(k)&&x.name) || (k==='gym'&&x.muscles.map(cap).join(' + ')) || (k==='bjj'? 'BJJ · '+(x.minutes||state.bjj.sessionMinutes)+' min' :
        k==='income'?mkLabel(x.monthKey)+' · '+gbp(incomeTotal(x),true):k==='close'?usd(x.cash,true)+' collected':'Gym');
      const ts=x.date||x.started||x.added||x.updated;
      add(type?.[3]||'book-open',label,[type?.[1]||'Instructional',ts&&fmtDate(ts),x.notes].filter(Boolean).join(' · '),
        ()=>openDraft(newDraft(k,x)),ts?tsToDateInput(ts):'');
    });
  }
  Object.entries(state.reviews).reverse().forEach(([key,r])=>add('review','Week of '+key,[r.win,r.lesson,r.next?.focus].filter(Boolean).join(' · ')||'Weekly review',()=>openDraft(reviewDraft(weekStartTs(dateInputToTs(key)))),'review'));
  Object.entries(state.checkins).reverse().forEach(([key,c])=>add('sun','Check-in · '+key,c.note || 'Daily check-in',()=>openCheckin(key),'sleep energy'));
  const meetings=new Set();
  for(const meeting of state.career.meetings){
    const mk=monthKey(meeting.date);
    if(!validMeetingMonth(mk)||meetings.has(mk))continue;
    meetings.add(mk);
    add('career',mkLabel(mk)+' · '+plural(meetingsInMonth(mk),'meeting'),'Gartner',()=>openDraft({...newDraft('meeting'),month:mk}),mk);
  }
  return rows.sort((a,b)=>Number(b.first)-Number(a.first));
}
/* "12 Oct", "October 12 2025", "12/10" or "yesterday" open that day. */
function searchDay(query){
  const q=query.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g,'$1');
  if(q==='today')return todayIso();
  if(q==='yesterday')return dayKey(localMidnight(Date.now(),-1));
  let d,m,y,hit;
  if((hit=q.match(/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2}|\d{4}))?$/))){d=+hit[1];m=+hit[2];y=hit[3];}
  else if((hit=q.match(/^(\d{1,2}) ([a-z]{3,9})\.?(?: (\d{4}))?$/))){d=+hit[1];m=hit[2];y=hit[3];}
  else if((hit=q.match(/^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/))){d=+hit[2];m=hit[1];y=hit[3];}
  else return isDateKey(q)&&q<=todayIso()?q:null;
  if(typeof m==='string'){m=['january','february','march','april','may','june','july','august','september','october','november','december'].findIndex(n=>n.startsWith(m))+1;}
  if(!m)return null;
  const make=year=>`${year}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  // Without a year, the most recent one that is not in the future.
  const key=y?make(y.length===2?'20'+y:y):make(yearNow())<=todayIso()?make(yearNow()):make(yearNow()-1);
  return isDateKey(key)&&key<=todayIso()?key:null;
}
function fillResults(q) {
  matches = commandResults(q);
  selectedResult = 0;
  document.getElementById('results').innerHTML = matches.map((r,i)=>`<button class="menu-line" data-act="result" data-index="${i}">${icon(r.icon)}<span>${esc(r.label)}<small>${esc(r.detail)}</small></span>${icon('corner-down-left')}</button>`).join('') || '<div class="empty">No matches</div>';
  markResult(0);
}
function markResult(n) {
  if(!matches.length) return;
  const list = document.getElementById('results');
  list.children[selectedResult]?.classList.remove('selected');
  selectedResult = (n+matches.length)%matches.length;
  const item = list.children[selectedResult];
  item.classList.add('selected');
  document.getElementById('search-status').textContent = (selectedResult+1)+' of '+matches.length+' · '+matches[selectedResult].label;
  item.scrollIntoView({block:'nearest'});
}
function searchSheet() {
  openDraft({kind:'search'});
  fillResults('');
  document.getElementById('query').focus();
}
function registerCommands() {
  Object.assign(SHEETS,{
    search:()=> sheetHead('Search')+`<div class="query">${icon('search')}<input id="query" type="search" placeholder="Search or type “BJJ 60m 4 rounds”…" aria-label="Search records and commands" autocomplete="off"></div><div id="search-status" class="sr-only" role="status"></div><div id="results"></div><details class="more"><summary>Quick entry examples</summary><p class="note">Type “gym legs core 4/5”, “BJJ 75m 3 rounds”, “2 meetings”, “sleep 7.5h energy 4” or “close $800 5%”. Review the details before saving.</p></details>`,
    notices:()=>sheetHead('Reminders')+(menuRows(reminders()) || '<div class="empty">You’re up to date.</div>'),
    more:()=>{
      const due=reminders();
      return sheetHead(userName())+(due.length?`<div class="due-list">${menuRows(due)}</div>`:'')+
        menuRows([['debrief','notebook-pen','Daily recap'],['calendar','calendar-days','Training calendar'],
          ['open-today','calendar-check','Look back at a day'],['experiment','moon','Sleep experiment'],['arrange','list-collapse','Arrange Today'],['brief-prefs','settings-2','What Today puts first'],['handoff','arrow-up-right','Copy summary for Notion'],
          ['backup-menu','cloud','Backups'],['settings','settings','Settings']]);
    },
    backups:backupMenu,
  });
  Object.assign(ACTIONS,{
    search:searchSheet,
    'backup-menu':()=>openDraft({kind:'backups'}),
    more:()=>openDraft({kind:'more'}),
    notices:()=>openDraft({kind:'notices'}),
    'open-today':()=>openDay(todayIso()),
    result:el=>{const r=matches[+el.dataset.index]; closeSheet(); r?.run();},
    'last-income':()=>openDraft(incomeDraft(addMonthsMk(monthKey(Date.now()),-1))),
  });
  document.addEventListener('input',e=>{
    if(e.target.id==='query')fillResults(e.target.value);
    if(e.target.id==='say')previewSay(e.target.value);
  });
  ACTIONS['say-open']=()=>{
    const text=document.getElementById('say')?.value||'', match=parseCapture(text)||parseNatural(text);
    if(match)openCapture(match);
  };
}


// Only complete, unambiguous patterns match. Every result opens a draft.
function parseCapture(input){
  const q=input.trim().toLowerCase().replace(/\s+/g,' ');
  let m;
  if((m=q.match(/^(\d{1,2}) meetings?$/)) && +m[1]>0 && +m[1]<=50)
    return {kind:'meeting',count:+m[1],label:'Log '+plural(+m[1],'meeting')};
  if((m=q.match(/^bjj (\d{1,3})\s*(?:m|min|minutes?)(?: (\d{1,2}) rounds?)?(?: ([1-5])\/5)?$/)) && +m[1]>0)
    return {kind:'bjj',minutes:+m[1],rounds:m[2]===undefined?'':+m[2],quality:+m[3]||null,label:'Log '+q.replace('bjj','BJJ')};
  if((m=q.match(/^gym ([a-z ,+]+?)(?: ([1-5])\/5)?$/))){
    const muscles=[...new Set(m[1].split(/[, +]+/))];
    if(muscles.length&&muscles.every(x=>MUSCLES.includes(x)))
      return {kind:'gym',muscles,quality:+m[2]||null,label:'Log gym · '+muscles.map(cap).join(' + ')};
  }
  if(state.sales.active&&(m=q.match(/^close \$?(\d+(?:\.\d{1,2})?) (\d{1,3}(?:\.\d{1,2})?)%$/))&&+m[1]>0&&+m[2]<=100)
    return {kind:'close',cash:m[1],rate:m[2],label:'Review sale · $'+m[1]+' at '+m[2]+'%'};
  if((m=q.match(/^sleep (\d{1,2}(?:\.\d+)?)\s*(?:h|hours?)? energy ([1-5])(?:\/5)?$/))&&+m[1]<=24)
    return {kind:'checkin',sleep:m[1],energy:+m[2],label:'Check in · '+m[1]+' h, energy '+m[2]+'/5'};
  return null;
}
function openCapture({kind,label,...data}){
  if(kind==='checkin'){
    const date=data.date||todayIso(),c=state.checkins[date];
    return openDraft({kind,...data,date,note:c?.note||''});
  }
  openDraft({...newDraft(kind),...data});
}

/* Plain sentences, typed or dictated. Works out one kind of entry and always
   opens the form, so a wrong guess costs a tap and never a wrong record. */
const MUSCLE_WORDS = {
  chest:'chest',pecs:'chest',back:'back',lats:'back',shoulders:'shoulders',shoulder:'shoulders',delts:'shoulders',
  arms:'arms',arm:'arms',biceps:'arms',bis:'arms',triceps:'arms',tris:'arms',legs:'legs',leg:'legs',quads:'legs',hamstrings:'legs',glutes:'legs',
  calves:'legs',core:'core',abs:'core',
};
const SPLIT_WORDS = { push:['chest','shoulders','arms'], pull:['back','arms'], upper:['chest','back','shoulders','arms'], 'full body':MUSCLES };
const FEEL_WORDS = [[5,/\b(amazing|incredible|best|unreal|class)\b/],[4,/\b(great|good|strong|solid)\b/],[3,/\b(ok|okay|average|decent|alright)\b/],[2,/\b(rough|poor|bad|weak|tired|flat)\b/]];
const NUMBER_WORDS = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
function spokenDate(q) {
  if (/\b(yesterday|last night)\b/.test(q)) return dayKey(localMidnight(Date.now(), -1));
  const names = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const i = names.findIndex(n => new RegExp('\\b' + n + '\\b').test(q));
  if (i < 0) return todayIso();
  return dayKey(localMidnight(Date.now(), -((new Date().getDay() - i + 7) % 7)));
}
function parseNatural(input, searching = false) {
  let q = ' ' + input.toLowerCase().replace(/[’']/g, '').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[,;!?]+|\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  NUMBER_WORDS.forEach((w, n) => { q = q.replace(new RegExp('\\b' + w + '\\b', 'g'), n); });
  q = q.replace(/\ban hour and a half\b/g, '90 min').replace(/\b(?:an|1) hour\b/g, '60 min').replace(/(\d+) and a half\b/g, '$1.5').replace(/\b(?:a|an) (?=(?:gartner )?meeting\b)/g, '1 ');
  if (q.trim().length < 4) return null;
  const date = spokenDate(q), num = re => { const m = q.match(re); return m ? Number(m[1]) : null; };
  const when = date === todayIso() ? '' : ' · ' + fmtDay(dateInputToTs(date));
  const rated = num(/\b([1-5]) ?(?:\/|out of) ?5\b/);
  const feel = rated ?? FEEL_WORDS.find(([, re]) => re.test(q))?.[0] ?? null;
  const found = [...new Set([...Object.entries(SPLIT_WORDS).filter(([w]) => new RegExp('\\b' + w + '\\b').test(q)).flatMap(([, m]) => m),
    ...q.trim().split(/[ +&/]+/).map(w => Object.hasOwn(MUSCLE_WORDS, w) ? MUSCLE_WORDS[w] : null).filter(Boolean)])];
  const notes = input.trim().split(/\s+/).length > 5 ? input.trim() : '';

  if (/\b(slept|sleep)\b/.test(q)) {
    const sleep = num(/\b(?:slept|sleep)\b\D{0,16}(\d{1,2}(?:\.\d+)?)/), energy = num(/\benergy\b\D{0,8}([1-5])\b/);
    if (sleep == null || sleep > 24) return null;
    return { kind: 'checkin', date, sleep: String(sleep), energy, label: `Check in · ${sleep} h${energy ? ', energy ' + energy + '/5' : ''}${when}` };
  }
  const meetings = num(/\b(\d{1,2}) (?:gartner |more |new )*meetings?\b/);
  if (meetings >= 1 && meetings <= 50) {
    const named = MONTHS.findIndex(m => new RegExp('\\b' + m.toLowerCase() + '[a-z]*\\b').test(q));
    let month = /\blast month\b/.test(q) ? addMonthsMk(monthKey(Date.now()), -1) : monthKey(Date.now());
    if (named >= 0) {
      month = yearNow() + '-' + String(named + 1).padStart(2, '0');
      if (month > monthKey(Date.now())) month = addMonthsMk(month, -12);
    }
    if (!validMeetingMonth(month)) return null;
    return { kind: 'meeting', count: meetings, month, batch: true, label: `Add ${plural(meetings, 'meeting')} to ${mkLabel(month)}` };
  }
  const cash = q.match(/\bclosed?\b.*?\$? ?(\d+(?:\.\d{1,2})?) ?(k)?\b/);
  if (cash && state.sales.active) {
    const amount = Number(cash[1]) * (cash[2] ? 1000 : 1), rate = num(/(\d{1,3}(?:\.\d{1,2})?) ?(?:%|percent)/);
    if (amount >= 20 && (rate == null || rate <= 100)) {
      const role = /\bcloser\b/.test(q) ? 'closer' : state.sales.role;
      return { kind: 'close', cash: String(amount), rate: rate ?? defaultRate(role), role, date, label: `Log close · ${usd(amount, true)}${rate != null ? ' at ' + rate + '%' : ''}${when}` };
    }
  }
  const record = input.match(/\b(?:pb|pr|personal best)\b[:\s]*(.+)/i);
  if (record && record[1].trim().length > 2) return { kind: 'pb', name: record[1].trim(), date, label: 'Log PB · ' + record[1].trim() };
  if (/\b(bjj|jiu|jiujitsu|jitsu|grappling|rolled|rolls|mats|open mat|nogi|no-gi)\b/.test(q)) {
    const hours = num(/(\d(?:\.\d+)?) ?(?:h|hours?|hrs?)\b/), minutes = num(/(\d{2,3}) ?(?:m|min|mins|minutes)\b/) ?? (hours ? Math.round(hours * 60) : null);
    const rounds = num(/(\d{1,2}) ?(?:rounds?|rolls)\b/);
    return { kind: 'bjj', minutes: minutes && minutes <= 1440 ? minutes : labBjjMinutes().minutes, rounds: rounds ?? '', quality: feel, date, notes,
      label: `Log BJJ${minutes ? ' · ' + minutes + ' min' : ''}${rounds ? ', ' + plural(rounds, 'round') : ''}${when}` };
  }
  const gymWord = /\b(gym|trained|workout|lifted|lifting|session|day)\b/.test(q);
  if (found.length && (!searching || gymWord || found.length > 1 || rated)) {
    const muscles = MUSCLES.filter(m => found.includes(m));
    return { kind: 'gym', muscles, quality: feel, date, notes, label: 'Log gym · ' + muscles.map(cap).join(' + ') + (feel ? ' · ' + feel + '/5' : '') + when };
  }
  return null;
}
function previewSay(text) {
  const match = text.trim() ? parseCapture(text) || parseNatural(text) : null, el = document.getElementById('say-result');
  el.innerHTML = match ? `<button class="btn block" data-act="say-open">${esc(match.label)}${icon('arrow-right')}</button>` :
    text.trim().length > 5 ? '<p class="note">Try “legs and core yesterday, 4 out of 5” or “slept 7 hours, energy 4”.</p>' : '';
}
