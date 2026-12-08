// Athlete reports (admins + coaches): every rostered athlete; open one for their full testing
// history over a chosen time frame (this season, last 3 / 12 months, everything, or custom
// dates): a summary per test, a chart of each test against the team median, and every result by
// date. Print / PDF gives a one-athlete report to send out. Individual testing days count for the
// athlete; the team median only uses team testing (lib/testing.js athleteHistory). Edit testing
// opens the athlete's whole history as one grid to fix or add to in bulk (AthleteTesting.jsx).
// Below the testing, the athlete's self-assessments: check-in RPE and game-question averages with
// completion % (AssessSummary), then their game-by-game answers (SelfAssess.jsx).
// Athletes open the same report as "My report", but only when a coach switches it on, and only
// the parts switched on (What athletes see, below the athlete list): testing results, progress
// with the team median, self-assessments. The server hands them only their own data for those
// parts (my_report), with team medians only where 3+ athletes tested.
import { useEffect, useMemo, useState } from 'react';
import { useHub, useMetrics } from '../lib/hub.jsx';
import { fmtDate, todayISO } from '../lib/util.js';
import { athleteHistory, reportRange, testProfile, metricOrder, fmt } from '../lib/testing.js';
import { useRoster } from './Injury.jsx';
import PageHead from '../components/PageHead.jsx';
import Avatar from '../components/Avatar.jsx';
import Logo from '../components/Logo.jsx';
import Icon from '../components/Icon.jsx';
import AthleteTesting from './AthleteTesting.jsx';
import { PlayerFile } from './SelfAssess.jsx';
import AssessSummary, { useAssessData } from '../components/AssessSummary.jsx';
import { addDays } from '../lib/sc.js';

const PRESETS = [['season', 'This season'], ['3m', 'Last 3 months'], ['12m', 'Last 12 months'], ['all', 'All testing'], ['custom', 'Custom dates']];

export default function AthleteReports() {
  const H = useHub();
  return H.isAthlete ? <MyReport key={H.teamId} /> : <CoachReports />;
}

/** An athlete's own report: the parts their coach shares, nothing else. */
function MyReport() {
  const H = useHub(); const t = H.team;
  const [r, setR] = useState(null), [me, setMe] = useState(null);
  useEffect(() => {
    H.api.myReport(t.id).then(async (x) => { setR(x); if (x.on && x.player) { const ps = await H.api.listPlayers(t.id).catch(() => []); setMe(ps.find((p) => p.id === x.player) || { id: x.player, name: 'My report' }); } })
      .catch(() => setR({ on: false }));
  }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r || (r.on && !me && (r.results || r.progress || r.assess))) return <><PageHead title="My report" /><div className="loading">Loading…</div></>;
  if (!r.on || !(r.results || r.progress || r.assess)) return <><PageHead title="My report" /><section className="card"><p className="muted" style={{ margin: 0 }}>Your coach hasn't shared your report yet. When they do, your testing and self-assessments show up here.</p></section></>;
  return <Report p={me} tests={{ sessions: r.sessions || [], results: r.mine || [], teamFrom: r.team_from || null }} medians={r.medians || []} show={r} mine
    assess={r.assess ? { checkins: r.checkins || [], assess: r.assessments || [], qs: r.questions || null } : null} />;
}

/** Coaches: what athletes see of their own report. Off until switched on; each part on its own. */
const PARTS = [['results', 'Testing results', 'every testing day and its numbers'], ['progress', 'Progress', 'summary, best, change and charts with the team median'], ['assess', 'Self-assessments', 'their check-in RPE and game-question averages']];
function AthleteView() {
  const H = useHub(); const t = H.team;
  const [v, setV] = useState(null);
  useEffect(() => { H.api.getSetting(t.id, 'athlete_view').then((x) => setV(x || {})).catch(() => setV({})); }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return null;
  const put = (patch, msg) => {
    const old = v, n = { ...v, ...patch }; setV(n);
    H.api.saveSetting(t.id, 'athlete_view', n).then(() => H.toast(msg)).catch((e) => { setV(old); H.toast('Could not save. ' + e.message); });
  };
  const sw = (on, label, onClick, disabled) => <button type="button" role="switch" aria-checked={on} aria-label={label} className={`av-sw ${on ? 'on' : ''}`} disabled={disabled} onClick={onClick}><span className="av-knob" /><span className="av-state">{on ? 'View' : 'View off'}</span></button>;
  return <section className="card av-card">
    <div className="card-head"><div><h2>What athletes see</h2><span className="muted small">Athletes open <b>My report</b> in their menu. They only ever see their own results; the team median only shows where at least 3 athletes tested.</span></div>
      {sw(!!v.on, 'Athlete reports', () => put(v.on ? { on: false } : { on: true, ...(v.results === undefined ? { results: true, progress: true, assess: true } : {}) }, v.on ? 'Athletes can no longer see their report' : 'Athletes can now see their report'))}</div>
    <ul className="av-parts">{PARTS.map(([k, l, d]) => <li key={k} className={v.on ? '' : 'off'}><span><b>{l}</b><span className="muted small"> · {d}</span></span>
      {sw(!!v.on && !!v[k], l, () => put({ [k]: !v[k] }, `${l}: ${v[k] ? 'hidden from' : 'shown to'} athletes`), !v.on)}</li>)}</ul>
  </section>;
}

function CoachReports() {
  const H = useHub(); const t = H.team;
  const { roster, photos } = useRoster();
  const [tests, setTests] = useState(null), [pid, setPid] = useState(null), [q, setQ] = useState(''), [edit, setEdit] = useState(false);
  const [assess, loadAssess] = useAssessData();
  const load = () => H.api.listTests(t.id).then(setTests).catch((e) => { setTests((x) => x || { sessions: [], results: [] }); H.toast('Could not load testing: ' + e.message); });
  useEffect(() => { if (H.seesMed) load(); }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!H.seesMed) return <><PageHead title="Athlete reports" /><section className="card"><p className="muted" style={{ margin: 0 }}>Athlete reports are only visible to coaches, sports med and admins.</p></section></>;
  if (!roster || !tests) return <><PageHead title="Athlete reports" /><div className="loading">Loading…</div></>;
  const p = pid && roster.find((x) => x.id === pid);
  if (p && edit) return <AthleteTesting key={p.id} p={p} tests={tests} prof={testProfile(t, H.orgOf(t))} back={() => setEdit(false)} onSaved={load} />;
  if (p) return <Report p={p} photo={photos[p.photo]} tests={tests} reload={load} assess={assess} reloadAssess={loadAssess} back={() => setPid(null)} onEdit={() => setEdit(true)} />;
  const when = Object.fromEntries(tests.sessions.map((s) => [s.id, s.tested_on]));
  const stats = (id) => { const d = tests.results.filter((r) => r.player_id === id && when[r.session_id]).map((r) => when[r.session_id]).sort(); return { n: d.length, last: d[d.length - 1] }; };
  const list = roster.filter((x) => !q.trim() || `${x.num} ${x.name} ${x.position}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <>
    <PageHead title="Athlete reports" />
    <section className="card">
      <div className="card-head"><div><h2>Athletes</h2><span className="muted small">Open an athlete for their testing history and a printable report.</span></div>
        <input className="input ar-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, # or position" aria-label="Search athletes" /></div>
      {!roster.length ? <p className="muted small" style={{ margin: 0 }}>Add players in the Roster tab first.</p>
        : <ul className="ar-list">{list.map((x) => { const s = stats(x.id); return <li key={x.id}><button className="ar-item" onClick={() => setPid(x.id)}>
          <Avatar p={x} url={photos[x.photo]} size={40} />
          <span className="ar-who"><b>{x.num ? `#${x.num} ` : ''}{x.name}</b><span className="muted small">{[x.position, s.n ? `${s.n} testing day${s.n === 1 ? '' : 's'} · last ${fmtDate(s.last, true)}` : 'No testing yet'].filter(Boolean).join(' · ')}</span></span>
          <Icon n="chev" /></button></li>; })}</ul>}
    </section>
    {H.isCoach && <AthleteView />}
  </>;
}

const ALL = { results: true, progress: true, assess: true };
function Report({ p, photo, tests, assess, reloadAssess, back, onEdit, reload, show = ALL, medians = null, mine = false }) {
  const H = useHub(); const M = useMetrics(); const t = H.team; const prof = testProfile(t, H.orgOf(t)); const today = todayISO();
  const [preset, setPreset] = useState('season');
  // a coach changed one test result from a chart point: the athlete's other results that day stay
  const savePoint = (sid, k, v) => {
    const r = tests.results.find((x) => x.session_id === sid && x.player_id === p.id); const values = { ...(r ? r.values : {}) };
    if (v === '') delete values[k]; else values[k] = Number(v);
    H.api.saveTestResults(t.id, sid, [{ player_id: p.id, values }]).then(() => { H.toast('Saved'); reload(); }).catch((e) => H.toast('Could not save: ' + e.message));
  };
  const [custom, setCustom] = useState(() => reportRange('season', today, tests.teamFrom));
  const range = preset === 'custom' ? custom : reportRange(preset, today, tests.teamFrom);
  const h = useMemo(() => {
    const x = athleteHistory(tests.sessions, tests.results, tests.teamFrom, p.id, range.from, range.to, prof);
    if (!medians) return x;
    // an athlete only has their own results here: the team median comes from the server (3+ athletes)
    const inR = (d) => (!range.from || d >= range.from) && (!range.to || d <= range.to);
    return { ...x, tests: x.tests.map((y) => ({ ...y, team: medians.filter((m) => m.k === y.k && inR(m.tested_on)).map((m) => ({ date: m.tested_on, median: m.median })) })) };
  }, [tests, p.id, range.from, range.to, prof, medians]);
  const cols = metricOrder(prof).filter((k) => h.days.some((d) => d.values[k] !== undefined && d.values[k] !== null && d.values[k] !== ''));
  const span = range.from || range.to ? `${range.from ? fmtDate(range.from, true) : 'First test'} to ${range.to ? fmtDate(range.to, true) : 'today'}` : 'All testing';
  const pct = (c) => `${c > 0 ? '▲' : c < 0 ? '▼' : ''} ${Math.abs(c * 100).toFixed(1)}%`;
  return <>
    <PageHead title={mine ? 'My report' : 'Athlete reports'} actions={<>{back && <button className="btn" onClick={back}>← All athletes</button>}{H.isCoach && <button className="btn" onClick={onEdit}><Icon n="edit" /> Edit testing</button>}<button className="btn primary" onClick={() => window.print()}><Icon n="clipboard" /> Print / PDF</button></>} />
    <header className="print-only gp-head"><Logo t={t} cls="gp-logo" /><div className="gp-title"><div className="gp-team">{t.name}</div><div className="gp-meta">Athlete testing report · {span}</div></div><div className="gp-tag">Athlete report</div></header>
    <section className="card ar-head">
      <Avatar p={p} url={photo} size={72} />
      <div className="ar-id"><h2>{p.num ? `#${p.num} ` : ''}{p.name}</h2><span className="muted">{[p.position, t.name].filter(Boolean).join(' · ')}</span>
        <span className="small">{span} · {h.days.length} testing day{h.days.length === 1 ? '' : 's'}</span></div>
      <div className="ar-range no-print">
        <select className="select" value={preset} onChange={(e) => setPreset(e.target.value)} aria-label="Time frame">{PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {preset === 'custom' && <><input type="date" className="input" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" /><span className="muted small">to</span>
          <input type="date" className="input" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" /></>}
      </div>
    </section>
    {!(show.results || show.progress) ? null : !h.days.length ? <section className="card"><p className="muted" style={{ margin: 0 }}>{mine ? 'No testing in this time frame. Try ' : `No testing for ${p.name} in this time frame. Try `}<b>All testing</b>{mine ? '.' : <>, or add results with <b>Edit testing</b>.</>}</p></section> : <>
      {show.progress && <><section className="card ar-sec">
        <div className="card-head"><h2>Summary</h2><span className="muted small">Change: latest vs first in this time frame (up is better; a faster time counts as up)</span></div>
        <div className="tbl-wrap"><table className="tbl ar-sum"><thead><tr><th>Test</th><th className="num">First</th><th className="num">Latest</th><th className="num">Change</th><th className="num">Best</th><th className="num">Team median</th><th className="num">Tests</th></tr></thead>
          <tbody>{h.tests.map((x) => { const m = M[x.k], tm = x.team[x.team.length - 1]; return <tr key={x.k}>
            <td><b>{m.long}</b>{m.unit && <span className="muted small"> ({m.unit})</span>}</td>
            <td className="num tnum">{fmt(x.k, x.first.value)}<div className="muted small">{fmtDate(x.first.date)}</div></td>
            <td className="num tnum"><b>{fmt(x.k, x.latest.value)}</b><div className="muted small">{fmtDate(x.latest.date)}</div></td>
            <td className={`num tnum ${x.change === null ? '' : x.change > 0.0005 ? 'ws-up' : x.change < -0.0005 ? 'ws-down' : ''}`}>{x.change === null ? '—' : pct(x.change)}</td>
            <td className="num tnum">{x.best ? fmt(x.k, x.best.value) : '—'}</td>
            <td className="num tnum">{tm ? fmt(x.k, tm.median) : '—'}{tm && <div className="muted small">{fmtDate(tm.date)}</div>}</td>
            <td className="num tnum muted">{x.pts.length}</td></tr>; })}</tbody></table></div>
      </section>
      <div className="ar-charts">{h.tests.map((x) => <Chart key={x.k} x={x} m={M[x.k]} onSave={H.isCoach && !mine ? savePoint : null} />)}</div></>}
      {show.results && <section className="card ar-sec">
        <div className="card-head"><h2>All results</h2>{h.days.some((d) => d.individual) && <span className="muted small">* individual testing day</span>}</div>
        <div className="tbl-wrap"><table className="tbl ar-all"><thead><tr><th>Date</th>{cols.map((k) => <th key={k} className="num">{M[k].label}</th>)}</tr></thead>
          <tbody>{h.days.map((d, i) => <tr key={d.date + i}><td>{fmtDate(d.date, true)}{d.individual ? ' *' : ''}</td>{cols.map((k) => <td key={k} className={M[k].text ? '' : 'num tnum'}>{d.values[k] === undefined || d.values[k] === '' ? '–' : fmt(k, d.values[k])}</td>)}</tr>)}</tbody></table></div>
      </section>}
      {show.progress && <p className="muted small ar-foot">Team median: team testing days only. Individual testing days count for the athlete. Results are the athlete's own; nothing here is estimated.</p>}
    </>}
    {(mine ? show.assess && assess : H.isCoach) && <section className="card ar-sec">
      <div className="card-head"><h2>Self-assessments</h2><span className="muted small">Daily check-in RPE (1–10) after practice and gym, game question averages, and how many they completed</span></div>
      <AssessSummary p={p} data={assess} frames={[['Last 7 days', addDays(today, -6), today], ['Last 28 days', addDays(today, -27), today], [(PRESETS.find(([k]) => k === preset) || [])[1] || 'Range', range.from || '', range.to || '']]} />
      {!mine && <h3 className="ar-subh">Game by game</h3>}
      {assess && !mine ? <PlayerFile p={p} list={assess.assess} qs={assess.qs} reload={reloadAssess} /> : null}
    </section>}
  </>;
}

/* One test over time: the athlete (solid) and the team median (dashed). */
function Chart({ x, m, onSave }) {
  const [sel, setSel] = useState(null);   // the point a coach clicked: its value is edited under the chart
  const W = 300, Ht = 120, L = 34, R = 8, T = 10, B = 20;
  const dates = [...new Set([...x.pts.map((p) => p.date), ...x.team.map((p) => p.date)])].sort();
  const vals = [...x.pts.map((p) => p.value), ...x.team.map((p) => p.median)];
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.05 || 1;
  const xp = (d) => (dates.length < 2 ? (L + W - R) / 2 : L + (dates.indexOf(d) / (dates.length - 1)) * (W - L - R));
  const yp = (v) => T + ((hi + pad - v) / (hi - lo + 2 * pad)) * (Ht - T - B);
  const line = (pts, key) => pts.map((p) => `${xp(p.date)},${yp(p[key])}`).join(' ');
  return <section className="card ar-chart">
    <div className="tr-h"><b>{m.long}</b><span className="muted small">{m.lower ? 'lower is better' : m.neutral ? '' : 'higher is better'}</span></div>
    <svg viewBox={`0 0 ${W} ${Ht}`} role="img" aria-label={`${m.long} over time`}>
      {[lo, hi].map((v, i) => <text key={i} x={L - 4} y={yp(v) + 3} className="ax" textAnchor="end">{fmt(x.k, v)}</text>)}
      {x.team.length > 1 && <polyline points={line(x.team, 'median')} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 3" />}
      {x.team.map((p) => <circle key={'t' + p.date} cx={xp(p.date)} cy={yp(p.median)} r="2.5" fill="var(--muted)"><title>{`Team median ${fmtDate(p.date)}: ${fmt(x.k, p.median)}`}</title></circle>)}
      {x.pts.length > 1 && <polyline points={line(x.pts, 'value')} fill="none" stroke="var(--team)" strokeWidth="2.2" />}
      {x.pts.map((p, i) => <circle key={i} cx={xp(p.date)} cy={yp(p.value)} r={sel === p ? 5.5 : 3.5} fill="var(--team)" className={onSave ? 'ar-pt' : undefined}
        onClick={onSave ? () => setSel(sel === p ? null : p) : undefined}><title>{`${fmtDate(p.date)}: ${fmt(x.k, p.value)} ${m.unit}`}</title></circle>)}
      <text x={L} y={Ht - 5} className="ax">{fmtDate(dates[0]).replace(/^\w+ /, '')}</text>{dates.length > 1 && <text x={W - R} y={Ht - 5} className="ax" textAnchor="end">{fmtDate(dates[dates.length - 1]).replace(/^\w+ /, '')}</text>}
    </svg>
    {sel && onSave && <form className="ar-pt-edit" onSubmit={(e) => { e.preventDefault(); const v = e.target.v.value.trim(); if (v === '' || Number.isFinite(Number(v))) { onSave(sel.sid, x.k, v); setSel(null); } }}>
      <span className="small">{fmtDate(sel.date)}</span><input name="v" className="input" type="number" step="any" defaultValue={sel.value} autoFocus onFocus={(e) => e.target.select()} aria-label={`${m.long} on ${fmtDate(sel.date)}`} onKeyDown={(e) => { if (e.key === 'Escape') setSel(null); }} />
      <span className="muted small">{m.unit}</span><button className="btn sm primary">Save</button><button type="button" className="btn sm ghost" onClick={() => setSel(null)}>Cancel</button></form>}
    <div className="muted small"><span className="ar-key me" /> athlete <span className="ar-key tm" /> team median{onSave ? ' · click a point to change its result' : ''}</div>
  </section>;
}
