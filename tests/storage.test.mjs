import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadApp } from './harness.mjs';

const KEY = 'zoh-os-v3';
const AT = new Date(2026, 2, 27, 12).getTime();
const DATE = '2026-03-27';
const fresh = () => loadApp({}, AT).run('defaultState()');
const task = {
  id: 'task_1', title: 'Plan the next session', date: DATE, time: '12:30',
  priority: true, done: false, completedAt: null, pillar: 'gym', minutes: 15, goalId: '7',
};
const checkin = { sleep: 7.5, energy: 3, note: '<note> & "text"' };
const boot = data => loadApp({ [KEY]: JSON.stringify(data) }, AT);

test('v4 → v5 is additive, preserves archives and extension fields and never scales a v4 rate', () => {
  const v4 = fresh();
  v4.version = 4;
  delete v4.tasks;
  delete v4.checkins;
  delete v4.settings.name;
  v4.external = { nested: [null, '🧗'] };
  v4.archive = { weight: { entries: [{ date: AT, value: 70 }] }, reportsV3: [] };
  v4.gym.extra = { source: true };
  v4.gym.sessions = [{ id: 'g', date: AT, notes: '<test>', quality: null, muscles: ['arms'], reps: 17 }];
  v4.bjj.sessions = [{ id: 'b', date: AT, notes: '', minutes: 80, quality: 4, rounds: 0 }];
  v4.sales.closes = [{ id: 'sale', date: AT, cash: 100, rate: 0.5, earnings: 0.5, role: 'setter' }];
  v4.reviews = { '2026-03-23': { completedAt: AT, win: 'Kept going', next: { gym: 0, bjj: 1 } } };
  const raw = JSON.stringify(v4, null, 2);
  const app = loadApp({ [KEY]: raw }, AT);
  const upgraded = { ...v4, settings: { ...v4.settings, name: fresh().settings.name }, version: 5, tasks: [], checkins: {} };
  assert.equal(app.store[KEY + '_pre_v5'], raw);
  assert.deepEqual(app.run('state'), upgraded);
  assert.deepEqual(app.run('recoverySnapshot()'), upgraded);
  assert.deepEqual(loadApp(app.store, AT).run('state'), upgraded);
});

test('legacy key fallback keeps the exact original and supports old financial fields', () => {
  const raw = JSON.stringify({ version: 2, finance: { incomes: [{ date: AT, monthKey: '2026-03', amount: 10, extra: 4 }] } });
  const app = loadApp({ 'zoh-os-v2': raw }, AT);
  assert.equal(app.store['zoh-os-v2'], raw);
  assert.equal(app.store[KEY + '_pre_v5'], raw);
  assert.equal(app.run('state.money.incomes[0].extra'), 4);
  assert.equal(app.run('state.money.incomes[0].updated'), AT);
});

test('planner-only and check-in-only states are nonempty and round-trip through JSON', () => {
  for (const extra of [{ tasks: [task] }, { checkins: { [DATE]: checkin } }]) {
    const expected = { ...fresh(), ...extra };
    const app = boot(expected);
    assert.equal(app.run('isEmptyState()'), false);
    assert.deepEqual(app.run('prepareRestore(JSON.parse(backupJSON()))'), expected);
  }
});

test('reset and recovery are reversible, including across reloads', () => {
  const prior = { ...fresh(), tasks: [task] };
  const app = boot(prior);
  assert.equal(app.run("replaceState(defaultState(), 'reset')"), true);
  assert.equal(app.run('isEmptyState()'), true);
  const second = loadApp(app.store, AT);
  assert.deepEqual(second.run('recoverySnapshot()'), prior);
  assert.equal(second.run("replaceState(recoverySnapshot(), 'recover')"), true);
  assert.deepEqual(second.run('state'), prior);
  assert.deepEqual(second.run('recoverySnapshot()'), fresh());
});

test('invalid data is rejected before replacing an existing save', () => {
  const app = boot({ ...fresh(), tasks: [task] });
  const before = { ...app.store };
  assert.throws(() => app.run('prepareRestore({tasks: []})'));
  for (const invalid of [
    { version: 999, gym: { sessions: [] } },
    { gym: { sessions: [null] } },
    { gym: { sessions: [{ date: AT, muscles: ['<b>'] }] } },
    { career: { meetings: [{ date: AT, id: '" onclick="alert(0)' }] } },
    { money: { incomes: [{ monthKey: '2026-13', amount: 5 }] } },
    { money: { incomes: [], lanes: { setter: { rate: '99' } } } },
    { money: { incomes: [] }, reviews: { [DATE]: { next: { gym: '<b>', bjj: 2 } } } },
    { tasks: [{ ...task, time: '23:50' }] }, { tasks: [task, task] }, { tasks: [{ ...task, time: '25:01' }] },
    { tasks: [{ ...task, date: '2026-02-29' }] }, { tasks: [{ ...task, minutes: 1.5 }] },
    { tasks: [], checkins: { [DATE]: { ...checkin, sleep: 25 } } },
    { gym: { sessions: [] }, bjj: { sessions: {} } },
    JSON.parse('{"gym":{"sessions":[]},"settings":{"__proto__":{"injected":true}}}'),
  ]) {
    app.ctx.data = { ...fresh(), ...invalid };
    assert.throws(() => app.run('prepareRestore(data)'));
    assert.equal(app.run("replaceState(data, 'restore')"), false);
    assert.deepEqual(app.store, before);
    assert.deepEqual(app.run('state'), JSON.parse(before[KEY]));
    assert.equal(app.run('({}).injected'), undefined);
  }
});

test('an unreadable or newer local save is never overwritten by an ordinary edit', () => {
  for (const raw of ['{invalid', JSON.stringify({ ...fresh(), version: 6 })]) {
    const app = loadApp({ [KEY]: raw }, AT);
    assert.equal(app.run('storageStatus.blocked'), true);
    assert.equal(app.run('blockedBackupJSON()'), raw);
    assert.equal(app.run('state.gym.target = 7; saveState()'), false);
    assert.equal(app.store[KEY], raw);
    assert.equal(app.run("replaceState(defaultState(), 'restore')"), true);
    assert.equal(app.run('storageStatus.blocked'), false);
    assert.equal(app.run('blockedBackupJSON()'), null);
    assert.ok(Object.entries(app.store).some(([key, copy]) => key.startsWith(KEY + '_unreadable_') && copy === raw));
  }
});

test('upgrade cannot change the original when storage is full', () => {
  const v4 = JSON.stringify({ ...fresh(), version: 4, gym: { target: 6, sessions: [] } });
  const writes = [];
  const context = vm.createContext({
    localStorage: {
      getItem: k => (k === KEY ? v4 : null),
      setItem: k => { writes.push(k); throw new Error('quota'); },
    },
  });
  vm.runInContext(readFileSync(new URL('../js/store.js', import.meta.url), 'utf8'), context);
  assert.equal(vm.runInContext('storageStatus.blocked', context), true);
  assert.equal(vm.runInContext('state.gym.target', context), 6, 'readable data is still available for export');
  assert.equal(vm.runInContext('saveState()', context), false);
  assert.deepEqual(writes, [KEY + '_pre_v5']);
});

test('failed writes roll back edits and leave durable records untouched', () => {
  const original = { ...fresh(), tasks: [task] };
  const app = boot(original);
  const before = { ...app.store };
  app.ctx.localStorage.setItem = () => { throw new Error('quota'); };
  assert.equal(app.run('state.tasks = []; saveState()'), false);
  assert.deepEqual(app.run('state'), original);
  assert.equal(app.run("replaceState(defaultState(), 'reset')"), false);
  assert.deepEqual(app.store, before);
  assert.deepEqual(app.run('state'), original);
  assert.match(app.run('storageStatus.error'), /storage/i);
});

test('stale browser tabs cannot overwrite a newer save or reset it', () => {
  const app = boot(fresh());
  const other = { ...fresh(), tasks: [task] };
  app.store[KEY] = JSON.stringify(other);
  assert.equal(app.run('state.gym.target = 7; saveState()'), false);
  assert.equal(app.run("replaceState(defaultState(), 'reset')"), false);
  assert.equal(app.run('storageStatus.conflict'), true);
  assert.equal(app.store[KEY], JSON.stringify(other));
  assert.equal(app.run('syncState()'), true);
  assert.deepEqual(app.run('state'), other);
  assert.equal(app.run('storageStatus.conflict'), false);
  assert.equal(app.run('syncState()'), false);
  assert.equal(app.run('state.gym.target = 7; saveState()'), true);
  assert.deepEqual(JSON.parse(app.store[KEY]).tasks, [task]);
});

test('Mat Log validates dates and roll keys, and an unchanged link skips unnecessary writes', () => {
  const app = boot(fresh());
  const ml = { moves: { e1: { state: 1 } }, sessions: [{ date: DATE, minutes: 60, positional: [{ pos: 'passing', result: 'win' }] }] };
  app.store.matlog_v1 = JSON.stringify(ml);
  assert.equal(app.run('refreshMatlogFromLocal() && saveState()'), true);
  const next = loadApp(app.store, AT + 1000);
  assert.equal(next.run('refreshMatlogFromLocal()'), false);
  for (const session of [{ date: '2026-02-30' }, { date: DATE, positional: [{ pos: '__proto__', result: 'win' }] }]) {
    next.ctx.bad = { ...ml, sessions: [session] };
    assert.throws(() => next.run("matlogSnapshot(bad, 'backup')"));
  }
});

test('an upgrade recovery point takes precedence over a restore from the previous version', () => {
  const old = { ...fresh(), version: 4 };
  const active = { ...old, gym: { ...old.gym, target: 6 } };
  const app = loadApp({ [KEY]: JSON.stringify(active), [KEY + '_before_restore']: JSON.stringify(old) }, AT);
  assert.equal(app.run('recoverySnapshot().gym.target'), 6);
});

test('an oversized restore keeps both the active state and an earlier recovery point', () => {
  const app = boot(fresh());
  const { setItem } = app.ctx.localStorage;
  const prior = { ...fresh(), tasks: [task] };
  app.store[KEY + '_before_restore'] = JSON.stringify(prior);
  app.ctx.localStorage.setItem = (key, value) => {
    if (key === KEY) throw new Error('quota');
    setItem(key, value);
  };
  app.ctx.data = { ...fresh(), checkins: { [DATE]: checkin } };
  assert.equal(app.run("replaceState(data, 'restore')"), false);
  assert.deepEqual(JSON.parse(app.store[KEY]), fresh());
  assert.deepEqual(app.run('recoverySnapshot()'), prior);
});

test('day offsets use the calendar instead of elapsed 24-hour periods', () => {
  const now = new Date(2026, 2, 30, 0, 1).getTime();
  const beforeMidnight = new Date(2026, 2, 29, 23, 59).getTime();
  const laterToday = new Date(2026, 2, 30, 22).getTime();
  const app = loadApp({}, now);
  assert.equal(app.run('daysAgo(' + beforeMidnight + ')'), 1);
  assert.equal(app.run('daysAgo(' + laterToday + ')'), 0);
});
