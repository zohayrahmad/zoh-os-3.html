import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadApp } from './harness.mjs';

// Wednesday 23 December 2026
const { run, ctx } = loadApp({}, new Date(2026, 11, 23, 18).getTime());
for (const name of ['year', 'icons', 'ui', 'screens', 'sheets', 'training', 'commands']) {
  vm.runInContext(fs.readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8'), ctx, { filename: name });
}
const say = text => run(`parseNatural(${JSON.stringify(text)})`);
const has = (text, expected) => {
  const got = say(text);
  assert.ok(got, text);
  for (const [k, v] of Object.entries(expected)) assert.deepEqual(got[k], v, `${text} · ${k}`);
};

test('dictated gym sessions pick up muscles, splits, rating and day', () => {
  has('legs and core yesterday, 4 out of 5', { kind: 'gym', muscles: ['legs', 'core'], quality: 4, date: '2026-12-22' });
  has('Push day, felt great', { kind: 'gym', muscles: ['chest', 'shoulders', 'arms'], quality: 4, date: '2026-12-23' });
  has('trained back and biceps on Monday', { kind: 'gym', muscles: ['back', 'arms'], date: '2026-12-21' });
  has('chest and triceps on thursday', { date: '2026-12-17' });
});
test('dictated BJJ reads minutes, hours and rounds', () => {
  has('BJJ for an hour and a half, five rounds', { kind: 'bjj', minutes: 90, rounds: 5 });
  has('rolled 60 minutes last night, rough one', { kind: 'bjj', minutes: 60, quality: 2, date: '2026-12-22' });
  has('open mat 2 hours', { kind: 'bjj', minutes: 120 });
});
test('meetings, sleep, closes and personal bests', () => {
  has('booked two meetings', { kind: 'meeting', count: 2, month: '2026-12' });
  has('booked a meeting', { kind: 'meeting', count: 1 });
  has('add 3 meetings to November', { kind: 'meeting', count: 3, month: '2026-11' });
  has('4 meetings last month', { kind: 'meeting', count: 4, month: '2026-11' });
  has('slept seven and a half hours, energy 4', { kind: 'checkin', sleep: '7.5', energy: 4 });
  has('closed 2k at 5%', { kind: 'close', cash: '2000', rate: 5 });
  has('closed $1,500', { kind: 'close', cash: '1500', rate: 5 });
  has('PB bench 85kg x5', { kind: 'pb', name: 'bench 85kg x5' });
});
test('anything unclear matches nothing, and searching stays a search', () => {
  for (const text of ['', 'hi', 'settings', 'sleep', 'slept 30 hours', 'closed at 5%', '0 meetings', 'constructor', 'toString']) assert.equal(say(text), null, text);
  assert.equal(run('parseNatural("back", true)'), null);
  assert.equal(run('parseNatural("backups", true)'), null);
  assert.equal(run('parseNatural("back and arms", true)').kind, 'gym');
});
test('parsing never writes and dates are always valid and in the past', () => {
  const before = run('backupJSON()');
  for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'yesterday']) {
    const { date } = say('legs and core ' + day);
    assert.ok(run(`isDateKey('${date}') && '${date}' <= todayIso()`), day);
  }
  assert.equal(run('backupJSON()'), before);
});
