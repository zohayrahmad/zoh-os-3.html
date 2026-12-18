// Isolated data-entry regressions. No browser profile or personal backup needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadApp } from './harness.mjs';

const now = new Date(2026, 9, 23, 16, 30).getTime(); // Friday before the UK clock change
const start = () => {
  const app = loadApp({}, now);
  app.ctx.toast = () => {};
  vm.runInContext(fs.readFileSync(new URL('../js/sheets.js', import.meta.url), 'utf8'), app.ctx);
  return app.run;
};

test('editing a total-only income never replaces it with salary estimates or reorders the log', () => {
  const run = start();
  const original = run(`
    const prior = {id:'income', monthKey:'2026-09', amount:4512.07, sources:null, updated:Date.now()-3*DAY};
    state.money.incomes.push(prior); draft = newDraft('income',prior); prior`);
  assert.equal(run('draft.split'), false);
  assert.ok(run('saveDraft()'));
  assert.deepEqual(run('state.money.incomes'), [original]);
  assert.equal(run('flipDraft("split"); draftIncomeTotal(draft)'), 4512.07);
  assert.equal(run('flipDraft("split"); draft.total'), 4512.07);
});

test('split income is validated as a unit and switches keep the full amount down to the penny', () => {
  const run = start();
  run(`draft = newDraft('income'); draft.sources = {base:2250.12, bonus:10.23, commission:-1, other:''};`);
  assert.equal(run('saveDraft()'), null);
  assert.equal(run('state.money.incomes.length'), 0);
  assert.equal(run(`draft.sources.commission = '0.1'; flipDraft('split'); draft.total`), 2260.45);
  assert.ok(run('flipDraft("split"); saveDraft()'));
  assert.equal(run('state.money.incomes[0].amount'), 2260.45);
  assert.equal(run('saveState()'), true);
});

test('close rejects blank, impossible and future inputs and rounds half-cents consistently', () => {
  const run = start();
  run("draft = newDraft('close')");
  for (const [cash, rate] of [['', 5], [100, ''], [-1, 10], [100, -1], [100, 101], ['12.234', 5]]) {
    const patch = JSON.stringify({ cash, rate });
    assert.equal(run('Object.assign(draft,' + patch + '); saveDraft()'), null);
  }
  assert.equal(run(`draft.cash = 2.01; draft.rate = 50; draft.date = '2027-01-01'; saveDraft()`), null);
  assert.equal(run('state.sales.closes.length'), 0);
  assert.ok(run('draft.date = todayIso(); saveDraft()'));
  assert.equal(run('state.sales.closes[0].earnings'), 1.01);
});

test('gym edits retain the original timestamp, BJJ distinguishes zero rounds and estimates', () => {
  const run = start();
  const before = run(`
    const session = {date:Date.now()-2*DAY, id:17, muscles:['back'], notes:'x', quality:4};
    state.gym.sessions.push(session); draft = newDraft('gym', findRec('gym','17')); session.date`);
  assert.ok(run(`draft.notes = 'edited'; saveDraft()`));
  assert.equal(run('state.gym.sessions[0].date'), before);
  assert.equal(run('state.gym.sessions.length'), 1);
  assert.equal(run("draft = newDraft('bjj'); draft.minutes = 43; draft.rounds = -1; saveDraft()"), null);
  assert.equal(run('draft.rounds = 1.5; saveDraft()'), null);
  assert.ok(run("draft.rounds = '0'; saveDraft()"));
  assert.deepEqual(run('[state.bjj.sessions[0].minutes, state.bjj.sessions[0].rounds]'), [43, 0]);
  assert.ok(run("draft = newDraft('bjj'); draft.minutes = ''; saveDraft()"));
  assert.deepEqual(run('[state.bjj.sessions[1].minutes, state.bjj.sessions[1].rounds]'), [null, null]);
});

test('empty and invalid logs do not mutate saved records', () => {
  const run = start();
  const before = run('state');
  for (const kind of ['injury', 'win', 'pb', 'portfolio', 'inst', 'gym']) {
    assert.equal(run(`draft = newDraft('${kind}'); saveDraft()`), null);
  }
  for (const date of ['', '2026-02-30', '2026-11-01']) {
    assert.equal(run(`draft = newDraft('gym'); draft.muscles = ['legs']; draft.date = '${date}'; saveDraft()`), null);
  }
  assert.equal(run("draft = newDraft('meeting'); draft.month = '2026-13'; saveDraft()"), null);
  assert.deepEqual(run('state'), before);
});

test('review preserves targets across DST, edits a win and never schedules a task', () => {
  const run = start();
  run("draft = reviewDraft(Date.now()); draft.win = 'A win'");
  assert.ok(run("draft.focus = 'Energy'; draft.gym = 0; saveReview()"));
  assert.equal(run('targetsFor(addWeeks(weekStartTs(),1)).gym'), 0);
  assert.ok(run("draft = reviewDraft(Date.now()); draft.win = 'Edited'; saveReview()"));
  assert.deepEqual(run('state.tasks'), []);
  assert.deepEqual(run('state.wins.map(w=>w.title)'), ['Edited']);
  assert.equal(run('saveState()'), true);
});

test('settings reject out-of-range values without mutation and round-trip valid changes', () => {
  const run = start();
  const before = run('state');
  for (const [path, bad] of [
    ['gym.target', ''], ['gym.target', 1.5], ['career.target', 0], ['money.target', -1],
    ['money.usdToGbp', 0], ['money.targetDate', '2026-14'], ['career.gartner.takeHome', 101],
    ['settings.name', '  '], ['settings.theme', 'other'], ['bjj.compDate', '2026-02-30'],
    ['money.milestonesIncome', '2000, x, 3000'], ['__proto__.flag', 1],
  ]) assert.ok(!run('applySetting(' + JSON.stringify(path) + ',' + JSON.stringify(bad) + ')'));
  assert.deepEqual(run('state'), before);
  assert.ok(run("applySetting('settings.name','  Alex  ')"));
  assert.ok(run("applySetting('money.milestonesIncome', '5000, 3000, 3000')"));
  assert.ok(run("applySetting('money.usdToGbp', '0.7312')"));
  assert.equal(run('state.settings.name'), 'Alex');
  assert.deepEqual(run('state.money.milestonesIncome'), [{ amount: 3000 }, { amount: 5000 }]);
  assert.equal(run('saveState()'), true);
});

test('switching back to split entry retains a manually changed total, without reusing a stale split', () => {
  const run = start();
  run(`draft = newDraft('income'); flipDraft('split'); draft.total = '4500.05'; flipDraft('split')`);
  assert.equal(run('draftIncomeTotal(draft)'), 4500.05);
  assert.ok(run('saveDraft()'));
  assert.equal(run('incomeTotal(state.money.incomes[0])'), 4500.05);
});

test('editing an injury or instructional preserves its historical status and ID', () => {
  const run = start();
  const before = run(`
    const past = Date.now()-4*DAY;
    state.injuries.push({id:0, name:'Arm', started:past, resolved:past+DAY, notes:''});
    state.bjj.instructionals.push({id:'i1', name:'A', done:true, added:past, completed:past+DAY});
    [state.injuries[0], state.bjj.instructionals[0]]`);
  for (const [kind, id] of [['injury', '0'], ['inst', 'i1']]) {
    assert.ok(run(`draft = newDraft('${kind}', findRec('${kind}','${id}')); draft.name = 'Edited'; saveDraft()`));
  }
  assert.deepEqual(run('state.injuries'), [{...before[0], name:'Edited'}]);
  assert.deepEqual(run('state.bjj.instructionals'), [{...before[1], name:'Edited'}]);
  assert.equal(run('saveState()'), true);
});
