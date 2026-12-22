/* =========================================================
   Zoh Vector: actions, input binding, startup
   ========================================================= */

function render() {
  clearCaches();
  applyTheme();
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + ui.tab));
  updateShell();
  ({ today: renderToday, train: renderTrain, money: renderMoney, goals: renderGoals, review: renderReview })[ui.tab]();
  mountRibbons(document.querySelector('.screen.active'));
  rememberUi();
}
function goTo(tab, sub) {
  if (!Object.hasOwn(PAGES,tab)) return;
  ui.tab = tab;
  if (sub && tab === 'train') ui.train = sub;
  if (sub && tab === 'money') ui.money = sub;
  if (sub && tab === 'goals') ui.goals = sub;
  if (tab === 'review') ui.reviewAnchor = defaultReviewAnchor();
  closeSheet();
  render();
  document.getElementById('main').focus({preventScroll:true});
  window.scrollTo(0, 0);
}
function applyTheme() {
  const t = state.settings.theme || 'dark';
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
function rememberUi() {
  try { localStorage.setItem('zoh-os-ui', JSON.stringify({ day: todayIso(), tab: ui.tab, train: ui.train, money: ui.money, goals: ui.goals, totals: ui.totals, reviewKind: ui.reviewKind })); } catch (_) {}
}
function restoreUi() {
  try {
    const saved = JSON.parse(localStorage.getItem('zoh-os-ui') || '{}');
    if (saved.day===todayIso()&&Object.hasOwn(PAGES,saved.tab)) ui.tab=saved.tab;
    if (['gym','bjj'].includes(saved.train)) ui.train=saved.train;
    if (['overview','income','gartner','sales'].includes(saved.money)) ui.money=saved.money;
    if (['horizon','goals','wins'].includes(saved.goals)) ui.goals=saved.goals;
    if (['week','month','year'].includes(saved.totals)) ui.totals=saved.totals;
    if (['week','month','quarter','year'].includes(saved.reviewKind)) ui.reviewKind=saved.reviewKind;
  } catch {}
  ui.reviewAnchor = defaultReviewAnchor();
}
// Early in the week the current week is nearly empty, so open on last week.
function defaultReviewAnchor(kind = ui.reviewKind) {
  const dow = new Date().getDay() || 7;
  return kind === 'week' && dow <= 2 ? addWeeks(weekStartTs(), -1) : Date.now();
}

/* ---------- actions ---------- */
function commit(label, mutate) { return withUndo(label, mutate); }
const ACTIONS = {
  'tab': el => goTo(el.dataset.tab),
  'seg': el => {
    const k = el.dataset.seg, v = el.dataset.val;
    if (k === 'train') ui.train = v;
    if (k === 'money') ui.money = v;
    if (k === 'review') { ui.reviewKind = v; ui.reviewAnchor = defaultReviewAnchor(v); }
    if (k === 'goals') { ui.goals = v; ui.pace = null; }
    if (k === 'wins') ui.winFilter = v;
    if (k === 'totals') ui.totals = v;
    render();
  },
  'expand': el => { ui.expand[el.dataset.key] = !ui.expand[el.dataset.key]; render(); },
  'period': el => {
    const next = shiftAnchor(ui.reviewKind, ui.reviewAnchor, Number(el.dataset.dir));
    if (next > Date.now() && periodRange(ui.reviewKind, next).start > Date.now()) return;
    ui.reviewAnchor = Math.min(next, Date.now()); render();
  },
  'goto-month': el => { ui.reviewKind = 'month'; ui.reviewAnchor = Math.min(monthBounds(el.dataset.mk).start + DAY, Date.now()); render(); window.scrollTo(0, 0); },
  'review-year': el => { ui.reviewYear = Number(el.dataset.year); render(); },
  'log-menu': () => { if (mayDiscardForm()) openDraft({ kind: 'menu' }); },
  'settings': () => openDraft({ kind: 'settings' }),
  'sheet-close': dismissSheet,

  /* quick logging */
  'quick-gym': el => {
    const m = gymTemplates()[Number(el.dataset.i)], id = uid('gym');
    closeSheet();
    withUndo(m.map(cap).join(' + ') + ' logged', () => state.gym.sessions.push({ id, date: Date.now(), muscles: m.slice(), notes: '', quality: null }), { kind: 'gym', id });
  },
  'quick-meeting': () => {
    closeSheet();
    adjustMeeting(monthKey(Date.now()),1);
  },
  'edit': el => {
    const rec = findRec(el.dataset.kind, el.dataset.id);
    if (rec) openDraft(newDraft(el.dataset.kind, rec));
  },
  'review': el => {
    const due = reviewDue();
    const ws = el && el.dataset.ws ? Number(el.dataset.ws) : (due ? due.ws : weekStartTs());
    openDraft(reviewDraft(ws));
  },
  'toast-rate': el => {
    const rec = findRec(el.dataset.kind, el.dataset.id);
    if (rec) commit('Rated ' + el.dataset.v + '/5', () => { rec.quality = Number(el.dataset.v); });
  },
  'physique': () => {goTo('train','gym'); document.querySelector('[data-act=rate-physique]')?.scrollIntoView({block:'center'});},
  'portfolio': () => openDraft(newDraft('portfolio')),
  'add-inst': () => openDraft(newDraft('inst')),
  'add-legacy': () => openDraft(newDraft('legacy')),

  /* draft editing */
  'd-set': el => {
    const k=el.dataset.k, v=el.dataset.num?+el.dataset.v:el.dataset.v;
    draft[k]=['quality','rating','energy'].includes(k)&&draft[k]===v?null:v;
    rerenderSheet();
  },
  'd-toggle': el => { const a = draft[el.dataset.k], i = a.indexOf(el.dataset.v); if (i >= 0) a.splice(i, 1); else a.push(el.dataset.v); rerenderSheet(); },
  'd-step': el => {
    const k = el.dataset.k, min = el.dataset.min != null ? Number(el.dataset.min) : 0, max = el.dataset.max != null ? Number(el.dataset.max) : 99;
    draft[k] = Math.min(max, Math.max(min, (Number(draft[k]) || 0) + Number(el.dataset.d)));
    rerenderSheet();
  },
  'd-flip': el => { flipDraft(el.dataset.k); rerenderSheet(); },
  'd-tpl': el => { draft.muscles = gymTemplates()[Number(el.dataset.i)].slice(); rerenderSheet(); },
  'd-role': el => { if(draft.role===el.dataset.v)return; draft.role = el.dataset.v; draft.rate = defaultRate(el.dataset.v); rerenderSheet(); },
  'd-save': () => {
    const before = JSON.stringify(state);
    const label = saveDraft();
    if (!label || !saveState()) return;
    closeSheet(); render(); savedToast(label,before);
  },
  'd-delete': () => {
    const d = draft, list = listFor(d.kind);
    if (!list || !confirm('Delete this record?')) return;
    closeSheet();
    commit('Deleted', () => {
      const i = list.findIndex(x => String(x.id) === String(d.id));
      if (i >= 0) list.splice(i, 1);
      if (d.kind === 'income') state.money.incomes = state.money.incomes.filter(x => x.id !== d.id);
    });
  },
  'rv-step': el => { draft.step = Math.max(1, Math.min(3, draft.step + Number(el.dataset.d))); rerenderSheet(); document.getElementById('sheet').scrollTop = 0; },
  'rv-save': () => {
    const before = JSON.stringify(state);
    if (!saveReview() || !saveState()) return;
    closeSheet(); render(); savedToast('Review saved · targets set',before);
  },

  /* inline actions */
  'rate-physique': el => {
    const v = Number(el.dataset.v), wk = weekKey();
    commit('Physique rated ' + v + '/10', () => {
      state.physique.ratings = state.physique.ratings.filter(r => r.week !== wk);
      state.physique.ratings.push({ week: wk, value: v, date: Date.now() });
    });
  },
  'resolve-injury': el => commit('Injury cleared', () => { const i = state.injuries.find(x => String(x.id) === el.dataset.id); if (i) i.resolved = Date.now(); }),
  'toggle-inst': el => commit('Updated', () => { const i = state.bjj.instructionals.find(x => String(x.id) === el.dataset.id); if (i) { i.done = !i.done; i.completed = i.done ? Date.now() : null; } }),
  'delete-inst': el => commit('Removed', () => { state.bjj.instructionals = state.bjj.instructionals.filter(x => String(x.id) !== el.dataset.id); }),
  'toggle-sales': () => { const active = !state.sales.active;
    if (commit(active?'Remote sales on':'Remote sales off',()=>{state.sales.active=active;})) rerenderSheet(); },

  /* data */
  'backup': () => exportData(),
  'restore': () => pickFile(handleRestore),
  'link-matlog': () => pickFile(handleMatlog),
  'recover':()=>{const prev=recoverySnapshot(); if(prev)handleRestore(prev,'recover');else toast('No recovery copy available');},
  'reset': () => {
    if(!confirm('Reset this browser’s records and settings? Export first. A local recovery copy will replace the previous one.')) return;
    if(!replaceState(defaultState(),'reset'))return;
    goTo('today'); toast('Reset complete');
  },
  'undo': () => runUndo(),
};

function act(name, el) {
  if (name.startsWith('log:')) {
    const kind = name.slice(4);
    if (kind === 'menu') return openDraft({ kind: 'menu' });
    return openDraft(newDraft(kind));
  }
  if (name.startsWith('goto:')) { const [, tab, sub] = name.split(':'); return goTo(tab, sub); }
  const f = ACTIONS[name];
  if (f) f(el);
}

/* ---------- backup / restore ---------- */
async function exportData() {
  const original=blockedBackupJSON();
  if(storageStatus.blocked && original==null)return toast('Storage unavailable. Reopen this app in a browser with local storage enabled.');
  const name=(original!=null?'zoh-vector-recovery-':'zoh-vector-backup-')+todayIso()+'.json';
  const json=original??backupJSON();
  const markDone=()=>{
    if(original==null) {
      state.settings.lastBackupAt=Date.now();
      if(!saveState())return;
      render(); if(draft?.kind==='settings'||draft?.kind==='backups')rerenderSheet();
    }
    toast('Export requested · keep the file private');
  };
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Zoh Vector backup' });
      markDone();
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  markDone();
}
function pickFile(onData) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json,application/json';
  input.onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if(f.size>16*1024*1024)return toast('This file exceeds the 16 MB import limit');
    const reader = new FileReader();
    reader.onerror=()=>toast('Could not read that file');
    reader.onload = ev => {
      let parsed;
      try { parsed = JSON.parse(ev.target.result); } catch (_) { toast('That file isn\'t a valid backup'); return; }
      try { onData(parsed); } catch(err) { toast(err.message || "Invalid file"); }
    };
    reader.readAsText(f);
  };
  input.click();
}
function handleRestore(data,reason='restore') {
  if(classifyBackup(data).kind==='matlog')return handleMatlog(data);
  const next=prepareRestore(data);
  const summary=[next.gym.sessions.length+' gym',next.bjj.sessions.length+' BJJ',next.career.meetings.length+' meetings',
    next.sales.closes.length+' closes',next.money.incomes.length+' income months',next.legacy.items.length+' goals',
    Object.keys(next.reviews).length+' reviews',Object.keys(next.checkins).length+' check-ins'];
  if(!confirm((reason==='recover'?'Recover previous data? ':'Restore this backup? ')+summary.join(', ')+'. This replaces data in this browser. Existing data will be kept as the local recovery copy.'))return;
  if (!data.settings)next.settings.theme=state.settings.theme;
  if(!replaceState(next,reason))return;
  ui.expand={}; ui.pace=null; goTo('today'); toast('Restored · '+summary.slice(0,3).join(', '));
}
function handleMatlog(data) {
  const snapshot=matlogSnapshot(data,'backup');
  if (state.bjj.matlog && !confirm('Replace the linked Mat Log snapshot with '+snapshot.sessions.length+' sessions?')) return;
  if (commit('Mat Log linked · '+snapshot.sessions.length+' sessions',()=>{state.bjj.matlog=snapshot;}))closeSheet();
}

/* ---------- events ---------- */
function bind() {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el) {
      e.preventDefault(); hideTip();
      act(el.dataset.act,el);
      if(!el.isConnected && !draft && document.activeElement===document.body){
        const replacement=[...document.querySelectorAll('.screen.active [data-act]')].find(x=>JSON.stringify(x.dataset)===JSON.stringify(el.dataset));
        replacement?.focus({preventScroll:true});
      }
      return;
    }
    const tipEl = e.target.closest('[data-tip]');
    if (tipEl && tipEl.getAttribute('data-tip')) { showTip(tipEl, e.clientX, e.clientY); return; }
    hideTip();
  });
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const tipEl = e.target.closest('[data-tip]');
    if (tipEl && tipEl.getAttribute('data-tip')) { const r = tipEl.getBoundingClientRect(); showTip(tipEl, r.left + r.width / 2, r.top + 10); } else hideTip();
  });
  document.getElementById('sheetBg').addEventListener('click', e => { if (e.target.id === 'sheetBg') dismissSheet(); });
  const sheet = document.getElementById('sheet');
  const onInput = e => {
    const t = e.target;
    if (t.dataset.f && draft) {
      if(draft.kind==='checkin'&&t.dataset.f==='date'){
        if(e.type==='change' && isDateKey(t.value) && t.value<=todayIso()){
          if(draft.date===t.value)return;
          if(mayDiscardForm())openCheckin(t.value);
          else t.value=draft.date;
        }
        else if(e.type==='change') { t.value=draft.date; toast('Choose today or a past date'); }
        return;
      }
      if (t.dataset.rerender === 'income-month') {
        if (e.type !== 'change' || draft.month === t.value) return;
        if (!mayDiscardForm()) { t.value = draft.month; return; }
        draft = incomeDraft(t.value);
        initialForm = formSnapshot(draft);
        rerenderSheet();
        return;
      }
      const path = t.dataset.f.split('.');
      if (path.length === 2) draft[path[0]][path[1]] = t.value; else draft[path[0]] = t.value;
      updateDraftPreview();
    }
    if(t.dataset.set&&e.type==='change')updateSettingInput(t);
  };
  // Sliders on a page preview while you drag and save when you let go.
  document.addEventListener('input', e => {
    const at = e.target;
    if (at.type === 'range') at.style.setProperty('--fill', 100 * (at.value - at.min) / (at.max - at.min) + '%');
    if (e.target.dataset.beltPace != null) document.querySelector('.screen.active [data-belt]').innerHTML = beltPace(Number(e.target.value));
    if (e.target.dataset.save != null) {
      const monthly = Number(e.target.value);
      document.querySelector('.screen.active [data-save-amount]').innerHTML = gbp(monthly, true) + '<small> a month</small>';
      document.querySelector('.screen.active [data-save-dates]').innerHTML = portfolioDates(monthly);
    }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset.save == null) return;
    state.money.monthlySave = Number(e.target.value);
    saveState();
  });
  sheet.addEventListener('input', onInput);
  sheet.addEventListener('change', onInput);
  window.addEventListener('scroll', hideTip, { passive: true });
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());
  let width=window.innerWidth, settle=0;
  window.addEventListener('resize', () => {
    if(window.innerWidth===width)return;
    width=window.innerWidth; clearTimeout(settle);
    settle=setTimeout(()=>{mountRibbons(document.querySelector('.screen.active'),true);if(story)mountRibbons(document.getElementById('story'),true);},120);
  });
  window.addEventListener('storage',e=>{
    if(e.key!==null&&e.key!==STORAGE_KEY)return;
    if(!draft)syncDevice();
    else toast('Another tab changed these records. Close this form to refresh.');
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&!draft){
      syncDevice(); if(refreshMatlogFromLocal())saveState();
      render();
    }
  });
  document.addEventListener('keydown',handleKeys);
  document.addEventListener('focusin',e=>{
    if(!e.target.dataset.tip)return hideTip();
    const r=e.target.getBoundingClientRect();
    showTip(e.target,r.left+r.width/2,r.top+6);
  });
  let lastHour=new Date().getHours();
  setInterval(()=>{
    if(!draft&&!document.hidden&&lastHour!==new Date().getHours()){
      lastHour=new Date().getHours(); render();
    }
  },30000);
}
function syncDevice(){
  if(syncState()){
    undoFn=null;document.getElementById('toast').classList.remove('show');
    render();
  }
}
function handleKeys(e) {
  if(e.defaultPrevented||e.isComposing)return;
  const el=e.target, editor=el.matches('input,textarea,select,[contenteditable=true]');
  if(story){
    if(e.key==='Escape')closeStory();
    else if(e.key==='ArrowRight'||e.key==='ArrowLeft')moveStory(e.key==='ArrowRight'?1:-1);
    else if(e.key==='Tab'){
      const items=[...document.querySelectorAll('#story button:not([disabled]), #story input')], at=items.indexOf(document.activeElement);
      items[(at+(e.shiftKey?-1:1)+items.length)%items.length]?.focus();
    } else return;
    e.preventDefault();return;
  }
  if(e.key==='Escape'){
    hideTip();if(draft){e.preventDefault();dismissSheet();} return;
  }
  if(draft) {
    if(el.id==='query'&&['ArrowDown','ArrowUp','Enter'].includes(e.key)){
      e.preventDefault();
      if(e.key==='Enter')document.querySelector('#results .selected')?.click();
      else markResult(selectedResult+(e.key==='ArrowDown'?1:-1));
      return;
    }
    if(e.key==='Enter'&&el.matches('input:not([type=date],[type=month],[type=time])')&&!el.dataset.set){
      const submit=el.id==='say'?document.querySelector('#say-result button'):document.querySelector('#sheet :is([data-act="goal-save"],[data-act="d-save"],[data-act="checkin-save"])');
      if(submit){e.preventDefault();submit.click();}return;
    }
    if(e.key==='Tab'){
      const sheet=document.getElementById('sheet');
      const items=[...sheet.querySelectorAll('button, a[href], input, select, textarea, summary')].filter(i=>!i.disabled&&i.getClientRects().length);
      const a=items[0],b=items.at(-1);
      if((e.shiftKey&&(el===a||el===sheet))||(!e.shiftKey&&el===b)){
        e.preventDefault();(e.shiftKey?b:a)?.focus();
      }
    }
    return;
  }
  if(editor)return;
  if(((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k')||e.key==='/'){e.preventDefault();searchSheet();}
  else if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&e.key==='c'){e.preventDefault();openCheckin();}
  else if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&e.key==='l'){e.preventDefault();act('log-menu');}
}
function init(){
  shell(); restoreUi();
  registerOutcomes(); registerTraining(); registerCapital(); registerPay(); registerCalendar(); registerReflection(); registerInsights(); registerToday(); registerYear(); registerHorizon(); registerDays(); registerCommands();
  if(refreshMatlogFromLocal())saveState();
  bindSkies(); bind(); render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(()=>toast('Offline mode unavailable in this browser'));
  }
}
init();

(() => {
  const standalone = matchMedia('(display-mode: standalone)');
  const installed = () => standalone.matches || navigator.standalone === true;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    navigator.platform==='MacIntel' && navigator.maxTouchPoints>1;
  const isAndroid = /Android/i.test(navigator.userAgent);
  let promptEvent=null, justInstalled=false, offlineReady=false;
  function phoneStatus() {
    const el=document.querySelector('[data-install-status]');
    if (el) el.textContent=offlineReady?'Ready for offline use':'Preparing offline access…';
  }
  function refreshInstall() {
    if(draft?.kind==='installation') rerenderSheet();
  }
  addEventListener('beforeinstallprompt',e=>{
    e.preventDefault();
    promptEvent=e;
    refreshInstall();
  });
  addEventListener('appinstalled',()=>{
    justInstalled=true;
    promptEvent=null;
    refreshInstall();
  });
  standalone.addEventListener?.('change',refreshInstall);
  const instructions = {
    iphone:`<ol class="add-steps">
      <li>Open this link in <b>Safari</b> and tap <b>Share</b>.</li>
      <li>Choose <b>Add to Home Screen</b>. Leave <b>Open as Web App</b> on if shown.</li>
      <li>Tap <b>Add</b>, then launch Zoh Vector from your home screen.</li>
    </ol>`,
    android:`<ol class="add-steps">
      <li>Open this link in <b>Chrome</b> and tap the three-dot menu.</li>
      <li>Choose <b>Add to Home screen</b> or <b>Install app</b>.</li>
      <li>Confirm, then open Zoh Vector from the new icon.</li>
    </ol>`
  };
  function installPanel(){
    const done=installed()||justInstalled;
    const primary=ios?'iphone':'android', other=ios?'android':'iphone';
    const label=k=>k==='iphone'?'iPhone':'Android';
    return sheetHead(done?'Zoh Vector':'Add to Home Screen')+
      `<div class="install-heading"><img src="./icons/apple-touch-icon.png?v=ribbon" width="54" height="54" alt="">
      <div><b>${done?'Installed':'Zoh Vector'}</b>
        <span data-install-status aria-live="polite">${offlineReady?'Ready for offline use':'Preparing offline access…'}</span>
      </div></div>`+
      (done?'':`${promptEvent?'<button class="btn block mt16" data-act="install-prompt">Install Zoh Vector</button>':''}
      ${!ios&&!isAndroid?'<h3 class="mt16">Android</h3>':''}
      ${instructions[primary]}
      <details class="phone-info"><summary>Instructions for ${label(other)}</summary>${instructions[other]}</details>`)+
      `<p class="note mt16">${done?'Your changes stay in this installation. Keep a backup before clearing site data or changing devices.':'Open the app online the first time. If moving from another app, export your latest JSON there. Launch Vector from its icon and restore your backup once.'}</p>
      <button class="btn block line mt16" data-act="backup-menu">${icon('cloud')} Backups</button>
      `;
  }
  function registerPhone(){
    SHEETS.installation=installPanel;
    const originalMenu=SHEETS.more;
    SHEETS.more=()=>originalMenu()+menuRows([['installation','download',installed()?'App details':'Add to Home Screen']]);
    ACTIONS.installation=()=>openDraft({kind:'installation'});
    ACTIONS['install-prompt']=async()=>{
      const event=promptEvent;
      if(!event)return;
      promptEvent=null;
      try{await event.prompt();await event.userChoice;}
      catch{toast('Use your browser menu to install Vector.');}
      refreshInstall();
    };
    refreshInstall();
    if('serviceWorker' in navigator) {
      const checkOffline=async()=>{
        try{
          const reg=await navigator.serviceWorker.ready;
          const key='zoh-shell:'+reg.scope+':ribbon';
          offlineReady=await caches.has(key);
          phoneStatus();
        }catch{}
      };
      checkOffline();
      navigator.serviceWorker.addEventListener('controllerchange',checkOffline);
    }
  }
  registerPhone();
})();
