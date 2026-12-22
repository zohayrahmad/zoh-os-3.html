/* Training decisions are derived from the same records as the charts.
   Selections stay in the panel until an ordinary, editable log is saved. */
function labExposure() {
  const end = localMidnight(Date.now(), 1);
  const gym = gymIn(localMidnight(end, -90), end);
  const coverage = muscleCoverage().counts;
  const rows = MUSCLES.map(id => {
    const last = lastDate(gym.filter(x => x.muscles.includes(id)));
    return { id, count: coverage[id], days: last === null ? null : daysAgo(last) };
  });
  // Avoid suggesting the same group twice in successive calendar days.
  // This is a rotation rule. No assumptions about tissue recovery or load.
  const eligible = rows.filter(r => r.days == null || r.days >= 2)
    .sort((a, b) => a.count - b.count || (b.days ?? 91) - (a.days ?? 91));
  if (!eligible.length || !gym.some(x => x.muscles.length)) return { rows, selected: [], repeats: 0 };
  const first = eligible[0], eligibleIds = new Set(eligible.map(r => r.id));
  const combos = new Map();
  for (const s of gym) {
    const ids = MUSCLES.filter(id => s.muscles.includes(id));
    if (!ids.includes(first.id) || !ids.every(id => eligibleIds.has(id))) continue;
    const key = ids.join('/');
    combos.set(key, (combos.get(key) || 0) + 1);
  }
  const best = [...combos].filter(([, n]) => n >= 2).sort((a,b) => b[1] - a[1])[0];
  return { rows, selected: best ? best[0].split('/') : eligible.slice(0, 2).map(row => row.id),
    repeats: best?.[1] || 0, first };
}

function labDensity() {
  const end = localMidnight(Date.now(), 1);
  const start = localMidnight(end, -35);
  const days = new Set([...gymIn(start, end), ...bjjIn(start, end)].map(s => dayKey(s.date)));
  const startKey = dayKey(localMidnight(end, -7));
  const recent = [...days].filter(d => d >= startKey).length;
  const previous = days.size - recent;
  // Do not describe weeks before tracking began as weeks spent resting.
  const history = [...state.gym.sessions, ...bjjSessionsAll()].some(s => s.date < localMidnight(start, 1));
  const baseline = history ? previous / 4 : null;
  const elevated = history && previous >= 4 && recent >= 4 && recent >= baseline + 2;
  return { days, recent, baseline, elevated };
}

// Compare the same sport following any recorded training day and after
// a blank day. Multiple sessions on one date count as a single observation.
function labSpacing(pillar, end = localMidnight(Date.now(), 1)) {
  const start = localMidnight(end, -121);
  const logged = new Set([...gymIn(start, end), ...bjjIn(start, end)].map(s => dayKey(s.date)));
  const first = [...state.gym.sessions, ...bjjSessionsAll()].reduce((min,s) => Math.min(min,s.date), Infinity);
  const rows = [[], []];
  for (const item of ratingDays(pillar, end)) {
    if (first >= localMidnight(dateInputToTs(item.day))) continue;
    const prev = dayKey(localMidnight(dateInputToTs(item.day), -1));
    rows[logged.has(prev) ? 1 : 0].push(item.rating);
  }
  return rows.map(group => ({ n: group.length, mean: group.length >= 4 ? avgOf(group) : null }));
}

function labContext(pillar) {
  const { low, injuries, doneToday } = trainingContext();
  const density = labDensity();
  const ws = weekStartTs(), target = targetsFor(ws)[pillar];
  const count = weekCounts(ws, localMidnight(Date.now(), 1))[pillar];
  const paused = !target, reached = !paused && count >= target;
  const caution = low || injuries.length > 0 || doneToday || density.elevated || paused || reached;
  return { pillar, low, injuries, doneToday, density, target, count, paused, reached, caution };
}

function labCaution(ctx) {
  const { low, injuries, doneToday, density } = ctx;
  const injury = injuries.length ? `<button data-act="lab-injuries">${icon('injury')}<span>Review ${injuries.length} active ${injuries.length === 1 ? 'injury' : 'injuries'}</span>${icon('chevron-right')}</button>` : '';
  let message = '';
  if (injuries.length) message = 'Check any limits with your clinician before changing training.';
  else if (low) message = 'Short sleep or low energy today. Leave room for rest.';
  else if (density.elevated) message = `Training on ${density.recent} of the past 7 days, up from ${+density.baseline.toFixed(1)} days a week over the prior 4 weeks. Consider a break before adding volume.`;
  if (message) return `<div class="lab-caution">${injury}<p>${message}</p></div>`;
  return '';
}

// A front and back map share outlines. Each painted shape belongs to
// one selectable group. The adjacent buttons provide the text alternative.
function labBody(selected) {
  const paint = (id, d) => `<path class="lab-region${selected.includes(id) ? ' lit' : ''}" data-act="lab-region" data-region="${id}" d="${d}"/>`;
  const mirror = half => half + `<g transform="scale(-1 1)">${half}</g>`;
  const head = '<path class="lab-base" d="M-5 24 -5 20Q-12 15 -9 6Q-8 1 0 1Q8 1 9 6Q12 15 5 20L5 24 12 28 0 31 -12 28Z"/>';
  const limbs = paint('shoulders', 'M14 29Q26 27 28 48L18 43L14 38Z') +
    paint('arms', 'M18 44L28 49 30 65Q36 74 37 87L32 89 24 68 21 57ZM25 70L30 68 35 85 33 85Z') +
    '<path class="lab-base" d="M32 90L37 88 41 98 37 103 34 101Z"/>' +
    paint('legs', 'M1 87L16 82Q21 99 13 132L7 134 3 118ZM6 135L13 134 16 146 11 173 6 173 6 155Z') +
    '<path class="lab-base" d="M6 174H11L17 181 15 183 5 183Z"/>';
  const front = paint('chest', 'M1 32L13 29 18 42 15 49Q9 54 1 51Z') +
    paint('core', 'M1 53L16 51 13 68 16 80 1 87Z') +
    '<path class="lab-line" d="M1 62H8L14 55M8 53V78L1 84M1 70H8L13 62M1 78H8L14 70M14 91L11 113 8 126"/>';
  const back = paint('back', 'M1 31L13 28 17 46 14 61 10 69 13 76 1 80Z') +
    paint('legs', 'M1 81L13 77 16 82 1 89Z') +
    '<path class="lab-line" d="M1 54L16 41M1 66L15 53M1 38L10 44M5 91L11 118 10 127M11 136L9 150"/>';
  return `<svg viewBox="0 0 178 188" aria-hidden="true" class="lab-body">
    <g transform="translate(44 2)">${head}${mirror(limbs + front)}</g>
    <g transform="translate(134 2)">${head}${mirror(limbs + back)}</g></svg>`;
}

function labComparison(ctx) {
  const [gap, consecutive] = labSpacing(ctx.pillar);
  const { baseline, recent } = ctx.density;
  const ready = gap.mean !== null && consecutive.mean !== null;
  const line = (label, g) => `<div><span>${label}<small>${plural(g.n,'rated day')}</small></span><b>${ready ? g.mean.toFixed(1) + '/5' : '—'}</b></div>`;
  const diff = gap.mean - consecutive.mean;
  const message = !ready
    ? 'Four rated days in each group are needed for a comparison.'
    : Math.abs(diff) < .5
      ? 'The gap between the two averages is under half a point.'
      : diff > 0
        ? 'Your ratings were higher after a day without recorded training. Try comparing similar sessions with a day between them.'
        : 'Your ratings were higher on consecutive days. Session type and difficulty could explain the difference.';
  const week = Array.from({length:7}, (_,i) => {
    const start=localMidnight(Date.now(),i-6), end=localMidnight(start,1);
    const gym=gymIn(start,end).length, bjj=bjjIn(start,end).length;
    const label=fmtDate(start) + ' · ' + (gym||bjj ? gym+' gym, '+bjj+' BJJ' : 'No training logged');
    return `<div role="img" aria-label="${label}" title="${label}"><span>${new Date(start).toLocaleDateString('en-GB',{weekday:'narrow'})}</span>
      <i class="${gym?'on':''}">${gym||'–'}</i><i class="${bjj?'on':''}">${bjj||'–'}</i></div>`;
  }).join('');
  return `<details class="lab-comparison"><summary>Training load &amp; spacing${icon('chevron-down')}</summary>
    <p class="note">${plural(recent,'training day')} logged in 7 days${baseline === null ? '. A comparison needs 5 weeks of history.' : ' · '+(+baseline.toFixed(1))+' per week across the previous 28 days.'}</p>
    <div class="lab-week"><div aria-hidden="true"><span></span><i>Gym</i><i>BJJ</i></div>${week}</div>
    <div class="lab-readout">${line('After a blank day',gap)}${line('On consecutive days',consecutive)}</div>
    <p class="note">${message}</p><p class="note small">${ctx.pillar === 'gym' ? 'Gym session' : 'BJJ roll'} quality over 120 days. Ratings on the same day are averaged. The first logged training day is excluded. Both sports count on the preceding day. Missing logs can look like rest. These comparisons cannot establish a cause.</p>
  </details>`;
}

function labGym(ctx) {
  const { rows, selected, first, repeats } = labExposure();
  const picks = ctx.caution ? [] : selected;
  const buttons = rows.map(row => {
    const last = row.days === null ? '—' : row.days === 0 ? 'Today' : row.days + 'd';
    const unit = row.days === null ? 'No log in 90 days' : row.days === 0 ? 'Today' : plural(row.days, 'day') + ' ago';
    return `<button data-act="lab-muscle" data-muscle="${row.id}" aria-pressed="${picks.includes(row.id)}"
      aria-description="${plural(row.count,'session')} in 28 days. ${unit}">
      <span>${cap(row.id)}</span><b>${row.count}</b><small>${last}</small></button>`;
  }).join('');
  const reason = picks.length
    ? `${cap(first.id)} had ${plural(first.count,'session')} in 28 days. ${repeats ? 'You used this split ' + repeats + ' times in 90 days.' : 'This rotation favours less frequent groups.'} Groups logged today or yesterday are left out.`
    : (ctx.paused ? 'Weekly target paused. ' : ctx.reached ? 'Weekly target reached. ' : ctx.doneToday ? 'Training logged today. ' : '') + 'Select muscle groups to log a session. A dash means no entry in 90 days.';
  return `${labCaution(ctx)}
    <div class="lab-title" aria-live="polite">${picks.length ? picks.map(cap).join(' + ') : 'Muscle coverage'}</div>
    <p class="note">${reason}</p>
    <div class="lab-map">${labBody(picks)}
      <div class="lab-muscles"><div><span>Muscle</span><span>28d</span><span>Last</span></div>${buttons}</div>
    </div>
    <button class="btn block" data-act="lab-log-gym">${icon('plus')}<span>${picks.length ? 'Log this split' : 'Log gym session'}</span></button>`;
}


function labBjjMinutes() {
  const past = bjjSessionsAll().filter(s => !s.estimated && s.minutes >= 1 && s.minutes <= 1440 && daysAgo(s.date) >= 0 && daysAgo(s.date) < 90)
    .slice(0, 5).map(s => s.minutes).sort((a,b) => a - b);
  const i = Math.floor(past.length / 2);
  return past.length >= 3
    ? { minutes: Math.round((past[i] + past[past.length-1-i])/2), count: past.length }
    : { minutes: Math.round(state.bjj.sessionMinutes), count: 0 };
}
function labBjj(ctx) {
  const { minutes, count } = labBjjMinutes();
  const recent = state.bjj.sessions.slice().sort((a,b) => b.date-a.date).slice(0,5).reverse();
  const buttons = recent.map(s => {
    const d = new Date(s.date);
    const label = fmtDate(s.date) + (s.quality ? ' · ' + s.quality + ' out of 5' : ' · unrated');
    return `<button data-act="edit" data-kind="bjj" data-id="${esc(s.id)}" aria-label="${s.quality || '+'} ${d.getDate()}/${d.getMonth()+1} · Edit ${label}">
      <b>${s.quality || '+'}</b><span class="lab-rating" aria-hidden="true">${Array.from({length:5},(_,i) => i < s.quality ? '<i class="lit"></i>' : '<i></i>').join('')}</span>
      <small>${d.getDate()}/${d.getMonth()+1}</small></button>`;
  });
  return `${labCaution(ctx)}
    ${recent.length ? `<div class="lab-scores">${buttons.join('')}</div><p class="note">How your last ${recent.length === 1 ? 'session' : recent.length + ' sessions'} rated. Tap one to change it.</p>` : '<p class="note">Rate your rolls and the last five show here.</p>'}
    <p class="note">New sessions start at ${minutes} minutes, ${count ? 'the middle of your last ' + count + ' timed ones' : 'from Settings'}.</p>`;
}

function trainingLab(pillar) {
  const ctx = labContext(pillar);
  return card(pillar === 'gym' ? 'What to train next' : 'How you have been rolling',
    (pillar === 'gym' ? labGym(ctx) : labBjj(ctx)) + labComparison(ctx), {cls:'training-lab'});
}
function trainingSignal() {
  const ctx = labContext('gym');
  const now = Date.now();
  const missing = ['gym','bjj'].map(pillar => ({ pillar,
    session: state[pillar].sessions.find(s => !s.quality && sameDay(s.date, now)) })).find(x => x.session);
  if (missing) return {
    title: missing.pillar === 'gym' ? 'How was your session?' : 'How were your rolls?',
    detail: 'Add a quick rating while it’s fresh to compare sessions on consecutive days with those after a break.',
    action:'lab-rate', label:'Rate session', urgency:0.64,
  };
  if (ctx.injuries.length) {
    const age = Math.max(...ctx.injuries.map(i => daysAgo(i.started)));
    return { title: 'Check your training limits', detail:
      `${ctx.injuries.length} ${ctx.injuries.length === 1 ? 'injury is' : 'injuries are'} still flagged. ${age > 0 ? 'The oldest was logged ' + plural(age,'day') + ' ago.' : 'Review any limits with a clinician.'}`,
      action:'lab-injuries', label:'Review injuries', urgency:age >= 14 ? 0.66 : 0.52 };
  }
  if (ctx.doneToday) return null;
  if (ctx.low || ctx.density.elevated) {
    if (ctx.density.elevated) return { title:'A denser training week',
      detail: `${ctx.density.recent} training days in 7, up from ${+ctx.density.baseline.toFixed(1)} per week over the previous month. Leave room for a break.`,
      action:'goto:train:gym', label:'See spacing', urgency:.74 };
    return null;
  }
  // Matching weekdays in the last eight weeks break ties when both targets
  // are open. A single occurrence is insufficient to infer a routine.
  const start = addWeeks(localMidnight(now), -8);
  const end = localMidnight(now);
  const weekday = new Date(now).getDay(), remaining = 8 - (weekday || 7);
  const choices = [ctx, labContext('bjj')].filter(x => x.count < x.target);
  for (const x of choices) {
    const sessions = x.pillar === 'gym' ? gymIn(start,end) : bjjIn(start,end);
    const dayHits = new Set(sessions.filter(s => new Date(s.date).getDay() === weekday).map(s => dayKey(s.date))).size;
    x.pattern = dayHits >= 3 ? dayHits : 0;
    x.rank = (x.target - x.count) / x.target + x.pattern / 8;
  }
  const choice = choices.sort((a,b) => b.rank-a.rank)[0];
  if (!choice) return null;
  const gym = choice.pillar === 'gym';
  const picks = gym ? labExposure().selected : null;
  if (gym && !picks.length) return null;
  const name = gym ? 'Gym' : 'BJJ';
  const day = new Date(now).toLocaleDateString('en-GB', {weekday:'long'});
  return {
    title: gym ? cap(picks.join(' and ')) + ' today' : 'Get on the mats today',
    detail: `${name}: ${choice.count} of ${choice.target} this week, ${plural(remaining,'day')} left. ${choice.pattern ? 'You trained on ' + choice.pattern + ' of the last 8 ' + day + 's.' : gym ? 'These groups have had the least work in the last 28 days.' : ''}`.trim(),
    action:gym ? 'log-split' : 'log:bjj', label:gym ? 'Log this split' : 'Log BJJ',
    urgency:Math.min(.8, .3 + choice.pattern*.045 + .25*(choice.target-choice.count)/remaining)
  };
}
function labInjuries() {
  return sheetHead('Active injuries') + '<p class="note">Update the notes or mark an injury cleared only when it has resolved. Check training restrictions with your clinician.</p>' +
    state.injuries.filter(i => !i.resolved).map(i => `<div class="lab-injury">
      <button data-act="edit" data-kind="injury" data-id="${esc(i.id)}"><b>${esc(i.name)}</b>
        <small>${fmtDate(i.started)} · Edit notes</small></button>
      <button class="btn line sm" data-act="lab-clear" data-id="${esc(i.id)}">Cleared</button></div>`).join('') +
    '<button class="btn block mt16" data-act="injuries-seen">Reviewed for this week</button><p class="note mt8">This quiets the reminder until Monday. Training restrictions stay active. A new injury will bring the reminder back.</p>';
}
function labGymSelection() {
  return [...document.querySelectorAll('.lab-muscles button[aria-pressed="true"]')].map(b => b.dataset.muscle);
}
function registerTraining() {
  SHEETS.labInjuries = labInjuries;
  Object.assign(ACTIONS, {
    'injuries-seen':()=>{
      const ids=state.injuries.filter(i=>!i.resolved).map(i=>String(i.id));
      setBrief({injuriesSeen:{week:reviewKey(),ids}});
    },
    'lab-injuries': () => openDraft({kind:'labInjuries'}),
    'lab-clear': el => {
      const injury = findRec('injury',el.dataset.id);
      if (injury && !injury.resolved && confirm('Mark this injury as cleared?')) {
        if (commit('Injury cleared', () => { injury.resolved=Date.now(); })) closeSheet();
      }
    },
    'lab-rate': () => {
      for (const kind of ['gym','bjj']) {
        const entry = state[kind].sessions.find(s => !s.quality && sameDay(s.date,Date.now()));
        if (entry) return openDraft(newDraft(kind,entry));
      }
      toast('All sessions rated');
    },
    'lab-region': el => {
      const panel = el.closest('.training-lab');
      const button = [...panel.querySelectorAll('[data-muscle]')].find(b => b.dataset.muscle === el.dataset.region);
      if (button) ACTIONS['lab-muscle'](button);
    },
    'lab-muscle': el => {
      el.setAttribute('aria-pressed',String(el.getAttribute('aria-pressed') !== 'true'));
      const selected = labGymSelection(), panel = el.closest('.training-lab');
      panel.querySelectorAll('[data-region]').forEach(path => path.classList.toggle('lit',selected.includes(path.dataset.region)));
      panel.querySelector('.lab-title').textContent = selected.length ? selected.map(cap).join(' + ') : 'Muscle coverage';
      panel.querySelector('.lab-title + p').textContent = 'Counts cover 28 days. A dash means no entry in 90 days.';
      panel.querySelector('[data-act="lab-log-gym"] span').textContent = selected.length ? 'Log this split' : 'Log gym session';
    },
    'lab-log-gym': () => openDraft({...newDraft('gym'), muscles:labGymSelection()}),
    'lab-log-bjj': () => openDraft({...newDraft('bjj'),minutes:labBjjMinutes().minutes})
  });
}
