// Team overview ranking and improvement, on made-up numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamRanking } from '../src/lib/testing.js';

const sessions = [{ id: 's1', tested_on: '2026-09-01' }, { id: 's2', tested_on: '2026-10-01' }];
const results = [
  { session_id: 's1', player_id: 'a', values: { cmj_jh: 30, fly10: 1.5 } },
  { session_id: 's2', player_id: 'a', values: { cmj_jh: 40, fly10: 1.6 } },
  { session_id: 's1', player_id: 'b', values: { cmj_jh: 52 } },
  { session_id: 's2', player_id: 'b', values: { cmj_jh: 50, fly10: 1.3 } },
  { session_id: 's2', player_id: 'c', values: { cmj_jh: 50, fly10: '' } },
];

test('ranks: best first, faster time ranks higher, ties share a rank', () => {
  const { cells, order } = teamRanking(sessions, results, ['cmj_jh', 'fly10']);
  assert.equal(cells.b.cmj_jh.rank, 1); assert.equal(cells.c.cmj_jh.rank, 1); assert.equal(cells.a.cmj_jh.rank, 3);
  assert.equal(cells.b.fly10.rank, 1); assert.equal(cells.a.fly10.rank, 2); assert.equal(cells.a.fly10.n, 2);
  assert.deepEqual(order.map((o) => [o.pid, o.pos]), [['b', 1], ['c', 1], ['a', 3]]);
});

test('improving: latest vs the athlete\'s own previous result', () => {
  const { cells, order } = teamRanking(sessions, results, ['cmj_jh', 'fly10']);
  assert.equal(cells.a.cmj_jh.change, 'up'); assert.equal(cells.a.fly10.change, 'down'); // slower = worse
  assert.equal(cells.b.cmj_jh.change, 'down'); assert.equal(cells.c.cmj_jh.change, null);
  const o = Object.fromEntries(order.map((x) => [x.pid, x]));
  assert.ok(Math.abs(cells.a.cmj_jh.pct - 1 / 3) < 1e-9); assert.ok(cells.a.fly10.pct < 0); // 30→40 cm = +33%, slower = negative
  assert.ok(Math.abs(o.a.progress - (1 / 3 - 0.1 / 1.5) / 2) < 1e-9); assert.equal(o.c.progress, null);
  assert.equal(o.a.trend, 'mixed'); assert.equal(o.b.trend, 'down'); assert.equal(o.c.trend, null);
});

test('one testing day: only athletes tested that day, compared with their result before it', () => {
  const { cells, order } = teamRanking(sessions, results, ['cmj_jh'], 's1');
  assert.deepEqual(order.map((o) => o.pid), ['b', 'a']);
  assert.equal(cells.a.cmj_jh.change, null); assert.equal(cells.a.cmj_jh.value, 30);
});
