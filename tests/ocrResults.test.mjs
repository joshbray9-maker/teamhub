// Results screenshot reading: words → page text → games (the same parser as a paste).
// Made-up teams and positions; the OCR itself runs only in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wordsToText } from '../src/lib/ocrResults.js';
import { parseLeague } from '../supabase/functions/_shared/leagueParse.js';

const W = (text, x, y, w = 12) => ({ text, x0: x, x1: x + w, y0: y, y1: y + 14 });
const words = (y, cells) => cells.flatMap(([x, s]) => s.split(' ').map((t, i, a) => W(t, x + a.slice(0, i).join(' ').length * 8 + i * 4, y, t.length * 8)));

test('a results table with headings: cells go under their heading, blank scores stay blank', () => {
  const ws = [...words(10, [[10, 'Date'], [140, 'Visitor'], [330, 'Score'], [420, 'Home']]),
    ...words(40, [[10, 'Oct 17, 2026'], [140, 'Lake Owls'], [330, '2 - 3'], [420, 'North Hawks']]),
    ...words(70, [[10, 'Oct 24, 2026'], [140, 'River Cats'], [420, 'Lake Owls']])];
  const g = parseLeague(wordsToText(ws)).games;
  assert.deepEqual(g.map((x) => [x.date, x.home, x.away, x.hs, x.as]), [['2026-10-17', 'North Hawks', 'Lake Owls', 3, 2], ['2026-10-24', 'Lake Owls', 'River Cats', null, null]]);
});

test('a plain results list: date, team, score, team', () => {
  const ws = [...words(10, [[10, '2026-11-02'], [130, 'Hill Foxes'], [300, '4-1'], [380, 'Bay Otters']]),
    ...words(40, [[10, '2026-11-09'], [130, 'Pine Ravens'], [300, '0'], [330, '-'], [350, '2'], [380, 'Hill Foxes']])];
  const g = parseLeague(wordsToText(ws)).games;
  assert.deepEqual(g.map((x) => [x.date, x.home, x.away, x.hs, x.as]), [['2026-11-02', 'Hill Foxes', 'Bay Otters', 4, 1], ['2026-11-09', 'Pine Ravens', 'Hill Foxes', 0, 2]]);
});
