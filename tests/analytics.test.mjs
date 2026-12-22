import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadApp } from './harness.mjs';

const at = (year, month, day) => new Date(year, month - 1, day, 12).getTime();
function analytics(now = at(2026, 12, 18)) {
  const app = loadApp({}, now);
  for (const file of ['icons', 'ui', 'screens', 'training', 'insights']) {
    const path = new URL('../js/' + file + '.js', import.meta.url);
    vm.runInContext(fs.readFileSync(path, 'utf8'), app.ctx, { filename: path.pathname });
  }
  return app;
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' ≠ ' + expected);

test('bonus scenario pays only at whole milestones and never changes logs', () => {
  const { run } = analytics();
  run('state.career.meetings = Array.from({length:23}, () => ({date:Date.now()}))');
  const g = run('gartnerNow()');
  near(run('meetingScenario(gartnerNow(),2).gain'), g.onTarget);
  assert.equal(run('meetingScenario(gartnerNow(),-3).add'), 0);
  assert.equal(run('meetingScenario(gartnerNow(),500).add'), 18);
  const cap = run('meetingScenario(gartnerNow(),18)');
  near(cap.gross, g.max);
  near(cap.netGain, (g.max - g.amount) * 0.72);
  assert.equal(run('state.career.meetings.length'), 23);
  run('state.career.meetings = Array.from({length:40}, () => ({date:Date.now()}))');
  const last = run('meetingScenario(gartnerNow())');
  near(last.gain, g.onTarget * .25);
  run('state.career.meetings.push({date:Date.now()})');
  assert.equal(run('meetingScenario(gartnerNow()).gain'), 0);
  assert.ok(run('autoWins().every(w=>w.date<=Date.now())'));
  assert.doesNotMatch(run("insightPanel('gartner')"), /type="range"/);
});

test('changing career level and explicit zero tax retention are respected', () => {
  const { run } = analytics();
  run('state.career.gartner.level=1; state.career.gartner.takeHome=0; state.career.meetings.push({date:Date.now()})');
  assert.equal(run('gartnerNow().onTarget'), 1995);
  assert.equal(run('gartnerNow().takeHome'), 0);
  assert.equal(run('meetingScenario(gartnerNow()).netGain'), 0);
  assert.equal(run('meetingScenario(gartnerNow()).net'), 0);
});

test('monthly income scenario uses commission, FX and optional bonus without touching actuals', () => {
  const { run } = analytics();
  run('state.money.usdToGbp=.8; state.money.target=2481');
  const before = run('backupJSON()');
  const s = run("incomeScenario('closer', 2, false)");
  near(s.dealValue, 240);
  assert.equal(s.total, 2480);
  assert.equal(s.needed, 3);
  assert.equal(s.gap, 1);
  near(run("incomeScenario('closer', 2, true).total"), 2480);
  assert.equal(run('backupJSON()'), before);
  run('state.money.lanes.setter.rate=0;');
  assert.equal(run("incomeScenario('setter', 50, false).needed"), null);
  run('state.sales.active=false');
  assert.equal(run("incomeScenario('closer', 12, false).commission"), 0);
  assert.doesNotMatch(run("insightPanel('overview')"), /type="range"/);
});

test('projection avoids multiplying a single early close, logged totals override estimates', () => {
  const { run } = analytics(at(2026, 12, 1));
  run('state.sales.closes.push({date:Date.now(),cash:2000,earnings:100})');
  assert.equal(run('monthProjection().projected'), 2074);
  run('state.money.incomes.push({amount:1900,monthKey:"2026-12"})');
  assert.equal(run('monthProjection().logged'), 1900);
});

test('trends disclose stale data, preserve zeroes and avoid spurious dates for sparse or negative trends', () => {
  const { run } = analytics();
  assert.match(run('incomePathSummary()'), /3 more months/);
  run(`state.money.incomes = [0,1,2].map((i) => ({monthKey:addMonthsMk('2026-06',i),amount:i*200}))`);
  assert.equal(run('moneyPath().etaMk'), null);
  assert.match(run('incomePathSummary()'), /Last entry in Aug 2026/);
  run('state.money.incomes[2].monthKey="2026-11"');
  assert.equal(run('moneyPath().etaMk'), null);
  run('state.money.incomes.forEach((s,i)=>{s.monthKey=addMonthsMk("2026-09",i);s.amount=500-i*100})');
  assert.match(run('incomePathSummary()'), /−£100/);
  run('state.money.incomes.forEach(s=>s.amount=0); state.money.targetDate="2026-10"');
  assert.equal(run('moneyPath().ref'), 0);
  assert.equal(run('moneyPath().deadline.growthPerMonth'), null);
  assert.match(run('incomePathSummary()'), /has passed/);
});

test('compare the same calendar days for ongoing periods and omit partial monthly totals', () => {
  const { run } = analytics(at(2026, 12, 2)); // Wednesday
  run(`state.gym.sessions = ['2026-11-02','2026-11-03','2026-11-25','2026-11-26'].map(d =>
    ({ date: dateInputToTs(d), muscles: ['back'] }));
    state.career.meetings = [{ date: dateInputToTs('2026-11-02') }];`);
  const prevWeek = run("comparisonStats('week', Date.now())");
  assert.equal(prevWeek.aligned, true);
  assert.equal(prevWeek.gym, 1);
  assert.equal(run('previousWeekScore().counts.gym'), 1);
  const prevMonth = run("comparisonStats('month', Date.now())");
  assert.equal(prevMonth.gym, 1);
  assert.equal(prevMonth.meetings, null);
  const closed = run("comparisonStats('month', dateInputToTs('2026-11-02'))");
  assert.equal(closed.aligned, false);
  assert.equal(closed.meetings, 0);
  assert.equal(run('weekScoreSeries(12,addWeeks(weekStartTs(),-20)).at(-1).ws'), run('addWeeks(weekStartTs(),-20)'));
});

test('weekly labels, rates and coverage are stable across clock changes and backfill order', () => {
  const { run } = analytics(at(2026, 3, 29));
  assert.equal(run('weekLabel(weekStartTs())'), '23 Mar – 29 Mar');
  run(`state.gym.sessions = [0, -1, -27, -28, 1].map(n => ({date:localMidnight(Date.now(),n),muscles:['arms','arms']}))`);
  assert.equal(run('muscleCoverage().counts.arms'), 3);
  assert.equal(run('trailingRate(state.gym.sessions)'), 0.75);
  assert.equal(run('calendarIndex(addWeeks(weekStartTs(),1))-calendarIndex(weekStartTs())'), 7);
});

test('paused weekly targets neither inflate scores nor create artificial XP or wins', () => {
  const { run } = analytics();
  run(`for (let i = -2; i < 0; i++) state.reviews[reviewKey(addWeeks(weekStartTs(),i))] =
      {completedAt:Date.now(),next:{ gym:0, bjj:0, closes:0 }}`);
  assert.deepEqual(run('Object.keys(weekScore(weekStartTs()).parts)'), ['career', 'review']);
  assert.equal(run('gymStreak().current'), 0);
  assert.equal(run('planHitHistory().length'), 0);
  assert.equal(run('xpBreakdown().find(r=>r.pillar==="gym").xp'), 0);
  assert.equal(run('nextActions().some(a=>["log:gym","log:bjj"].includes(a.act))'), false);
});

test('monthly report prorates reviewed targets and uses configured sales volume', () => {
  const { run } = analytics(at(2026, 6, 7)); // Monday–Sunday
  run(`state.reviews["2026-05-25"]={completedAt:Date.now(),next:{gym:1,bjj:0}};
    state.gym.sessions = [{date:Date.now(),muscles:['legs']}];
    state.sales.closes=[{date:Date.now(),cash:3600}];`);
  const report = run('monthReport("2026-06").grades');
  assert.equal(report.find(g => g.pillar === 'gym').grade, 'A');
  assert.equal(report.find(g => g.pillar === 'bjj').grade, null);
  assert.equal(report.find(g => g.pillar === 'sales').grade, 'A');
});

test('match ratings by day, respect missing values and require four observations on both sides', () => {
  const { run } = analytics();
  run(`for (let i=0; i<8; i++) {
    const date = localMidnight(Date.now(), -i);
    state.gym.sessions.push({ date, quality: i<4 ? 3 : 5 });
    state.checkins[dayKey(date)] = {sleep:i<4 ? 6 : 7,energy:i<4 ? 2 : 4};
  }
  state.checkins[dayKey(Date.now())].energy=null;
  state.gym.sessions.push({ date:Date.now(), quality:5 });
  state.gym.sessions.push({ date:localMidnight(Date.now(),-120), quality:1 });`);
  const { rated, comparisons } = run('correlationInsights()');
  assert.equal(rated, 8);
  const [sleep, energy] = comparisons;
  assert.ok(sleep.ready);
  assert.deepEqual(sleep.groups.map(g => g.n), [4, 4]);
  assert.deepEqual(sleep.groups.map(g => g.mean), [3.25, 5]);
  assert.equal(energy.ready, false);
  assert.equal(energy.groups[0].n, 3);
  assert.equal(energy.groups[1].mean, null);
  assert.equal(run("correlationInsights('bjj').rated"), 0);
  assert.equal(run("correlationInsights('gym',localMidnight(Date.now(),-1)).comparisons[0].ready"), false);
  assert.match(run("insightPanel('review')"), /cannot establish cause/);
});

test('gym and BJJ comparisons need balanced, complete weeks with logged gym activity', () => {
  const { run } = analytics();
  run(`for (let i=0; i<7; i++) {
    const date = addWeeks(weekStartTs(),-i);
    for (let j=0; j<(i<4?1:4); j++) state.gym.sessions.push({date,muscles:['legs']});
    if(i<4) state.bjj.sessions.push({date,minutes:60});
  }`);
  assert.deepEqual(run('correlationInsights().linked'), [{ n: 3, mean: 1 }, { n: 3, mean: 0 }]);
  run('state.gym.sessions.pop()');
  assert.equal(run('correlationInsights().linked'), null);
});

test('recommendations respect check-ins, flagged injuries, completed sessions and review timing', () => {
  const { run } = analytics();
  const initial = run('nextActions()');
  assert.ok(initial.some(a => a.act === 'review'));
  assert.equal(initial.filter(a => ['log:gym', 'log:bjj'].includes(a.act)).length, 1);
  assert.ok(initial.length <= 4);
  run('state.checkins[dayKey(Date.now())]={sleep:4.5,energy:2}');
  assert.equal(run('nextActions().some(a=>a.act==="log:gym" || a.act==="log:bjj")'), false);
  run('state.checkins={}; state.injuries.push({name:"ankle",started:Date.now()})');
  assert.equal(run('nextActions().some(a=>a.act==="goto:train:gym")'), true);
  assert.equal(run('nextActions().some(a=>a.act==="log:gym" || a.act==="log:bjj")'), false);
  run('state.injuries=[]; state.bjj.sessions.push({date:Date.now(),minutes:90}); clearCaches()');
  assert.equal(run('nextActions().some(a=>a.act==="log:gym" || a.act==="log:bjj")'), false);
});

test('Mat Log-only target weeks count toward XP and missing readiness data carries zero weight', () => {
  const { run } = analytics();
  run(`state.bjj.matlog = { sessions: ['2026-11-02','2026-11-06'].map(date => ({date,minutes:90})), moves:{} };`);
  assert.equal(run('xpBreakdown().find(r=>r.pillar==="bjj").xp'), 2 * 15 + 40);
  const be = run('beltEstimate()');
  near(be.pillars.find(p => p.id === 'time').score, 3 / be.hoursTarget);
  near(be.pillars.reduce((acc, p) => acc + p.weight, 0), 1);
  assert.equal(be.pillars.find(p => p.id === 'live').weight, 0);
});
