import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {loadApp} from './harness.mjs';

function app() {
  const {run,ctx} = loadApp({},new Date(2026,2,31,15).getTime());
  for (const name of ['ui','reflection']) {
    vm.runInContext(readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),ctx);
  }
  run("const x={id:'a',hours:7.5,nights:7,type:'sleep',start:'2026-03-25',closed:null};state.experiments=[x]");
  return run;
}
test('sleep test handles calendar changes and compares only same-weekday paired entries',()=>{
  const run = app();
  run(`for(let i=0;i<7;i++){
    state.checkins[refDay(isoToTs(x.start),i-7)]={sleep:i===0?0:7,energy:i<4?2:5};
    state.checkins[refDay(isoToTs(x.start),i)]={sleep:7.5,energy:i<4?4:null};
  }`);
  const result=run('refExperiment(x)');
  assert.equal(result.ready,true);
  assert.equal(result.days[4].date,'2026-03-29');
  assert.equal(result.n,4);
  assert.equal(result.hits,7);
  assert.deepEqual(result.compare,{old:2,current:4,oldHits:0,hits:4});
  assert.equal(run('reflectionSignal().action'),'checkin');
  run("delete state.checkins['2026-03-19']");
  assert.equal(run('refExperiment(x).compare'),null);
  run("state.checkins['2026-03-31'].energy=2");
  assert.equal(run('reflectionSignal().action'),'experiment');
});
test('ending early excludes later check-ins and never counts absent data as a miss',()=>{
  const run=app();
  run("x.closed='2026-03-27';state.checkins['2026-03-28']={sleep:8,energy:4}");
  assert.equal(run('refExperiment(x).elapsed'),3);
  assert.equal(run('refExperiment(x).recorded'),0);
  assert.equal(run('reflectionSignal()'),null);
  run("x.closed='2026-03-24'");
  assert.equal(run('refExperiment(x).elapsed'),0);
});
test('experiment snapshots round-trip and reject conflicting or malformed histories',()=>{
  const run=app();
  assert.deepEqual(run('migrate(state).experiments'),run('state.experiments'));
  for (const change of ["hours:7.4","nights:-1","start:'2026-02-31'","closed:'2026-03-21'","cue:3"]) {
    assert.throws(()=>run('validateReflection({experiments:[{...x,'+change+'}]})'),/experiment/);
  }
  assert.throws(()=>run("validateReflection({experiments:[x,{...x,id:'b'}]})"),/active experiment/);
  run("x.closed='2026-03-26';validateReflection({experiments:[x,{...x,id:'b',closed:null}]});validateReflection({})");
});
test('daily recap separates meetings from dated records and avoids presenting estimated minutes as known',()=>{
  const run = app();
  run(`state.career.meetings.push({date:Date.now()});
    state.checkins[refDay(Date.now())]={sleep:0,energy:1};
    state.bjj.sessions.push({date:Date.now()});
    state.wins.push({date:localMidnight(Date.now(),1),title:'Tomorrow'});
    state.sales.closes.push({date:Date.now(),cash:222});clearCaches()`);
  assert.deepEqual(run('refDaily(Date.now()).rows'),[
    ['Check-in','0 h sleep · 1/5 energy'],['BJJ','1 session'],['Sales','1 close · $222 collected']
  ]);
  assert.match(run('refDaily(Date.now()).question'),/low-energy/);
});
test('recurring target prompt needs observed weeks and excludes an unfinished week',()=>{
  const run = app();
  run(`for(let i=0;i<3;i++)state.bjj.sessions.push({date:addWeeks(weekStartTs(),-i)});clearCaches()`);
  assert.notEqual(run("refPeriod(periodRange('week',Date.now())).action"),'review');
  run('state.bjj.sessions.push({date:addWeeks(weekStartTs(),-4)});clearCaches()');
  const p = run("refPeriod(periodRange('week',Date.now()))");
  assert.equal(p.action,'review');
  assert.match(p.detail,/3 of 3/);
});
test('repeat uses the latest cue and starts with tomorrow’s reading',()=>{
  const run = app();
  run(`const SHEETS={},ACTIONS={};
     let draft;
     function openDraft(d){draft=d}
     function closeSheet(){draft=null}
     function commit(_,fn){fn();validateReflection(state);return true}
     function confirm(){return true}
     x.cue='Put phone away';
     registerReflection();
     ACTIONS.experiment();ACTIONS['experiment-end']();
     ACTIONS.experiment();ACTIONS['experiment-repeat']();ACTIONS['experiment-start']()`);
  assert.equal(run('refActive().start'),'2026-04-01');
  assert.equal(run('refActive().cue'),'Put phone away');
  assert.equal(run('refExperiment(refActive()).elapsed'),0);
  assert.equal(run('state.experiments.length'),2);
});
