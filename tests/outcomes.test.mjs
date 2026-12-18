import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {loadApp} from './harness.mjs';

const source = name => fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8');
function app() {
  const ctx=loadApp({},new Date(2026,2,30,12).getTime());
  for(const name of ['outcomes','icons','ui','sheets','screens'])vm.runInContext(source(name),ctx.ctx);
  ctx.run(`
    confirm=()=>true;
    toast=()=>{};
    closeSheet=()=>{draft=null;};
    commit=(msg,fn)=>{fn();clearCaches();validateState(state);return true;};
    const metric=(name,target=10)=>({metric:name,target,start:'2026-03-01',due:'2026-03-31'});
    const gym = day => ({date:isoToTs('2026-03-'+day),muscles:['arms']});
    const edit={kind:'goal',metric:'manual',target:12,name:'Read',locked:false,current:1,unit:'chapters',
      start:'2026-03-01',due:'2026-03-31'};
    void 0;
  `);
  return ctx.run;
}

test('goals use calendar boundaries including DST, skip sparse forecasts and include same-day logs',()=>{
  const run=app();
  run("state.gym.sessions=[gym('03'),gym('13'),gym('28'),gym('30'),gym('31')]");
  const first=run("outcomeFacts(metric('gym'))");
  assert.equal(first.current,4);
  assert.equal(first.projection,null);
  assert.equal(first.days,2);
  assert.equal(first.span,31);
  assert.equal(first.next,6);
  run("state.gym.sessions.push(gym('24'))");
  const second=run("outcomeFacts(metric('gym'))");
  assert.equal(second.current,5);
  assert.equal(second.recent,4/28);
  assert.ok(second.projection>'2026-03-31');
  assert.equal(second.behind,true);
  assert.equal(second.slipping,true);
});

test('hours use Mat Log de-duplication and reveal estimated durations',()=>{
  const run=app();
  run(`state.bjj.sessions=[{date:isoToTs('2026-03-25'),minutes:40},{date:Date.now()}];
    state.bjj.matlog={sessions:[{date:'2026-03-25',minutes:90}]};`);
  const f=run("outcomeFacts(metric('hours',6))");
  assert.equal(f.current,2.75);
  assert.equal(f.estimated,1);
  assert.equal(run("outcomeFacts(metric('bjj')).current"),2);
  assert.match(run("outcomeDetails(metric('hours'),outcomeFacts(metric('hours')))"),/75 minutes/);
});

test('best month and closing portfolio balances are distinct from cumulative receipts',()=>{
  const run=app();
  run(`state.money.incomes=[{monthKey:'2026-02',amount:1900},{monthKey:'2026-03',sources:{base:1600,other:240}}];
    state.money.portfolioHistory=[{date:isoToTs('2026-03-12'),value:500},{date:Date.now(),value:1100}];
    state.money.portfolio=1100;
    state.sales.closes=[{date:Date.now(),cash:250.03},{date:Date.now(),cash:100}];`);
  assert.equal(run("outcomeFacts({...metric('income'),start:'2026-02-01'}).current"),1900);
  assert.equal(run("outcomeFacts(metric('income')).current"),1840);
  assert.equal(run("outcomeFacts({...metric('portfolio'),due:'2026-03-25'}).current"),500);
  assert.equal(run("outcomeFacts(metric('portfolio')).current"),1100);
  assert.equal(run("outcomeFacts(metric('cash')).current"),350.03);
  assert.equal(run("outcomeFacts(metric('sales')).current"),2);
});

test('manual totals replace today’s reading, locks protect identity and dates without blocking updates',()=>{
  const run=app();
  run(`draft={...edit,locked:true};saveOutcome();
    const g=state.legacy.items[0];
    draft={...edit,locked:true,updating:true,id:g.id,name:'Changed',target:10,current:2};saveOutcome();`);
  assert.equal(run('g.name'),'Read');
  assert.equal(run('g.outcome.target'),12);
  assert.deepEqual(run('g.outcome.readings'),{'2026-03-30':2});
  run('deleteOutcome({dataset:{id:g.id}})');
  assert.equal(run('state.legacy.items.length'),1);
  run('toggleOutcome({dataset:{id:g.id}})');
  assert.equal(run('g.done'),true);
  assert.equal(run('measuredOutcomes().length'),0);
  assert.equal(run('state.tasks.length'),0);
  run('draft={...edit,id:g.id,current:2};saveOutcome();deleteOutcome({dataset:{id:g.id}})');
  assert.equal(run('state.legacy.items.length'),0);
});

test('invalid windows and fractional session counts fail without creating records',()=>{
  const run=app();
  for (const change of ["due:'2026-02-01'","metric:'gym',target:1.2","target:0","current:-1","due:'2026-03-03'"]){
    run('draft={...edit,'+change+'};saveOutcome()');
    assert.equal(run('state.legacy.items.length'),0);
  }
  run("draft={...edit,metric:'meetings',start:'2026-01',due:'2026-03'};saveOutcome()");
  assert.equal(run('state.legacy.items[0].outcome.start'),'2026-01-01');
  assert.equal(run('state.legacy.items[0].outcome.due'),'2026-03-31');
});

test('legacy goals with numeric IDs retain their identity and unsupported measurements fail validation',()=>{
  const run=app();
  run(`state.legacy.items=[{name:'Original',id:7,done:false}];
    draft={...edit,id:'7',name:'Original'};saveOutcome();`);
  assert.equal(run('outcomeFor(7).id'),7);
  assert.equal(run('outcomeSignal().id'),'7');
  assert.equal(run('migrate(state).legacy.items[0].outcome.target'),12);
  assert.throws(()=>run("state.legacy.items[0].outcome.metric='constructor';migrate(state)"));
  assert.throws(()=>run("state.legacy.items[0].outcome={...metric('manual'),readings:{unknown:1}};migrate(state)"));
});

test('rendering keeps custom units and titles inert and preserves early load validation',()=>{
  const run=app();
  run("draft={...edit,name:'<img>',unit:'<svg>'};saveOutcome()");
  const rendered=run('outcomeCard(measuredOutcomes()[0])');
  assert.match(rendered,/&lt;img&gt;/);
  assert.match(rendered,/&lt;svg&gt;/);
  assert.doesNotMatch(rendered,/<img>/);
  const raw=run('JSON.stringify(state)');
  const early=vm.createContext({localStorage:{getItem:k=>k==='zoh-os-v3'?raw:null}});
  for(const file of ['outcomes','store'])vm.runInContext(source(file),early);
  assert.equal(vm.runInContext('state.legacy.items[0].outcome.target',early),12);
});

test('recovery warnings override training pace suggestions without hiding earned achievements',()=>{
  const run=app();
  run(`state.legacy.items=[{name:'Mat time',id:'g',done:false,outcome:metric('hours',4)}];
    state.injuries=[{name:'Shoulder',started:Date.now()}];`);
  assert.equal(run('outcomeSignal()'),null);
  assert.match(run('outcomeDirection(metric("hours"),outcomeFacts(metric("hours")))'),/recovery/);
  run('state.bjj.sessions.push({date:Date.now(),minutes:240});clearCaches()');
  assert.equal(run('outcomeSignal().id'),'g');
});
