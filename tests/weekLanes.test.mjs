// Hourly master schedule: how long each item is drawn, which hours show, and overlaps side by side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spanOf, hourRange, dayLanes, toHHMM } from '../src/lib/slots.js';

test('an item covers its own duration, or one hour without an end time', () => {
  assert.deepEqual(spanOf({ time: '15:30', end: '16:45' }), [930, 1005]);
  assert.deepEqual(spanOf({ time: '15:30:00', end: '' }), [930, 990]);
  assert.equal(toHHMM(1005), '16:45');
});

test('hours: 7 am to 9 pm, wider when something is earlier or later', () => {
  assert.deepEqual(hourRange([]), [7, 21]);
  assert.deepEqual(hourRange([{ time: '06:15', end: '07:00' }, { time: '21:00', end: '22:30' }, { time: '', end: '' }]), [6, 23]);
});

test('overlapping items split the width; separate ones keep it', () => {
  const l = dayLanes([{ k: 'a', time: '15:30', end: '16:30' }, { k: 'b', time: '16:00', end: '17:00' }, { k: 'c', time: '16:30', end: '17:30' }, { k: 'd', time: '18:00', end: '' }, { k: 'e', time: '' }]);
  const by = Object.fromEntries(l.map((x) => [x.x.k, [x.lane, x.lanes]]));
  assert.deepEqual(by, { a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
});
