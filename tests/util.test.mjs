import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtStamp } from '../src/lib/util.js';

test('fmtStamp: a saved timestamp in local time, blank when missing', () => {
  assert.equal(fmtStamp(new Date(2026, 11, 6, 21, 42).toISOString()), 'Sun Dec 6, 9:42 pm');
  assert.equal(fmtStamp(new Date(2026, 11, 7, 0, 5).toISOString()), 'Mon Dec 7, 12:05 am');
  assert.equal(fmtStamp(''), ''); assert.equal(fmtStamp('nope'), '');
});
