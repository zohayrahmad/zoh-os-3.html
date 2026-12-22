/* Quick capture, records, guided reviews and preferences. The open draft
   stays separate from saved records until the user commits the form. */
let draft = null;
let initialForm = null;
// Dismissal and changing periods can discard work. Moving to another step
// of the same review does not change its contents.
function formSnapshot(d) {
  if (!d || !['experimentSetup','plan','connect','goal','reading','checkin','review','income','gym','bjj',
    'portfolio','inst','win','pb','close','injury','legacy'].includes(d.kind)) return null;
  return JSON.stringify(d, (key, value) => key === 'step' ? undefined : value);
}
function mayDiscardForm() {
  return !draft || formSnapshot(draft) === initialForm || confirm('Discard unsaved changes?');
}
function dismissSheet() {
  if (mayDiscardForm()) closeSheet();
}
function todayIso() { return tsToDateInput(Date.now()); }
function openDraft(d) {
  draft = d;
  initialForm = formSnapshot(d);
  openSheet(SHEETS[d.kind](), () => { draft = null; initialForm = null; });
}

function rerenderSheet() {
  if (!draft) return;
  const sheet = document.getElementById('sheet');
  const active = document.activeElement;
  const refocus = active && sheet.contains(active) && active !== sheet && active.dataset.act !== 'rv-step';
  const openGroups = new Set([...sheet.querySelectorAll('details[open]')].map(el => el.dataset.group));
  const scrollTop = sheet.scrollTop;
  sheet.innerHTML = '<div class="grabber"></div>' + SHEETS[draft.kind]();
  sheet.querySelectorAll('details[data-group]').forEach(el => { el.open = openGroups.has(el.dataset.group); });
  // Restore the same control when a stepper, preset or switch redraws the form.
  if (refocus) {
    const fields = ['act', 'k', 'd', 'v', 'i', 'f', 'set', 'id'];
    const target = [...sheet.querySelectorAll('[data-act],[data-f],[data-set]')].find(el =>
      fields.every(k => el.dataset[k] === active.dataset[k]));
    if (target && !target.disabled) target.focus({ preventScroll: true });
    else sheet.focus({ preventScroll: true });
  } else if (active?.dataset?.act === 'rv-step') {
    sheet.focus({ preventScroll: true });
  }
  sheet.scrollTop = scrollTop;
}

/* ---------- shared form controls ---------- */
function fInput(name, value, attrs = '') {
  return `<input class="input" data-f="${esc(name)}" value="${esc(value ?? '')}" ${attrs}>`;
}
function fNum(name, value, attrs = '') { return fInput(name, value, 'type="number" inputmode="decimal" ' + attrs); }
function fText(name, value, ph) {
  return `<textarea class="textarea" data-f="${esc(name)}" placeholder="${esc(ph || '')}">${esc(value || '')}</textarea>`;
}
function fDate(name, value) { return fInput(name, value, 'type="date"'); }
function logDate(value) { return field('Date', fInput('date', value, `type="date" required min="1900-01-01" max="${todayIso()}"`)); }

let formFieldId = 0;
function field(label, inner) {
  const id = 'form-field-' + (++formFieldId);
  const control = inner.match(/<(?:input|select|textarea)\b[^>]*>/i);
  if (control) {
    const existingId = control[0].match(/\bid="([^"]+)"/);
    if (!existingId) inner = inner.replace(/<(input|select|textarea)\b/i, '<$1 id="' + id + '"');
    return `<div class="field"><label for="${existingId ? existingId[1] : id}">${label}</label>${inner}</div>`;
  }
  return `<div class="field" role="group" aria-labelledby="${id}"><div class="flabel" id="${id}">${label}</div>${inner}</div>`;
}
function quality(key, val, color) {
  return `<div class="dots5" style="--c:${color}">` + [1, 2, 3, 4, 5].map(i =>
    `<button class="${val === i ? 'on' : ''}" data-act="d-set" data-k="${key}" data-v="${i}" data-num="1" aria-pressed="${val === i}">${i}</button>`).join('') + '</div>';
}
function foot(saveLabel, del) {
  const remove = del ? '<button class="btn block danger mt8" data-act="d-delete">Delete</button>' : '';
  return `<div class="sheet-foot"><button class="btn block" data-act="d-save">${saveLabel}</button>${remove}</div>`;
}
function draftSwitch(key, label, on, action = 'd-flip') {
  return `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" data-act="${action}" data-k="${key}" aria-label="${esc(label)}"></button>`;
}
function sheetChoice(label, attrs, on, color) {
  return `<button class="chip ${on ? 'on' : ''}" style="--c:${color}" aria-pressed="${on}" ${attrs}>${esc(label)}</button>`;
}
function draftStepper(k, label, color, min, max) {
  const n = draft[k];
  const button = (by, text) => {
    const disabled = by < 0 ? n <= min : n >= max;
    const change = by < 0 ? 'Decrease' : 'Increase';
    return `<button data-act="d-step" data-k="${k}" data-d="${by}" data-min="${min}" data-max="${max}" aria-label="${change} ${esc(label.toLowerCase())}" ${disabled ? 'disabled' : ''}>${text}</button>`;
  };
  return field(label, `<div class="stepper ${draft.kind === 'review' ? 'small' : ''}" style="--c:${color}">
    ${button(-1, '−')}<div class="sv" aria-live="polite">${esc(n)}</div>${button(1, '+')}</div>`);
}
function findRec(kind, id) { return (listFor(kind) || []).find(x => String(x.id) === String(id)); }
function listFor(kind) {
  return {
    gym: state.gym.sessions, bjj: state.bjj.sessions, close: state.sales.closes,
    income: state.money.incomes, win: state.wins, pb: state.gym.pbs,
    injury: state.injuries, inst: state.bjj.instructionals,
  }[kind];
}
function defaultRate(role) { return role === 'closer' ? state.money.lanes.closer.rate : state.money.lanes.setter.rate; }

/* ---------- draft defaults and edits ---------- */
function newDraft(kind, rec) {
  const date = rec?.date == null ? todayIso() : tsToDateInput(rec.date);
  const id = rec?.id;
  switch (kind) {
    case 'gym': return { kind, id, date, muscles: rec ? rec.muscles.slice() : [], quality: rec?.quality ?? null, notes: rec?.notes ?? '' };
    case 'bjj': return {
      kind, id, date, minutes: rec?.minutes ?? (rec ? '' : state.bjj.sessionMinutes),
      quality: rec?.quality ?? null, rounds: rec?.rounds ?? '', notes: rec?.notes ?? '',
    };
    case 'meeting': return { kind, count: 1, month: monthKey(Date.now()) };
    case 'close': return {
      kind, id, date, cash: rec?.cash ?? '', rate: rec?.rate ?? defaultRate(state.sales.role), role: rec?.role ?? state.sales.role,
    };
    case 'income': return incomeDraft(rec?.monthKey ?? monthKey(Date.now()));
    case 'win': return { kind, id, date, title: rec?.title ?? '', pillar: rec?.pillar ?? 'life' };
    case 'pb': return { kind, id, date, name: rec?.name ?? '' };
    case 'injury': return { kind, id, name: rec?.name ?? '', date: rec ? tsToDateInput(rec.started) : date, notes: rec?.notes ?? '' };
    case 'portfolio': return { kind, value: state.money.portfolio || '' };
    case 'inst':
    case 'legacy': return { kind, id, name: rec?.name ?? '' };
    default: return { kind };
  }
}
function incomeDraft(mk) {
  const e = incomeFor(mk);
  const existing = e ? incomeTotal(e) : null;
  // An old month may only contain the total. Never turn that total into
  // today's base salary by opening and saving the edit form.
  const sources = e ? { base: '', commission: '', bonus: '', other: '', ...e.sources } : suggestedSources(mk);
  return {
    kind: 'income', id: e?.id, month: mk, existing,
    split: !e || !!e.sources, sources, total: existing ?? '', unallocated: false,
  };
}
function draftIncomeTotal(d) {
  if (!d.split) return Number(d.total) || 0;
  return sum(Object.values(d.sources), v => Math.round((Number(v) || 0) * 100)) / 100;
}
function flipDraft(key) {
  const d = draft;
  if (d.kind === 'income' && key === 'split') {
    if (d.split) d.total = draftIncomeTotal(d);
    else if (d.total !== '' && Number(d.total) !== draftIncomeTotal({ ...d, split: true })) {
      // A manually changed total cannot be attributed to a source. Preserve
      // it visibly until the user allocates it, avoiding accidental double counts.
      d.sources = { base: '', commission: '', bonus: '', other: d.total };
      d.unallocated = true;
    }
  }
  d[key] = !d[key];
}
function monthSelector(d, history) {
  const now = monthKey(Date.now());
  const months = new Set([d.month, ...history]);
  for (let i = 0; i < 24; i++) months.add(addMonthsMk(now, -i));
  const options = [...months].sort().reverse().map(mk => {
    const suffix = d.kind === 'income' && incomeFor(mk) ? ' · logged' : '';
    return `<option value="${esc(mk)}" ${mk === d.month ? 'selected' : ''}>${mkLabel(mk)}${suffix}</option>`;
  });
  return field('Month', `<select class="select" data-f="month" data-rerender="${d.kind}-month">${options.join('')}</select>`);
}
function moneyField(name, val, prefix = '£', required = false) {
  const amount = fNum(name, val, `min="0" max="1000000000000" step="0.01" placeholder="0" ${required ? 'required' : ''}`);
  return `<div class="prefix"><span>${prefix}</span>${amount}</div>`;
}
function incomeDisplay(n) { return Number.isInteger(n) ? gbp(n, true) : gbp2(n); }
function closeEarnings(cash, rate) {
  // Multiplying integer cents by hundredths of a percent avoids losing
  // a penny when a percentage falls on a half-cent boundary.
  if (!isValue(cash) || !isValue(rate, 0, 100)) return NaN;
  const cents = BigInt(Math.round(cash * 100));
  const basisPoints = BigInt(Math.round(rate * 100));
  return Number((cents * basisPoints + 5000n) / 10000n) / 100;
}
function commissionPreview(d) {
  const earn = closeEarnings(Number(d.cash) || 0, Number(d.rate) || 0);
  if (!Number.isFinite(earn) || earn < 0 || Number(d.rate) > 100) return 'Check the sale and commission rate.';
  const amount = '$' + earn.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `Commission <b>${amount}</b> ≈ ${gbp2(usdToGbp(earn))}`;
}
function updateDraftPreview() {
  const d = draft, sheet = document.getElementById('sheet');
  if (d.kind === 'income') {
    const total = sheet.querySelector('[data-live="total"]');
    if (total) total.textContent = incomeDisplay(draftIncomeTotal(d));
  } else if (d.kind === 'close') {
    const earn = sheet.querySelector('[data-live="earn"]');
    if (earn) earn.innerHTML = commissionPreview(d);
  } else if (d.kind === 'bjj') {
    sheet.querySelectorAll('[data-k="minutes"]').forEach(btn => {
      const on = Number(d.minutes) === Number(btn.dataset.v);
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }
}

/* ---------- sheet views ---------- */
const LOG_TYPES = [
  ['gym', 'Gym', 'gym', 'gym'], ['bjj', 'BJJ', 'bjj', 'bjj'], ['meeting', 'Meetings', 'career', 'career'], ['income', 'Income', 'money', 'income'],
  ['close', 'Close', 'sales', 'sales'], ['win', 'Win', 'life', 'win'], ['pb', 'PB', 'gym', 'pb'], ['injury', 'Injury', 'gym', 'injury'],
];
const SHEETS = {
  menu() {
    const tpls = gymTemplates().slice(0, 3);
    const types = LOG_TYPES.filter(t => t[0] !== 'close' || state.sales.active);
    return sheetHead('Quick log') +
      `<div class="query say">${icon('mic')}<input id="say" type="text" enterkeyhint="go" autocomplete="off" aria-label="Say or type an entry" placeholder="Say or type “legs, 4 out of 5”"></div><div id="say-result" aria-live="polite"></div>` +
      `<div class="one-tap">${tpls.map((m, i) => `<button data-act="quick-gym" data-i="${i}" data-room="gym">${esc(m.map(cap).join(' + '))}<span>${icon('plus')}</span></button>`).join('')}
        <button data-act="quick-meeting" data-room="career">1 meeting<span>${icon('plus')}</span></button></div>` +
      '<div class="log-grid">' + types.map(([k, label, p, ic]) => `<button class="log-tile" data-act="log:${k}">${liIcon(p, ic)}${label}</button>`).join('') + '</div>' +
      menuRows([['checkin', 'sun', 'Check in', state.checkins[todayIso()] ? 'Logged today. Tap to edit.' : 'Sleep and energy'], ['review', 'review', 'Weekly review']]);
  },
  gym() {
    const d = draft, tpls = gymTemplates();
    const presets = tpls.map((m, i) => `<button class="chip" data-act="d-tpl" data-i="${i}">${esc(m.map(cap).join(' + '))}</button>`).join('');
    const muscles = MUSCLES.map(m => sheetChoice(cap(m), `data-act="d-toggle" data-k="muscles" data-v="${m}"`, d.muscles.includes(m), 'var(--gym)'));
    return sheetHead(d.id != null ? 'Edit gym session' : 'Gym session', d.id != null ? null : 'log-menu') +
      (presets && d.id == null ? field('Recent splits', `<div class="chips">${presets}</div>`) : '') +
      field('Muscles', `<div class="chips">${muscles.join('')}</div>`) +
      field('Session quality', quality('quality', d.quality, 'var(--gym)')) +
      logDate(d.date) + field('Notes', fText('notes', d.notes, 'Optional')) +
      foot(d.id != null ? 'Save changes' : 'Log session', d.id != null);
  },
  bjj() {
    const d = draft;
    const presets = [60, 75, 90, 120].map(m => sheetChoice(m + ' min', `data-act="d-set" data-k="minutes" data-v="${m}" data-num="1"`, Number(d.minutes) === m, 'var(--bjj)'));
    const duration = fInput('minutes', d.minutes, `type="number" inputmode="numeric" min="1" max="1440" step="1" placeholder="Est. ${esc(state.bjj.sessionMinutes)}"`);
    const rounds = fInput('rounds', d.rounds, 'type="number" inputmode="numeric" min="0" max="1000" step="1" placeholder="Optional"');
    return sheetHead(d.id != null ? 'Edit BJJ session' : 'BJJ session', d.id != null ? null : 'log-menu') +
      field('Duration presets', `<div class="chips">${presets.join('')}</div>`) +
      `<div class="grid2 field">${field('Minutes', duration)}${field('Live rounds', rounds)}</div>` +
      field('Roll quality', quality('quality', d.quality, 'var(--bjj)')) +
      logDate(d.date) + field('Notes', fText('notes', d.notes, 'Optional')) +
      foot(d.id != null ? 'Save changes' : 'Log session', d.id != null);
  },
  meeting: () => meetingSheet(),
  close() {
    const d = draft;
    const roles = ['setter', 'closer'].map(r => sheetChoice(cap(r), `data-act="d-role" data-v="${r}"`, d.role === r, 'var(--money)'));
    return sheetHead(d.id != null ? 'Edit close' : 'Sales close', d.id != null ? null : 'log-menu') +
      field('Role', `<div class="chips">${roles.join('')}</div>`) +
      '<div class="grid2 field">' + field('Cash collected ($)', moneyField('cash', d.cash, '$', true)) +
      field('Commission (%)', fNum('rate', d.rate, 'min="0" max="100" step="0.01" required')) + '</div>' +
      logDate(d.date) +
      `<div class="note mt12" aria-live="polite" data-live="earn">${commissionPreview(d)}</div>` +
      foot(d.id != null ? 'Save changes' : 'Log close', d.id != null);
  },
  income() {
    const d = draft, history = state.money.incomes.map(i => i.monthKey);
    const expected = bonusInPayMonth(d.month);
    const breakdown = INCOME_SOURCES.filter(s=>s.id!=='commission' || state.sales.active || d.sources.commission).map(s => {
      const label = `<span class="pdot" style="--c:${SOURCE_COLORS[s.id]};display:inline-block;margin-right:6px"></span>${s.label}`;
      return field(label, moneyField('sources.' + s.id, d.sources[s.id]));
    });
    const hint = d.unallocated ? 'Move the total from Other into the appropriate sources.' :
      d.existing == null ? 'Enter only what reached your bank. Check the suggested amounts against your payslip.' : '';
    return sheetHead('Take-home income', d.id != null ? null : 'log-menu') +
      monthSelector(d, history) +
      (expected?.takeHome && d.existing==null ? `<p class="note">${expected.label} bonus · ${gbp2(expected.takeHome)} estimated net. Enter the amount actually paid below.</p>`:'') +
      `<div class="toggle"><span>Split by source</span>${draftSwitch('split', 'Split by source', d.split)}</div>` +
      (d.split ? `<div class="grid2">${breakdown.join('')}</div><div class="note mt8 small faint">${hint}</div>` :
        field('Take-home for the month (£)', moneyField('total', d.total, '£', true))) +
      `<div class="row between mt16"><span class="muted">Total</span><span class="mid-num" data-live="total" aria-live="polite">${incomeDisplay(draftIncomeTotal(d))}</span></div>` +
      (d.existing != null ? `<div class="note small mt8">Previously logged · ${incomeDisplay(d.existing)}</div>` : '') +
      foot((d.existing != null ? 'Update ' : 'Save ') + mkLabel(d.month), d.id != null);
  },
  win() {
    const d = draft;
    const choices = ['life', 'gym', 'bjj', 'career', 'money', 'sales'].filter(k => k !== 'sales' || state.sales.active || d.pillar === k).map(k =>
      sheetChoice(pm(k).name, `data-act="d-set" data-k="pillar" data-v="${k}"`, d.pillar === k, pm(k).color));
    return sheetHead(d.id != null ? 'Edit win' : 'Bank a win', d.id != null ? null : 'log-menu') +
      field('What went well?', fInput('title', d.title, 'placeholder="e.g. Closed a $3k deal" required')) +
      field('Area', `<div class="chips">${choices.join('')}</div>`) +
      logDate(d.date) + foot(d.id != null ? 'Save changes' : 'Bank win', d.id != null);
  },
  pb() {
    const d = draft;
    return sheetHead(d.id != null ? 'Edit personal best' : 'Personal best', d.id != null ? null : 'log-menu') +
      field('Personal best', fInput('name', d.name, 'placeholder="e.g. Bench press 80 kg × 5" required')) +
      logDate(d.date) + foot(d.id != null ? 'Save changes' : 'Log PB', d.id != null);
  },
  injury() {
    const d = draft;
    return sheetHead(d.id != null ? 'Edit injury' : 'Flag an injury', d.id != null ? null : 'log-menu') +
      field('Where?', fInput('name', d.name, 'placeholder="e.g. Right elbow" required')) +
      logDate(d.date) + field('Notes', fText('notes', d.notes, 'Optional')) +
      foot(d.id != null ? 'Save changes' : 'Flag injury', d.id != null);
  },
  portfolio() {
    return sheetHead('Portfolio value') + field('Current value (£)', moneyField('value', draft.value, '£', true)) + foot('Update');
  },
  inst() {
    const d = draft;
    return sheetHead(d.id != null ? 'Edit instructional' : 'Add instructional') +
      field('Name', fInput('name', d.name, 'placeholder="Title and instructor" required')) +
      foot(d.id != null ? 'Save changes' : 'Add instructional', d.id != null);
  },
  legacy() { return sheetHead('Add a goal') + field('Goal', fInput('name', draft.name, 'required')) + foot('Add goal'); },
  review: reviewSheet,
  settings: settingsSheet,
};

/* ---------- record validation and writes ---------- */
function draftIssue(message, name) {
  if (name && typeof document !== 'undefined') {
    document.getElementById('sheet')?.querySelector(`[data-f="${name}"]`)?.focus();
  }
  toast(message);
  return null;
}
function isFormNumber(raw, low, high, step = 0) {
  if ((typeof raw !== 'number' && typeof raw !== 'string') || String(raw).trim() === '') return false;
  const n = Number(raw);
  if (!isValue(n, low, high)) return false;
  if (!step) return true;
  const units = Math.round(1 / step);
  return Math.round(n * units) / units === n;
}
function saveIncome(d) {
  const e = incomeFor(d.month);
  const values = d.split ? Object.values(d.sources) : [d.total];
  if (values.every(v => v === '')) return draftIssue('Enter income for this month.');
  if (values.some(v => v !== '' && !isFormNumber(v, 0, 1e12, 0.01))) {
    return draftIssue('Use non-negative amounts with up to two decimals.');
  }
  const amount = draftIncomeTotal(d);
  if (!isValue(amount)) return draftIssue('Check the monthly total.');
  const sources = d.split ? Object.fromEntries(Object.entries(d.sources).map(([k, v]) => [k, Number(v)])) : null;
  const unchanged = e && !!e.sources === d.split && (
    d.split ? Object.keys(sources).every(k => sources[k] === (e.sources[k] ?? 0)) : e.amount === amount
  );
  if (!unchanged) {
    const update = { amount, sources, updated: Date.now() };
    if (e) Object.assign(e, update);
    else state.money.incomes.push({ id: uid('inc'), monthKey: d.month, ...update });
  }
  return mkLabel(d.month) + ' saved';
}
function saveDraft() {
  const d = draft;
  if (typeof document !== 'undefined') {
    // A browser can expose incomplete numbers (e.g. "1e") as empty strings.
    const invalid = document.querySelector('#sheet [data-f]:invalid');
    if (invalid) { invalid.reportValidity(); return null; }
  }
  if ('date' in d && (!isDateKey(d.date) || d.date > todayIso())) {
    return draftIssue('Choose a valid date up to today.', 'date');
  }
  if (d.kind==='meeting' && !validMeetingMonth(d.month)) return draftIssue('Choose March 2026 or later.');
  if (d.kind!=='meeting' && 'month' in d && (!isMonthKey(d.month) || d.month > monthKey(Date.now()))) {
    return draftIssue('Choose a valid month up to this month.', 'month');
  }
  const rec = d.id == null ? null : findRec(d.kind, d.id);
  if (d.id != null && !rec) return draftIssue('This record has already been removed.');
  const stamp = rec?.date ?? rec?.started;
  // Preserve the exact time and ordering of an edited record.
  const date = stamp != null && d.date === tsToDateInput(stamp) ? stamp :
    d.date && d.date !== todayIso() ? dateInputToTs(d.date) : Date.now();
  const upsert = (patch, prefix, label) => {
    if (rec) Object.assign(rec, patch);
    else listFor(d.kind).push({ id: uid(prefix), ...patch });
    return rec ? 'Changes saved' : label;
  };
  const notes = (d.notes || '').trim(), name = (d.name || '').trim();
  const quality = d.quality;
  switch (d.kind) {
    case 'gym': {
      if (!d.muscles.length && !notes) return draftIssue('Choose a muscle group or add a note.');
      return upsert({ muscles: d.muscles.slice(), quality, notes, date }, 'gym', 'Gym session logged');
    }
    case 'bjj': {
      if (d.minutes !== '' && !isFormNumber(d.minutes, 1, 1440, 1)) return draftIssue('Enter 1 to 1,440 whole minutes.', 'minutes');
      if (d.rounds !== '' && !isFormNumber(d.rounds, 0, 1000, 1)) return draftIssue('Use a whole number of rounds from 0 to 1,000.', 'rounds');
      const minutes = d.minutes === '' ? null : Number(d.minutes);
      const rounds = d.rounds === '' ? null : Number(d.rounds);
      return upsert({ minutes, quality, rounds, notes, date }, 'bjj', 'BJJ session logged');
    }
    case 'meeting': {
      if (!isCount(d.count, 1, 50)) return draftIssue('Add 1 to 50 meetings at a time.');
      addMeetings(d.month,d.count);
      return plural(d.count, 'meeting') + ' added to ' + mkLabel(d.month);
    }
    case 'close': {
      if (!isFormNumber(d.cash, 0.01, 1e12, 0.01)) return draftIssue('Enter a positive sale amount.', 'cash');
      if (!isFormNumber(d.rate, 0, 100, 0.01)) return draftIssue('Enter a rate between 0% and 100%.', 'rate');
      const cash = Number(d.cash), rate = Number(d.rate), role = d.role;
      const earnings = rec && rec.cash === cash && rec.rate === rate ? rec.earnings : closeEarnings(cash, rate);
      return upsert({ cash, rate, role, earnings, date }, 'close', 'Close logged');
    }
    case 'income': return saveIncome(d);
    case 'win': {
      if (!d.title.trim()) return draftIssue('Describe your win.', 'title');
      return upsert({ title: d.title.trim(), pillar: d.pillar, date }, 'win', 'Win banked');
    }
    case 'pb': {
      if (!name) return draftIssue('Describe your personal best.', 'name');
      return upsert({ name, date }, 'pb', 'Personal best added');
    }
    case 'injury': {
      if (!name) return draftIssue('Enter the affected area.', 'name');
      if (rec?.resolved && tsToDateInput(rec.resolved) < d.date) return draftIssue('Choose a date before the injury cleared.', 'date');
      return upsert({ name, started: date, resolved: rec?.resolved ?? null, notes }, 'inj', 'Injury flagged');
    }
    case 'portfolio': {
      if (!isFormNumber(d.value, 0, 1e12, 0.01)) return draftIssue('Enter a non-negative portfolio value.', 'value');
      const value = Number(d.value);
      state.money.portfolio = value;
      state.money.portfolioHistory.push({ date: Date.now(), value });
      return 'Portfolio updated';
    }
    case 'inst': {
      if (!name) return draftIssue('Enter an instructional name.', 'name');
      return upsert(rec ? { name } : { name, done: false, added: Date.now(), completed: null }, 'inst', 'Instructional added');
    }
    case 'legacy': {
      if (!name) return draftIssue('Enter a goal.', 'name');
      state.legacy.items.push({ id: uid('goal'), name, done: false, hitDate: null, locked: false });
      return 'Goal added';
    }
    default: return null;
  }
}

/* ---------- weekly review ---------- */
function reviewDraft(ws) {
  ws = weekStartTs(ws);
  const key = reviewKey(ws), ex = state.reviews[key] || {};
  const t = targetsFor(ws);
  const banked = ex.winId != null && findRec('win', ex.winId);
  return {
    kind: 'review', ws, key, step: 1, rating: ex.rating ?? null,
    win: banked ? banked.title : ex.win || '', bankWin: !!banked || !ex.completedAt, winId: banked?.id ?? null,
    lesson: ex.lesson || '', gym: ex.next?.gym ?? t.gym, bjj: ex.next?.bjj ?? t.bjj,
    closes: ex.next?.closes ?? t.closes ?? (state.sales.active ? 1 : 0), focus: ex.next?.focus || '',
  };
}
function reviewNumbers(d) {
  const ws = d.ws, t = targetsFor(ws), c = weekCounts(ws), score = weekScore(ws).score;
  const end = addWeeks(ws, 1), current = end > Date.now();
  const rows = [['gym', 'Gym', c.gym, t.gym], ['bjj', 'BJJ', c.bjj, t.bjj]];
  if (state.sales.active) rows.push(['sales', 'Closes', c.closes, t.closes ?? 1]);
  const mk = monthKey(Math.min(end - 1, Date.now()));
  const wins = allWins().filter(w => w.date >= ws && w.date < end);
  const status = (count, target) => {
    if (!target) return '<span class="pill">Paused</span>';
    if (count >= target) return `<span class="pill good">${icon('check')}Hit</span>`;
    return current ? `<span class="pill">${target - count} left</span>` : '<span class="pill warn">Missed</span>';
  };
  return '<div class="label">1 · Weekly summary</div>' +
    `<div class="row between mt12"><div class="mid-num">${score}<small> / 100 week score</small></div>
      ${deltaHtml(score, previousWeekScore(ws).score, v => v + ' pts')}</div>` +
    '<div class="note small">Compared with the previous week' + (current ? ' through the same weekday.' : '.') + '</div>' +
    '<div class="mt12">' + rows.map(([p, l, a, tg]) =>
      `<div class="score-row"><div class="row"><span class="pdot" style="--c:${pm(p).color}"></span>${l}</div>
       <div class="faint small">${a} / ${tg || '–'}</div>${status(a, tg)}</div>`).join('') +
    `<div class="score-row"><div class="row"><span class="pdot" style="--c:var(--career)"></span>Gartner · ${mkLabel(mk)}</div>
      <div class="faint small">${meetingsInMonth(mk)} / ${state.career.target}</div><span></span></div></div>` +
    (t.focus ? `<div class="note mt12"><b>Focus</b> · ${esc(t.focus)}</div>` : '') +
    (wins.length ? `<div class="note mt12"><b>Wins</b> · ${wins.map(w => esc(w.title)).join(' · ')}</div>` : '') +
    '<div class="sheet-foot"><button class="btn block" data-act="rv-step" data-d="1">Next</button></div>';
}
function reviewSheet() {
  const d = draft;
  const steps = [1, 2, 3].map(i => `<i class="${i <= d.step ? 'on' : ''}"></i>`).join('');
  const head = sheetHead('Week of ' + weekLabel(d.ws)) + `<div class="steps">${steps}</div>`;
  const back = '<div class="sheet-foot btn-row"><button class="btn ghost" data-act="rv-step" data-d="-1">Back</button>';
  if (d.step === 1) return head + reviewNumbers(d);
  if (d.step === 2) {
    const label = d.winId == null ? 'Add to win vault' : 'Keep in win vault';
    return head + '<div class="label">2 · Reflect</div>' +
      field('How was the week overall?', quality('rating', d.rating, 'var(--life)')) +
      field('Biggest win', fInput('win', d.win, 'placeholder="What went well?"')) +
      `<div class="toggle"><span>${label}</span>${draftSwitch('bankWin', label, d.bankWin)}</div>` +
      field('What would you do differently?', fText('lesson', d.lesson, 'One change to try next week')) +
      back + '<button class="btn" data-act="rv-step" data-d="1">Next</button></div>';
  }
  const monday = addWeeks(d.ws, 1);
  return head + `<div class="label">3 · Targets for ${weekLabel(monday)}</div>` +
    '<div class="note mt8">Set a target to zero to pause it for this week.</div>' +
    '<div class="grid2 mt12">' + draftStepper('gym', 'Gym sessions', 'var(--gym)', 0, 14) + draftStepper('bjj', 'BJJ sessions', 'var(--bjj)', 0, 14) + '</div>' +
    (state.sales.active ? draftStepper('closes', 'Closes', 'var(--money)', 0, 99) : '') +
    field('One focus for the week', fInput('focus', d.focus, 'maxlength="240" placeholder="e.g. Send five follow-ups before noon"')) +
    back + '<button class="btn brand" data-act="rv-save">Finish review</button></div>';
}

function saveReview() {
  const d = draft, ex = state.reviews[d.key] || {};
  const monday = addWeeks(d.ws, 1), focus = d.focus.trim();
  let winId = d.winId ?? ex.winId ?? null;
  const winDate = Math.min(monday - DAY / 2, Date.now());
  if (d.bankWin && d.win.trim()) {
    const banked = winId != null && findRec('win', winId);
    if (banked) banked.title = d.win.trim();
    else {
      winId = uid('win');
      state.wins.push({ id: winId, title: d.win.trim(), pillar: 'life', date: winDate });
    }
  } else if (winId != null) {
    state.wins = state.wins.filter(w => w.id !== winId);
    winId = null;
  }
  state.reviews[d.key] = {
    ...ex, completedAt: ex.completedAt ?? Date.now(), editedAt: Date.now(), rating: d.rating,
    win: d.win.trim(), lesson: d.lesson.trim(), winId,
    next: { ...ex.next, gym: d.gym, bjj: d.bjj, closes: state.sales.active ? d.closes : ex.next?.closes, focus },
  };
  return true;
}

/* ---------- settings ----------
   The same bounds drive both native constraints and the write guard. */
const SETTING_LIMITS = {
  'settings.backupEveryDays': [1, 365, 1],
  'gym.target': [1, 14, 1],
  'bjj.perWeek': [1, 14, 1],
  'career.target': [1, 1000, 1],
  'money.target': [0.01, 1e12, 0.01],
  'career.gartner.level': [1, 2, 1],
  'career.gartner.l1Bonus': [0, 1e12, 0.01],
  'career.gartner.uplift': [0, 1000, 0.01],
  'career.gartner.takeHome': [0, 100, 0.01],
  'bjj.priorSessions': [0, 100000, 1],
  'bjj.sessionMinutes': [1, 1440, 1],
  'bjj.hoursTarget': [1, 100000, 1],
  'bjj.rampTo': [1, 14, 1],
  'money.baseMonthly': [0, 1e12, 0.01],
  'money.usdToGbp': [0.000001, 1000, 0.000001],
  'money.lanes.setter.rate': [0.01, 100, 0.01],
  'money.lanes.setter.avgDeal': [0.01, 1e12, 0.01],
  'money.lanes.setter.perWeek': [0, 1000, 1],
  'money.lanes.closer.rate': [0.01, 100, 0.01],
  'money.lanes.closer.avgDeal': [0.01, 1e12, 0.01],
  'money.lanes.closer.perMonth': [0, 1000, 1],
};
function setRow(label, path, value, opts = {}) {
  const limits = SETTING_LIMITS[path];
  const type = opts.type || (limits ? 'number' : 'text');
  const attrs = `data-set="${path}" data-type="${limits ? 'num' : opts.kind || 'str'}" aria-label="${esc(label)}"`;
  let input;
  if (opts.select) {
    const choices = opts.select.map(([v, l]) =>
      `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`);
    input = `<select class="select" ${attrs}>${choices.join('')}</select>`;
  } else {
    let bounds = '';
    if (limits) {
      const [min, max, step] = limits;
      bounds = `inputmode="${step === 1 ? 'numeric' : 'decimal'}" min="${min}" max="${max}" step="${step}" required`;
    } else if (path === 'settings.name') bounds = 'maxlength="50" required';
    else if (type === 'month') bounds = 'min="1900-01" max="2100-12"';
    else if (type === 'date') bounds = 'min="1900-01-01" max="2100-12-31"';
    input = `<input class="input" type="${type}" ${bounds} ${attrs} value="${esc(value ?? '')}">`;
  }
  const hint = opts.hint ? `<span class="hint">${esc(opts.hint)}</span>` : '';
  return `<div class="set-row"><div>${esc(label)}${hint}</div>${input}</div>`;
}
function settingsAction(label, hint, action, button, primary = false) {
  return `<div class="set-row"><div>${esc(label)}<span class="hint">${esc(hint)}</span></div>
    <button class="btn sm ${primary ? '' : 'ghost'}" data-act="${action}">${esc(button)}</button></div>`;
}
function setGroup(title, rows, collapsible = false) {
  const inner = `<div class="set-card">${rows.join('')}</div>`;
  return collapsible
    ? `<details class="set-group more" data-group="${esc(title)}"><summary>${esc(title)}</summary>${inner}</details>`
    : `<div class="set-group"><h3>${esc(title)}</h3>${inner}</div>`;
}
function settingsBonus() {
  const amount = onTargetBonus(quarterOf().key);
  return `On target this quarter · <b>${gbp2(amount)}</b> · cap ${gbp2(amount * 1.5)}`;
}
function settingsSheet() {
  const S = state, G = S.career.gartner, M = S.money, B = S.bjj, prefs = S.settings;
  const dates = new Set([G.promotedFrom]);
  for (let i = -12; i <= 4; i++) dates.add(addQuarters(quarterOf().key, i));
  const quarters = [...dates].filter(k=>k>='2026-Q1'||k===G.promotedFrom).sort().map(k => [k, quarterBounds(k).label]);
  const bs = backupStatus();
  const data = [
    settingsAction('Back up', bs.last ? 'Last requested · ' + fmtDay(bs.last) : 'No export recorded', 'backup', 'Back up now', true),
    settingsAction('Restore a backup', 'Vector or Zoh OS JSON. Replaces current data.', 'restore', 'Restore'),
    settingsAction('Mat Log', B.matlog ? B.matlog.sessions.length + ' sessions · ' + fmtDay(B.matlog.importedAt) : 'Link a backup for belt estimates.', 'link-matlog', B.matlog ? 'Update' : 'Link'),
    setRow('Backup reminder', 'settings.backupEveryDays', prefs.backupEveryDays, { hint: 'Days between reminders' }),
  ];
  if (recoverySnapshot()) {
    data.push(settingsAction('Recovery copy', 'Return to the previous local snapshot.', 'recover', 'Recover'));
  }
  return sheetHead('Settings') +
    setGroup('Personal', [
      setRow('First name', 'settings.name', prefs.name, { hint: 'Shown on your profile and recap' }),
      setRow('Theme', 'settings.theme', prefs.theme, { select: [['dark', 'Dark'], ['light', 'Light'], ['auto', 'System']] }),
    ]) +
    setGroup('Data & backups', data) +
    setGroup('Targets', [
      setRow('Gym sessions / week', 'gym.target', S.gym.target, { hint: 'Reviews can override weekly defaults.' }),
      setRow('BJJ sessions / week', 'bjj.perWeek', B.perWeek),
      setRow('Gartner meetings / month', 'career.target', S.career.target),
      setRow('Monthly income (£)', 'money.target', M.target),
      setRow('Target month', 'money.targetDate', M.targetDate, { type: 'month', kind: 'mk', hint: 'Optional, clear to remove' }),
    ], true) +
    setGroup('Gartner bonus', [
      setRow('Level', 'career.gartner.level', G.level, { select: [[1, 'Level 1'], [2, 'Level 2']] }),
      setRow('Level 1 bonus (£)', 'career.gartner.l1Bonus', G.l1Bonus, { hint: 'Per quarter at 100%' }),
      setRow('Level 2 uplift (%)', 'career.gartner.uplift', G.uplift),
      setRow('Promoted from', 'career.gartner.promotedFrom', G.promotedFrom, { select: quarters, hint: 'Earlier quarters use level 1.' }),
      setRow('Take-home (%)', 'career.gartner.takeHome', G.takeHome, { hint: 'Estimated share kept after deductions' }),
      `<div class="set-row"><div class="small muted" data-live="bonus" aria-live="polite">${settingsBonus()}</div></div>`,
    ], true) +
    setGroup('BJJ', [
      setRow('Sessions before tracking', 'bjj.priorSessions', B.priorSessions),
      setRow('Typical session (min)', 'bjj.sessionMinutes', B.sessionMinutes),
      setRow('Mat hours for blue', 'bjj.hoursTarget', B.hoursTarget),
      setRow('Ramp-up sessions / week', 'bjj.rampTo', B.rampTo, { hint: 'For the higher volume projection' }),
      setRow('Competition date', 'bjj.compDate', B.compDate, { type: 'date', hint: 'Optional' }),
    ], true) +
    setGroup('Money & sales', [
      setRow('Monthly base after deductions (£)', 'money.baseMonthly', M.baseMonthly),
      `<div class="toggle set-row"><div>Sales active<span class="hint">${S.sales.active ? 'Counts in scores, reviews, goals and charts.' : 'Off. Closes are saved but count towards nothing.'}</span></div>
        ${draftSwitch('sales', 'Sales active', S.sales.active, 'toggle-sales')}</div>`,
      ...(S.sales.active ? [setRow('Sales role', 'sales.role', S.sales.role, { select: [['setter', 'Setter'], ['closer', 'Closer']], hint: 'Default for closes and sales targets' }),
      setRow('USD → GBP', 'money.usdToGbp', M.usdToGbp, { hint: 'Pounds per US dollar' }),
      setRow('Setter rate (%)', 'money.lanes.setter.rate', M.lanes.setter.rate),
      setRow('Setter average deal ($)', 'money.lanes.setter.avgDeal', M.lanes.setter.avgDeal),
      setRow('Setter deals / week', 'money.lanes.setter.perWeek', M.lanes.setter.perWeek),
      setRow('Closer rate (%)', 'money.lanes.closer.rate', M.lanes.closer.rate),
      setRow('Closer average deal ($)', 'money.lanes.closer.avgDeal', M.lanes.closer.avgDeal),
      setRow('Closer deals / month', 'money.lanes.closer.perMonth', M.lanes.closer.perMonth)] : []),
      setRow('Income milestones', 'money.milestonesIncome', M.milestonesIncome.map(m => m.amount).join(', '), { kind: 'list', hint: 'Pounds, separated by commas' }),
      setRow('Portfolio milestones', 'money.milestonesPortfolio', M.milestonesPortfolio.map(m => m.amount).join(', '), { kind: 'list', hint: 'Pounds, separated by commas' }),
    ], true) +
    setGroup('Reset', ['<button class="btn block danger" data-act="reset">Reset all data</button>'], true) +
    '<p class="note">Changes save on this device.</p>';
}
function applySetting(path, raw) {
  let v = String(raw).trim();
  if (Object.hasOwn(SETTING_LIMITS, path)) {
    const [low, high, step] = SETTING_LIMITS[path];
    if (!isFormNumber(v, low, high, step)) {
      const range = high >= 1e12 ? 'of at least ' + low : 'from ' + low + ' to ' + high;
      return draftIssue('Enter a ' + (step === 1 ? 'whole ' : '') + 'number ' + range + '.');
    }
    v = Number(v);
  } else if (path === 'money.milestonesIncome' || path === 'money.milestonesPortfolio') {
    const amounts = [...new Set(v.split(/[,\s]+/).map(Number))].sort((a, b) => a - b);
    if (!amounts.every(a => isFormNumber(a, 0.01, 1e12, 0.01))) return draftIssue('Use positive amounts separated by commas.');
    v = amounts.map(amount => ({ amount }));
  } else if (path === 'settings.name') {
    if (!v || v.length > 50) return draftIssue('Enter a first name of up to 50 characters.');
  } else if (path === 'money.targetDate') {
    if (v && !isMonthKey(v)) return draftIssue('Choose a valid target month.');
    v = v || null;
  } else if (path === 'bjj.compDate') {
    if (v && !isDateKey(v)) return draftIssue('Choose a valid competition date.');
    v = v || null;
  } else if (path === 'settings.theme') {
    if (!['light', 'dark', 'auto'].includes(v)) return false;
  } else if (path === 'sales.role') {
    if (!['setter', 'closer'].includes(v)) return false;
  } else if (path === 'career.gartner.promotedFrom') {
    if (!/^\d{4}-Q[1-4]$/.test(v)) return false;
  } else return false;
  const keys = path.split('.');
  const key = keys.pop();
  const parent = keys.reduce((o, k) => o[k], state);
  parent[key] = v;
  return true;
}
function updateSettingInput(input) {
  const path = input.dataset.set;
  if (input.validity?.badInput) toast('Check your entry.');
  else if (applySetting(path, input.value) && saveState()) {
    render();
    // Update only the calculated line. Replacing the whole sheet on blur
    // swallows clicks on the next field and closes expanded sections.
    const bonus = document.querySelector('#sheet [data-live="bonus"]');
    if (bonus) bonus.innerHTML = settingsBonus();
  }
  const saved = path.split('.').reduce((o, k) => o?.[k], state);
  input.value = Array.isArray(saved) ? saved.map(m => m.amount).join(', ') : saved ?? '';
}
