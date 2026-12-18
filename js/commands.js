/* Shared navigation. Shortcuts and tab order stay consistent across devices. */
const PAGES = {
  today:['Today','house'],train:['Training','gym'],money:['Money','wallet'],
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
</svg></span><span>Zoh Vector</span>`;
function userName(){return state.settings.name?.trim() || 'Zohayr';}
function shell(){
  const nav=Object.entries(PAGES).map(([id,[label,glyph]])=>`<button data-act="tab" data-tab="${id}">${icon(glyph)}<span>${label}</span></button>`).join('');
  const plus=`<button class="quick-add" data-act="log-menu" aria-label="Quick log">${icon('plus')}<span>Quick log</span></button>`;
  document.getElementById('header').innerHTML=`<div class="top-inner">
    <button class="brand" data-act="goto:today" aria-label="Zoh Vector home">${brand}</button>
    <nav class="main-nav" aria-label="Workspace">${nav}</nav>
    <div class="tools">
      <button class="icon-btn search-box" data-act="search" aria-label="Search" title="Search (Ctrl or ⌘ K)">${icon('search')}</button>
      <button class="icon-btn" data-act="notices" aria-label="Reminders">${icon('bell')}<i hidden></i></button>
      <button class="profile" data-act="more" aria-label="Profile, settings and backups"><span class="avatar"></span></button>
    </div>
  </div>`;
  document.getElementById('mobile-tabs').innerHTML=`<div>${nav}</div>${plus}`;
}
function updateShell(){
  document.title=PAGES[ui.tab][0]+' · Zoh Vector';
  document.querySelectorAll('[data-tab]').forEach(b=>{
    b.classList.toggle('on',b.dataset.tab===ui.tab);
    if(b.dataset.tab===ui.tab)b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  document.querySelector('.avatar').textContent=userName().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
  document.querySelector('[data-act=notices] i').hidden=!reminders().length;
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
  add('plus','Quick log','New entry',()=>act('log-menu'));
  for (const [id,[label,ic]] of Object.entries(PAGES)) add(ic,label,'Go to',()=>goTo(id));
  add('target','Add goal','Goals',()=>openGoal(),'new');
  add('review','Weekly review','Reflect and plan',()=>act('review'));
  for (const [id,label,p,ic] of LOG_TYPES) {
    if (id!=='close'||state.sales.active) add(ic,'Log '+label,pm(p).name,()=>act('log:'+id),id);
  }
  [['train','bjj','Jiu-jitsu','bjj'],['train','gym','Gym','gym'],['money','gartner','Gartner bonus','career'],['money','income','Income','income'],['money','overview','Portfolio','money']].forEach(([t,k,n,i])=>add(i,n,'Go to',()=>goTo(t,k),k));
  add('settings','Settings','Preferences and targets',()=>act('settings'));
  add('cloud','Backups','Export or restore data',()=>act('backup-menu'),'import file');
  if (!q.length) return rows;
  const capture=parseCapture(query);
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
    more:()=>sheetHead(userName())+menuRows([['brief-prefs','settings-2','Personalise daily brief'],['debrief','activity','Daily recap'],['experiment','repeat-2','Sleep experiment'],['handoff','notebook-pen','Copy summary for Notion'],['goto:goals','target','Goals'],['goto:review','review','Review'],['checkin','sun','Daily check-in'],['backup-menu','cloud','Backups'],['settings','settings','Settings']]),
    backups:backupMenu,
  });
  Object.assign(ACTIONS,{
    search:searchSheet,
    'backup-menu':()=>openDraft({kind:'backups'}),
    more:()=>openDraft({kind:'more'}),
    notices:()=>openDraft({kind:'notices'}),
    result:el=>{const r=matches[+el.dataset.index]; closeSheet(); r?.run();},
    'last-income':()=>openDraft(incomeDraft(addMonthsMk(monthKey(Date.now()),-1))),
  });
  document.addEventListener('input',e=>{if(e.target.id==='query')fillResults(e.target.value);});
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
    const date=todayIso(),c=state.checkins[date];
    return openDraft({kind,date,...data,note:c?.note||''});
  }
  openDraft({...newDraft(kind),...data});
}
