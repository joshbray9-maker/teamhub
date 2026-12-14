import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthWeeks, weekTotals, paceOf, toSeconds, copyWeek, placeOn, mondayOf, shiftMonth } from '../src/lib/run.js';

test('month weeks run Monday to Sunday and cover the month', () => {
  const w = monthWeeks('2026-12');
  assert.equal(w[0][0], '2026-11-30'); assert.equal(w[0][6], '2026-12-06');
  assert.equal(w.at(-1)[6], '2027-01-03'); assert.equal(w.length, 5);
  assert.equal(mondayOf('2026-12-14'), '2026-12-14'); assert.equal(mondayOf('2026-12-20'), '2026-12-14');
  assert.equal(shiftMonth('2026-12', 1), '2027-01'); assert.equal(shiftMonth('2027-01', -1), '2026-12');
});

test('weekly km: planned from the coach, completed from the athlete', () => {
  const runs = [
    { day: '2026-12-14', planned_km: 8, completed: true, distance_km: 8.4 },
    { day: '2026-12-16', planned_km: 10, completed: true, distance_km: null }, // no distance: counts the planned 10
    { day: '2026-12-18', planned_km: 6, completed: false, distance_km: 2 },  // not completed: not counted
    { day: '2026-12-20', planned_km: 12, completed: null },
    { day: '2026-12-21', planned_km: 5, completed: true, distance_km: 5 },   // next week
  ];
  assert.deepEqual(weekTotals(runs, '2026-12-14'), { planned: 36, completed: 18.4, sessions: 4, done: 2 });
  // the coach removes a session: the planned total drops
  assert.equal(weekTotals(runs.filter((r) => r.day !== '2026-12-20'), '2026-12-14').planned, 24);
});

test('pace from time and distance', () => {
  assert.equal(toSeconds('45:00'), 2700); assert.equal(toSeconds('1:02:30'), 3750); assert.equal(toSeconds('30'), 1800); assert.equal(toSeconds('abc'), null);
  assert.equal(paceOf('40:00', 8), '5:00'); assert.equal(paceOf('1:02:30', 12.5), '5:00'); assert.equal(paceOf('', 8), ''); assert.equal(paceOf('40:00', ''), '');
});

test('copying a week keeps weekdays and drops the log; pasting goes after existing sessions', () => {
  const runs = [{ id: 'a', day: '2026-12-15', sort: 0, title: 'Tempo', plan: 'x', planned_km: 8, completed: true, rpe: 7, distance_km: 8 }];
  const c = copyWeek(runs, '2026-12-14', '2026-12-28');
  assert.equal(c.length, 1); assert.equal(c[0].day, '2026-12-29'); assert.equal(c[0].id, undefined); assert.equal(c[0].completed, null); assert.equal(c[0].rpe, null); assert.equal(c[0].planned_km, 8);
  assert.equal(placeOn(runs, [{ title: 'b' }], '2026-12-15')[0].sort, 1);
});
