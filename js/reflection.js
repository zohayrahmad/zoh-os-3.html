/* Review uses local calendar boundaries. Sleep is logged on waking, so an
   experiment chosen today starts with tomorrow's check-in. No extra log. */
function validateReflection(s) {
  if (!Object.hasOwn(s, 'experiments')) return;
  validateList(s.experiments, 'sleep experiment', x =>
    x.type === 'sleep' && isDateKey(x.start) && [7, 14].includes(x.nights)
    && [7, 7.5, 8, 8.5, 9].includes(x.hours)
    && optional(x.cue, t => isText(t) && t.length <= 160)
    && optional(x.closed, d => isDateKey(d) && calendarIndex(isoToTs(d)) >= calendarIndex(isoToTs(x.start)) - 1));
  requireValid(s.experiments.filter(x => !x.closed).length <= 1, 'active experiment');
}
function refActive() { return state.experiments?.find(x => !x.closed); }
function refDay(t, delta = 0) { return tsToDateInput(localMidnight(t, delta)); }
function refLabel(t) {
  const d = new Date(t);
  return d.getDate() + ' ' + MONTHS[d.getMonth()];
}
function refExperiment(x, now = Date.now()) {
  const start = isoToTs(x.start), last = localMidnight(start, x.nights - 1);
  const cutoff = Math.min(now, x.closed ? isoToTs(x.closed) : Infinity);
  const days = Array.from({length:x.nights}, (_, i) => {
    const date = refDay(start, i);
    const before = state.checkins[refDay(start, i - x.nights)];
    const entry = state.checkins[date];
    const future = date > refDay(cutoff);
    const measured = !future && entry?.sleep != null;
    const pair = measured && entry.energy != null && before?.energy != null && before.sleep != null;
    return {date, before, entry, future, measured, pair, hit: measured && entry.sleep >= x.hours};
  });
  const elapsed = days.filter(d => !d.future).length;
  const recorded = days.filter(d => d.measured).length;
  const hits = days.filter(d => d.hit).length;
  const matched = days.filter(d => d.pair);
  const n = matched.length;
  const compare = n >= 4 ? {
    old: sum(matched, d => d.before.energy) / n, current: sum(matched, d => d.entry.energy) / n,
    oldHits: matched.filter(d => d.before.sleep >= x.hours).length, hits: matched.filter(d => d.hit).length
  } : null;
  return {start, last, days, elapsed, recorded, hits, n, compare, ready: elapsed === x.nights};
}
function refConclusion(x, r) {
  if (!r.ready && !x.closed) {
    return r.elapsed ? 'Keep logging sleep and energy together. Missing days stay blank.' :
      'Your first reading is tomorrow morning. Check in today to fill the last baseline day.';
  }
  if (!r.compare) return 'Too few paired days to compare. Repeat after a week of regular check-ins.';
  const delta = r.compare.current - r.compare.old;
  if (r.compare.hits <= r.compare.oldHits) return 'You reached the sleep target no more often on matched days. Try a different evening cue.';
  if (Math.abs(delta) < 0.1) return 'You hit the target more often with little change in average energy. Consider a longer test.';
  return delta > 0 ? 'Higher energy coincided with more nights on target. Repeat the same cue to see if the pattern holds.' :
    'More nights on target came with lower energy. Check what else changed, such as training volume.';
}
function reflectionSignal() {
  const x = refActive();
  if (!x) return null;
  const r = refExperiment(x), c = state.checkins[refDay(Date.now())];
  if ((r.ready && c?.sleep != null && c?.energy != null) || refDay(r.last) < refDay(Date.now())) {
    return {title:'Review your sleep experiment', detail:refConclusion(x, r), action:'experiment', label:'See results', urgency:0.84};
  }
  if (c?.sleep == null || c?.energy == null) return {
    title: r.elapsed ? 'Complete your experiment reading' : 'Capture one more baseline day',
    detail: `Log sleep and energy together. ${r.n} weekdays matched so far.`,
    action:'checkin', label:'Check in', urgency:0.68
  };
  return null;
}

/* A short, date-aware recap of facts and one grounded question. Meeting
   totals are excluded because users may enter a full month in one go. */
function refDaily(ts) {
  const start = localMidnight(ts), end = localMidnight(ts, 1);
  const c = state.checkins[refDay(start)];
  const gym = gymIn(start,end), bjj = bjjIn(start,end), closes = closesIn(start,end);
  const rows = [], wins = inRange(state.wins, start,end), pbs = inRange(state.gym.pbs,start,end);
  const load = gym.length + bjj.length;
  if (c && (c.sleep != null || c.energy != null)) rows.push(['Check-in',
    [c.sleep != null && c.sleep+' h sleep', c.energy != null && c.energy+'/5 energy'].filter(Boolean).join(' · ')]);
  if (c?.note && !rows.length) rows.push(['Check-in','Reflection']);
  if (gym.length) rows.push(['Gym', plural(gym.length,'session') +
    (gym.some(g => g.muscles.length) ? ' · ' + [...new Set(gym.flatMap(g=>g.muscles))].map(cap).join(', ') : '')]);
  if (bjj.length) rows.push(['BJJ', plural(bjj.length,'session') +
    (bjj.every(b=>b.minutes&&!b.estimated) ? ' · '+sum(bjj,b=>b.minutes)+' min' : '')]);
  if (closes.length) rows.push(['Sales', plural(closes.length,'close')+' · '+usd(sum(closes,s=>s.cash),true)+' collected']);
  for (const pb of pbs) rows.push(['Personal best', pb.name]);
  for (const w of wins) rows.push(['Win', w.title]);
  const question = c?.energy <= 2 && c?.energy != null ? 'What could make the next low-energy day easier?' :
    pbs.length ? 'Which part of your preparation would you repeat?' :
    closes.length ? 'Which part of the conversation moved the deal forward?' :
    load > 1 ? 'How did the second session feel compared with the first?' :
    load ? 'What would you change in your next session?' :
    wins.length ? 'What made this win possible?' : 'What helped you most that day?';
  return {rows, question, note:c?.note || '', c};
}
function refDailySheet() {
  const ts = isoToTs(draft.date), today = refDay(Date.now()) === draft.date;
  const { rows, question, note, c } = refDaily(ts);
  const e = refActive();
  const links = rows.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  return sheetHead('Daily recap') +
    `<div class="ref-date"><button data-act="debrief" data-shift="-1" aria-label="Previous day">${icon('left')}</button>
      <b>${today?'Today · ':''}${fmtDate(ts)}</b>
      <button data-act="debrief" data-shift="1" aria-label="Next day" ${today?'disabled':''}>${icon('right')}</button></div>
      ${links?`<dl class="ref-records">${links}</dl>`:'<p class="note mt12">No dated activity logged for this day.</p>'}
      <p class="ref-question">${esc(note || question)}</p>
      <button class="btn block" data-act="debrief-check">${c ? 'Edit check-in' : 'Add check-in'}</button>
      <button class="btn ghost block mt8" data-act="experiment">${e?'View sleep experiment':'Try a sleep experiment'}</button>`;
}

/* Examine the longest recurring shortfall first. Count only observed
   weeks, separate reviewed targets from current defaults, and never count
   incomplete weeks in an end-of-week comparison. */
function refPeriod(range) {
  const end = Math.min(range.end, localMidnight(Date.now(),1));
  const ws = weekStartTs(end - 1);
  const completed = end === addWeeks(ws,1) && range.end <= Date.now();
  const cutoff = completed ? end : ws;
  const entries = Object.entries(state.checkins).filter(([d])=>d>=refDay(range.start) && d<refDay(end));
  const paired = entries.filter(([,c])=>c.energy != null && c.sleep != null);
  const hits = paired.filter(([,c])=>c.sleep >= 7).length;
  const weekly = !range.months && !range.mk;
  if (weekly) {
    const last = Array.from({length:6},(_,i)=>{
      const day = addWeeks(cutoff,-1-i);
      return {actual:weekCounts(day), t:targetsFor(day)};
    });
    const targets = targetsFor(ws);
    const choices = [['gym','gym'],['bjj','BJJ'],['closes','sales']].map(([key,label])=>{
      const observed = last.filter(({t,actual})=>t[key]>0 && (t.fromReview || actual.gym+actual.bjj+actual.closes>0));
      return {key,label,n:observed.length,miss:observed.filter(r=>r.actual[key]<r.t[key]).length,
        avg:observed.length ? sum(observed,r=>r.actual[key])/observed.length : 0};
    }).filter(r=>r.n>=3 && r.miss/r.n>=0.66 && targets[r.key]>0 && (r.key!=='closes'||state.sales.active))
      .sort((a,b)=>b.miss/b.n-a.miss/a.n);
    if (choices.length) {
      const r = choices[0];
      return {title:`Revisit the ${r.label} target`,
        detail:`Below target in ${r.miss} of ${r.n} weeks with logs or targets, averaging ${r.avg.toFixed(1)} per week. Check for missing entries before adjusting. The last six full weeks use review targets or current defaults.`,
        action:'review', label:'Review targets', ws: weekStartTs()};
    }
  }
  if (paired.length>=4 && hits/paired.length<0.75) return {title:'Test a different evening cue',
    detail:`Sleep fell below seven hours on ${paired.length-hits} of ${paired.length} days with both sleep and energy logged. Test one change and compare your energy on matching weekdays.`,
    action:'experiment',label: refActive()?'View test':'Try it'};
  const sessions = [...gymIn(range.start,end), ...bjjIn(range.start,end)];
  const days = [...new Set(sessions.map(s=>refDay(s.date)))];
  const linked = days.filter(d=>state.checkins[d]?.energy!=null);
  if (days.length && linked.length*2 < days.length) return {title:'Connect energy to training',
    detail:`Only ${linked.length} of ${days.length} training days have energy ratings. Check in on training days to see whether session quality varies with energy.`,
    action:'checkin',label:'Check in'};
  const sleep = entries.filter(([,c])=>c.sleep!=null);
  const avg = sleep.length ? (sum(sleep,([,c])=>c.sleep)/sleep.length).toFixed(1) : null;
  const active = new Set([...days,...closesIn(range.start,end).map(s=>refDay(s.date)),...entries.map(([d])=>d),...inRange(state.wins,range.start,end).map(s=>refDay(s.date))]);
  return {title:active.size? plural(active.size, 'day')+' with logs':'Start with a check-in',
    detail:[sessions.length && plural(sessions.length,'session')+' across '+plural(days.length,'training day'),
      avg && avg+' h average sleep from '+plural(sleep.length,'reading')].filter(Boolean).join(' · ') ||
       'Record sleep and energy to compare your recovery across the week.',
    action:'debrief',label:'Daily recap'};
}

function refStrip(r) {
  return `<div class="ref-strip" aria-hidden="true">${r.days.map(d=>
    `<span class="${d.future?'ahead':!d.measured?'missing':d.hit?'hit':'short'}"></span>`).join('')}</div>`;
}
function refMeter(x, r) {
  return `<div class="ref-metric"><b>${x.hours} h+ sleep</b><span>${r.elapsed} / ${x.nights} nights</span></div>${refStrip(r)}
    <p class="note">${r.hits} on target · ${r.recorded-r.hits} below · ${r.elapsed-r.recorded} missing</p>`;
}
function reflectionPanel(range) {
  const insight = refPeriod(range);
  const x = refActive(), r = x ? refExperiment(x) : null;
  const link = (act,label,attr='')=>`<button class="card-link" data-act="${act}" ${attr}>${esc(label)} ${icon('arrow-right')}</button>`;
  const test = `<div class="row between"><h3>${x?'Sleep experiment, '+r.elapsed+' of '+x.nights+' nights':'Test your sleep'}</h3>${link('experiment',x?(r.ready?'See results':'Open'):state.experiments?.length?'Past tests':'Start')}</div>
    ${x?refMeter(x,r):'<p class="note">Change one evening habit for a week. Vector compares your energy with the same weekdays before.</p>'}`;
  // A count of days is not worth a heading. Only show a finding you can act on.
  const finding = insight.action === 'debrief' ? '' : `<div class="ref-period"><h3>${esc(insight.title)}</h3><p class="note">${esc(insight.detail)}</p>
    ${insight.action === 'experiment' ? '' : link(insight.action,insight.label,insight.ws ? `data-ws="${insight.ws}"` : '')}</div>`;
  return card(finding ? 'Worth noticing' : 'Sleep', finding + `<div class="${finding ? 'ref-test' : ''}">${test}</div>`, {cls:'ref-summary',right:sectionLink('debrief','Daily recap')});
}
function refExperimentSetup() {
  const d = draft;
  const choices = (key, values, label) => `<div class="ref-choices">${values.map(n=>
    `<button data-act="d-set" data-num="1" data-k="${key}" data-v="${n}" aria-pressed="${n===d[key]}">${n} ${label}</button>`).join('')}</div>`;
  const first = localMidnight(Date.now(),1), last = localMidnight(first,d.nights-1);
  return sheetHead('Sleep experiment') +
    `<p class="ref-question">Does a longer night line up with more energy?</p>
    <p class="note">Pick one evening cue. Starting tomorrow, log sleep and energy in the usual check-in. Vector compares each day with the same weekday ${d.nights===7?'one week':'two weeks'} earlier.</p>
    ${field('Sleep target',choices('hours',[7,7.5,8,8.5,9],'h'))}
    ${field('Test length',choices('nights',[7,14],'nights'))}
    ${field('Evening cue',fInput('cue',d.cue,'maxlength="160" placeholder="e.g. Leave phone outside bedroom"'))}
    <p class="note mt12">${refLabel(first)} – ${refLabel(last)} · At least four pairs of check-ins are needed to compare energy.</p>
    <button class="btn block mt16" data-act="experiment-start">Start tonight</button>`;
}
function refHistory() {
  const closed = (state.experiments || []).filter(x=>x.closed).slice().reverse();
  if (!closed.length) return '';
  return `<div class="ref-archive"><b>Past experiments</b>${closed.map(x=>`<button data-act="experiment" data-id="${esc(x.id)}"><span>${x.hours} h+ · ${fmtDate(isoToTs(x.start))}</span>${icon('right')}</button>`).join('')}</div>`;
}
function refExperimentSheet() {
  const x = draft.viewId != null ? state.experiments?.find(t=>String(t.id)===String(draft.viewId)) : refActive();
  if (!x) return sheetHead('Sleep experiments') +
    `<button class="btn block mt12" data-act="experiment-new">Start a new experiment</button>
    ${!refActive() && state.experiments?.length ? '<button class="btn block line mt8" data-act="experiment-repeat">Adjust and repeat the last test</button>' : ''}${refHistory()}`;
  const r = refExperiment(x);
  const {compare:m, n} = r;
  const result = m ? `<dl class="ref-records">
    <div><dt>Energy before</dt><dd>${m.old.toFixed(1)} / 5</dd></div>
    <div><dt>Energy during</dt><dd>${m.current.toFixed(1)} / 5</dd></div>
    <div><dt>Target nights</dt><dd>${m.oldHits} → ${m.hits} of ${n}</dd></div></dl>` : '';
  const today = refDay(Date.now());
  const c = state.checkins[today];
  const dateAction = !r.elapsed && (c?.sleep == null || c?.energy == null)
    ? {date:today} : r.days.find(d=>!d.future && (!d.measured || d.entry.energy == null));
  const period = x.closed && !r.elapsed ? 'Ended before the first night' :
    refLabel(r.start)+' – '+refLabel(x.closed ? Math.min(isoToTs(x.closed),r.last) : r.last);
  return sheetHead(x.closed?'Experiment results':'Sleep experiment') +
    `<p class="note">${period} · ${esc(x.cue||'Sleep target')}</p>
    <div class="ref-progress">${refMeter(x,r)}</div>
    ${result}<p class="note mt12">${n} paired weekdays · ${m ? 'Compared with the previous '+x.nights+' days. Other changes could affect energy.' : 'At least four pairs with sleep and energy are needed.'}</p>
    <p class="ref-advice">${esc(refConclusion(x,r))}</p>
    ${x.closed ? (refActive()?'':'<button class="btn block mt16" data-act="experiment-repeat">Adjust and repeat</button>') : `
      ${dateAction?`<button class="btn block mt12" data-act="debrief-check" data-date="${dateAction.date}">Check in for ${refLabel(isoToTs(dateAction.date))}</button>`:''}
      <button class="btn block ${r.ready&&!dateAction?'':'line'} mt12" data-act="experiment-end">${r.ready?'Finish experiment':'End early'}</button>
      ${refHistory()}`}`;
}
function refOpenSetup(previous) {
  openDraft({kind:'experimentSetup', hours:previous?.hours||7.5, nights:previous?.nights||7,
    cue:previous?.cue ?? 'Put my phone away 30 minutes before bed'});
}
function registerReflection() {
  Object.assign(SHEETS,{debrief:refDailySheet,experiment:refExperimentSheet,experimentSetup:refExperimentSetup});
  Object.assign(ACTIONS,{
    debrief:el=>{
      const offset = Number(el?.dataset?.shift || 0);
      const base = offset && draft?.kind==='debrief' ? isoToTs(draft.date) : Date.now();
      const date = refDay(base,offset);
      if (isDateKey(date) && date<=refDay(Date.now())) openDraft({kind:'debrief',date});
    },
    'debrief-check':el=>openCheckin(el?.dataset.date || draft.date),
    experiment:el=>{
      if (!state.experiments?.length) return refOpenSetup();
      openDraft({kind:'experiment',viewId:el?.dataset?.id || null});
    },
    'experiment-new':()=>{if(!refActive())refOpenSetup();},
    'experiment-start':()=>{
      if (refActive()) return toast('Finish the current experiment first');
      const x = {type:'sleep', id:uid('exp'), start:refDay(Date.now(),1), nights:draft.nights,
        hours:draft.hours, cue:draft.cue.trim(), closed:null};
      if (commit('Sleep experiment started',()=>{ (state.experiments ??= []).push(x); })) closeSheet();
    },
    'experiment-end':()=>{
      const x = refActive();
      if (!x) return;
      if (!refExperiment(x).ready && !confirm('End this experiment early and keep the results?')) return;
      if (commit('Experiment finished',()=>{x.closed=refDay(Date.now());})) closeSheet();
    },
    'experiment-repeat':()=>{
      const x = draft.viewId == null ? state.experiments?.at(-1) : state.experiments?.find(t=>String(t.id)===String(draft.viewId));
      if (x && !refActive()) refOpenSetup(x);
    }
  });
}
