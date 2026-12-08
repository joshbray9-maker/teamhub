// Master schedule (team view): every team in this team's organization on one week, drawn on an
// hourly grid: each game, practice, event and gym day is a block as long as it lasts (one hour
// when it has no end time), coloured by team, side by side where they overlap. Gym days take
// their time from S&C, else the organization's rotation (BCS); anything without a time sits in
// "No time" at the top. Coaches change it by hand: drag a block to another time or day, click it
// to retime or remove it, or click an empty hour to add gym, a practice or an event there.
import { useEffect, useRef, useState } from 'react';
import { useHub } from '../lib/hub.jsx';
import { fmtDate, fmtTime, fromISO, todayISO, MON, DOW, ORG_PAL, store } from '../lib/util.js';
import { mondayOf, addDays, INT } from '../lib/sc.js';
import { orgSlots, weekItems, weekGrid, gymWrites, fmtSpan, dayLanes, hourRange, toHHMM } from '../lib/slots.js';
import { FREQS, MAX_REPEATS, repeatDates, laterLike, usedThemes } from '../lib/repeat.js';
import { readScheduleImage, gridMonday, gridSessions } from '../lib/ocrSchedule.js';
import { IBadge } from './SC.jsx';
import PageHead from '../components/PageHead.jsx';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';

const KINDS = [['game', 'Games'], ['practice', 'Practices'], ['gym', 'Gym'], ['event', 'Events']];
const short = (d) => `${MON[fromISO(d).getMonth()]} ${fromISO(d).getDate()}`;

export default function MasterWeek() {
  const H = useHub(); const org = H.orgOf(H.team), teams = H.orgTeams(H.team.org_id), today = todayISO();
  const [data, setData] = useState(null), [mk, setMk] = useState(() => mondayOf(today));
  const [off, setOff] = useState(() => { try { return new Set(JSON.parse(store.get('masterOff:' + H.team.org_id) || '[]')); } catch { return new Set(); } });
  const load = () => H.api.loadOrgData(teams.map((t) => t.id)).then(setData).catch((e) => { setData((d) => d || {}); H.toast('Could not load the schedule: ' + e.message); });
  useEffect(() => { load(); }, [H.team.org_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const flip = (k) => { const s = new Set(off); s.has(k) ? s.delete(k) : s.add(k); store.set('masterOff:' + H.team.org_id, JSON.stringify([...s])); setOff(s); };
  // cells show "U16 Hockey" rather than "BCS U16 Hockey": the org is already in the heading
  const strip = (n) => { const o = org ? org.name.trim() : ''; return o && n.toLowerCase().startsWith(o.toLowerCase() + ' ') ? n.slice(o.length + 1) : n; };
  const slots = orgSlots(org), colorOf = (t) => ORG_PAL[teams.findIndex((x) => x.id === t.id) % ORG_PAL.length];
  // a block that was just dragged shows at its new spot until the save and reload finish
  const [moved, setMoved] = useState({});
  const all = data ? weekItems(teams, data, mk, colorOf, org) : [];
  const items = all.filter((x) => !off.has(x.tid) && !off.has(x.kind)).map((x) => (moved[x.key] ? { ...x, ...moved[x.key] } : x));
  const g = weekGrid(items, slots, mk);
  const ctx = { teams, org, slots, data, themes: data ? usedThemes(teams, data) : [], strip, colorOf, done: async (tid) => { await load(); if (tid === H.team.id) H.reloadTeam().catch(() => {}); } };
  const openItem = (x) => H.openDialog((c) => <ItemDialog x={x} ctx={ctx} close={c} />);
  const addAt = (date, slot) => H.isCoach && H.openDialog((c) => <AddDialog date={date} time={slot ? slot[0] : ''} end={slot ? slot[1] : ''} ctx={ctx} close={c} />);
  // drag and drop: same length, new day and start time. Gym moves through the team's S&C calendar.
  const moveItem = async (x, date, time, end) => {
    // a team has one S&C day per date: don't drop a gym block on a day that already has its gym
    if (x.kind === 'gym' && date !== x.date && all.some((y) => y.kind === 'gym' && y.tid === x.tid && y.date === date)) {
      H.toast(`${strip(x.team)} already has gym on ${fmtDate(date)}. Open it to change that one first.`); return;
    }
    setMoved((m) => ({ ...m, [x.key]: { date, time, end } }));
    try {
      if (x.kind === 'gym') { const team = teams.find((t) => t.id === x.tid); for (const [d, v] of gymWrites(x, { date, time, end, theme: x.sc ? x.title : '', intensity: x.intensity }, org, team)) await H.api.saveScDay(x.tid, d, v); }
      else await H.api.saveEvents(x.tid, [{ ...x.ev, date, time, end_time: end }]);
      H.toast(`${strip(x.team)} moved to ${fmtDate(date)}, ${fmtTime(time)}`);
    } catch (e) { H.toast(/permission|row-level|policy/i.test(e.message || '') ? 'You have view-only access for that team.' : 'Could not move it. ' + e.message); }
    await ctx.done(x.tid);
    setMoved((m) => { const n = { ...m }; delete n[x.key]; return n; });
  };
  return <>
    <PageHead title="Master schedule" actions={<>{H.isCoach && <button className="btn" disabled={!data} onClick={() => H.openDialog((c) => <ShotDialog mk={mk} ctx={ctx} close={c} onWeek={setMk} />)}><Icon n="plus" /> From screenshot</button>}
      <button className="btn" onClick={() => window.print()}><Icon n="clipboard" /> Print</button></>} />
    <div className="mw-bar no-print">
      <div className="tchips" role="group" aria-label="Show teams">{teams.map((t) => <button key={t.id} className={`tchip ${off.has(t.id) ? 'off' : ''}`} onClick={() => flip(t.id)} aria-pressed={!off.has(t.id)}><i style={{ background: colorOf(t) }} /><span>{t.name}</span></button>)}</div>
      <div className="tchips" role="group" aria-label="Show">{KINDS.map(([k, l]) => <button key={k} className={`tchip ${off.has(k) ? 'off' : ''}`} onClick={() => flip(k)} aria-pressed={!off.has(k)}><span className={`mw-kind ${k}`} /><span>{l}</span></button>)}</div>
    </div>
    <section className="card">
      <div className="card-head"><div><h2>Week of {short(mk)} – {short(addDays(mk, 6))}</h2>
        <span className="muted small">{org ? org.name : ''}{H.isCoach ? ' · drag a block to move it, click it to change it, or click an empty hour to add one' : ''}</span></div>
        <div className="cal-nav no-print"><button className="icon-btn" onClick={() => setMk(addDays(mk, -7))} aria-label="Previous week"><Icon n="chevl" /></button>
          <button className="btn sm ghost" onClick={() => setMk(mondayOf(today))}>This week</button>
          <button className="icon-btn" onClick={() => setMk(addDays(mk, 7))} aria-label="Next week"><Icon n="chev" /></button></div></div>
      {!data ? <div className="loading">Loading…</div> : <WeekTimes days={g.days} items={items} today={today} coach={H.isCoach} me={H.team.id} strip={strip}
        onOpen={openItem} onAdd={(d, t, e) => addAt(d, [t, e])} onMove={moveItem} />}
      {data && !items.length && <p className="muted small" style={{ margin: '10px 0 0' }}>Nothing scheduled this week for the teams shown.</p>}
      <p className="muted small mw-foot">Gym days come from each team's S&C calendar; a gym day without its own time uses the organization's rotation{org && /bcs/i.test(org.slug || org.name) ? ' (Mon: basketball 3:30, U18 4:45, U16 6:00 · Tue & Wed: U16 3:30, U18 4:45, basketball 6:00)' : ''}. Changes made here save to that team's S&C calendar or schedule.</p>
    </section>
  </>;
}

/* Time: one of the slots (its start and end), or any interval set by hand (end optional). */
export function TimePick({ time, end = '', set, slots }) {
  const ss = slots || [], isSlot = (t, e) => ss.some(([a, b]) => a === t && (!e || e === b));
  const [custom, setCustom] = useState(!!time && !isSlot(time, end));
  return <div className="sc-time">
    <select className="select" value={custom ? 'custom' : time} onChange={(e) => { const v = e.target.value; if (v === 'custom') { setCustom(true); return; } setCustom(false); const s = ss.find(([a]) => a === v); set(v, s ? s[1] : ''); }} aria-label="Time slot">
      <option value="">No set time</option>{ss.map(([a, b]) => <option key={a} value={a}>{fmtTime(a)} – {fmtTime(b)}</option>)}<option value="custom">Custom time…</option></select>
    {custom && <span className="sc-span"><input type="time" className="input" value={time} onChange={(e) => set(e.target.value, end)} aria-label="Start time" />
      <span className="muted small">to</span><input type="time" className="input" value={end} onChange={(e) => set(time, e.target.value)} aria-label="End time" /></span>}</div>;
}
/** A toast message when an interval is backwards, else ''. */
export const spanError = (time, end) => (time && end && end <= time ? 'The end time has to be after the start time.' : '');

const HR = 48;   // pixels per hour
/** The hourly week: a column per day, blocks as long as each item lasts. Coaches drag blocks
 *  (15-minute steps, any day of the week); games come from the league and stay where they are. */
function WeekTimes({ days, items, today, coach, me, strip, onOpen, onAdd, onMove }) {
  const [drag, setDrag] = useState(null), cols = useRef([]);
  const [h0, h1] = hourRange(items);
  const byDay = days.map((d) => items.filter((x) => x.date === d));
  const can = (x) => coach && x.kind !== 'game';
  const top = (m) => ((m - h0 * 60) / 60) * HR;
  const down = (e, x, s, end, di) => {
    if (!can(x) || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x, di0: di, s0: s, len: end - s, px: e.clientX, py: e.clientY, di, s, moved: false });
  };
  const move = (e) => {
    if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.px, e.clientY - drag.py) < 5)) return;
    const s = Math.min(Math.max(h0 * 60, drag.s0 + Math.round(((e.clientY - drag.py) / HR) * 4) * 15), h1 * 60 - 15);
    const di = cols.current.findIndex((c) => { if (!c) return false; const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; });
    setDrag({ ...drag, moved: true, s, di: di >= 0 ? di : drag.di });
  };
  const up = () => {
    if (!drag) return; const d = drag; setDrag(null);
    if (!d.moved) { onOpen(d.x); return; }
    if (d.di !== d.di0 || d.s !== d.s0) onMove(d.x, days[d.di], toHHMM(d.s), d.x.end ? toHHMM(d.s + d.len) : '');
  };
  const block = (x, extra = {}) => <>
    <span className="mw-team" style={{ color: x.color }}>{strip(x.team)}</span>
    <span className="mw-title"><span className={`mw-kind ${x.kind}`} />{x.title}</span>
    {x.time && <span className="mw-when">{extra.when || fmtSpan(x.time.slice(0, 5), x.end)}</span>}</>;
  const tint = (x) => ({ borderLeftColor: x.color, background: `color-mix(in oklab, ${x.color} 16%, var(--surface))` });
  const untimed = byDay.map((l) => l.filter((x) => !x.time));
  const hours = []; for (let h = h0; h < h1; h++) hours.push(h);
  return <div className="tbl-wrap"><div className="mwt">
    <div className="mwt-row mwt-head"><div />{days.map((d) => <div key={d} className={d === today ? 'today' : ''}>{DOW[fromISO(d).getDay()]} <b>{fromISO(d).getDate()}</b></div>)}</div>
    {untimed.some((l) => l.length) && <div className="mwt-row mwt-allday"><div className="mwt-lab">No time</div>{untimed.map((l, i) => <div key={i} className={days[i] === today ? 'today' : ''}>
      {l.map((x) => <button type="button" key={x.key} className={`mw-item ${x.kind} ${x.tid === me ? 'me' : ''}`} style={tint(x)} onClick={() => onOpen(x)} title={[x.team, x.title].join(' · ')}>{block(x)}</button>)}</div>)}</div>}
    <div className="mwt-row mwt-body" style={{ height: (h1 - h0) * HR, '--hr': HR + 'px' }}>
      <div className="mwt-hours">{hours.map((h) => <span key={h} style={{ top: (h - h0) * HR }}>{fmtTime(toHHMM(h * 60))}</span>)}</div>
      {days.map((d, i) => <div key={d} ref={(el) => { cols.current[i] = el; }} className={`mwt-col ${d === today ? 'today' : ''} ${coach ? 'mw-edit' : ''}`}
        onClick={(e) => { if (!coach || e.target !== e.currentTarget) return; const h = h0 + Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / HR); onAdd(d, toHHMM(h * 60), toHHMM(Math.min(h + 1, 24) * 60 - (h === 23 ? 1 : 0))); }}>
        {dayLanes(byDay[i]).map(({ x, s, e, lane, lanes }) => {
          const from = drag && drag.moved && drag.x.key === x.key;
          return <button type="button" key={x.key} className={`mw-item mwt-item ${x.kind} ${x.tid === me ? 'me' : ''} ${can(x) ? 'drag' : ''} ${from ? 'from' : ''}`}
            style={{ ...tint(x), top: top(s) + 1, height: Math.max(20, ((e - s) / 60) * HR - 2), left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}
            onPointerDown={(ev) => down(ev, x, s, e, i)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}
            onClick={(ev) => { if (!can(x) || ev.detail === 0) onOpen(x); }}
            title={[x.team, x.title, fmtSpan(x.time.slice(0, 5), x.end), x.venue].filter(Boolean).join(' · ') + (can(x) ? ' · drag to move' : '')}>{block(x)}</button>;
        })}
        {drag && drag.moved && drag.di === i && <div className={`mw-item mwt-item mwt-ghost ${drag.x.kind}`} style={{ ...tint(drag.x), top: top(drag.s) + 1, height: Math.max(20, (drag.len / 60) * HR - 2), left: 2, width: 'calc(100% - 4px)' }}>
          {block(drag.x, { when: fmtSpan(toHHMM(drag.s), drag.x.end ? toHHMM(drag.s + drag.len) : '') })}</div>}
      </div>)}
    </div>
  </div></div>;
}

function ItemDialog({ x, ctx, close }) {
  const H = useHub(); const team = ctx.teams.find((t) => t.id === x.tid);
  const [date, setDate] = useState(x.date), [time, setTime] = useState((x.time || '').slice(0, 5)), [end, setEnd] = useState(x.end || ''), [title, setTitle] = useState(x.kind === 'gym' && !x.sc ? '' : x.title);
  const [k, setK] = useState(x.intensity || ''), [all, setAll] = useState(false);
  const later = H.isCoach && x.kind !== 'game' ? laterLike(x, ctx.data[x.tid] || {}) : [], many = later.length > 1;
  const setSpan = (t, e) => { setTime(t); setEnd(e); };
  const run = async (fn) => { if (spanError(time, end)) { H.toast(spanError(time, end)); return; } close(); try { await fn(); H.toast('Schedule updated'); } catch (e) { H.toast(/permission|row-level|policy/i.test(e.message || '') ? 'You have view-only access for that team.' : 'Could not save. ' + e.message); } await ctx.done(x.tid); };
  // with "later ones too", every match moves by the same number of days and takes the new title/time
  const shift = Math.round((fromISO(date) - fromISO(x.date)) / 864e5);
  const gym = (change) => run(async () => {
    const its = all && many ? later.map(([d, sc]) => ({ ...x, date: d, sc })) : [x];
    if (shift > 0) its.reverse(); // so a move never lands on a day that is about to be vacated
    for (const it of its) for (const [d, v] of gymWrites(it, change && { ...change, date: addDays(it.date, shift) }, ctx.org, team)) await H.api.saveScDay(x.tid, d, v);
  });
  const ev = (del) => run(async () => {
    const evs = all && many ? later : [x.ev];
    if (del) { for (const v of evs) await H.api.deleteEvent(v.id); return; }
    await H.api.saveEvents(x.tid, evs.map((v) => ({ ...v, date: addDays(v.date, shift), time, end_time: end, title: title.trim() || v.title })));
  });
  const head = <div className="tchips"><span className="tchip"><i style={{ background: x.color }} /><span>{x.team}</span></span></div>;
  if (x.kind === 'game' || !H.isCoach) return <Modal title={x.kind === 'game' ? 'Game' : x.kind === 'gym' ? 'Gym' : x.kind === 'practice' ? 'Practice' : 'Event'} onClose={close} actions={<button className="btn" onClick={close}>Close</button>}>
    {head}<dl className="kv"><dt>What</dt><dd>{x.title}</dd><dt>Date</dt><dd>{fmtDate(x.date, true)}</dd><dt>Time</dt><dd>{x.time ? fmtSpan(x.time, x.end) : 'Not set'}</dd>{x.venue && <><dt>Where</dt><dd>{x.venue}</dd></>}</dl>
    {x.kind === 'game' && H.isCoach && <p className="muted small">Games come from the team's schedule and league sync; change them on that team's Home page.</p>}
  </Modal>;
  const isGym = x.kind === 'gym';
  return <Modal title={isGym ? 'Gym' : x.kind === 'practice' ? 'Practice' : 'Event'} onClose={close}
    actions={<><button className="btn danger" onClick={() => (isGym ? gym(null) : ev(true))}><Icon n="trash" /> {all && many ? `Remove ${later.length}` : 'Remove'}</button><span className="spacer" /><button className="btn" onClick={close}>Cancel</button>
      <button className="btn primary" onClick={() => (isGym ? gym({ date, time, end, theme: title, intensity: k }) : ev(false))}>{all && many ? `Save ${later.length}` : 'Save'}</button></>}>
    {head}
    {isGym ? <ThemePick theme={title} setTheme={setTitle} k={k} setK={setK} themes={ctx.themes} /> : <label className="field"><span>Title</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>}
    <div className="row2"><label className="field"><span>Date</span><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value || x.date)} /></label>
      <div className="field"><span>Time</span><TimePick time={time} end={end} set={setSpan} slots={ctx.slots} /></div></div>
    {many && <label className="mw-check"><input type="checkbox" className="cb" checked={all} onChange={(e) => setAll(e.target.checked)} /> <span>Also change or remove the {later.length - 1} later {later.length === 2 ? 'one' : 'ones'} like this (same {isGym ? 'theme' : 'title'} and time, through {fmtDate(isGym ? later[later.length - 1][0] : later[later.length - 1].date)})</span></label>}
    {isGym && x.rot && !(x.sc && x.sc.time) && <p className="muted small">Placed by the rotation ({fmtTime(x.rot)} on {DOW[fromISO(x.date).getDay()]}). Saving keeps this day's time even if the rotation changes.</p>}
    {isGym && <p className="muted small">Saves to {x.team}'s S&C calendar. Remove marks the day off there.</p>}
  </Modal>;
}

/* Day theme: free text with the themes already used across the organization one tap away, and
 * the S&C intensity colour. */
function ThemePick({ theme, setTheme, k, setK, themes }) {
  const q = theme.trim().toLowerCase(), shown = themes.filter((t) => t.toLowerCase() !== q && (!q || t.toLowerCase().includes(q))).slice(0, 10);
  return <>
    <label className="field"><span>Day theme (optional)</span><input className="input" value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="e.g. Brick 1, Regen, Supercharge" /></label>
    {shown.length > 0 && <div className="mw-themes" role="group" aria-label="Themes already used">{shown.map((t) => <button type="button" key={t} className="tchip" onClick={() => setTheme(t)}>{t}</button>)}</div>}
    <div className="field"><span>Intensity</span><div className="iseg">{INT.filter((i) => i.k !== 'off' && i.k !== 'game').map((i) => <button type="button" key={i.k} className={k === i.k ? 'on' : ''} aria-pressed={k === i.k} onClick={() => setK(i.k)}><IBadge k={i.k} />{i.label}</button>)}</div></div>
  </>;
}

const DAYS_MON = [1, 2, 3, 4, 5, 6, 0];
/* Repeat rule: how often, which weekdays (weekly), and until when. */
function RepeatPick({ start, rule, set }) {
  const n = repeatDates(start, rule).length, wk = rule.freq === 'weekly' || rule.freq === 'biweekly';
  const days = rule.days.length ? rule.days : [fromISO(start).getDay()];
  const flip = (d) => { const s = new Set(days); s.has(d) ? s.size > 1 && s.delete(d) : s.add(d); set({ ...rule, days: [...s] }); };
  return <div className="mw-repeat">
    <div className="row2"><label className="field"><span>Repeat</span><select className="select" value={rule.freq} onChange={(e) => set({ ...rule, freq: e.target.value, until: rule.until || addDays(start, 27) })}>{FREQS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {rule.freq !== 'none' && <label className="field"><span>Until</span><input type="date" className="input" value={rule.until} min={start} onChange={(e) => set({ ...rule, until: e.target.value })} /></label>}</div>
    {wk && <div className="field"><span>On</span><div className="mw-days" role="group" aria-label="Repeat on">{DAYS_MON.map((d) => <button type="button" key={d} className={days.includes(d) ? 'on' : ''} aria-pressed={days.includes(d)} onClick={() => flip(d)}>{DOW[d]}</button>)}</div></div>}
    {rule.freq !== 'none' && <p className="muted small" style={{ margin: 0 }}>{n} {n === 1 ? 'date' : 'dates'}{n >= MAX_REPEATS ? ` (the most at once is ${MAX_REPEATS})` : ''}{rule.until && rule.until < start ? ' · the end date is before the start' : ''}</p>}
  </div>;
}

function AddDialog({ date: d0, time: t0, end: e0, ctx, close }) {
  const H = useHub();
  const [tid, setTid] = useState(H.team.id), [kind, setKind] = useState('gym'), [date, setDate] = useState(d0), [time, setTime] = useState(t0), [end, setEnd] = useState(e0), [title, setTitle] = useState('');
  const [k, setK] = useState(''), [rule, setRule] = useState({ freq: 'none', days: [], until: '' });
  const dates = repeatDates(date, rule);
  const save = async () => {
    if (kind !== 'gym' && !title.trim()) { H.toast('Add a title.'); return; }
    if (spanError(time, end)) { H.toast(spanError(time, end)); return; }
    if (rule.freq !== 'none' && (!rule.until || rule.until < date)) { H.toast('Pick an end date for the repeat.'); return; }
    close();
    try {
      if (kind === 'gym') for (const d of dates) { const x = ((ctx.data[tid] || {}).sc || {})[d] || {}; await H.api.saveScDay(tid, d, { ...x, theme: title.trim() || x.theme || 'Gym', intensity: k || (x.intensity === 'off' || x.intensity === 'game' ? '' : x.intensity || ''), time, end }); }
      else await H.api.saveEvents(tid, dates.map((d) => ({ date: d, time, end_time: end, title: title.trim(), kind, location: '' })));
      H.toast(dates.length > 1 ? `Added ${dates.length} to the schedule` : 'Added to the schedule');
    } catch (e) { H.toast(/permission|row-level|policy/i.test(e.message || '') ? 'You have view-only access for that team.' : 'Could not save. ' + e.message); }
    await ctx.done(tid);
  };
  return <Modal title="Add to the schedule" onClose={close} actions={<><button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={save}>{dates.length > 1 ? `Add ${dates.length}` : 'Add'}</button></>}>
    <div className="row2"><label className="field"><span>Team</span><select className="select" value={tid} onChange={(e) => setTid(e.target.value)}>{ctx.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label className="field"><span>What</span><select className="select" value={kind} onChange={(e) => setKind(e.target.value)}><option value="gym">Gym</option><option value="practice">Practice</option><option value="event">Event</option></select></label></div>
    {kind === 'gym' ? <ThemePick theme={title} setTheme={setTitle} k={k} setK={setK} themes={ctx.themes} />
      : <label className="field"><span>Title</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'practice' ? 'e.g. Practice' : 'e.g. Team meeting'} /></label>}
    <div className="row2"><label className="field"><span>{rule.freq === 'none' ? 'Date' : 'Starts'}</span><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value || d0)} /></label>
      <div className="field"><span>Time</span><TimePick time={time} end={end} set={(t, e) => { setTime(t); setEnd(e); }} slots={ctx.slots} /></div></div>
    <RepeatPick start={date} rule={rule} set={setRule} />
    {kind === 'gym' && <p className="muted small">Saves to that team's S&C calendar{dates.length > 1 ? ' for each date' : ' for the day'}.</p>}
  </Modal>;
}

/* A screenshot of a weekly schedule grid (days across, times down, team names in the cells) →
 * sessions to add. Read in this browser (nothing is uploaded); every row is shown to check and fix
 * before anything is saved. Gym rows go to the team's S&C calendar, practices and events to its
 * schedule. A row that's already on the master schedule (same team, day, kind and start) starts off. */
const SHOT_KINDS = [['practice', 'Practice'], ['gym', 'Gym'], ['event', 'Event']];
function ShotDialog({ mk: mk0, ctx, close, onWeek }) {
  const H = useHub();
  const [shot, setShot] = useState(null);   // { progress } while reading, then { grid }
  const [week, setWeek] = useState(mk0), [def, setDef] = useState('practice'), [rows, setRows] = useState([]);
  const build = (grid, mk) => {
    let n = 0;
    setRows(gridSessions(grid, mk, ctx.teams, ctx.org ? ctx.org.name : '', ctx.slots).flatMap((x) => (x.tids.length ? x.tids : ['']).map((tid) => ({ ...x, key: n++, tid, on: !!tid }))));
  };
  const readImage = async (file) => {
    if (!file || !/^image\//.test(file.type)) return;
    setShot({ progress: 0 });
    try {
      const grid = await readScheduleImage(file, (p) => setShot({ progress: p }));
      if (!grid || !grid.rows.length) { setShot(null); H.toast("Couldn't find a schedule grid in that screenshot. Include the row of day names (Mon, Tue…) and the times down the side, and take it at full size."); return; }
      const mk = gridMonday(grid.cols, mk0); setWeek(mk); setShot({ grid }); build(grid, mk);
    } catch (e) { setShot(null); H.toast('Could not read the screenshot. ' + e.message); }
  };
  const onPaste = (e) => { const f = [...((e.clipboardData && e.clipboardData.files) || [])].find((x) => /^image\//.test(x.type)); if (f) { e.preventDefault(); readImage(f); } };
  const onDrop = (e) => { const f = e.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) { e.preventDefault(); readImage(f); } };
  const moveWeek = (v) => { const m = mondayOf(v || week); const d = Math.round((fromISO(m) - fromISO(week)) / 864e5); setWeek(m); setRows((rs) => rs.map((r) => ({ ...r, date: addDays(r.date, d) }))); };
  const edit = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const kindOfRow = (r) => r.kind || def;
  // already on the master schedule: same team, day, kind and start time
  const have = (r) => { if (!r.tid || !r.date) return false; const k = kindOfRow(r);
    return weekItems(ctx.teams, ctx.data, mondayOf(r.date), () => '', ctx.org).some((x) => x.tid === r.tid && x.date === r.date && (x.kind === k || (k === 'event' && x.kind === 'event')) && (x.time || '').slice(0, 5) === r.time); };
  const todo = rows.filter((r) => r.on && r.tid && r.date && !have(r));
  const apply = async () => {
    const bad = todo.find((r) => spanError(r.time, r.end)); if (bad) { H.toast(spanError(bad.time, bad.end)); return; }
    close(); const tids = new Set();
    try {
      for (const r of todo) {
        tids.add(r.tid); const k = kindOfRow(r);
        if (k === 'gym') { const x = ((ctx.data[r.tid] || {}).sc || {})[r.date] || {}; await H.api.saveScDay(r.tid, r.date, { ...x, theme: r.title.trim() || x.theme || 'Gym', intensity: x.intensity === 'off' || x.intensity === 'game' ? '' : x.intensity || '', time: r.time, end: r.end }); }
      }
      const evs = {}; todo.filter((r) => kindOfRow(r) !== 'gym').forEach((r) => { (evs[r.tid] = evs[r.tid] || []).push({ date: r.date, time: r.time, end_time: r.end, title: r.title.trim() || (kindOfRow(r) === 'practice' ? 'Practice' : 'Event'), kind: kindOfRow(r), location: '' }); });
      for (const [tid, l] of Object.entries(evs)) await H.api.saveEvents(tid, l);
      H.toast(`Added ${todo.length} to the schedule`);
    } catch (e) { H.toast(/permission|row-level|policy/i.test(e.message || '') ? 'You have view-only access for one of those teams.' : 'Could not save. ' + e.message); }
    onWeek(week); for (const tid of tids) await ctx.done(tid);
  };
  const skipped = rows.filter((r) => r.on && r.tid && have(r)).length, noTeam = rows.filter((r) => !r.tid).length;
  return <Modal title="Add from a screenshot" wide onClose={close} actions={<><button className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={!todo.length} onClick={apply}>{todo.length ? `Add ${todo.length}` : 'Add'}</button></>}>
    <p className="muted small" style={{ margin: 0 }}>Take a screenshot of the week's schedule grid: the <b>day names across the top</b>, the <b>times down the side</b> and the <b>team names in the cells</b>. It's read in this browser; you'll check every row before anything is added.</p>
    <textarea className="input" rows="2" readOnly placeholder="Paste the screenshot here (Ctrl/Cmd + V) or drop it" onPaste={onPaste} onDragOver={(e) => e.preventDefault()} onDrop={onDrop} />
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <label className="btn sm"><Icon n="plus" /> Choose screenshot<input type="file" accept="image/*" hidden onChange={(e) => { readImage(e.target.files[0]); e.target.value = ''; }} /></label>
      {shot && shot.progress !== undefined && <span className="small muted">Reading screenshot… {Math.round(shot.progress * 100)}% (the first time takes a little longer)</span>}
    </div>
    {shot && shot.grid && <>
      <div className="row2">
        <label className="field"><span>Week of (Monday)</span><input type="date" className="input" value={week} onChange={(e) => moveWeek(e.target.value)} /></label>
        <label className="field"><span>Cells that don't say gym or practice are</span><select className="select" value={def} onChange={(e) => setDef(e.target.value)}>{SHOT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <div className="small" style={{ color: 'var(--warn)' }}>Read from a screenshot: check each day, time and team against the original and fix anything wrong right in the table.{noTeam ? ` ${noTeam} cell${noTeam === 1 ? '' : 's'} didn't match a team: pick one or leave it off.` : ''}{skipped ? ` ${skipped} already on the schedule (left off).` : ''}</div>
      {rows.length ? <div className="tbl-wrap st-shot"><table className="tbl">
        <thead><tr><th /><th>Day</th><th>Time</th><th>Team</th><th>What</th><th>Title</th><th>Read as</th></tr></thead>
        <tbody>{rows.map((r) => { const dup = have(r); return <tr key={r.key} className={r.on && r.tid && !dup ? '' : 'muted'}>
          <td><input type="checkbox" className="cb" checked={r.on && !!r.tid && !dup} disabled={!r.tid || dup} onChange={(e) => edit(r.key, { on: e.target.checked })} aria-label="Add this row" /></td>
          <td><input type="date" className="input st-date" value={r.date} onChange={(e) => edit(r.key, { date: e.target.value })} /></td>
          <td><span className="sc-span"><input type="time" className="input" value={r.time} onChange={(e) => edit(r.key, { time: e.target.value })} aria-label="Start" /><span className="muted small">to</span><input type="time" className="input" value={r.end} onChange={(e) => edit(r.key, { end: e.target.value })} aria-label="End" /></span></td>
          <td><select className="select st-team" value={r.tid} onChange={(e) => edit(r.key, { tid: e.target.value, on: !!e.target.value })}><option value="">Pick a team</option>{ctx.teams.map((t) => <option key={t.id} value={t.id}>{ctx.strip(t.name)}</option>)}</select></td>
          <td><select className="select" value={kindOfRow(r)} onChange={(e) => edit(r.key, { kind: e.target.value })}>{SHOT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
          <td><input className="input" value={r.title} placeholder={kindOfRow(r) === 'gym' ? 'Gym' : kindOfRow(r) === 'practice' ? 'Practice' : 'Event'} onChange={(e) => edit(r.key, { title: e.target.value })} /></td>
          <td className="small muted">{r.text}{dup && <span className="pill" style={{ marginLeft: 6 }}>Already there</span>}</td>
        </tr>; })}</tbody></table></div>
        : <div className="muted small">The grid was found but its cells are empty.</div>}
    </>}
  </Modal>;
}
