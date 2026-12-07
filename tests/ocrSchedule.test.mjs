// Weekly schedule grid screenshots: words → grid → sessions. Made-up teams; the OCR itself runs
// only in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSpan, wordsToGrid, gridMonday, matchTeams, gridSessions, kindOf } from '../src/lib/ocrSchedule.js';

const W = (text, x, y) => ({ text, x0: x, x1: x + text.length * 8, y0: y, y1: y + 14 });
const words = (y, cells) => cells.flatMap(([x, s]) => s.split(' ').map((t, i, a) => W(t, x + a.slice(0, i).join(' ').length * 8 + i * 4, y)));
const teams = [{ id: 'a', name: 'Lake U18 Hockey' }, { id: 'b', name: 'Lake U16 Hockey' }, { id: 'c', name: 'Lake Varsity Basketball' }];

test('parseSpan: ranges, am/pm, 24h and bare afternoon hours', () => {
  assert.deepEqual(parseSpan('3:30 - 4:30'), { time: '15:30', end: '16:30' });
  assert.deepEqual(parseSpan('7:30 AM – 9:00'), { time: '07:30', end: '09:00' });
  assert.deepEqual(parseSpan('4:45pm'), { time: '16:45', end: '' });
  assert.deepEqual(parseSpan('18h00 à 19h00'), { time: '18:00', end: '19:00' });
  assert.deepEqual(parseSpan('11:30 - 12:30'), { time: '11:30', end: '12:30' });
  assert.equal(parseSpan('U18 Hockey'), null);
});

test('matchTeams: a word only one team has, both teams in one cell, leftovers as the title', () => {
  assert.deepEqual(matchTeams('U16', teams, 'Lake').tids, ['b']);
  assert.deepEqual(matchTeams('Basketball', teams, 'Lake'), { tids: ['c'], rest: '' });
  assert.deepEqual(matchTeams('U16 Hockey / U18 Hockey', teams, 'Lake').tids, ['a', 'b']);
  assert.deepEqual(matchTeams('U18 Hockey Practice', teams, 'Lake'), { tids: ['a'], rest: 'Practice' });
  assert.deepEqual(matchTeams('Hockey', teams, 'Lake').tids, []);
  assert.equal(kindOf('U18 weights'), 'gym'); assert.equal(kindOf('U16 ice'), 'practice'); assert.equal(kindOf('U16'), null);
});

test('a weekly grid: day columns with dates, times down the side, a cell on two lines', () => {
  const ws = [...words(10, [[10, 'Time'], [120, 'Mon 7'], [260, 'Tue 8'], [400, 'Wed 9'], [540, 'Thu 10'], [680, 'Fri 11']]),
    ...words(40, [[10, '3:30 - 4:30'], [120, 'Basketball'], [260, 'U16 Hockey'], [400, 'U16 Hockey'], [680, 'U18 weights']]),
    ...words(70, [[10, '4:45'], [120, 'U18 Hockey'], [260, 'U18'], [400, 'U18 Hockey']]),
    ...words(86, [[260, 'Hockey']]),
    ...words(110, [[10, '6:00'], [120, 'U16 Hockey'], [260, 'Basketball'], [400, 'Basketball']])];
  const g = wordsToGrid(ws);
  assert.deepEqual(g.cols.map((c) => [c.day, c.dom]), [[0, 7], [1, 8], [2, 9], [3, 10], [4, 11]]);
  assert.deepEqual(g.rows.map((r) => [r.time, r.end, r.cells[1]]), [['15:30', '16:30', 'U16 Hockey'], ['16:45', '', 'U18 Hockey'], ['18:00', '', 'Basketball']]);
  const mk = gridMonday(g.cols, '2026-11-30');
  assert.equal(mk, '2026-12-07');
  const s = gridSessions(g, mk, teams, 'Lake', [['15:30', '16:30'], ['16:45', '17:45'], ['18:00', '19:00']]);
  assert.equal(s.length, 10);
  assert.deepEqual(s.filter((x) => x.date === '2026-12-08').map((x) => [x.time, x.end, x.tids]), [['15:30', '16:30', ['b']], ['16:45', '17:45', ['a']], ['18:00', '19:00', ['c']]]);
  const fri = s.find((x) => x.date === '2026-12-11');
  assert.deepEqual([fri.tids, fri.kind, fri.title], [['a'], 'gym', 'weights']);
});

test('no dates in the headings: the week shown stays; no slots: a row ends when the next starts', () => {
  const ws = [...words(10, [[120, 'Monday'], [260, 'Tuesday'], [400, 'Wednesday']]),
    ...words(40, [[10, '7:30 AM'], [120, 'U18'], [400, 'U16']]),
    ...words(70, [[10, '8:30 AM'], [260, 'Basketball']])];
  const g = wordsToGrid(ws);
  assert.equal(gridMonday(g.cols, '2026-12-07'), '2026-12-07');
  const s = gridSessions(g, '2026-12-07', teams, 'Lake', null);
  assert.deepEqual(s.map((x) => [x.date, x.time, x.end, x.tids[0]]), [['2026-12-07', '07:30', '08:30', 'a'], ['2026-12-09', '07:30', '08:30', 'b'], ['2026-12-08', '08:30', '', 'c']]);
});
