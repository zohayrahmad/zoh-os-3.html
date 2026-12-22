/* =========================================================
   Zoh OS: storage, migration and date helpers
   ========================================================= */

const STORAGE_KEY = 'zoh-os-v3';   // never change: existing installs load from here
const SCHEMA_VERSION = 5;
const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MUSCLES = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];

/* ---------- dates (local time) ---------- */
function monthKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function mkLabel(mk) { const [y, m] = mk.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; }
function mkShort(mk) { const [y, m] = mk.split('-').map(Number); return MONTHS[m - 1] + (m === 1 ? ' ’' + String(y).slice(2) : ''); }
function mkIndex(mk) { const [y, m] = mk.split('-').map(Number); return y * 12 + (m - 1); }
function indexToMk(i) { return Math.floor(i / 12) + '-' + String((i % 12) + 1).padStart(2, '0'); }
function addMonthsMk(mk, n) { return indexToMk(mkIndex(mk) + n); }
function monthBounds(mk) {
  const [y, m] = mk.split('-').map(Number);
  return { start: new Date(y, m - 1, 1).getTime(), end: new Date(y, m, 1).getTime() };
}
function daysInMonth(mk) { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }
// Weeks run Monday to Sunday.
function weekStart(d = new Date()) {
  const day = d.getDay() || 7;
  const start = new Date(d); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - day + 1);
  return start;
}
function weekStartTs(ts = Date.now()) { return weekStart(new Date(ts)).getTime(); }
function addWeeks(ts, n) { const d = new Date(ts); d.setDate(d.getDate() + 7 * n); return d.getTime(); }
// Same formula as v3 so stored physique weeks still line up.
function weekKey(d = new Date()) {
  const ws = weekStart(d);
  return ws.getFullYear() + '-W' + Math.ceil(((ws - new Date(ws.getFullYear(), 0, 1)) / DAY + 1) / 7);
}
function quarterOf(ts = Date.now()) {
  const d = new Date(ts);
  const q = Math.floor(d.getMonth() / 3);
  return { year: d.getFullYear(), q: q + 1, key: d.getFullYear() + '-Q' + (q + 1) };
}
function quarterBounds(key) {
  const [y, qs] = key.split('-Q'); const q = Number(qs) - 1;
  const start = new Date(Number(y), q * 3, 1).getTime(), end = new Date(Number(y), q * 3 + 3, 1).getTime();
  const firstMk = y + '-' + String(q * 3 + 1).padStart(2, '0');
  return { start, end, key, label: 'Q' + (q + 1) + ' ' + y, months: [firstMk, addMonthsMk(firstMk, 1), addMonthsMk(firstMk, 2)] };
}
function addQuarters(key, n) {
  const [y, qs] = key.split('-Q');
  const i = Number(y) * 4 + Number(qs) - 1 + n;
  return Math.floor(i / 4) + '-Q' + ((i % 4) + 1);
}
function quarterOfMk(mk) { const [y, m] = mk.split('-').map(Number); return y + '-Q' + (Math.floor((m - 1) / 3) + 1); }
function dateInputToTs(val) {
  if (!val) return Date.now();
  const [y, m, d] = val.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0).getTime();
}
function tsToDateInput(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function isoToTs(iso) { return dateInputToTs(iso); }
// Use local calendar days so a clock change cannot add or subtract a day.
function calendarIndex(ts) {
  const d = new Date(ts);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
}
function daysAgo(ts) { return calendarIndex(Date.now()) - calendarIndex(ts); }
function sameDay(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }

/* ---------- ids ---------- */
let _uidN = 0;
function uid(prefix = 'id') { _uidN = (_uidN + 1) % 1000; return prefix + '_' + Date.now().toString(36) + _uidN.toString(36) + Math.floor(Math.random() * 1296).toString(36); }

/* ---------- state ---------- */
function defaultState() {
  return {
    version: SCHEMA_VERSION,
    gym: { sessions: [], pbs: [], target: 4 },
    bjj: {
      sessions: [], instructionals: [], priorSessions: 0, compDate: null,
      perWeek: 2, rampTo: 3, sessionMinutes: 75, hoursTarget: 225, matlog: null,
    },
    career: {
      meetings: [], target: 8,
      // On-target quarterly bonus at level 1 was £1,995; promotion adds 25%.
      gartner: { level: 2, l1Bonus: 1995, uplift: 25, promotedFrom: '2026-Q4', takeHome: 72 },
    },
    sales: { closes: [], role: 'setter', active: true },
    money: {
      incomes: [], portfolio: 0, portfolioHistory: [], baseMonthly: 2000, usdToGbp: 0.74,
      target: 10000, targetDate: null,
      lanes: { setter: { perWeek: 2, avgDeal: 1800, rate: 5 }, closer: { perMonth: 5, avgDeal: 3000, rate: 10 } },
      milestonesIncome: [3000, 5000, 7500, 10000, 15000, 20000].map(a => ({ amount: a })),
      milestonesPortfolio: [2500, 5000, 10000, 20000, 50000].map(a => ({ amount: a })),
    },
    physique: { ratings: [] },
    injuries: [],
    wins: [],
    legacy: { items: [] },
    reviews: {},
    tasks: [],
    checkins: {},
    settings: { name: 'Zohayr', theme: 'light', lastBackupAt: null, backupEveryDays: 7 },
    archive: {},
  };
}

function arr(v) { return Array.isArray(v) ? v : []; }
function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }

/* ---------- validation ----------
   Backups, local saves and Mat Log are untrusted JSON. Validate before merging.
   Keep text intact for round trips. Views must still escape all free text. */
const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string';
const isFlag = v => typeof v === 'boolean';
const isValue = (v, min = 0, max = 1e12) => Number.isFinite(v) && v >= min && v <= max;
const isCount = (v, min = 0, max) => Number.isInteger(v) && isValue(v, min, max);
const isStamp = v => isCount(v, Date.UTC(1899, 11, 30), Date.UTC(2101, 0, 2));
const isMonthKey = v => isText(v) && /^(?:19\d\d|20\d\d|2100)-(0[1-9]|1[0-2])$/.test(v);
const isDateKey = v => isText(v) && v.length === 10 && isMonthKey(v.slice(0, 7)) && tsToDateInput(dateInputToTs(v)) === v;
const isToken = v => isText(v) && /^[a-zA-Z0-9_.:-]+$/.test(v) && !(v in Object.prototype) && v !== 'prototype';
const isRecordId = v => isToken(v) || Number.isSafeInteger(v);
const isPillar = v => ['life', 'gym', 'bjj', 'career', 'sales', 'money', 'review'].includes(v);
const isRole = v => v === 'setter' || v === 'closer';
const optional = (v, check) => v == null || check(v);

function requireValid(ok, area) {
  if (!ok) throw new Error('Invalid ' + area + ' in saved data.');
}
function checkJSON(value, depth = 0) {
  requireValid(depth < 64, 'nesting');
  if (typeof value === 'number') requireValid(Number.isFinite(value), 'number');
  if (!value || typeof value !== 'object') return;
  for (const key of Object.keys(value)) {
    requireValid(key !== '__proto__' && key !== 'prototype' && key !== 'constructor', 'key');
    checkJSON(value[key], depth + 1);
  }
}

// Defaults supply missing keys only. Never convert a malformed list to an empty one.
function fillDefaults(data, defaults) {
  requireValid(isRecord(data), 'section');
  for (const [key, value] of Object.entries(defaults)) {
    if (!Object.hasOwn(data, key)) data[key] = value;
    else if (isRecord(value)) fillDefaults(data[key], value);
    else if (Array.isArray(value)) requireValid(Array.isArray(data[key]) && data[key].every(isRecord), 'record list');
  }
  return data;
}

function validateList(list, area, check, withId = true) {
  const ids = new Set();
  requireValid(Array.isArray(list), area);
  for (const entry of list) {
    requireValid(isRecord(entry) && check(entry), area);
    if (withId) {
      const id = String(entry.id);
      requireValid(isRecordId(entry.id) && !ids.has(id), area + ' ID');
      ids.add(id);
    }
  }
}

function validateState(s) {
  const { gym, bjj, career, money, sales, settings } = s;
  const g = career.gartner;
  requireValid(s.version === SCHEMA_VERSION, 'version');
  requireValid(isText(settings.name) && ['light', 'dark', 'auto'].includes(settings.theme)
    && optional(settings.lastBackupAt, isStamp) && isCount(settings.backupEveryDays, 1), 'preferences');
  requireValid(isCount(gym.target) && isCount(bjj.perWeek) && isCount(bjj.rampTo)
    && isCount(bjj.priorSessions) && isValue(bjj.sessionMinutes, 1, 1440) && isValue(bjj.hoursTarget, 1)
    && optional(bjj.compDate, isDateKey), 'training settings');
  const session = x => isStamp(x.date) && isText(x.notes) && (x.quality == null || isCount(x.quality, 1, 5));
  validateList(gym.sessions, 'gym session', x => session(x) && Array.isArray(x.muscles)
    && x.muscles.every(m => MUSCLES.includes(m)));
  validateList(gym.pbs, 'personal best', x => isStamp(x.date) && isText(x.name));
  validateList(bjj.sessions, 'BJJ session', x => session(x)
    && (x.minutes == null || isValue(x.minutes, 0, 1440)) && optional(x.rounds, isCount));
  validateList(bjj.instructionals, 'instructional', x => isText(x.name) && isFlag(x.done)
    && optional(x.added, isStamp) && optional(x.completed, isStamp));
  if (bjj.matlog != null) validateMatlog(bjj.matlog);
  validateList(s.physique.ratings, 'physique rating', x => isStamp(x.date) && isCount(x.value, 1, 10)
    && isText(x.week) && /^\d{4}-W\d{1,2}$/.test(x.week), false);
  validateList(s.injuries, 'injury', x => isStamp(x.started) && optional(x.resolved, isStamp)
    && isText(x.name) && optional(x.notes, isText));

  requireValid(isCount(career.target, 1) && isCount(g.level, 1) && isValue(g.l1Bonus) && isValue(g.uplift)
    && isText(g.promotedFrom) && /^\d{4}-Q[1-4]$/.test(g.promotedFrom) && isValue(g.takeHome, 0, 100), 'Gartner settings');
  validateList(career.meetings, 'meeting', x => isStamp(x.date) && isText(x.notes));
  requireValid(isRole(sales.role) && isFlag(sales.active), 'sales settings');
  validateList(sales.closes, 'close', x => isStamp(x.date) && isRole(x.role) && isValue(x.cash)
    && isValue(x.earnings) && isValue(x.rate, 0, 100));
  requireValid(isValue(money.baseMonthly) && isValue(money.portfolio)
    && isValue(money.target) && money.target > 0 && isValue(money.usdToGbp) && money.usdToGbp > 0
    && optional(money.targetDate, isMonthKey) && optional(money.monthlySave, isValue), 'money settings');
  for (const lane of [money.lanes.setter, money.lanes.closer]) {
    requireValid(isValue(lane.rate, 0, 100) && isValue(lane.avgDeal)
      && optional(lane.perWeek, isValue) && optional(lane.perMonth, isValue), 'deal settings');
  }
  validateList(money.incomes, 'income', x => isMonthKey(x.monthKey) && isStamp(x.updated) && isValue(x.amount)
    && (x.sources == null || (isRecord(x.sources) && Object.values(x.sources).every(v => isValue(v)))));
  validateList(money.portfolioHistory, 'portfolio value', x => isStamp(x.date) && isValue(x.value), false);
  for (const items of [money.milestonesIncome, money.milestonesPortfolio]) {
    validateList(items, 'milestone', x => isValue(x.amount), false);
  }

  validateList(s.wins, 'win', x => isStamp(x.date) && isText(x.title) && isPillar(x.pillar));
  validateList(s.legacy.items, 'goal', x => isText(x.name) && isFlag(x.done)
    && optional(x.locked, isFlag) && optional(x.hitDate, isStamp));
  for (const [date, r] of Object.entries(s.reviews)) {
    requireValid(isDateKey(date) && isRecord(r) && optional(r.completedAt, isStamp) && optional(r.editedAt, isStamp)
      && optional(r.winId, isRecordId) && optional(r.taskId, isRecordId) && optional(r.win, isText)
      && optional(r.lesson, isText) && (r.rating == null || isCount(r.rating, 1, 5)), 'weekly review');
    if (r.next != null) {
      requireValid(isRecord(r.next) && isCount(r.next.gym) && isCount(r.next.bjj)
        && optional(r.next.closes, isCount) && optional(r.next.focus, isText), 'weekly targets');
    }
  }
  validateList(s.tasks, 'task', x => isText(x.title) && x.title.trim() && isDateKey(x.date)
    && isText(x.time) && (!x.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time))
    && isCount(x.minutes, 1, 1440) && (!x.time || +x.time.slice(0, 2) * 60 + +x.time.slice(3) + x.minutes <= 1440)
    && isFlag(x.done) && optional(x.completedAt, isStamp)
    && isFlag(x.priority) && (x.goalId === '' || isRecordId(x.goalId)) && isPillar(x.pillar));
  if (typeof validateOutcomes === 'function') validateOutcomes(s);
  if (typeof validateReflection === 'function') validateReflection(s);
  if (typeof validateBrief === 'function') validateBrief(s);
  if (typeof validatePlans === 'function') validatePlans(s);
  if (typeof validateToday === 'function') validateToday(s);
  for (const [date, c] of Object.entries(s.checkins)) {
    requireValid(isDateKey(date) && isRecord(c) && (c.energy == null || isCount(c.energy, 1, 5))
      && (c.sleep == null || isValue(c.sleep, 0, 24)) && optional(c.note, isText), 'check-in');
  }
}

/* ---------- migration ----------
   Work on a private clone. Retain every extension field and original stable ID.
   Old feed, reports and targets stay in the archive for export. */
function migrate(input) {
  checkJSON(input);
  const d = JSON.parse(JSON.stringify(input));
  const version = d.version ?? 2;
  if (!Number.isInteger(version) || version < 1 || version > SCHEMA_VERSION) {
    throw new Error('This backup uses an unsupported format.');
  }
  if (version < 4 && !d.money && d.finance) {
    d.money = d.finance;
    delete d.finance;
  }
  fillDefaults(d, defaultState());
  if (version < 4) {
    const move = (record, key, into) => {
      if (Object.hasOwn(record, key) && !Object.hasOwn(d.archive, into)) {
        d.archive[into] = record[key];
        delete record[key];
      }
    };
    move(d, 'weight', 'weight');
    move(d, 'feed', 'feedV3');
    move(d, 'reports', 'reportsV3');
    move(d, 'review', 'reviewV3');
    move(d.bjj, 'benchmark', 'bjjBenchmarkSessions');
    if (d.bjj.compDate === '') d.bjj.compDate = null;
    if (d.money.targetDate) move(d.money, 'targetDate', 'oldTargetDate');
    d.money.targetDate = null;
    // v2 and some v3 closes stored fractional rates. A v4+ rate of 0.5 means 0.5%.
    for (const x of d.sales.closes) {
      if (isValue(x.rate) && x.rate > 0 && x.rate < 1) x.rate = Math.round(x.rate * 10000) / 100;
    }
  }
  for (const [list, kind] of [
    [d.gym.sessions, 'gym'], [d.gym.pbs, 'pb'], [d.bjj.sessions, 'bjj'], [d.bjj.instructionals, 'inst'],
    [d.sales.closes, 'close'], [d.career.meetings, 'mtg'], [d.money.incomes, 'inc'], [d.injuries, 'inj'],
    [d.wins, 'win'], [d.legacy.items, 'goal'],
  ]) {
    for (const record of list) record.id ??= uid(kind);
  }
  for (const x of [...d.gym.sessions, ...d.bjj.sessions, ...d.career.meetings]) x.notes ??= '';
  for (const x of d.gym.sessions) { x.muscles ??= []; x.quality ??= null; }
  for (const x of d.bjj.sessions) { x.quality ??= null; x.minutes ??= null; x.rounds ??= null; }
  for (const x of d.bjj.instructionals) { x.done ??= false; x.added ??= Date.now(); x.completed ??= null; }
  for (const x of d.legacy.items) x.done ??= false;
  for (const x of d.money.incomes) { x.updated ??= x.date ?? Date.now(); x.sources ??= null; }
  for (const x of d.sales.closes) x.role ??= 'setter';
  for (const x of d.wins) x.pillar ??= 'life';
  d.version = SCHEMA_VERSION;
  validateState(d);
  return d;
}

function classifyBackup(data) {
  if (!isRecord(data)) return { kind: 'unknown' };
  if (Array.isArray(data.sessions) && isRecord(data.moves)) return { kind: 'matlog', data };
  if ([data.gym?.sessions, data.bjj?.sessions, data.career?.meetings, data.money?.incomes,
    data.finance?.incomes, data.sales?.closes, data.legacy?.items].some(Array.isArray)) {
    return { kind: 'zoh', data };
  }
  return { kind: 'unknown' };
}
function prepareRestore(data) {
  if (classifyBackup(data).kind !== 'zoh') throw new Error('Select a Vector or Zoh OS backup.');
  return migrate(data);
}

/* ---------- durable state ----------
   Save the exact original JSON before changing schema or replacing records.
   Keep the last successful in-memory state for undoing blocked writes. */
const storageStatus = { blocked: false, conflict: false, error: '' };
const UPGRADE_COPY = STORAGE_KEY + '_pre_v' + SCHEMA_VERSION;
const PREVIOUS_COPY = STORAGE_KEY + '_before_restore';
const STORAGE_FAILURE = 'Storage unavailable or full. Changes were not saved.';
const STORAGE_CONFLICT = 'Another tab changed the data. Reload before editing.';
let loadedRaw = null, blockedRaw = null;

function storageError(error, blocked = false, conflict = false) {
  if (!blocked) blockedRaw = null;
  Object.assign(storageStatus, { error, blocked, conflict });
}
function checkCurrent() {
  if (localStorage.getItem(STORAGE_KEY) !== loadedRaw) {
    storageError(STORAGE_CONFLICT, false, true);
    return false;
  }
  return true;
}
function parkUnreadable(raw) {
  // A broken record should not consume another copy's worth of quota on each reload.
  const initial = STORAGE_KEY + '_unreadable_v5';
  const existing = localStorage.getItem(initial);
  if (existing !== raw) {
    localStorage.setItem(existing === null ? initial : initial + '_' + Date.now(), raw);
  }
}
function loadState() {
  let raw;
  try {
    loadedRaw = localStorage.getItem(STORAGE_KEY);
    raw = loadedRaw ?? localStorage.getItem('zoh-os-v2') ?? localStorage.getItem('zohos') ?? localStorage.getItem('zoh-os');
  } catch (_) {
    storageError(STORAGE_FAILURE, true);
    return defaultState();
  }
  if (raw == null) return defaultState();
  let parsed, next;
  try {
    parsed = JSON.parse(raw);
    next = prepareRestore(parsed);
  } catch (_) {
    // Never replace unreadable or unsupported data with a fresh state on startup.
    blockedRaw = raw;
    try { parkUnreadable(raw); } catch (_) { /* The original key is still intact. */ }
    storageError('Saved data could not be read. The original is intact. Restore a valid backup to continue.', true);
    return defaultState();
  }
  if (parsed.version !== SCHEMA_VERSION || loadedRaw === null) {
    try {
      if (!checkCurrent()) return next;
      localStorage.setItem(UPGRADE_COPY, raw);
      const migrated = JSON.stringify(next);
      if (!checkCurrent()) return next;
      localStorage.setItem(STORAGE_KEY, migrated);
      loadedRaw = migrated;
    } catch (_) {
      blockedRaw = raw;
      storageError('Upgrade paused. Free storage and reload to save a recovery copy.', true);
    }
  }
  return next;
}

let state = loadState();
let savedJSON = JSON.stringify(state);

/* Derived values are cached between saves; any write clears them. */
let _cache = {};
function memo(key, fn) { return key in _cache ? _cache[key] : (_cache[key] = fn()); }
function clearCaches() { _cache = {}; }

function syncState() {
  try {
    if (!storageStatus.conflict && localStorage.getItem(STORAGE_KEY) === loadedRaw) return false;
    storageError('');
    state = loadState();
    savedJSON = JSON.stringify(state);
    clearCaches();
    return true;
  } catch (_) {
    storageError(STORAGE_FAILURE, true);
    return true;
  }
}

function failedWrite(message) {
  state = JSON.parse(savedJSON);
  clearCaches();
  storageStatus.error = message;
  if (typeof toast === 'function') toast(message);
  return false;
}

// A replacement is an explicit user action, so it may recover from an unreadable
// key. If even the safety copy cannot be written, leave the original untouched.
function writeState(next, replace) {
  if (storageStatus.blocked && !replace) return failedWrite(storageStatus.error);
  let raw;
  try {
    checkJSON(next);
    validateState(next);
    raw = JSON.stringify(next);
  } catch (error) {
    return failedWrite(error.message);
  }
  let priorCopy = null;
  try {
    if (!checkCurrent()) return failedWrite(STORAGE_CONFLICT);
    if (replace && loadedRaw !== null && loadedRaw !== raw) {
      if (storageStatus.blocked) parkUnreadable(loadedRaw);
      else {
        priorCopy = localStorage.getItem(PREVIOUS_COPY);
        localStorage.setItem(PREVIOUS_COPY, loadedRaw);
      }
      if (!checkCurrent()) return failedWrite(STORAGE_CONFLICT);
    }
    if (raw !== loadedRaw) localStorage.setItem(STORAGE_KEY, raw);
  } catch (_) {
    // A larger import may exceed quota after the safety write succeeded.
    // Keep the earlier recovery point available when the import fails.
    try {
      if (priorCopy !== null && localStorage.getItem(PREVIOUS_COPY) === loadedRaw) {
        localStorage.setItem(PREVIOUS_COPY, priorCopy);
      }
    } catch (_) { /* The original data is still in STORAGE_KEY. */ }
    return failedWrite(STORAGE_FAILURE);
  }
  loadedRaw = savedJSON = raw;
  state = next;
  clearCaches();
  storageError('');
  return true;
}
function saveState() { return writeState(state, false); }
function replaceState(next, reason) {
  if (!['restore', 'reset', 'recover'].includes(reason)) return failedWrite('Unknown recovery action.');
  try { return writeState(prepareRestore(next), true); }
  catch (error) { return failedWrite(error.message); }
}
function recoverySnapshot() {
  const read = key => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return null;
      const data = JSON.parse(raw);
      return { version: data.version, state: prepareRestore(data) };
    } catch (_) { return null; }
  };
  // A copy made by v4's restore screen predates the subsequent v5 upgrade.
  const previous = read(PREVIOUS_COPY);
  if (previous?.version === SCHEMA_VERSION) return previous.state;
  return read(UPGRADE_COPY)?.state ?? previous?.state ?? read(STORAGE_KEY + '_pre_v4')?.state ?? null;
}

function isEmptyState(s = state) {
  return ![s.gym.sessions, s.gym.pbs, s.bjj.sessions, s.bjj.instructionals, s.career.meetings,
    s.sales.closes, s.money.incomes, s.money.portfolioHistory, s.physique.ratings, s.tasks,
    s.injuries, s.wins, s.legacy.items, s.experiments || [], Object.keys(s.reviews), Object.keys(s.checkins),
    Object.keys(s.archive)].some(list => list.length)
    && !s.bjj.priorSessions && !s.bjj.matlog && !s.money.portfolio;
}
// Do not offer fresh defaults as an export if a local save was unreadable.
function blockedBackupJSON() { return storageStatus.blocked ? blockedRaw : null; }
function backupJSON() { return JSON.stringify(state, null, 2); }

/* ---------- Mat Log ----------
   Validate positional and roll keys before using them in analytics dictionaries. */
function validateMatlog(ml) {
  requireValid(isRecord(ml) && isStamp(ml.importedAt) && isRecord(ml.moves)
    && Object.values(ml.moves).every(n => isCount(n, 0, 4)), 'Mat Log moves');
  validateList(ml.sessions, 'Mat Log session', x => isDateKey(x.date)
    && isValue(x.minutes, 0, 1440) && isCount(x.spars) && isCount(x.feel, 0, 3)
    && isRecord(x.rolls) && Object.entries(x.rolls).every(([level, roll]) =>
      isToken(level) && isRecord(roll) && ['win', 'even', 'loss'].every(k => optional(roll[k], isCount)))
    && Array.isArray(x.positional) && x.positional.every(p =>
      isRecord(p) && isToken(p.pos) && ['win', 'even', 'loss'].includes(p.result)), false);
}

function matlogSnapshot(ml, source) {
  checkJSON(ml);
  requireValid(classifyBackup(ml).kind === 'matlog' && ml.sessions.every(isRecord), 'Mat Log backup');
  const sessions = ml.sessions.map(s => ({
    date: s.date, minutes: s.minutes ?? 0, spars: s.spars ?? 0, feel: s.feel ?? 0,
    rolls: s.rolls ?? {}, positional: s.positional ?? [],
  }));
  const moves = {};
  Object.entries(ml.moves).forEach(([id, v]) => { if (v && v.state) moves[id] = v.state; });
  const gp = obj(ml.gameplan);
  const escapePlans = ['mount-bottom', 'side-bottom', 'back-bottom'].filter(id => arr(gp[id] && gp[id].moves).length).length;
  const goals = obj(ml.goals);
  const result = {
    source, importedAt: Date.now(), sessions, moves, escapePlans,
    perWeek: goals.perWeek || null, rampTo: goals.rampTo || null,
    belt: ml.belt || 'white', stripes: ml.stripes || 0,
  };
  validateMatlog(result);
  return result;
}

// Do not write merely because the page became visible. Two tabs can otherwise
// continuously refresh the import time, invalidating each other's pending edits.
function refreshMatlogFromLocal() {
  if (storageStatus.blocked || storageStatus.conflict) return false;
  try {
    const raw = localStorage.getItem('matlog_v1');
    if (!raw) return false;
    const incoming = matlogSnapshot(JSON.parse(raw), 'local');
    const existing = state.bjj.matlog;
    if (existing && JSON.stringify({ ...incoming, importedAt: existing.importedAt }) === JSON.stringify(existing)) return false;
    state.bjj.matlog = incoming;
    return true;
  } catch (_) { return false; }
}
