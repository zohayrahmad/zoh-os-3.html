import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadApp } from './harness.mjs';

// First Monday after UK daylight saving time ends. Relative dates must
// remain local calendar dates, including on clock-change weekends.
function training(){
  const app = loadApp({}, new Date(2026, 9, 26, 16).getTime());
  for (const name of ['year','icons','ui','ribbon','field','screens','sheets','calendar','training']) {
    const url = new URL('../js/' + name + '.js', import.meta.url);
    vm.runInContext(fs.readFileSync(url,'utf8'), app.ctx, {filename:url.pathname});
  }
  app.run(`
    const day = age => localMidnight(Date.now(),-age)+12*3600000;
    function gym(age, muscles=['chest'], quality=3){
      state.gym.sessions.push({id:uid(),date:day(age),muscles,quality,notes:''}); clearCaches();
    }
    function bjj(age, minutes=70, quality=3, notes=''){
      state.bjj.sessions.push({id:uid(),date:day(age),minutes,quality,notes}); clearCaches();
    }
  `);
  return app.run;
}

test('coverage excludes stale and future dates, duplicates and yesterday from the rotation', () => {
  const run=training();
  assert.deepEqual(run('labExposure().selected'),[]);
  run(`gym(90,['legs']); gym(-1,['core']); gym(1,['chest','chest','back']);
       gym(27,['core','shoulders']); gym(28,['arms'])`);
  const exposure=run('labExposure()');
  assert.equal(exposure.rows.find(m=>m.id==='chest').count,1);
  assert.equal(exposure.rows.find(m=>m.id==='chest').days,1);
  assert.equal(exposure.rows.find(m=>m.id==='legs').days,null);
  assert.equal(exposure.rows.find(m=>m.id==='arms').count,0);
  assert.deepEqual(exposure.selected,['legs','arms']);
  run("gym(0,['legs','arms','core','shoulders'])");
  assert.deepEqual(run('labExposure().selected'),[]);
});

test('frequent historical splits are reused only when every group is eligible', () => {
  const run=training();
  run(`gym(20,['chest','arms']); gym(15,['arms','chest']);
       [3,5,7].forEach(n=>gym(n,['back','shoulders','legs','core']))`);
  assert.deepEqual(run('labExposure().selected'),['chest','arms']);
  assert.equal(run('labExposure().repeats'),2);
  run("gym(1,['arms'])");
  assert.equal(run('labExposure().repeats'),0);
  assert.equal(run("labExposure().selected.includes('arms')"),false);
});

test('density counts calendar days across sports and Mat Log and needs enough history', () => {
  const run=training();
  run(`[1,2,3,6,7,12,16].forEach(n=>gym(n)); bjj(1); bjj(2);
       state.bjj.matlog = {sessions:[{date:dayKey(day(2)),minutes:60}]}`);
  assert.deepEqual(run('(({recent,baseline,elevated})=>({recent,baseline,elevated}))(labDensity())'),
     {recent:4,baseline:null,elevated:false});
  assert.match(run("trainingLab('gym')"),/5 weeks of history/);
  run('bjj(34)');
  assert.equal(run('labDensity().baseline'),1);
  assert.equal(run('labDensity().elevated'),true);
  assert.equal(run('trainingSignal().title'),'A denser training week');
  assert.doesNotMatch(run("trainingLab('gym')"), /aria-pressed="true"/);
});

test('injury, short sleep, low energy, existing session and paused targets stop suggested splits', () => {
  const run=training();
  run('gym(10)');
  assert.match(run("trainingLab('gym')"), /aria-pressed="true"/);
  run("state.injuries.push({name:'foot',started:day(20)})");
  assert.equal(run('trainingSignal().action'),'lab-injuries');
  assert.doesNotMatch(run("trainingLab('gym')"), /aria-pressed="true"/);
  run('state.injuries[0].resolved=day(3); state.checkins[dayKey(Date.now())]={sleep:5.5}');
  assert.equal(run('trainingSignal()'),null);
  run('state.checkins[dayKey(Date.now())]={sleep:8,energy:2}');
  assert.equal(run("labContext('gym').caution"),true);
  run('state.checkins={}; state.gym.target=0; state.bjj.perWeek=0');
  assert.equal(run('trainingSignal()'),null);
  assert.match(run("trainingLab('gym')"), /target paused/);
  run('state.gym.target=1; gym(0)');
  assert.equal(run('trainingSignal()'),null);
  assert.match(run("trainingLab('gym')"), /target reached/);
  run('bjj(0,60,null)');
  assert.equal(run("trainingSignal().action"),'lab-rate');
});

test('spacing compares day means, skips the first day and avoids inferences from sparse samples', () => {
  const run=training();
  run(`gym(120,['legs'],4); gym(110); state.gym.sessions.shift();
       [5,10,15].forEach(n => { gym(n,['arms'],1); gym(n,['arms'],5); bjj(n-2); gym(n-3,['chest'],4); });`);
  assert.deepEqual(run("labSpacing('gym')"),[{n:3,mean:null},{n:3,mean:null}]);
  assert.match(run("trainingLab('gym')"), /Four rated days/);
  run("gym(23); gym(22,['arms'],4)");
  assert.deepEqual(run("labSpacing('gym')"),[{n:4,mean:3},{n:4,mean:4}]);
  assert.match(run("trainingLab('gym')"), /cannot establish a cause/);
});

test('timed BJJ sessions use a recent median with no double counting or estimated durations', () => {
  const run=training();
  run('bjj(0,null); bjj(90,200); bjj(1,65); bjj(3,80)');
  assert.deepEqual(run('labBjjMinutes()'),{minutes:75,count:0});
  run(`bjj(6,120); bjj(7,60);
       state.bjj.matlog={sessions:[{date:dayKey(day(3)),minutes:85}]}`);
  assert.deepEqual(run('labBjjMinutes()'),{minutes:75,count:4});
  run('bjj(10,25); bjj(12,90)');
  assert.deepEqual(run('labBjjMinutes()'),{minutes:65,count:5});
});

test('BJJ retains the Mat Log link with no technique suggestions or picker', () => {
  const run=training();
  const html=run('bjjView()');
  assert.match(html,/link-matlog/);
  assert.doesNotMatch(html,/Technique focus|lab-technique|Log with focus/i);
});

test('labels from imported training records are escaped and viewing both panels never edits a record', () => {
  const run=training();
  run(`state.bjj.instructionals=[{name:'<svg onload="test">',done:false}];
       state.injuries=[{id:'" onfocus="test',name:'<img src="x">',started:day(1)}];`);
  const before=run('state');
  const html=run("trainingLab('gym')+bjjView()+labInjuries()");
  assert.match(html,/&lt;svg/);
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/ onfocus="|<svg onload|<img src|NaN|Infinity|undefined/);
  assert.deepEqual(run('state'),before);
});

test('quick logs begin as editable drafts, including selected groups and blank BJJ notes', () => {
  const run=training();
  run(`const ACTIONS={}, document={
      addEventListener(){},
      querySelectorAll(){return [{dataset:{muscle:'legs'}},{dataset:{muscle:'core'}}]},
      getElementById(){return {value:'0'}}
    };
    openDraft = d => {draft=d}; registerTraining();
    state.bjj.instructionals.push({name:'Open guard',done:false});
    bjj(4,80); bjj(2,60); bjj(6,60);`);
  const before=run('state');
  run("ACTIONS['lab-log-gym']()");
  assert.deepEqual(run('draft.muscles'),['legs','core']);
  run("ACTIONS['lab-log-bjj']()");
  assert.equal(run('draft.notes'),'');
  assert.equal(run('draft.minutes'),60);
  assert.deepEqual(run('state'),before);
});

test('custom focus tags keep their history when a course is completed and ordinary notes stay private', () => {
  const run=training();
  run(`state.bjj.instructionals=[{name:'Hip switch',done:true}];
       bjj(5,70,3,'Focus · Hip switch\\nPrivate notes');
       bjj(4,70,4,'focus · Hip   switch');
       bjj(3,70,2,'Focus · hip switch');
       bjj(2,70,3,'Ordinary notes\\nFocus · not a tag')`);
  const html=run("trainingLab('bjj')");
  assert.match(run('state.bjj.sessions[0].notes'), /Focus · Hip switch/);
  assert.doesNotMatch(html,/Hip switch|hip switch/);
  assert.doesNotMatch(html,/Private notes|Ordinary notes|not a tag/);
});
