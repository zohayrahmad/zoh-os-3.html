import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadApp } from './harness.mjs';

const at = (y,m,d) => new Date(y,m-1,d,12).getTime();
function finance(now = at(2026,12,18)) {
  const app = loadApp({}, now);
  for (const name of ['icons','ui','screens','sheets','capital','pay']) {
    const url = new URL('../js/' + name + '.js', import.meta.url);
    vm.runInContext(fs.readFileSync(url,'utf8'), app.ctx, {filename:url.pathname});
  }
  return app.run;
}
test('Income consistency skips gaps and the open month, retaining genuine zero months and excluding unsplit bonuses',()=>{
  const run = finance();
  run(`state.money.incomes=[
    {monthKey:'2026-05',amount:50000},
    {monthKey:'2026-06',amount:0},
    {monthKey:'2026-07',sources:{base:2400,bonus:400}},
    {monthKey:'2026-09',sources:{base:2400,commission:600}},
    {monthKey:'2026-10',sources:{base:2200,bonus:1500}},
    {monthKey:'2026-12',amount:13000}
  ]`);
  const base = run('capitalBaseline()');
  assert.equal(base.n,4);
  assert.equal(base.median,2900);
  assert.equal(base.hits,2);
  assert.equal(base.rows.at(-1).amount,null);
  const trimmed = run("capitalBaseline('regular')");
  assert.equal(trimmed.n,3);
  assert.equal(trimmed.median,2400);
  assert.equal(trimmed.hits,1);
  run('state.money.incomes.splice(4,1)');
  assert.equal(run("capitalBaseline('regular').median"),null);
});
test('Commission matching separates earned from reported income and correctly shifts pay month over New Year',()=>{
  const run = finance(at(2027,2,3));
  run(`state.money.usdToGbp=.8;
    state.sales.closes=[
      {date:dateInputToTs('2026-12-03'),earnings:230.23},
      {date:dateInputToTs('2026-12-15'),earnings:100},
      {date:dateInputToTs('2026-10-01'),earnings:22},
    ];
    state.money.incomes=[
      {monthKey:'2027-01',sources:{base:2000, commission:250}},
      {monthKey:'2026-12',amount:1000},
      {monthKey:'2026-11',sources:{base:2000, commission:0}}
    ]`);
  assert.equal(run('capitalAudit().paired'),0);
  const lag = run('capitalAudit(1)');
  assert.equal(lag.paired,2);
  assert.equal(lag.rows[0].sold,'2026-12');
  assert.equal(lag.rows[0].expected,264.18);
  assert.equal(lag.rows[0].delta,-14.18);
  assert.equal(lag.delta,-31.78);
  assert.equal(lag.rows[1].delta,null);
});
test('Quarter pace uses weekday exposure across a clock change and suppresses unsupported history',()=>{
  const run = finance();
  assert.equal(run('capitalQuarter().finish'),null);
  run(`state.career.meetings = ['09','10','11','12'].flatMap(m =>
    Array.from({length:6},()=>({date:dateInputToTs('2026-'+m+'-01')})))`);
  const q = run('capitalQuarter()');
  assert.equal(q.days,10);
  assert.equal(q.needed,6);
  assert.equal(q.g.count,18);
  assert.equal(q.finish,21);
  assert.equal(q.short,3);
  assert.ok(q.netGain>0);
  assert.equal(q.goal,24);
  assert.equal(q.netGain,1995*1.25*.72);
  assert.equal(run("capitalSignal().action"),'goto:money:gartner');
  run('state.career.gartner.takeHome=0');
  assert.equal(run('capitalQuarter().netGain'),0);
  run('state.career.meetings.splice(0,6)');
  assert.equal(run('capitalQuarter().finish'),null);
  assert.equal(run('capitalSignal()'),null);
});
test('Quarter ending on a weekend and attainment beyond the cap avoid impossible workday instructions',()=>{
  const run = finance(at(2028,12,31));
  assert.equal(run('capitalQuarter().days'),0);
  assert.equal(run('capitalQuarter().finish'),0);
  assert.equal(run('capitalSignal()'),null);
  assert.match(run("capitalPanel('gartner')"),/0 weekdays left/);
  run('state.career.meetings = Array.from({length:42},()=>({date:Date.now()}))');
  assert.equal(run('capitalQuarter().needed'),0);
  assert.equal(run('capitalQuarter().netGain'),0);
  assert.match(run("capitalPanel('gartner')"),/maximum bonus/);
});
test('Sales bridge uses the median within role and completed months, never adding sales to an existing payment',()=>{
  const run = finance();
  run(`state.money.usdToGbp=.8;
    state.sales.closes = [0,200,100,3000].map(earnings=>({
      date:dateInputToTs('2026-11-03'),earnings,role:'setter'
    }));
    state.sales.closes.push({date:Date.now(),earnings:1000,role:'setter'},
      {date:dateInputToTs('2026-11-11'),earnings:1000,role:'closer'});`);
  const setter = run("capitalBridge('setter')");
  assert.equal(setter.current,2800);
  assert.equal(setter.typical,120);
  assert.equal(setter.milestone,3000);
  assert.equal(setter.needed,2);
  assert.equal(setter.n,4);
  assert.equal(run("capitalBridge('closer').actual"),false);
  run("state.money.incomes.push({monthKey:'2026-12',amount:2300})");
  assert.equal(run('capitalBridge().current'),2300);
  assert.equal(run('capitalBridge().needed'),6);
  run('state.money.lanes.closer.rate=0');
  assert.equal(run("capitalBridge('closer').needed"),null);
  run('state.money.target=2100');
  assert.equal(run("capitalBridge('closer').needed"),0);
});
test('All finance views and assumption changes are read-only and keep explicit zero breakdowns intact',()=>{
  const run = finance();
  run(`state.sales.closes = [{date:dateInputToTs('2026-11-03'),role:'closer',earnings:125.45}];
    state.money.incomes=[{id:'z',monthKey:'2026-10',amount:0,sources:{base:0,commission:0,other:0,bonus:0}}];
    const ACTIONS={}; registerCapital();
    openDraft=d=>{draft=d};void 0;`);
  const before = run('backupJSON()');
  for (const section of ['overview','sales','income','gartner']) {
    const html = run(`capitalPanel('${section}')`);
    assert.match(html,/data-cap-result/);
    assert.doesNotMatch(html,/undefined|NaN|Infinity|Invalid Date/);
  }
  run("ACTIONS['capital-month']({dataset:{month:'2026-11',lag:'1'}})");
  assert.equal(run('draft.sources.commission'),'');
  run("ACTIONS['capital-month']({dataset:{month:'2026-10',lag:'1'}})");
  assert.equal(run('draft.sources.commission'),0);
  assert.equal(run('backupJSON()'),before);
});

test('Payout boundaries change exactly at 100, 140 and 170 percent',()=>{
  const run=finance();
  assert.deepEqual(run('[0,99.99,100,139.99,140,169.99,170,500].map(payoutPct)'),[0,0,100,100,125,125,150,150]);
  run('state.career.gartner.l1Bonus=1600');
  for(const [count,pay,next] of [[0,0,24],[23,0,24],[24,100,34],[26,100,34],[33,100,34],[34,125,41],[40,125,41],[41,150,null],[70,150,null]]){
    run(`state.career.meetings=Array.from({length:${count}},()=>({date:Date.now()}))`);
    const q=run('capitalQuarter()');
    assert.equal(q.g.pay,pay);
    assert.equal(q.g.amount,pay*20);
    assert.equal(q.g.next?.meetings??null,next);
    assert.equal(q.needed,next?next-count:0);
    assert.equal(run('meetingScenario(gartnerNow(),1).gain')>0,next===count+1);
  }
  run('state.career.target=10;state.career.meetings.length=42');
  assert.equal(run('gartnerNow().pay'),125);
  assert.equal(run('gartnerNow().next.meetings'),51);
});

test('Only the scheduled payroll month includes the net bonus, with the original career level',()=>{
  for(const [q,payMk,gross] of [['2026-Q1','2026-05',1600],['2026-Q2','2026-08',1600],['2026-Q3','2026-11',1600],['2026-Q4','2027-02',2000]]){
    const [year,month]=payMk.split('-').map(Number);
    const run=finance(at(year,month,10));
    run(`state.career.gartner.l1Bonus=1600;state.sales.active=false;
      addMeetings(quarterBounds('${q}').months[2],24)`);
    const expected=gross*.72;
    assert.equal(run('monthProjection().bonus'),expected);
    assert.equal(run('monthProjection().projected'),2000+expected);
    assert.equal(run("incomeScenario('setter').bonus"),expected);
    assert.equal(run("incomeScenario('setter',1,false).bonus"),0);
    assert.equal(run('moneyPath().bonusMonthly'),expected);
    for (const offset of [-1,1]) assert.equal(run(`bonusInPayMonth(addMonthsMk('${payMk}',${offset}))`),null);
    assert.equal(run(`receivedInYear(${year}).total`),0);
    run(`state.money.incomes=[{amount:1234.56,monthKey:'${payMk}'}]`);
    assert.equal(run('monthProjection().projected'),1234.56);
    assert.equal(run(`receivedInYear(${year}).total`),1234.56);
  }
});
test('Annual take-home counts receipts once and separates missing months, zeroes and previous years',()=>{
  const run=finance();
  run(`state.money.incomes=[
     {monthKey:'2025-12',amount:5000},
     {monthKey:'2026-02',amount:0},
     {monthKey:'2026-09',amount:3000.05,sources:{base:2000.01,bonus:1000.04}},
     {monthKey:'2026-12',amount:2000.12},
     {monthKey:'2027-01',amount:6000}];
    state.sales.closes=[{date:Date.now(),earnings:500}];`);
  assert.deepEqual(run('receivedInYear(2026)'),{year:2026,months:3,total:5000.17});
  assert.equal(run('receivedInYear(2025).total'),5000);
  assert.equal(run('receivedInYear(2027).months'),0);
  assert.equal(run('receivedInYear(2024).months'),0);
});
test('Meeting editor starts at join date and future bookings stay out of scores and payouts',()=>{
  const run=finance(at(2026,10,6));
  run("draft=newDraft('meeting');draft.month='2026-02'");
  assert.equal(run('validMeetingMonth(draft.month)'),false);
  assert.equal(run("validMeetingMonth('2026-03')"),true);
  assert.doesNotMatch(run('meetingSheet()'),/data-v="2026-0[12]"/);
  const xp=run("xpBreakdown().find(x=>x.pillar==='career').xp");
  run("draft.month='2026-11';draft.count=34;saveDraft()");
  assert.equal(run("meetingsInMonth('2026-11')"),34);
  assert.equal(run('capitalQuarter().booked'),34);
  assert.equal(run('gartnerNow().amount'),0);
  assert.equal(run("periodStats('quarter',Date.now()).meetings"),0);
  assert.equal(run("xpBreakdown().find(x=>x.pillar==='career').xp"),xp);
  assert.deepEqual(run('autoWins().filter(w=>w.pillar==="career")'),[]);
});
