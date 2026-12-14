// Running program (Josh, 2026-12-14): a Monday–Sunday month calendar for a private client. The
// coach writes each session by hand, and can copy, cut and paste sessions or whole weeks, or drag
// a session to another day (hold Alt/Option while dropping to copy it). The athlete logs each
// session: completed, perceived effort (1–10), total time, average pace and distance. Each week
// shows its planned km (the coach's sessions) and completed km (the athlete's logs).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHub } from '../lib/hub.jsx';
import PageHead from '../components/PageHead.jsx';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import { isoDay, monthWeeks, shiftMonth, weekTotals, fmtKm, paceOf, copyRun, placeOn, copyWeek, parseDay } from '../lib/run.js';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthName = (m) => parseDay(m + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const dayName = (d) => parseDay(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const kmNum = (v) => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v);

export default function RunProgram() {
  const H = useHub(); const coach = H.isCoach;
  const today = isoDay(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [runs, setRuns] = useState(null);
  const [clip, setClip] = useState(null); // { runs: [...], cut: bool, week: monday | null }
  const [drag, setDrag] = useState(null); // { r, x, y, over, copy } while a session is dragged
  const dragRef = useRef(null), dragged = useRef(false);

  const load = useCallback(() => H.api.listRuns(H.teamId).then(setRuns).catch((e) => H.toast('Could not load the program: ' + e.message)), [H.api, H.teamId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const act = async (fn, msg) => { try { await fn(); if (msg) H.toast(msg); } catch (e) { H.toast('Could not save: ' + e.message); } await load(); };

  const weeks = useMemo(() => monthWeeks(month), [month]);
  const byDay = useMemo(() => { const m = {}; (runs || []).forEach((r) => (m[r.day] = m[r.day] || []).push(r)); Object.values(m).forEach((l) => l.sort((a, b) => (a.sort || 0) - (b.sort || 0))); return m; }, [runs]);

  const open = (r) => H.openDialog((c) => <RunDialog r={r} coach={coach} close={c}
    onSave={(x) => act(() => (coach ? H.api.saveRuns(H.teamId, [x]) : H.api.logRun(x)))}
    onDelete={(x) => act(() => H.api.deleteRuns([x.id]), 'Session deleted')}
    onClip={(x, cut) => { setClip({ runs: [x], cut, week: null }); H.toast(cut ? 'Cut: choose Paste on a day' : 'Copied: choose Paste on a day'); }} />);
  const add = (day) => open({ day, sort: ((byDay[day] || []).slice(-1)[0] || { sort: -1 }).sort + 1, title: '', plan: '', planned_km: null, completed: null, rpe: null, time_total: '', avg_pace: '', distance_km: null, notes: '' });

  const paste = (day) => {
    if (!clip || clip.week) return;
    const list = placeOn(runs, clip.cut ? clip.runs.map((r) => ({ ...r })) : clip.runs.map((r) => copyRun(r, day)), day);
    act(() => H.api.saveRuns(H.teamId, list), clip.cut ? 'Moved' : 'Pasted');
    if (clip.cut) setClip(null);
  };
  const pasteWeek = (monday) => {
    if (!clip || !clip.week) return;
    act(() => H.api.saveRuns(H.teamId, copyWeek(runs, clip.week, monday)), 'Week pasted');
  };
  const drop = (r, day, copy) => {
    if (!day || (r.day === day && !copy)) return;
    act(() => H.api.saveRuns(H.teamId, placeOn(runs, [copy ? copyRun(r, day) : { ...r }], day)), copy ? 'Copied' : 'Moved');
  };
  // pointer drag (mouse, pen or touch): past a few pixels it becomes a drag; let go on a day to move
  // the session there, holding Alt/Option to copy it instead. Esc cancels.
  const down = (r) => (e) => {
    if (!coach || e.button !== 0) return;
    const st = { r, x0: e.clientX, y0: e.clientY, on: false };
    const dayAt = (ev) => { const el = document.elementFromPoint(ev.clientX, ev.clientY); const c = el && el.closest('[data-day]'); return c ? c.dataset.day : null; };
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', key); dragRef.current = null; setDrag(null); };
    const move = (ev) => {
      if (!st.on && Math.hypot(ev.clientX - st.x0, ev.clientY - st.y0) < 6) return;
      st.on = true; ev.preventDefault();
      setDrag({ r, x: ev.clientX, y: ev.clientY, over: dayAt(ev), copy: ev.altKey });
    };
    const up = (ev) => { const on = st.on, day = on && dayAt(ev); stop(); if (on) { dragged.current = true; setTimeout(() => { dragged.current = false; }, 0); drop(r, day, ev.altKey); } };
    const key = (ev) => { if (ev.key === 'Escape') stop(); };
    dragRef.current = st;
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', key);
  };
  const clearWeek = async (monday, n) => {
    if (!(await H.confirm('Clear this week?', `The ${n} session${n === 1 ? '' : 's'} in the week of ${dayName(monday)} will be deleted, with anything ${H.team.name} logged on them.`, 'Clear week'))) return;
    const end = weeks.find((w) => w[0] === monday)[6];
    act(() => H.api.deleteRuns(runs.filter((r) => r.day >= monday && r.day <= end).map((r) => r.id)), 'Week cleared');
  };

  const thisWeek = weekTotals(runs || [], weeks.flat().includes(today) ? weeks.find((w) => w.includes(today))[0] : weeks[0][0]);
  return <>
    <PageHead title="Running program" actions={<div className="rp-nav">
      <button className="btn sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
      <b>{monthName(month)}</b>
      <button className="btn sm" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</button>
      {month !== today.slice(0, 7) && <button className="btn sm" onClick={() => setMonth(today.slice(0, 7))}>Today</button>}</div>} />
    {clip && <div className="rp-clip"><Icon n="clipboard" /><span>{clip.week ? `Week of ${dayName(clip.week)} copied: choose Paste week on another week.` : `${clip.runs[0].title || 'Session'} ${clip.cut ? 'cut' : 'copied'}: choose Paste on a day.`}</span>
      <button className="btn sm" onClick={() => setClip(null)}>Cancel</button></div>}
    {runs === null ? <div className="loading">Loading…</div> : <div className="rp-cal" role="grid" aria-label={monthName(month)}>
      <div className="rp-row rp-headrow" role="row">{DOW.map((d) => <div key={d} className="rp-dow" role="columnheader">{d}</div>)}<div className="rp-dow" role="columnheader">Week (km)</div></div>
      {weeks.map((w) => { const t = weekTotals(runs, w[0]); const pct = t.planned ? Math.min(100, Math.round((t.completed / t.planned) * 100)) : t.completed ? 100 : 0;
        return <div key={w[0]} className="rp-row" role="row">
          {w.map((d) => <div key={d} role="gridcell" data-day={d} className={`rp-day ${d.slice(0, 7) !== month ? 'out' : ''} ${d === today ? 'today' : ''} ${drag && drag.over === d ? 'over' : ''}`}>
            <div className="rp-dnum"><span>{parseDay(d).getDate()}</span>
              {coach && <span className="rp-dact">{clip && !clip.week && <button className="btn xs" onClick={() => paste(d)} title="Paste here">Paste</button>}
                <button className="rp-add" onClick={() => add(d)} aria-label={`Add a session on ${dayName(d)}`} title="Add a session"><Icon n="plus" /></button></span>}</div>
            {(byDay[d] || []).map((r) => <button key={r.id} className={`rp-run ${r.completed === true ? 'done' : r.completed === false ? 'missed' : ''}  ${drag && drag.r.id === r.id ? 'dragging' : ''} ${coach ? 'grab' : ''}`} onClick={() => !dragged.current && open(r)}
              onPointerDown={down(r)} title={r.plan || r.title}>
              <span className="rp-st" aria-hidden="true">{r.completed === true ? '✓' : r.completed === false ? '✗' : ''}</span>
              <span className="rp-t">{r.title || (r.plan || '').split('\n')[0] || 'Session'}</span>
              {(r.completed === true && kmNum(r.distance_km) !== null ? <span className="rp-km">{fmtKm(r.distance_km)} km</span> : kmNum(r.planned_km) !== null && <span className="rp-km">{fmtKm(r.planned_km)} km</span>)}
            </button>)}
          </div>)}
          <div className="rp-week" role="gridcell">
            <div className="rp-tot"><span className="muted small">Planned</span><b>{fmtKm(t.planned)}</b></div>
            <div className="rp-tot"><span className="muted small">Completed</span><b>{fmtKm(t.completed)}</b></div>
            <div className="rp-bar" aria-label={`${pct}% of planned km`}><i style={{ width: pct + '%' }} /></div>
            <span className="muted small">{t.done}/{t.sessions} done</span>
            {coach && <div className="rp-wact">
              {t.sessions > 0 && <button className="btn xs" onClick={() => { setClip({ runs: [], cut: false, week: w[0] }); H.toast('Week copied'); }}>Copy week</button>}
              {clip && clip.week && clip.week !== w[0] && <button className="btn xs" onClick={() => pasteWeek(w[0])}>Paste week</button>}
              {t.sessions > 0 && <button className="btn xs" onClick={() => clearWeek(w[0], t.sessions)}>Clear</button>}</div>}
          </div>
        </div>; })}
    </div>}
    {drag && <div className="rp-ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>{drag.copy ? 'Copy: ' : ''}{drag.r.title || 'Session'}</div>}
    <p className="muted small">{coach ? 'Click + on a day to write a session. Drag a session to move it (hold Alt/Option to copy), or open it to copy or cut it, then Paste on another day. ' : 'Open a session to log it. '}
      Weekly km: Planned adds up the planned km of every session that week; Completed adds up the distance logged on completed sessions (their planned km if no distance was entered).
      {runs && runs.length > 0 && ` This week: ${fmtKm(thisWeek.completed)} of ${fmtKm(thisWeek.planned)} km.`}</p>
  </>;
}

function RunDialog({ r, coach, close, onSave, onDelete, onClip }) {
  const [f, setF] = useState(() => ({ ...r, planned_km: r.planned_km ?? '', distance_km: r.distance_km ?? '' }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const isNew = !r.id;
  const autoPace = paceOf(f.time_total, f.distance_km);
  const save = () => {
    if (coach && !f.title.trim() && !f.plan.trim()) return;
    onSave({ ...f, title: f.title.trim(), planned_km: kmNum(f.planned_km), distance_km: kmNum(f.distance_km), avg_pace: (f.avg_pace || '').trim() || autoPace });
    close();
  };
  const toggleDone = (v) => setF({ ...f, completed: f.completed === v ? null : v });
  return <Modal title={isNew ? 'New session' : coach ? 'Session' : f.title || 'Session'} wide onClose={close}
    actions={<>{coach && !isNew && <><button className="btn danger" onClick={() => { close(); onDelete(r); }}><Icon n="trash" /> Delete</button>
      <button className="btn" onClick={() => { close(); onClip(r, false); }}>Copy</button><button className="btn" onClick={() => { close(); onClip(r, true); }}>Cut</button><span className="spacer" /></>}
      <button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={save} disabled={coach && !f.title.trim() && !f.plan.trim()}>{isNew ? 'Add session' : 'Save'}</button></>}>
    {coach ? <>
      <label className="field"><span>Title</span><input className="input" value={f.title} onChange={set('title')} placeholder="e.g. Tempo run" autoFocus={isNew} /></label>
      <div className="row2">
        <label className="field"><span>Day</span><input className="input" type="date" value={f.day} onChange={(e) => e.target.value && setF({ ...f, day: e.target.value })} /></label>
        <label className="field"><span>Planned distance (km)</span><input className="input" type="number" inputMode="decimal" min="0" step="0.1" value={f.planned_km} onChange={set('planned_km')} placeholder="e.g. 8" /></label>
      </div>
      <label className="field"><span>Workout</span><textarea className="input" rows={5} value={f.plan} onChange={set('plan')} placeholder={'e.g. 2 km easy warm-up\n4 × 1 km @ 4:30/km, 2 min jog\n2 km cool-down'} /></label>
    </> : <div className="rp-plan"><div className="muted small">{dayName(f.day)}{kmNum(f.planned_km) !== null && ` · ${fmtKm(f.planned_km)} km planned`}</div>
      {f.plan ? <p>{f.plan}</p> : <p className="muted">No details written for this session.</p>}</div>}
    {!isNew && <fieldset className="rp-log"><legend>Session log{coach ? ' (filled in by the athlete)' : ''}</legend>
      <div className="field"><span>Completed</span><div className="seg" role="radiogroup">
        <button type="button" role="radio" aria-checked={f.completed === true} className={f.completed === true ? 'on' : ''} onClick={() => toggleDone(true)}>Yes</button>
        <button type="button" role="radio" aria-checked={f.completed === false} className={f.completed === false ? 'on' : ''} onClick={() => toggleDone(false)}>No</button></div></div>
      <div className="field"><span>Perceived effort (1–10)</span><div className="rp-rpe" role="radiogroup">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) =>
        <button type="button" key={n} role="radio" aria-checked={f.rpe === n} className={f.rpe === n ? 'on' : ''} onClick={() => setF({ ...f, rpe: f.rpe === n ? null : n })}>{n}</button>)}</div></div>
      <div className="rp-log3">
        <label className="field"><span>Time total</span><input className="input" value={f.time_total} onChange={set('time_total')} placeholder="h:mm:ss" /></label>
        <label className="field"><span>Distance covered (km)</span><input className="input" type="number" inputMode="decimal" min="0" step="0.01" value={f.distance_km} onChange={set('distance_km')} placeholder="e.g. 8.2" /></label>
        <label className="field"><span>Average pace (/km)</span><input className="input" value={f.avg_pace} onChange={set('avg_pace')} placeholder={autoPace || 'm:ss'} /></label>
      </div>
      {autoPace && !f.avg_pace && <div className="hint">Pace from time and distance: {autoPace} /km (saved if you leave it blank).</div>}
      <label className="field"><span>Note</span><input className="input" value={f.notes || ''} onChange={set('notes')} placeholder="How did it feel?" /></label>
    </fieldset>}
  </Modal>;
}
