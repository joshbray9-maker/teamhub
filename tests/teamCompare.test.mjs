import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamCompare, compareOrder } from '../src/lib/testing.js';

const team = (id, rows, players = ['a', 'b']) => ({
  id, players: players.map((p) => ({ id: p })),
  sessions: [{ id: id + '1', tested_on: '2026-09-01' }, { id: id + '2', tested_on: '2026-11-01' }],
  results: rows.map(([s, p, values]) => ({ session_id: id + s, player_id: p, values })),
});

test('teamCompare: averages of each athlete\'s latest result, % change, roster only', () => {
  const s = teamCompare([
    team('x', [['1', 'a', { cmj_jh: 40, fly10: 1.5 }], ['2', 'a', { cmj_jh: 44 }], ['2', 'b', { cmj_jh: 36, fly10: 1.4 }], ['2', 'gone', { cmj_jh: 99 }]]),
    team('y', [['2', 'a', { cmj_jh: 30 }]], ['a']),
  ], ['cmj_jh', 'fly10']);
  assert.equal(s.x.tests.cmj_jh.avg, 40); assert.equal(s.x.tests.cmj_jh.n, 2);
  assert.ok(Math.abs(s.x.tests.cmj_jh.progress - 0.1) < 1e-9);   // only a has a previous result: +10%
  assert.equal(s.x.tests.fly10.avg, 1.45);
  assert.equal(s.x.athletes, 2);
  assert.equal(s.y.tests.fly10, undefined); assert.equal(s.y.progress, null);
  assert.deepEqual(compareOrder(s, 'cmj_jh'), ['x', 'y']);
  assert.deepEqual(compareOrder(s, 'fly10'), ['x']);
});

test('compareOrder: timed tests rank the fastest team first', () => {
  const s = { p: { tests: { fly10: { avg: 1.6 } } }, q: { tests: { fly10: { avg: 1.4 } } } };
  assert.deepEqual(compareOrder(s, 'fly10'), ['q', 'p']);
});

test('teamCompare / teamRanking: % change since the first test as well as the last', () => {
  const t = team('z', [['1', 'a', { cmj_jh: 40, fly10: 1.6 }], ['2', 'a', { cmj_jh: 42, fly10: 1.5 }]], ['a']);
  t.sessions.push({ id: 'z3', tested_on: '2026-12-01' }); t.results.push({ session_id: 'z3', player_id: 'a', values: { cmj_jh: 44, fly10: 1.5 } });
  const s = teamCompare([t], ['cmj_jh', 'fly10']).z;
  assert.ok(Math.abs(s.tests.cmj_jh.progress - 2 / 42) < 1e-9);       // since last: 42 → 44
  assert.ok(Math.abs(s.tests.cmj_jh.progressFirst - 0.1) < 1e-9);     // since first: 40 → 44
  assert.equal(s.tests.fly10.progress, 0);
  assert.ok(Math.abs(s.tests.fly10.progressFirst - 0.0625) < 1e-9);   // faster time counts as +
  assert.ok(Math.abs(s.progressFirst - (0.1 + 0.0625) / 2) < 1e-9);
});
