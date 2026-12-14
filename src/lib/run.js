// Running programs for private clients (Josh, 2026-12-14): pure helpers for the month calendar,
// weekly kilometres, and time/pace maths. Dates are 'YYYY-MM-DD' strings in local time.

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return isoDay(d); };
/** The Monday of the week holding this day. */
export const mondayOf = (s) => { const d = parseDay(s); return addDays(s, -((d.getDay() + 6) % 7)); };

/** The weeks (Mon–Sun) that cover a month: [[7 days], ...]; month is 'YYYY-MM'. */
export function monthWeeks(month) {
  const first = month + '-01', last = isoDay(new Date(+month.slice(0, 4), +month.slice(5, 7), 0));
  const out = [];
  for (let w = mondayOf(first); w <= last; w = addDays(w, 7)) out.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
  return out;
}
export const shiftMonth = (month, n) => { const d = new Date(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

const km = (v) => (v === null || v === undefined || v === '' || isNaN(+v) ? 0 : +v);
/** Weekly kilometres: planned = the coach's planned km for every session that week (changes as
 *  sessions are added, moved or removed); completed = the distance the athlete logged on sessions
 *  marked completed (their planned km when they left the distance blank). */
export function weekTotals(runs, monday) {
  const end = addDays(monday, 6);
  const wk = runs.filter((r) => r.day >= monday && r.day <= end);
  const planned = wk.reduce((a, r) => a + km(r.planned_km), 0);
  const done = wk.filter((r) => r.completed === true);
  const completed = done.reduce((a, r) => a + (km(r.distance_km) || km(r.planned_km)), 0);
  return { planned: round(planned), completed: round(completed), sessions: wk.length, done: done.length };
}
export const round = (x) => Math.round(x * 100) / 100;
export const fmtKm = (x) => (x ? String(round(x)).replace(/\.0+$/, '') : '0');

/** 'h:mm:ss', 'mm:ss' or plain minutes → seconds (null when it can't be read). */
export function toSeconds(s) {
  const t = String(s || '').trim(); if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(+t * 60);
  const p = t.split(':'); if (p.length < 2 || p.length > 3 || p.some((x) => !/^\d+$/.test(x))) return null;
  const n = p.map(Number); return n.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n[0] * 60 + n[1];
}
export function fmtDuration(sec) {
  if (sec === null || sec === undefined || !isFinite(sec)) return '';
  sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
/** Average pace 'm:ss' per km from a total time and a distance, or '' when either is missing. */
export function paceOf(time, dist) {
  const s = toSeconds(time), d = km(dist); if (!s || !d) return '';
  return fmtDuration(s / d);
}

/** A copy of sessions for pasting: no id or log, on a new day (keeping their order). */
export const copyRun = (r, day) => ({ day, sort: r.sort || 0, title: r.title || '', plan: r.plan || '', planned_km: r.planned_km ?? null, completed: null, rpe: null, time_total: '', avg_pace: '', distance_km: null, notes: '' });
/** Puts sessions on a day after the ones already there. */
export function placeOn(runs, list, day) {
  const top = runs.filter((r) => r.day === day).reduce((a, r) => Math.max(a, r.sort || 0), -1);
  return list.map((r, i) => ({ ...r, day, sort: top + 1 + i }));
}
/** A week's sessions pasted onto another week, same weekday each. */
export const copyWeek = (runs, fromMonday, toMonday) => {
  const gap = Math.round((parseDay(toMonday) - parseDay(fromMonday)) / 864e5);
  return runs.filter((r) => r.day >= fromMonday && r.day <= addDays(fromMonday, 6)).map((r) => copyRun(r, addDays(r.day, gap)));
};
