import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadApp } from './harness.mjs';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
function app(now = at(2026, 12, 22)) {
  const { run, ctx } = loadApp({}, now);
  for (const name of ['outcomes', 'year', 'icons', 'ui', 'ribbon', 'field', 'screens', 'sheets', 'capital', 'training', 'pay', 'today', 'horizon', 'days', 'commands']) {
    vm.runInContext(fs.readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8'), ctx, { filename: name });
  }
  run(`const gymOn = (m,d,muscles=['chest'],quality=4) => state.gym.sessions.push({id:uid('g'),date:new Date(2026,m-1,d,12).getTime(),muscles,quality,notes:''});
    const matOn = (m,d,minutes=60) => state.bjj.sessions.push({id:uid('b'),date:new Date(2026,m-1,d,12).getTime(),minutes,quality:null,notes:'',rounds:null}); void 0`);
  return run;
}

test('year totals count each record once and leave other years and future days out', () => {
  const run = app();
  run(`gymOn(1,1); gymOn(12,22); gymOn(12,30);
    state.gym.sessions.push({id:'old',date:new Date(2025,11,31,12).getTime(),muscles:['legs'],quality:null,notes:''});
    matOn(3,4,90); matOn(3,4,30);
    state.money.incomes.push({id:'a',monthKey:'2025-12',amount:9999,sources:null,updated:Date.now()},{id:'b',monthKey:'2026-02',amount:1000.1,sources:null,updated:Date.now()},{id:'c',monthKey:'2026-03',amount:1000.2,sources:null,updated:Date.now()});
    for (let i=0;i<9;i++) state.career.meetings.push({id:uid('m'),date:new Date(2026,3,2,12).getTime(),notes:''});
    clearCaches();`);
  const s = run('yearStats(2026)');
  assert.equal(s.gym, 2);
  assert.equal(s.bjj, 2);
  assert.equal(s.hours, 2);
  assert.equal(s.days, 3);
  assert.equal(s.income, 2000.3);
  assert.equal(s.meetings, 9);
  assert.equal(s.bestMeetings.mk, '2026-04');
  assert.equal(run('yearStats(2025)').gym, 1);
  assert.equal(run('yearStats(2025)').income, 9999);
});

test('a week in progress is never the best week and empty years still render', () => {
  const run = app();
  run('gymOn(12,21); gymOn(12,22); clearCaches()');
  assert.equal(run('yearStats(2026).best'), null);
  assert.equal(run('yearStats(2026).weeks'), 1);
  const html = run("storySlides(2024).map(s=>s.value+s.line+s.picture).join('') + yearTiles(2024)");
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test('year pace is a straight line, and income only counts months that have ended', () => {
  const run = app(at(2027, 7, 2));
  run(`state.plans = { 2027: { gym: 100, bjj: 0, meetings: 96, income: 36000 } };
    for (let i=0;i<60;i++) state.gym.sessions.push({id:uid('g'),date:new Date(2027,0,1+i,12).getTime(),muscles:['legs'],quality:null,notes:''});
    for (let m=1;m<=6;m++) state.money.incomes.push({id:uid('i'),monthKey:'2027-0'+m,amount:2000,sources:null,updated:Date.now()});
    clearCaches();`);
  const pace = Object.fromEntries(run('yearPace(2027)').map(p => [p.key, p]));
  assert.equal(pace.bjj, undefined, 'zero leaves a target out');
  assert.equal(pace.gym.status, 'ahead');
  assert.ok(Math.abs(pace.gym.expected - 100 * 183 / 365) < 1e-9);
  assert.equal(pace.income.expected, 18000);
  assert.equal(pace.income.status, 'behind');
  assert.equal(pace.meetings.status, 'behind');
  assert.equal(run('paceText(yearPace(2027).find(p=>p.key==="income"))'), '£6,000 behind');
});

test('year targets are optional, validated and survive a backup round trip', () => {
  const run = app();
  assert.equal(run('planFor(2027)'), null);
  assert.doesNotThrow(() => run('validateState(state)'));
  run('state.plans = { 2027: { gym: 150, bjj: 95, meetings: 96, income: 38000 } }');
  assert.deepEqual(run('prepareRestore(JSON.parse(backupJSON())).plans'), { 2027: { gym: 150, bjj: 95, meetings: 96, income: 38000 } });
  for (const bad of ['[]', '{ 27: {} }', '{ 2027: { gym: -1 } }', '{ 2027: { gym: "150" } }', '{ 2027: null }']) {
    assert.throws(() => run(`validateState({ ...state, plans: ${bad} })`), /year targets/, bad);
  }
});

test('the recap is offered from 10 December to the end of January', () => {
  assert.equal(app(at(2026, 12, 9))('recapSeason()'), null);
  assert.deepEqual(app(at(2026, 12, 10))('recapSeason()'), { year: 2026, next: 2027 });
  assert.deepEqual(app(at(2027, 1, 31))('recapSeason()'), { year: 2026, next: 2027 });
  assert.equal(app(at(2027, 2, 1))('recapSeason()'), null);
});

test('recap and tiles escape names and never change records', () => {
  const run = app();
  run(`state.settings.name = '<img src=x>'; state.wins.push({id:'w',date:Date.now(),title:'<script>x</script>',pillar:'life'}); gymOn(12,1); clearCaches()`);
  const before = run('backupJSON()');
  const html = run("recapBanner() + yearTiles(2026) + storySlides(2026).map(s=>s.picture).join('')");
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>|<img/);
  assert.equal(run('backupJSON()'), before);
});

test('putting money aside gives whole-month dates and never invents growth', () => {
  const run = app();
  run('state.money.portfolio = 1200');
  assert.deepEqual(run('portfolioPath(300)').slice(0, 3), [{ amount: 2500, months: 5 }, { amount: 5000, months: 13 }, { amount: 10000, months: 30 }]);
  assert.equal(run('portfolioPath(0)[0].months'), null);
  assert.doesNotThrow(() => run('validateState({ ...state, money: { ...state.money, monthlySave: 300 } })'));
  assert.throws(() => run('validateState({ ...state, money: { ...state.money, monthlySave: -5 } })'), /money settings/);
});

test('the belt slider agrees with the Mat Log projection for the same pace', () => {
  const run = app();
  run('matOn(12,5,90); matOn(12,12,90); clearCaches()');
  const p = run('beltEstimate().projection');
  assert.equal(run(`beltDate(${p.perWeekGoal})`), p.atTarget);
  assert.equal(run(`beltDate(${p.rampTo})`), p.atRamp);
  assert.ok(run('beltDate(6)') < run('beltDate(1)'));
});

test('the Gartner ladder has one mark per meeting and matches the bonus rules', () => {
  const run = app();
  run(`for (let i=0;i<29;i++) state.career.meetings.push({id:uid('m'),date:new Date(2026,9,5,12).getTime(),notes:''}); clearCaches(); const g = gartnerNow(); const html = gartnerLadder(g); const marks = skies.get('ladder').items; void 0`);
  assert.equal(run('marks.length'), 41);
  assert.equal(run('marks.filter(m=>m.hit).length'), 29);
  assert.deepEqual(run('marks.map((m,i)=>m.flag&&[i+1,m.flag]).filter(Boolean)'), [[24, '100%'], [34, '125%'], [41, '150%']]);
  assert.equal(run('marks[22].read.value'), '£0.00');
  assert.equal(run('marks[33].read.value'), run('gbp2(meetingScenario(g,5).net)'));
  assert.match(run('marks[33].read.line'), /£448\.88 more than now/);
  assert.equal(run('state.career.meetings.length'), 29);
});

test('connecting goals adds a measure and keeps the name, lock and records', () => {
  const run = app();
  run(`state.legacy.items = [{id:1,name:'First £10k Month',done:false,hitDate:null,locked:true},{id:2,name:'Read 5 books',done:false,hitDate:null,locked:true},{id:3,name:'Own my first home',done:false,hitDate:null,locked:true}];
    openDraft = d => { draft = d; }; closeSheet = () => { draft = null; }; commit = (label, fn) => { fn(); clearCaches(); validateState(state); return true; };
    openConnect(); draft.rows[1].on = false; saveConnect();`);
  const items = run('state.legacy.items');
  assert.equal(items[0].outcome.metric, 'income');
  assert.equal(items[0].outcome.target, 10000);
  assert.equal(items[0].outcome.due, '2027-12-31');
  assert.equal(items[0].locked, true);
  assert.equal(items[1].outcome, undefined);
  assert.equal(items[2].outcome, undefined);
  assert.equal(run('connectable().length'), 1);
});

test('the week board marks what happened, opens records and offers only days up to today', () => {
  const run = app(at(2026, 12, 23));
  run(`gymOn(12,21,['legs'],5); gymOn(12,22); gymOn(12,22); clearCaches()`);
  const html = run('weekBoard()');
  assert.match(html, /Monday: 1 gym, rated 5\. Open/);
  assert.match(html, /×2/);
  assert.match(html, /data-act="board-log" data-kind="bjj" data-day="2026-12-23"/);
  assert.doesNotMatch(html, /data-day="2026-12-24"/);
});

test('reviews older than the skyline still show the chosen period', () => {
  const run = app(at(2028, 6, 14));
  run('gymOn(3,2); gymOn(3,3); clearCaches()');
  for (const [kind, sky] of [['week', 'weekSky'], ['month', 'gradeSky'], ['quarter', 'quarterSky']]) {
    const found = run(`(() => { const r = periodRange('${kind}', new Date(2026,2,3,12).getTime()); return ${sky}(r.start).items.some(i => i.start === r.start); })()`);
    assert.equal(found, true, kind);
  }
  assert.equal(run('skyWeeks().at(-1) === weekStartTs()'), true);
});

test('sales switched off counts towards nothing, past or present, and comes back intact', () => {
  const run = app();
  run(`for (let i=1;i<20;i++) gymOn(12,i); const saleAt=(m,d,cash)=>state.sales.closes.push({id:uid('c'),date:new Date(2026,m-1,d,12).getTime(),cash,rate:5,earnings:cash/20,role:'setter'});
    saleAt(2,3,900); saleAt(12,14,1000); saleAt(12,16,2000); saleAt(12,17,5000); saleAt(12,21,700);
    const last=addWeeks(weekStartTs(),-1);
    state.reviews[reviewKey(last)]={completedAt:Date.now(),next:{gym:3,bjj:1,closes:4,focus:''}};
    state.legacy.items.push({id:'s',name:'Close <10> deals',done:false,hitDate:null,locked:false,outcome:{metric:'sales',target:10,start:'2026-12-01',due:'2026-12-31'}});
    clearCaches(); void 0`);
  assert.equal(run('weekCounts(last).closes'), 3);
  assert.ok(run("'sales' in weekScore(last).parts"));
  const saved = run('state.sales.closes'), before = run('backupJSON()');
  run('state.sales.active=false; clearCaches(); void 0');
  assert.equal(run('weekCounts(last).closes + weekCounts(last).cash'), 0);
  assert.equal(run("'sales' in weekScore(last).parts || 'sales' in weekScore(weekStartTs()).parts"), false);
  assert.equal(run('targetsFor(weekStartTs()).closes'), null);
  assert.equal(run('firstDataMonth()'), '2026-12');
  assert.equal(run('yearStats(2026).closes + yearStats(2026).cash'), 0);
  assert.equal(run("allWins().some(w=>w.pillar==='sales') || xpBreakdown().some(r=>r.pillar==='sales') || monthReport('2026-12').grades.some(g=>g.pillar==='sales')"), false);
  for (const text of ["weekSky(last).items.map(i=>i.read.line+i.text).join()", "paceSky().map(i=>i.read.line).join()", "compareTable('week',last)+compareTable('month',last)+compareTable('quarter',last)", 'recentLogs().map(a=>a.title).join()', 'LOG_TYPES.length&&reviewNumbers(reviewDraft(last))', 'weekBoard()'])
    assert.doesNotMatch(run(text), /close|sales|collected/i, text);
  // A review finished while it is off leaves no zero target behind.
  run(`draft=reviewDraft(weekStartTs()); draft.bankWin=false; saveReview(); draft=null; void 0`);
  assert.equal(run('state.reviews[reviewKey(weekStartTs())].next.closes ?? null'), null);
  run('delete state.reviews[reviewKey(weekStartTs())]; state.sales.active=true; clearCaches(); void 0');
  assert.deepEqual(run('state.sales.closes'), saved);
  assert.equal(run('backupJSON()'), before);
});

test('week and month totals use the plan for that period and show unlogged pay as expected', () => {
  const run = app();
  run(`gymOn(12,1); gymOn(12,8); gymOn(12,21); gymOn(12,22); matOn(12,21); gymOn(11,30);
    for (let i=0;i<9;i++) state.career.meetings.push({id:uid('m'),date:new Date(2026,11,2,12).getTime(),notes:''});
    state.gym.target=3; state.bjj.perWeek=2; state.career.target=8; state.money.baseMonthly=2000; clearCaches(); void 0`);
  const week = run("periodPace('week')"), month = run("periodPace('month')");
  assert.deepEqual(week.map(p => [p.key, p.actual, p.target, p.status]), [['gym', 2, 3, 'ahead'], ['bjj', 1, 2, 'on'], ['meetings', 9, 8, 'done']]);
  // 31 days at three a week is thirteen sessions.
  assert.deepEqual(month.map(p => [p.key, p.actual, p.target, p.status]), [['gym', 4, 13, 'behind'], ['bjj', 1, 9, 'behind'], ['meetings', 9, 8, 'done']]);
  assert.match(run("periodTiles('month')"), /£2,000<\/b><small>Expected pay/);
  assert.match(run("periodTiles('week')"), /Target hit in Dec<.*£2,000<\/b><small>Expected in Dec</s);
  run(`state.money.incomes.push({id:'n',monthKey:'2026-11',amount:2100,sources:null,updated:Date.now()},{id:'d',monthKey:'2026-12',amount:2400,sources:null,updated:Date.now()}); clearCaches(); void 0`);
  assert.match(run("periodTiles('month')"), /£2,400<\/b><small>£300 more than Nov/);
  run('state.gym.target=0; clearCaches(); void 0');
  assert.match(run("periodTiles('week')"), /No target set/);
});
