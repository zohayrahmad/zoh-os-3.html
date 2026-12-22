import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadApp } from './harness.mjs';

function loadCalendar() {
  const { run } = loadApp({}, new Date(2026, 11, 18, 12).getTime());
  for (const f of ['icons', 'ui', 'screens', 'calendar']) {
    run(fs.readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8') + '\n;undefined');
  }
  return run;
}

test('Training calendar covers whole Monday–Sunday weeks across leap day, DST and year boundaries', () => {
  const run = loadCalendar();
  for (const [date, first, last, weeks] of [
    ['2024-02-29', '2024-01-29', '2024-03-03', 5],
    ['2026-03-29', '2026-02-23', '2026-04-05', 6],
    ['2026-10-25', '2026-09-28', '2026-11-01', 5],
    ['2026-12-18', '2026-11-30', '2027-01-03', 5],
    ['2021-02-28', '2021-02-01', '2021-02-28', 4]
  ]) {
    const keys = run(`trainingMonth('${date}').weeks.flatMap(w => w.dates.map(d => d.key))`);
    assert.equal(new Set(keys).size, weeks * 7);
    assert.equal(keys[0], first);
    assert.equal(keys.at(-1), last);
    assert.equal(run(`trainingMonth('${date}').selection.key`), date);
  }
});

test('Weekly totals cross month boundaries, monthly totals count distinct days, sessions merge with Mat Log', () => {
  const run = loadCalendar();
  run(`state.gym.sessions = ['2026-11-30','2026-12-01','2026-12-01','2026-12-19'].map((day,i) =>
    ({ id:'gym'+i, date:isoToTs(day), muscles:['arms'], notes:'<x>' }));
    state.bjj.sessions = [{id:'local',date:isoToTs('2026-12-01'),minutes:30}];
    state.bjj.matlog = {sessions:[{date:'2026-12-01',minutes:45}, {date:'2026-12-03',minutes:60}]};
    clearCaches();`);
  const m = run(`trainingMonth('2026-12-01')`);
  assert.deepEqual([m.gym,m.bjj,m.days], [2,2,2]);
  assert.deepEqual([m.week.gym,m.week.bjj], [3,2]);
  assert.deepEqual(m.selection.bjj.map(s => s.source), ['matlog']);
  const html = run(`trainingCalendar('review',isoToTs('2026-12-01'))`);
  assert.match(html,/tc-both/);
  assert.match(html,/45 min/);
  assert.match(html,/Mat Log/);
  assert.equal((html.match(/data-act="edit"/g) || []).length, 2);
  assert.match(html,/&lt;x&gt;/);
  assert.doesNotMatch(html,/<x>/);
});

test('Review dates stay independent of Train, future sessions are disabled and date-specific logs use the selected date', () => {
  const run = loadCalendar();
  const train = run(`trainingCalendar('train')`);
  assert.match(train,/No sessions this month/);
  assert.match(train,/data-day="2026-12-19"[^>]*disabled/);
  assert.match(train,/data-act="tc-next"[^>]*disabled/);
  const review = run(`trainingCalendar('review',isoToTs('2026-01-31'))`);
  assert.match(review,/data-act="tc-log" class="tc-bjj" data-kind="bjj" data-day="2026-01-31"/);
  assert.match(review,/data-act="tc-log" class="tc-gym" data-kind="gym" data-day="2026-01-31"/);
  assert.equal(run(`trainingCalendar('train')`), train);
  assert.match(run(`trainingCalendar('review',isoToTs('2026-02-04'))`),/data-day="2026-02-04"[^>]*aria-pressed="true"/);
  run(`const ACTIONS = {}, SHEETS = {}, document = { addEventListener(){} }; let result;
       function newDraft(kind) { return { kind, date:'2026-12-18' }; }
       function openDraft(value) { result = value; }
       registerCalendar(); ACTIONS['tc-log']({ dataset:{kind:'gym',day:'2026-01-31'} });`);
  assert.deepEqual(run('result'), {kind:'gym',date:'2026-01-31'});
});
