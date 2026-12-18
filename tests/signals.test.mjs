import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {loadApp} from './harness.mjs';

function environment(){
  const app=loadApp({},new Date(2026,11,18,11,30).getTime());
  for(const name of ['signals','outcomes','reflection','capital','training','ui','sheets','commands','today']){
    vm.runInContext(readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),app.ctx,{filename:name});
  }
  return app.run;
}
test('Search uses complete phrases and opens a draft without committing',()=>{
  const run=environment();
  const before=run('backupJSON()');
  run('openDraft=d=>{draft=d}; void 0');
  for(const [query,kind,field,expected] of [['gym legs core 4/5','gym','quality',4],['BJJ 75m 3 rounds','bjj','rounds',3],['sleep 7.5h energy 4','checkin','sleep','7.5'],['close $800 5%','close','cash','800'],['2 meetings','meeting','count',2]]){
    run(`openCapture(parseCapture('${query}'))`);
    assert.equal(run('draft.kind'),kind);
    assert.equal(run('draft.'+field),expected);
  }
  assert.equal(run('backupJSON()'),before);
  for(const query of ['gym unknown','bjj -10m','51 meetings','close $200 105%','sleep 25h energy 2','2 meetings last month','gym chest 6/5'])
    assert.equal(run(`parseCapture('${query}')`),null);
});
test('today’s sleep shorthand preserves the existing note',()=>{
  const run=environment();
  run("state.checkins[todayIso()]={note:'Long walk'};openDraft=d=>{draft=d};openCapture(parseCapture('sleep 8h energy 4'))");
  assert.equal(run('draft.note'),'Long walk');
});
test('an injury acknowledgement never invites a training catch-up, expires Monday and resets with new flags',()=>{
  const run=environment();
  run("state.gym.sessions.push({date:Date.now(),muscles:['arms']});state.injuries.push({id:'a',name:'test',started:Date.now()})");
  assert.equal(run("rankedBrief()[0].action"),'lab-injuries');
  run("state.settings.brief={mode:'training',injuriesSeen:{week:reviewKey(),ids:['a']}}");
  assert.equal(run("rankedBrief().some(x=>['recovery','training','pace'].includes(x.key))"),false);
  run("state.settings.brief.injuriesSeen.week=reviewKey(addWeeks(weekStartTs(),-1))");
  assert.equal(run("rankedBrief()[0].action"),'lab-injuries');
  run("state.settings.brief.injuriesSeen.week=reviewKey();state.injuries.push({id:'b',name:'second',started:Date.now()})");
  assert.equal(run("rankedBrief()[0].action"),'lab-injuries');
});
test('late-week comparison counts future weekdays only and avoids premature claims',()=>{
  const run=environment();
  run("state.gym.target=1;for (let i=1;i<=3;i++)state.gym.sessions.push({date:addWeeks(Date.now(),-i),muscles:[]})");
  assert.equal(run('weekRunway()[0].comparable'),false);
  run("state.gym.sessions.push({date:localMidnight(addWeeks(Date.now(),-4),2),muscles:[]})");
  assert.deepEqual(run('weekRunway().slice(0,1).map(r=>[r.days,r.hits,r.trials,r.typical,r.comparable])'),[[2,1,4,.25,true]]);
});
test('a quiet day returns a fresh check-in and the weekly summary omits currency by default',()=>{
  const run=environment();
  run("state.gym.sessions.push({date:addWeeks(Date.now(),-5),muscles:['legs']})");
  assert.equal(run('rankedBrief()[0].key'),'restart');
  assert.doesNotMatch(run('summaryText()'),/[$£]/);
  assert.match(run('summaryText(true)'),/£/);
});
test('goal hints are opt-in, respect currency and never change a saved goal',()=>{
  const run=environment();
  run("state.legacy.items.push({id:'x',locked:true,name:'Investments at 5 figures',done:false})");
  const before=run('backupJSON()');
  assert.deepEqual(run('goalHint(state.legacy.items[0])'),{metric:'portfolio',target:10000});
  assert.equal(run('linkedGoalSignal().action'),'goal-suggest');
  assert.equal(run('backupJSON()'),before);
  assert.equal(run("goalHint({name:'$12k month'})"),null);
  assert.equal(run("goalHint({name:'Read 10 books'}).unit"),'books');
  assert.equal(run("goalHint({name:'1,200 followers'}).target"),1200);
  assert.equal(run("goalHint({name:'Monthly income of £12k'}).target"),12000);
});
test('deferred suggestions and experiment input are validated before an import',()=>{
  const run=environment();
  assert.throws(()=>run('state.settings.brief={mode:"bad"};migrate(state)'));
  assert.throws(()=>run("delete state.settings.brief;state.experiments=[{type:'sleep',nights:99}];migrate(state)"));
});
