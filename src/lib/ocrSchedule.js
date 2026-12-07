// Screenshot of a weekly schedule grid (days across the top, times down the side, team names in
// the cells) → sessions for the master schedule. The words are read in the browser (readImageWords,
// nothing is uploaded); the grid is rebuilt from where each word sits: a line with at least 3 day
// names gives the columns, a time at the left starts a row, and lines under it without a time add
// to the same row (a cell written on two lines). Each cell is matched to the organization's teams
// by name. Nothing is saved here: the coach checks every row first.
import { toLines, readImageWords } from './ocrStats.js';
import { addDays } from './sc.js';

const mid = (w) => (w.x0 + w.x1) / 2;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// Monday = 0 … Sunday = 6, English and French, full or short
const DAYS = [['mon', 'monday', 'lun', 'lundi'], ['tue', 'tues', 'tuesday', 'mar', 'mardi'], ['wed', 'wednesday', 'mer', 'mercredi'],
  ['thu', 'thur', 'thurs', 'thursday', 'jeu', 'jeudi'], ['fri', 'friday', 'ven', 'vendredi'], ['sat', 'saturday', 'sam', 'samedi'], ['sun', 'sunday', 'dim', 'dimanche']];
export const dayOf = (s) => { const k = norm(s).replace(/[^a-z]/g, ''); const i = DAYS.findIndex((d) => d.includes(k)); return i >= 0 ? i : null; };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const FR_MONTHS = { janv: 0, fevr: 1, fev: 1, mars: 2, avr: 3, mai: 4, juin: 5, juil: 6, aout: 7, sept: 8, oct: 9, nov: 10, dec: 11 };
// "mar" is Tuesday in French as well as March: a day name never counts as a month
const monthOf = (s) => { const k = norm(s).replace(/[^a-z]/g, ''); if (k.length < 3 || dayOf(k) !== null) return null; if (k in FR_MONTHS) return FR_MONTHS[k]; const i = MONTHS.indexOf(k.slice(0, 3)); return i >= 0 ? i : null; };

const pad = (n) => String(n).padStart(2, '0');
// one clock time: "3:45", "3:45pm", "15h30", "4 PM", "16.00"
const ONE = /(\d{1,2})(?:\s*[:h.]\s*(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|am|pm|a|p)?(?![\d])/i;
const TIME_RX = /\b(\d{1,2})(?:\s*[:h.]\s*(\d{2})\s*(a\.?m\.?|p\.?m\.?)?|\s*(a\.?m\.?|p\.?m\.?))(?![\d])/i;
/** A time as HH:MM; a bare 1–6 is afternoon (school sessions), 7–11 morning. ap: 'a' | 'p' | ''. */
function hhmm(h, m, ap) {
  h = +h; m = +(m || 0); if (h > 23 || m > 59) return null;
  if (ap === 'p' && h < 12) h += 12; else if (ap === 'a' && h === 12) h = 0;
  else if (!ap && h >= 1 && h <= 6) h += 12;
  return `${pad(h)}:${pad(m)}`;
}
const TIME_WORD = /^([\d:.h–—-]+|to|à|[ap]\.?m\.?)$/i;
const apOf = (s) => (s ? s.toLowerCase()[0] : '');
/** "3:45 - 5:00 pm" → { time: '15:45', end: '17:00' }; one time → end ''; none → null. */
export function parseSpan(text) {
  const s = String(text || '').replace(/[–—]/g, '-').replace(/\s(?:to|à)\s/gi, ' - ');
  const m = TIME_RX.exec(s); if (!m) return null;
  const rest = s.slice(m.index + m[0].length), r = /^\s*-\s*/.test(rest) ? ONE.exec(rest.replace(/^\s*-\s*/, '')) : null;
  const ap1 = apOf(m[3] || m[4]), ap2 = r ? apOf(r[3]) : '';
  const time = hhmm(m[1], m[2], ap1 || ap2); if (!time) return null;
  const end = r ? hhmm(r[1], r[2], ap2 || ap1) : null;
  return { time, end: end && end > time ? end : '' };
}

/** Rebuild the grid: { cols: [{ day, dom, month }], rows: [{ time, end, cells: [text per column] }] }, or null. */
export function wordsToGrid(words) {
  const lines = toLines(words);
  let cols = null, left = 0, rows = [], cur = null;
  const colAt = (w) => { const x = mid(w); let bi = -1, bd = Infinity; cols.forEach((c, i) => { const d = Math.abs(c.x - x); if (d < bd) { bd = d; bi = i; } }); return bd < cols.gap * 0.75 ? bi : -1; };
  for (const l of lines) {
    if (!cols) {
      const ds = l.words.map((w) => ({ w, day: dayOf(w.text) })).filter((d) => d.day !== null);
      if (ds.length < 3 || new Set(ds.map((d) => d.day)).size < ds.length) continue;
      cols = ds.map((d) => ({ day: d.day, x: mid(d.w), x0: d.w.x0, dom: null, month: null }));
      const gaps = cols.slice(1).map((c, i) => c.x - cols[i].x); cols.gap = Math.min(...gaps);
      left = cols[0].x - cols.gap / 2;
      datesFrom(l.words.filter((w) => dayOf(w.text) === null), cols, colAt);
      continue;
    }
    // the time label: the time-like words at the start of the line, beginning left of the first column
    const lab = []; for (const w of l.words) { if ((lab.length ? w.x0 < cols[0].x - cols.gap * 0.25 : mid(w) < left) && TIME_WORD.test(w.text)) lab.push(w); else break; }
    const body = l.words.filter((w) => !lab.includes(w));
    const span = lab.length ? parseSpan(lab.map((w) => w.text).join(' ')) : null;
    if (span) { cur = { ...span, cells: cols.map(() => []) }; rows.push(cur); }
    else if (!cur) { datesFrom(l.words, cols, colAt); continue; }   // a date line under the day names
    for (const w of body) { const i = colAt(w); if (i >= 0) cur.cells[i].push(w.text); }
  }
  if (!cols) return null;
  return { cols: cols.map(({ day, dom, month }) => ({ day, dom, month })), rows: rows.map((r) => ({ ...r, cells: r.cells.map((c) => c.join(' ').trim()) })) };
}
// day-of-month (and month) written next to or under each day name: "Mon 8", "Dec 8", "8 déc", "12/8"
function datesFrom(ws, cols, colAt) {
  const by = cols.map(() => []); ws.forEach((w) => { const i = colAt(w); if (i >= 0) by[i].push(w.text); });
  by.forEach((ts, i) => {
    for (const t of ts) {
      const md = /^(\d{1,2})[/-](\d{1,2})$/.exec(t);
      if (md) { cols[i].month = +md[1] - 1; cols[i].dom = +md[2]; continue; }
      const mo = monthOf(t); if (mo !== null) { cols[i].month = mo; continue; }
      if (/^\d{1,2}(st|nd|rd|th|er)?$/i.test(t) && +t.replace(/\D/g, '') <= 31) cols[i].dom = +t.replace(/\D/g, '');
    }
  });
}

/** The Monday of the screenshot's week: the one near `base` whose dates fit the day-of-month
 *  numbers in the headings best (base itself when there are none). */
export function gridMonday(cols, base) {
  if (!cols.some((c) => c.dom)) return base;
  let best = base, bs = 0;
  for (let k = 0; k <= 52; k++) for (const s of k ? [k, -k] : [0]) {
    const mk = addDays(base, s * 7);
    const n = cols.reduce((a, c) => { if (!c.dom) return a; const d = new Date(addDays(mk, c.day) + 'T12:00'); return a + (d.getDate() === c.dom && (c.month === null || d.getMonth() === c.month) ? 1 : 0); }, 0);
    if (n > bs) { bs = n; best = mk; }
  }
  return best;
}

// ---------- teams ----------
const toks = (s) => norm(s).replace(/\bu\s*-?\s*(\d{2})\b/g, 'u$1').split(/[^a-z0-9]+/).filter(Boolean);
/** Each team's own words (its name minus the organization's): { id, words }. */
function teamWords(teams, orgName) {
  const o = new Set(toks(orgName));
  return teams.map((t) => ({ id: t.id, words: toks(t.name).filter((w) => !o.has(w)) }));
}
/** Teams a cell names, and what's left of it as the title: { tids, rest }. A team matches when
 *  all its own words are there, or one word only it has (e.g. "U16", "Basketball"). */
export function matchTeams(text, teams, orgName) {
  const tw = teamWords(teams, orgName), have = toks(text), set = new Set(have);
  const count = {}; tw.forEach((t) => t.words.forEach((w) => { count[w] = (count[w] || 0) + 1; }));
  const tids = tw.filter((t) => t.words.length && (t.words.every((w) => set.has(w)) || t.words.some((w) => count[w] === 1 && set.has(w)))).map((t) => t.id);
  const used = new Set([...toks(orgName), ...tw.filter((t) => tids.includes(t.id)).flatMap((t) => t.words)]);
  const rest = String(text).split(/\s+/).filter((w) => { const k = toks(w); return k.length && !k.every((x) => used.has(x)); }).join(' ').replace(/^[-–/&+,:|·\s]+|[-–/&+,:|·\s]+$/g, '').trim();
  return { tids, rest };
}

const GYM = /\b(gym|weights?|lift(ing)?|s\s*&\s*c|strength|muscu\w*|training room)\b/i;
const PRACTICE = /\b(practice|pratique|ice|glace|skate|court|field|terrain|on.ice)\b/i;
/** 'gym' | 'practice' | null from a cell's words. */
export const kindOf = (s) => (GYM.test(s) ? 'gym' : PRACTICE.test(s) ? 'practice' : null);

/** Grid → sessions: [{ date, time, end, tids, title, kind, text }], one per cell that has text.
 *  A row's end time: its own range, else the organization's slot that starts then, else the next row's start. */
export function gridSessions(grid, mk, teams, orgName, slots) {
  const out = [];
  grid.rows.forEach((r, ri) => {
    const nextT = (grid.rows.slice(ri + 1).find((x) => x.time > r.time) || {}).time || '';
    const slot = (slots || []).find(([a]) => a === r.time);
    r.cells.forEach((text, ci) => {
      if (!/[a-z]/i.test(text)) return;
      const own = parseSpan(text), time = own ? own.time : r.time, end = own ? own.end : r.end || (slot ? slot[1] : nextT);
      const clean = own ? text.replace(TIME_RX, '').replace(/^\s*[-–]\s*\S+/, '').trim() : text;
      const { tids, rest } = matchTeams(clean, teams, orgName);
      out.push({ date: addDays(mk, grid.cols[ci].day), time, end: end > time ? end : '', tids, title: rest, kind: kindOf(clean), text: clean });
    });
  });
  return out;
}

/** Reads a schedule screenshot twice (two layout modes) and keeps the grid with more filled cells. */
export async function readScheduleImage(image, onProgress) {
  const one = wordsToGrid(await readImageWords(image, (p) => onProgress && onProgress(p / 2), '6'));
  const two = wordsToGrid(await readImageWords(image, (p) => onProgress && onProgress(0.5 + p / 2), '11'));
  const n = (g) => (g ? g.rows.reduce((a, r) => a + r.cells.filter(Boolean).length, 0) * 10 + g.cols.filter((c) => c.dom).length : -1);
  return n(two) > n(one) ? two : one;
}
