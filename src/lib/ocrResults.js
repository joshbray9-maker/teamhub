// Screenshot of a league schedule / results page → the same text a copied page gives, so
// parseLeague reads its games exactly as it reads a paste. The words read in the browser
// (readImageWords) are put back into lines; a gap wider than about a character between two words
// is a column break (a tab). Under a heading row (Date … Visitor … Home …) each cell goes to the
// heading it sits under, so blank cells (no score yet, no time) don't shift the columns.
// A screenshot can hold standings, results or both: readLeagueImage returns both.
import { parseLeague, schedHeaderOf } from '../../supabase/functions/_shared/leagueParse.js';
import { toLines, readImageWords } from './ocrStats.js';
import { wordsToStandings, mergeStandings } from './ocrStandings.js';

const mid = (c) => (c.x0 + c.x1) / 2;

/** One line's words → cells, split where the gap between words is wider than gapF × the text height. */
function cellsOf(words, gapF = 0.9) {
  const cells = [];
  for (const w of words) {
    const c = cells[cells.length - 1], h = w.y1 - w.y0;
    if (c && w.x0 - c.x1 < Math.max(6, h * gapF)) { c.text += ' ' + w.text; c.x1 = w.x1; }
    else cells.push({ text: w.text, x0: w.x0, x1: w.x1 });
  }
  return cells;
}

/** OCR words → page text (tab between columns). */
export function wordsToText(words) {
  const out = []; let head = null;
  for (const l of toLines(words)) {
    const cells = cellsOf(l.words), line = cells.map((c) => c.text).join('\t');
    if (schedHeaderOf(line)) { head = cells; out.push(line); continue; }
    if (head && cells.length > 1) {
      // each cell under the heading whose span it overlaps most (or the nearest one)
      const row = head.map(() => []);
      cells.forEach((c) => {
        let bi = 0, best = -Infinity;
        head.forEach((h, i) => { const ov = Math.min(c.x1, h.x1 + 30) - Math.max(c.x0, h.x0 - 30), s = ov > 0 ? ov : -Math.abs(mid(c) - mid(h)); if (s > best) { best = s; bi = i; } });
        row[bi].push(c.text);
      });
      out.push(row.map((x) => x.join(' ')).join('\t'));
      continue;
    }
    if (cells.length <= 1 && head && /^[A-Za-zÀ-ÿ ]+$/.test(line)) head = null; // a title line ends the table
    out.push(line);
  }
  // a score read as "3 - 2" (or with the dash in its own cell) → "3-2"
  return out.map((l) => l.replace(/(\d)[ \t]*[-–—][ \t]*(\d)/g, '$1-$2')).join('\n');
}

/** Standings and games found in a screenshot: { groups, games }. Read twice (two layout modes). */
export async function readLeagueImage(image, onProgress) {
  const one = await readImageWords(image, (p) => onProgress && onProgress(p / 2), '6');
  const two = await readImageWords(image, (p) => onProgress && onProgress(0.5 + p / 2), '4');
  const groups = mergeStandings(wordsToStandings(one), wordsToStandings(two));
  const g1 = parseLeague(wordsToText(one)).games, g2 = parseLeague(wordsToText(two)).games;
  // the reading with more games, preferring the one with more scores
  const n = (gs) => gs.length * 10 + gs.filter((g) => g.hs !== null).length;
  return { groups, games: n(g2) > n(g1) ? g2 : g1 };
}
