// Team overview z/T-scores, on made-up numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestValues, zScores, tScore, groupScores } from '../src/lib/testing.js';

const sessions = [{ id: 's1', tested_on: '2026-09-01' }, { id: 's2', tested_on: '2026-10-01' }];
const results = [
  { session_id: 's1', player_id: 'a', values: { cmj_jh: 30, fly10: 1.5 } },
  { session_id: 's2', player_id: 'a', values: { cmj_jh: 40 } },
  { session_id: 's2', player_id: 'b', values: { cmj_jh: 50, fly10: 1.3 } },
  { session_id: 's2', player_id: 'c', values: { cmj_jh: 60, fly10: '' } },
];

test('latest values: each player\'s newest result per test, or one session only', () => {
  assert.deepEqual(latestValues(sessions, results, ['cmj_jh', 'fly10']), { a: { cmj_jh: 40, fly10: 1.5 }, b: { cmj_jh: 50, fly10: 1.3 }, c: { cmj_jh: 60 } });
  assert.deepEqual(latestValues(sessions, results, ['cmj_jh'], 's1'), { a: { cmj_jh: 30 } });
});

test('z-scores use the sample SD; lower-is-better tests flip so positive = better', () => {
  const v = latestValues(sessions, results, ['cmj_jh', 'fly10']);
  const { stats, scores } = zScores(v, ['cmj_jh', 'fly10']);
  assert.equal(stats.cmj_jh.mean, 50); assert.equal(stats.cmj_jh.sd, 10); assert.equal(stats.cmj_jh.n, 3);
  assert.equal(scores.a.cmj_jh, -1); assert.equal(scores.c.cmj_jh, 1);
  assert.ok(scores.b.fly10 > 0 && scores.a.fly10 < 0); // b is faster
  assert.equal(scores.c.fly10, undefined);
  assert.equal(tScore(scores.c.cmj_jh), 60);
});

test('one result or no spread: not scored', () => {
  const { stats, scores } = zScores({ a: { cmj_jh: 40, rsimod: 0.4 }, b: { rsimod: 0.4 } }, ['cmj_jh', 'rsimod']);
  assert.equal(stats.cmj_jh.sd, null); assert.equal(stats.rsimod.sd, 0); assert.deepEqual(scores, {});
});

test('group means by position', () => {
  const g = groupScores({ a: { cmj_jh: 1 }, b: { cmj_jh: -1, rsimod: 2 }, c: { cmj_jh: 0.5 } }, ['cmj_jh', 'rsimod'], (p) => ({ a: 'F', b: 'F', c: 'D' })[p]);
  assert.deepEqual(g, { F: { n: 2, z: { cmj_jh: 0, rsimod: 2 } }, D: { n: 1, z: { cmj_jh: 0.5 } } });
});

test('score kind by sample size: T below 30 athletes, z from 30', async () => {
  const { scoreKind } = await import('../src/lib/testing.js');
  assert.equal(scoreKind(8), 't'); assert.equal(scoreKind(29), 't'); assert.equal(scoreKind(30), 'z');
});
