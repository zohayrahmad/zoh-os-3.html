import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadApp } from './harness.mjs';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
// Tuesday 22 December 2026, in a week that starts on Monday the 21st.
function app(now = at(2026, 12, 22)) {
  const { run, ctx } = loadApp({}, now);
  for (const name of ['signals', 'outcomes', 'year', 'icons', 'ui', 'ribbon', 'field', 'screens', 'sheets', 'capital', 'training', 'reflection', 'insights', 'calendar', 'pay', 'today', 'horizon', 'days', 'commands']) {
    vm.runInContext(fs.readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8'), ctx, { filename: name });
  }
  run(`const gymAt = (daysAgo, quality = 4) => state.gym.sessions.push({id:uid('g'),date:localMidnight(Date.now(),-daysAgo)+12*3600e3,muscles:['chest'],quality,notes:''});
    const matAt = (daysAgo, minutes = 60) => state.bjj.sessions.push({id:uid('b'),date:localMidnight(Date.now(),-daysAgo)+12*3600e3,minutes,quality:null,notes:'',rounds:null});
    const find = (list, id) => list.find(x => x.id.startsWith(id)); void 0`);
  return run;
}

test('a milestone date is the sessions left at the weekly pace, and a faster pace brings it closer', () => {
  const run = app();
  run('for (let i = 0; i < 20; i++) gymAt(i * 3); clearCaches();');
  const before = run('state');
  assert.equal(run("find(horizon({...realPace(),gym:2}).items,'gym').title"), '25 gym sessions');
  // Five to go at two a week is seventeen and a half days, so the eighteenth day.
  assert.equal(run("calendarIndex(find(horizon({...realPace(),gym:2}).items,'gym').date) - calendarIndex(Date.now())"), 18);
  assert.equal(run("calendarIndex(find(horizon({...realPace(),gym:5}).items,'gym').date) - calendarIndex(Date.now())"), 7);
  assert.equal(run("!!find(horizon({...realPace(),gym:0}).items,'gym')"), false);
  assert.equal(run("find(horizon({...realPace(),gym:0}).stuck,'gym').need"), 'Needs a weekly gym pace.');
  run('horizonView(); reachCard();');
  assert.deepEqual(run('state'), before);
});

test('an unlogged app has a horizon with nothing invented on it', () => {
  const run = app();
  assert.deepEqual(run('horizon().items.map(x=>x.title)'), []);
  assert.doesNotMatch(run('horizonView()'), /NaN|undefined|Infinity/);
  assert.equal(run('withinReach().length'), 0);
});

test('milestones come out in date order and never in the past', () => {
  const run = app();
  run(`for (let i = 0; i < 30; i++) { gymAt(i * 2); if (i % 2) matAt(i * 2, 90); }
    for (let i = 0; i < 20; i++) state.career.meetings.push({id:uid('m'),date:new Date(2026,9,5,12).getTime(),notes:''});
    state.money.portfolio = 900; state.money.monthlySave = 200; clearCaches();`);
  const dates = run('horizon().items.map(x=>x.date)');
  assert.ok(dates.length >= 4);
  assert.deepEqual(dates, dates.slice().sort((a, b) => a - b));
  assert.ok(dates.every(d => d >= at(2026, 12, 22, 0)));
  assert.doesNotMatch(run('horizonView()'), /NaN|undefined|Infinity/);
});

test('within reach never nudges training while an injury is open', () => {
  const run = app();
  run('for (let i = 0; i < 22; i++) gymAt(i * 3); clearCaches();');
  assert.ok(run("withinReach().some(r=>r.room==='gym')"));
  run("state.injuries.push({id:'i1',name:'Knee',notes:'',started:Date.now(),status:'active'}); clearCaches();");
  assert.equal(run("withinReach().some(r=>r.room==='gym'||r.room==='bjj')"), false);
});

test('the Today layout keeps every part, ignores unknown ones and rejects a malformed backup', () => {
  const run = app();
  assert.deepEqual(run('todayLayout().order'), ['reach', 'board', 'year', 'lately']);
  run("state.settings.today={order:['lately','gone','board'],hidden:['board','gone']}; validateState(state);");
  assert.deepEqual(run('todayLayout().order'), ['lately', 'board', 'reach', 'year']);
  assert.deepEqual(run('[...todayLayout().hidden]'), ['board']);
  assert.throws(() => run("state.settings.today={order:'lately'}; validateState(state);"));
  assert.throws(() => run('state.settings.today=[]; validateState(state);'));
});

test('a day lists only what was logged on it and later days cannot be opened', () => {
  const run = app();
  run(`gymAt(3); matAt(3); gymAt(4); state.checkins['2026-12-19']={sleep:7,energy:4,note:'<b>slept</b>'}; clearCaches(); openDraft = d => { draft = d; }; void 0`);
  assert.equal(run("dayEntries('2026-12-19').length"), 3);
  assert.equal(run("dayEntries('2026-12-20').length"), 0);
  run("openDay('2026-12-19')");
  const html = run('daySheet()');
  assert.match(html, /19 December 2026/);
  assert.doesNotMatch(html, /<b>slept/);
  run("openDay('2026-12-23')");
  assert.equal(run('draft.date'), '2026-12-19');
});

test('the year map has one mark per day and splits gym, BJJ and both', () => {
  const run = app();
  run('gymAt(0); matAt(1); gymAt(2); matAt(2); clearCaches();');
  const html = run('yearMap(2026)');
  assert.equal((html.match(/<i class="(?:gym|bjj|both|later| sel|)[^"]*"><\/i>/g) || []).length, 365);
  assert.equal((html.match(/<i class="both"/g) || []).length, 1);
  assert.equal((html.match(/<i class="later"/g) || []).length, 9);
  assert.equal((run('yearMap(2028)').match(/<i class="later/g) || []).length, 366);
});

test('search understands a date in the ways people write one', () => {
  const run = app();
  for (const q of ['12 dec', '12 December', 'December 12th', '12/12', '12.12.26', '12/12/2026', '2026-12-12']) assert.equal(run(`searchDay(${JSON.stringify(q)})`), '2026-12-12', q);
  assert.equal(run("searchDay('yesterday')"), '2026-12-21');
  // Without a year it means the last one that has happened.
  assert.equal(run("searchDay('30 dec')"), '2025-12-30');
  for (const q of ['', 'bench 80', '31 feb', '40/12', '5 rounds', 'may', '12/12/2027']) assert.equal(run(`searchDay(${JSON.stringify(q)})`), null, q);
});

test('best weeks wait for twelve finished weeks, leave out this one and count honestly', () => {
  const run = app();
  // Even weeks start on Monday and train three times. Odd weeks train once, on Friday.
  run(`for (let w = 1; w <= 8; w++) { const days = w % 2 ? [4] : [0, 2, 4]; for (const d of days) gymAt(1 + 7 * w - d); } gymAt(0); clearCaches();`);
  assert.deepEqual(run('(({weeks,need,traits})=>({weeks,need,traits}))(bestWeeks())'), { weeks: 8, need: 4, traits: [] });
  run(`for (let w = 9; w <= 16; w++) { const days = w % 2 ? [4] : [0, 2, 4]; for (const d of days) gymAt(1 + 7 * w - d); } clearCaches();`);
  const b = run('bestWeeks()');
  assert.equal(b.weeks, 16);
  assert.equal(b.top, 4);
  const early = b.traits.find(t => t.key === 'early');
  assert.deepEqual(early.best, { n: 4, yes: 4 });
  assert.deepEqual(early.rest, { n: 12, yes: 4 });
  // Sleep was never logged, so it is not compared.
  assert.ok(!b.traits.some(t => t.key === 'sleep' || t.key === 'energy'));
  assert.doesNotMatch(run('bestWeeksPanel({start:weekStartTs()})'), /NaN|undefined/);
});

test('a ribbon passes through its records and stays finite when they are flat or empty', () => {
  const run = app();
  const s = run(`(() => { const s = ribbonShape([0,10,5,5], {w:390,h:188,top:26,bottom:34,left:24,right:24}); return { xs: [0,1,2,3].map(s.at), ys: [0,1,2,3].map(i=>s.yAt(s.at(i))), y: [...s.y], face: [...s.face] }; })()`);
  assert.deepEqual(s.xs, [24, 138, 252, 366]);
  assert.ok(s.ys[1] < s.ys[2] && s.ys[2] < s.ys[0]);
  assert.ok(Math.abs(s.ys[2] - s.ys[3]) < 3);
  assert.ok(s.y.every(Number.isFinite) && s.face.every(f => Math.abs(f) <= 1.0001));
  for (const values of ['[0]', '[0,0,0]', '[5,5]']) assert.ok(run(`[...ribbonShape(${values},{w:300,h:100}).y].every(Number.isFinite)`), values);
});
