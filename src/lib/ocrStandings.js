// Screenshot of a league standings page → standings tables (same shape as parseLeague's groups:
// [{ name, cols, rows: [{ rank, team, v: { [col]: '3' } }] }]). The text is read in the browser by
// Tesseract (readImageWords, nothing is uploaded), then the table is rebuilt from where each word
// sits: a line with at least 3 standings headings (GP, W, L, PTS…) gives each column's position,
// the words left of the first column are the rank and the team, and each number goes to the
// nearest column. The coach checks and can fix every cell before anything is saved.
import { STAT_KEYS, hasWord } from '../../supabase/functions/_shared/leagueParse.js';
import { toLines, readImageWords } from './ocrStats.js';

const mid = (w) => (w.x0 + w.x1) / 2;
// a heading as read ("Ww" for a bold W, "0TL" for OTL) → the standings column it is
const colKey = (s) => {
  const u = String(s).toUpperCase().replace(/\.$/, ''), o = u.replace(/0(?=[A-Z])|(?<=[A-Z])0/g, 'O');
  return [u, o, o.replace(/([A-Z])\1+/g, '$1')].find((x) => STAT_KEYS.has(x)) || null;
};
const NOT_NAME = /^(teams?|[ée]quipes?|club|name|nom|rank|pos(ition)?|rang|school|[ée]cole|#)$/i;
// a screenshot loses the point in ".750", so a percentage column read as 750 is put back
const PCT = new Set(['PCT', 'WIN%', 'W%']);
const fixDigits = (s) => s.replace(/[Oo©]/g, '0').replace(/[lIi|!]/g, '1').replace(/[—–]/g, '-');
const isVal = (s) => /^[-+]?\d+(\.\d+)?%?$|^\.\d+$|^[WLTD]\d+$|^\d+-\d+(-\d+)?$/.test(s);
// results that add up to games played: wins, losses, ties/draws, overtime losses
const RESULT = ['W', 'V', 'WINS', 'L', 'D', 'DEF', 'LOSSES', 'T', 'N', 'NUL', 'TIES', 'DRAWS', 'OTL', 'OT', 'SOL'];
const PLAYED = ['GP', 'MP', 'P', 'PL', 'PLD', 'PJ', 'MJ', 'PLAYED'];

function headerOf(l) {
  const cols = l.words.map((w) => ({ k: colKey(w.text), x: mid(w), w })).filter((c) => c.k);
  if (cols.length < 3) return null;
  const first = cols[0].w.x0;
  const name = l.words.filter((w) => w.x1 < first && hasWord(w.text) && !NOT_NAME.test(w.text)).map((w) => w.text).join(' ');
  const gaps = cols.slice(1).map((c, i) => c.x - cols[i].x).filter((d) => d > 0);
  return { name, cols, gap: Math.min(...gaps, 80), first };
}

/** Does this row add up (wins + losses + ties… = games played)? null when it can't be checked. */
export function addsUp(cols, v) {
  const gp = cols.find((c) => PLAYED.includes(c)), res = cols.filter((c) => RESULT.includes(c));
  if (!gp || res.length < 2 || !/^\d+$/.test(v[gp] || '') || res.some((c) => !/^\d+$/.test(v[c] || ''))) return null;
  return res.reduce((s, c) => s + Number(v[c]), 0) === Number(v[gp]);
}

/** Rebuild standings tables from OCR words ([{text, x0, x1, y0, y1}]). [] when no heading row is found. */
export function wordsToStandings(words) {
  const groups = []; let cur = null, lastText = '';
  for (const l of toLines(words)) {
    const hd = headerOf(l);
    if (hd) { cur = { name: hd.name || lastText, head: hd, cols: hd.cols.map((c) => c.k), rows: [] }; groups.push(cur); continue; }
    const text = l.words.map((w) => w.text).join(' ');
    if (!cur) { if (hasWord(text) && !/\d/.test(text) && text.length < 60) lastText = text; continue; }
    const h = cur.head, edge = h.first - h.gap * 0.4;
    const left = l.words.filter((w) => mid(w) < edge), right = l.words.filter((w) => mid(w) >= edge);
    let rank = null; const lw = [...left];
    if (lw.length && /^\d{1,2}[.)]?$/.test(fixDigits(lw[0].text))) rank = parseInt(fixDigits(lw.shift().text), 10);
    const team = lw.map((w) => w.text).join(' ').replace(/[^A-Za-zÀ-ÿ0-9'&.() -]/g, '').replace(/\s*\((x|y|z|c)\)$|\s+[xyz*]$/i, '').replace(/\s+/g, ' ').trim();
    const v = {};
    for (const w of right) {
      let s = fixDigits(w.text).replace(/[,]/g, '.');
      if (!isVal(s)) continue;
      const c = h.cols.reduce((b, c2) => (Math.abs(c2.x - mid(w)) < Math.abs(b.x - mid(w)) ? c2 : b));
      if (Math.abs(c.x - mid(w)) > h.gap * 0.7 || v[c.k] !== undefined) continue;
      if (PCT.has(c.k) && /^\d{3,4}$/.test(s)) s = s.length === 4 ? `${s[0]}.${s.slice(1)}` : `.${s}`;
      v[c.k] = s;
    }
    if (!hasWord(team) || Object.keys(v).length < Math.min(3, cur.cols.length)) {
      // a line of text after the rows ends the table (the next one may follow with its own heading)
      if (cur.rows.length && hasWord(text) && !/\d/.test(text)) lastText = text;
      continue;
    }
    cur.rows.push({ rank, team, v });
  }
  return groups.filter((g) => g.rows.length >= 2).map(({ head, ...g }) => g);
}

const key = (s) => String(s).toLowerCase().replace(/[^a-zà-ÿ0-9]/g, '').replace(/l/g, 'i').replace(/0/g, 'o'); // l / I and 0 / O look alike
const score = (cols, r) => (addsUp(cols, r.v) === true ? 100 : 0) + Object.keys(r.v).length;
/** Two readings of the same screenshot → one: per team the row that adds up (or has more cells) wins,
 *  cells it missed come from the other. Rows that still don't add up are marked check: true. */
export function mergeStandings(a, b) {
  const base = a.length >= b.length ? a : b, other = base === a ? b : a;
  return base.map((g, gi) => {
    const og = other.find((o) => o.cols.join() === g.cols.join() && o.name === g.name) || other[gi];
    const by = new Map(og && og.cols.join() === g.cols.join() ? og.rows.map((r) => [key(r.team), r]) : []);
    const rows = g.rows.map((r) => {
      const o = by.get(key(r.team));
      const [p, q] = !o || score(g.cols, r) >= score(g.cols, o) ? [r, o] : [o, r];
      const m = { rank: p.rank ?? (q ? q.rank : null), team: p.team, v: { ...(q ? q.v : {}), ...p.v } };
      return addsUp(g.cols, m.v) === false ? { ...m, check: true } : m;
    });
    return { ...g, rows };
  });
}

/** Reads a standings screenshot twice (two layout modes; each misses different things) and merges. */
export async function readStandingsImage(image, onProgress) {
  const one = wordsToStandings(await readImageWords(image, (p) => onProgress && onProgress(p / 2), '6'));
  const two = wordsToStandings(await readImageWords(image, (p) => onProgress && onProgress(0.5 + p / 2), '4'));
  return mergeStandings(one, two);
}
