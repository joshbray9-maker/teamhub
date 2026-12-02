// Standings screenshot reading: rebuilding the table from word positions, merging two readings.
// Made-up teams and positions; the OCR itself runs only in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wordsToStandings, mergeStandings, addsUp } from '../src/lib/ocrStandings.js';

const W = (text, x, y, w = 12) => ({ text, x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + 14 });
const X = { GP: 400, W: 440, L: 480, OTL: 520, PTS: 570, PCT: 630 };
const head = (y, div) => [...(div ? [W(div, 60, y, 40)] : []), W('Team', 150, y, 40), ...Object.entries(X).map(([k, x]) => W(k, x, y))];
const row = (y, rank, team, vals) => [W(rank, 30, y), ...team.split(' ').map((t, i) => W(t, 120 + i * 70, y, 60)), ...Object.values(X).map((x, i) => vals[i] === undefined ? null : W(vals[i], x, y)).filter(Boolean)];

test('rebuilds a standings table from word positions', () => {
  const g = wordsToStandings([...head(10), ...row(40, '1', 'North Hawks', ['10', '7', '2', '1', '15', '750']), ...row(70, '2.', 'Lake Owls', ['1O', '4', '5', '1', '9', '.450'])]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].cols, ['GP', 'W', 'L', 'OTL', 'PTS', 'PCT']);
  assert.deepEqual(g[0].rows[0], { rank: 1, team: 'North Hawks', v: { GP: '10', W: '7', L: '2', OTL: '1', PTS: '15', PCT: '.750' } });
  assert.equal(g[0].rows[1].rank, 2); assert.equal(g[0].rows[1].v.GP, '10');
});

test('two divisions; text before a heading names it; no heading → nothing', () => {
  const g = wordsToStandings([W('East', 60, 0, 40), ...head(20), ...row(50, '1', 'North Hawks', ['2', '2', '0', '0', '4']), ...row(80, '2', 'Lake Owls', ['2', '0', '2', '0', '0']),
    ...head(120, 'West'), ...row(150, '1', 'River Cats', ['2', '1', '1', '0', '2']), ...row(180, '2', 'Hill Foxes', ['2', '1', '1', '0', '2'])]);
  assert.deepEqual(g.map((x) => [x.name, x.rows.length]), [['East', 2], ['West', 2]]);
  assert.deepEqual(wordsToStandings(row(40, '1', 'North Hawks', ['10', '7', '2', '1', '15'])), []);
});

test('addsUp and merge: the reading that adds up wins, the other fills gaps, the rest is flagged', () => {
  const cols = ['GP', 'W', 'L', 'OTL', 'PTS'];
  assert.equal(addsUp(cols, { GP: '10', W: '7', L: '2', OTL: '1' }), true);
  assert.equal(addsUp(cols, { GP: '10', W: '1', L: '2', OTL: '1' }), false);
  assert.equal(addsUp(['GP', 'PTS', 'GF'], { GP: '1', PTS: '2', GF: '3' }), null);
  const a = [{ name: '', cols, rows: [{ rank: 1, team: 'North Hawks', v: { GP: '10', W: '1', L: '2', OTL: '1', PTS: '15' } }, { rank: 2, team: 'Lake 0wls', v: { GP: '9', W: '4', L: '4', OTL: '0' } }] }];
  const b = [{ name: '', cols, rows: [{ rank: 1, team: 'North Hawks', v: { GP: '10', W: '7', L: '2', OTL: '1' } }, { rank: 2, team: 'Lake Owls', v: { GP: '9', W: '4', L: '4', OTL: '0', PTS: '9' } }] }];
  const [m] = mergeStandings(a, b);
  assert.deepEqual(m.rows[0], { rank: 1, team: 'North Hawks', v: { GP: '10', W: '7', L: '2', OTL: '1', PTS: '15' } });
  assert.equal(m.rows[1].check, true); assert.equal(m.rows[1].v.PTS, '9');
});

test('headings read slightly wrong still count: "Ww" (bold W), "0TL"', () => {
  const H = [W('Team', 150, 10, 40), W('GP', 400, 10), W('Ww', 440, 10), W('L', 480, 10), W('0TL', 520, 10), W('PTS', 570, 10)];
  const g = wordsToStandings([...H, ...row(40, '1', 'North Hawks', ['10', '7', '2', '1', '15']), ...row(70, '2', 'Lake Owls', ['10', '4', '5', '1', '9'])]);
  assert.deepEqual(g[0].cols, ['GP', 'W', 'L', 'OTL', 'PTS']);
});
