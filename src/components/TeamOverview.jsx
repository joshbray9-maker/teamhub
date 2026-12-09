// S&C → Tests → Coaches view → Team overview. Every athlete's tests scored against the team
// (T-score for a small team, z-score for a big one: lib/testing.js), ranked on a chart drawn over the sport's surface, with the tests switched on and off, a compare dropdown
// (whole team / two athletes / by position) and a web map per athlete against the team mean.
// Plain statistics only: no thresholds or flags; colour just shows how far from the mean.
import { useMemo, useState } from 'react';
import { useHub, useMetrics } from '../lib/hub.jsx';
import { fmtDate } from '../lib/util.js';
import { latestValues, zScores, tScore, groupScores, teamSessions, metricOrder, testProfile, fmt, BATTERIES, scoreKind, Z_MIN_SAMPLE } from '../lib/testing.js';
import { Surface } from './SportSurface.jsx';

const PAL = ['#2563eb', '#ea580c', '#059669', '#7c3aed', '#db2777', '#0891b2', '#a16207', '#4f46e5'];
const LIM = 3; // web maps and colours run from −3 to +3 SD
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const heat = (z) => { if (z === undefined || z === null) return undefined; const a = Math.min(Math.abs(z), 2) / 2 * 0.55; return z >= 0 ? `rgb(37 99 235 / ${a})` : `rgb(234 88 12 / ${a})`; };

export default function TeamOverview({ d }) {
  const H = useHub();
  const M = useMetrics();
  const profile = testProfile(H.team, H.orgOf(H.team));
  const counted = useMemo(() => teamSessions(d.sessions, d.teamFrom), [d]);
  const [sid, setSid] = useState(''); // '' = each athlete's latest
  const [cmp, setCmp] = useState('team');
  const all = useMemo(() => metricOrder(profile).filter((k) => M[k] && !M[k].text), [profile, M]);
  const values = useMemo(() => latestValues(counted, d.results, all, sid || null), [counted, d.results, all, sid]);
  const { stats, scores } = useMemo(() => zScores(values, all), [values, all]);
  const avail = all.filter((k) => stats[k].sd);
  const [off, setOff] = useState(() => Object.fromEntries(all.filter((k) => M[k].neutral).map((k) => [k, true])));
  const keys = avail.filter((k) => !off[k]);
  const col = Object.fromEntries(avail.map((k, i) => [k, MPAL[i % MPAL.length]]));
  const players = d.players.filter((p) => scores[p.id]);
  const mode = scoreKind(players.length); // T-score for a small team, z-score from Z_MIN_SAMPLE athletes
  const name = (p) => `${p.num ? `#${p.num} ` : ''}${p.name}`;
  const [a, setA] = useState(''), [b, setB] = useState('');
  const pa = players.find((p) => p.id === a) || players[0], pb = players.find((p) => p.id === b) || players.find((p) => p !== pa);
  const show = (z) => (z === undefined || z === null ? '' : mode === 't' ? tScore(z).toFixed(0) : (z > 0 ? '+' : '') + z.toFixed(2));
  const rows = players.map((p) => ({ p, s: scores[p.id], mean: avg(keys.map((k) => scores[p.id][k]).filter((x) => x !== undefined)) }))
    .sort((x, y) => (y.mean ?? -99) - (x.mean ?? -99));
  const pos = useMemo(() => groupScores(scores, keys, (pid) => { const p = d.players.find((x) => x.id === pid); return p && (p.position || '').trim(); }), [scores, keys.join(), d.players]); // eslint-disable-line react-hooks/exhaustive-deps
  const posNames = Object.keys(pos).sort();
  const scored = counted.filter((s) => d.results.some((r) => r.session_id === s.id));

  if (!avail.length) return <section className="card"><div className="card-head"><div><h2>Team overview</h2></div></div><p className="muted" style={{ margin: 0 }}>The team overview needs a test with results from at least two athletes.</p></section>;
  return <section className="card to">
    <div className="card-head"><div><h2>Team overview</h2><span className="muted small">Each athlete against the team, {players.length} athletes so {mode === 'z' ? <><b>z-scores</b> (standard deviations from the team mean, 0 = mean)</> : <><b>T-scores</b> (50 + 10 × z: 50 = team mean, 60 = one SD above; z-scores are used from {Z_MIN_SAMPLE} athletes)</>}. Higher is better on every test (a faster time scores higher), except tests with no better direction (bodyweight, EUR…), which keep their raw sign.</span></div></div>
    <div className="to-ctl">
      <label className="small">Testing <select className="select" value={sid} onChange={(e) => setSid(e.target.value)}>
        <option value="">Each athlete's latest</option>
        {[...scored].reverse().map((s) => <option key={s.id} value={s.id}>{fmtDate(s.tested_on, true)} · {BATTERIES[s.battery].label}</option>)}
      </select></label>
      <label className="small">Compare <select className="select" value={cmp} onChange={(e) => setCmp(e.target.value)}>
        <option value="team">Whole team</option><option value="two">Two athletes</option><option value="pos">By position</option>
      </select></label>
      {cmp === 'two' && players.length > 1 && <>
        <select className="select" aria-label="First athlete" value={pa ? pa.id : ''} onChange={(e) => setA(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}</select>
        <span className="muted small">vs</span>
        <select className="select" aria-label="Second athlete" value={pb ? pb.id : ''} onChange={(e) => setB(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}</select>
      </>}
    </div>
    <div className="tr-legend to-metrics" aria-label="Tests shown">{avail.map((k) => <button key={k} className={off[k] ? 'off' : ''} aria-pressed={!off[k]} onClick={() => setOff({ ...off, [k]: !off[k] })}><i style={{ background: col[k] }} />{M[k].label}</button>)}</div>
    {keys.length > 0 && <><h3 className="to-sub">All tests <span className="muted small">one row per test, one dot per athlete{cmp === 'two' && players.length > 1 ? ' · the two athletes you are comparing are ringed' : ''} · right: team mean ± SD</span></h3>
      <AllTests keys={keys} M={M} mode={mode} show={show} players={players} scores={scores} stats={stats} values={values} name={name} sport={H.team && H.team.sport} col={col}
        mark={cmp === 'two' && players.length > 1 ? [pa, pb].map((p, i) => ({ id: p.id, color: PAL[i] })) : []} />
      <h3 className="to-sub">{cmp === 'two' ? 'Two athletes' : cmp === 'pos' ? 'By position' : 'Athletes ranked'} <span className="muted small">{cmp === 'team' ? 'highest average at the top' : 'against the team mean (dashed ring)'}</span></h3></>}
    {!keys.length ? <p className="muted">Switch on at least one test.</p>
      : cmp === 'two' ? (players.length < 2 ? <p className="muted">Comparing needs two athletes with results.</p> : <Compare keys={keys} M={M} mode={mode} show={show} stats={stats} values={values}
        series={[pa, pb].map((p, i) => ({ id: p.id, label: name(p), z: scores[p.id], color: PAL[i] }))} />)
      : cmp === 'pos' ? (!posNames.length ? <p className="muted">No positions yet. Add each player's position in the Roster tab.</p> : <Compare keys={keys} M={M} mode={mode} show={show} stats={stats}
        series={posNames.map((g, i) => ({ id: g, label: `${g} (${pos[g].n})`, z: pos[g].z, color: PAL[i % PAL.length] }))} />)
      : <Ranked rows={rows} keys={keys} M={M} mode={mode} show={show} values={values} name={name} sport={H.team && H.team.sport} col={col} />}
    <h3 className="to-sub">Web maps <span className="muted small">each athlete against the team mean (dashed ring){keys.length < 3 ? ' · switch on at least 3 tests to draw them' : ''}</span></h3>
    {keys.length >= 3 && <div className="to-webs">{rows.map(({ p, s }) => <div key={p.id} className="to-web"><b className="small">{name(p)}</b>
      <Web keys={keys} M={M} mode={mode} small series={[{ id: p.id, z: s, color: 'var(--accent, #2563eb)' }]} /></div>)}</div>}
  </section>;
}

const MPAL = ['#2563eb', '#ea580c', '#7c3aed', '#059669', '#db2777', '#0891b2', '#a16207', '#4f46e5', '#dc2626', '#0d9488', '#9333ea', '#65a30d', '#be185d', '#1e40af', '#b45309', '#334155', '#15803d'];
/** One chart for every test: a row per test, each athlete a dot on the score scale, over the sport's surface. */
function AllTests({ keys, M, mode, show, players, scores, stats, values, name, sport, col, mark }) {
  const W = 780, NM = 120, AV = 110, TOP = 26, RH = 34, BOT = 30;
  const x0 = NM, x1 = W - AV, h = TOP + keys.length * RH + BOT;
  const X = (z) => x0 + ((Math.max(-LIM, Math.min(LIM, z)) + LIM) / (2 * LIM)) * (x1 - x0);
  const tick = (z) => (mode === 't' ? String(50 + 10 * z) : z === 0 ? '0' : (z > 0 ? '+' : '') + z);
  const unit = (k, v) => `${fmt(k, v)}${M[k].unit ? ` ${M[k].unit}` : ''}`;
  return <div className="tbl-wrap"><svg className="to-rank" viewBox={`0 0 ${W} ${h}`} role="img" aria-label="Every test: each athlete's score against the team mean">
    <Surface sport={sport} x0={x0} y0={TOP - 8} x1={x1} y1={h - BOT + 8} cx={X(0)} sd={X(1) - X(0)} id="to-srf-all" />
    {[-3, -2, -1, 0, 1, 2, 3].map((z) => <g key={z}>
      <line x1={X(z)} x2={X(z)} y1={TOP - 8} y2={h - BOT + 8} className={z === 0 ? 'mean' : 'sd'} />
      <text x={X(z)} y={TOP - 13} className="ax" textAnchor="middle">{tick(z)}</text></g>)}
    <text x={X(0)} y={h - 6} className="ax" textAnchor="middle">team mean</text>
    <text x={x0 + 4} y={h - 6} className="ax">◀ below the team</text><text x={x1 - 4} y={h - 6} className="ax" textAnchor="end">above the team ▶</text>
    <text x={W - 4} y={TOP - 13} className="ax" textAnchor="end">team mean ± SD</text>
    {keys.map((k, i) => { const y = TOP + i * RH + RH / 2; const zs = players.map((p) => scores[p.id][k]).filter((z) => z !== undefined);
      return <g key={k}>
        <text x={NM - 8} y={y + 4} className="nm" textAnchor="end">{M[k].label}</text>
        <rect x={x0 + 4} y={y - 10} width={x1 - x0 - 8} height={20} rx={10} className="track" />
        {zs.length > 1 && <line x1={X(Math.min(...zs))} x2={X(Math.max(...zs))} y1={y} y2={y} stroke={col[k]} strokeWidth="3" strokeOpacity=".35" strokeLinecap="round" />}
        {players.filter((p) => scores[p.id][k] !== undefined).map((p) => <circle key={p.id} cx={X(scores[p.id][k])} cy={y} r="5" fill={col[k]} fillOpacity=".8" stroke="#fff" strokeWidth="1.2">
          <title>{`${name(p)} · ${M[k].label}: ${show(scores[p.id][k])}${values[p.id] && values[p.id][k] !== undefined ? ` (${unit(k, values[p.id][k])})` : ''}`}</title></circle>)}
        {mark.filter((m) => scores[m.id] && scores[m.id][k] !== undefined).map((m) => <circle key={m.id} cx={X(scores[m.id][k])} cy={y} r="8.5" fill="none" stroke={m.color} strokeWidth="2.5" />)}
        <text x={W - 4} y={y + 4} className="av sm" textAnchor="end">{unit(k, stats[k].mean)} <tspan className="sdv">± {fmt(k, stats[k].sd)}</tspan></text>
      </g>; })}
  </svg></div>;
}
/** Main chart: athletes ranked top to bottom by their average score, each on a horizontal line
 *  through the team mean, with a dot per test and a bar to their average, over the sport's surface. */
function Ranked({ rows, keys, M, mode, show, values, name, sport, col }) {
  const W = 780, NM = 150, AV = 58, TOP = 26, RH = 30, BOT = 30;
  const x0 = NM, x1 = W - AV, h = TOP + rows.length * RH + BOT;
  const X = (z) => x0 + ((Math.max(-LIM, Math.min(LIM, z)) + LIM) / (2 * LIM)) * (x1 - x0);
  const tick = (z) => (mode === 't' ? String(50 + 10 * z) : z === 0 ? '0' : (z > 0 ? '+' : '') + z);
  const unit = (k, v) => `${fmt(k, v)}${M[k].unit ? ` ${M[k].unit}` : ''}`;
  return <div className="tbl-wrap"><svg className="to-rank" viewBox={`0 0 ${W} ${h}`} role="img" aria-label="Athletes ranked by average score against the team mean">
    <Surface sport={sport} x0={x0} y0={TOP - 8} x1={x1} y1={h - BOT + 8} cx={X(0)} sd={X(1) - X(0)} id="to-srf" />
    {[-3, -2, -1, 0, 1, 2, 3].map((z) => <g key={z}>
      <line x1={X(z)} x2={X(z)} y1={TOP - 8} y2={h - BOT + 8} className={z === 0 ? 'mean' : 'sd'} />
      <text x={X(z)} y={TOP - 13} className="ax" textAnchor="middle">{tick(z)}</text></g>)}
    <text x={X(0)} y={h - 6} className="ax" textAnchor="middle">team mean</text>
    <text x={x0 + 4} y={h - 6} className="ax">◀ below the team</text><text x={x1 - 4} y={h - 6} className="ax" textAnchor="end">above the team ▶</text>
    <text x={W - 4} y={TOP - 13} className="ax" textAnchor="end">average</text>
    {rows.map(({ p, s, mean }, i) => { const y = TOP + i * RH + RH / 2; return <g key={p.id}>
      <text x={NM - 8} y={y + 4} className="nm" textAnchor="end">{i + 1}. {name(p)}</text>
      <rect x={x0 + 4} y={y - 9} width={x1 - x0 - 8} height={18} rx={9} className="track" />
      {mean !== null && <rect x={Math.min(X(0), X(mean))} y={y - 4} width={Math.abs(X(mean) - X(0))} height={8} rx={3} fill={mean >= 0 ? '#1d4ed8' : '#c2410c'} opacity=".85"><title>{`${p.name}: average ${show(mean)}`}</title></rect>}
      {keys.filter((k) => s[k] !== undefined).map((k) => <circle key={k} cx={X(s[k])} cy={y} r="5" fill={col[k]} stroke="#fff" strokeWidth="1.5"><title>{`${p.name} · ${M[k].label}: ${show(s[k])}${values[p.id] && values[p.id][k] !== undefined ? ` (${unit(k, values[p.id][k])})` : ''}`}</title></circle>)}
      <text x={W - 4} y={y + 4} className="av" textAnchor="end">{show(mean)}</text>
    </g>; })}
  </svg></div>;
}
function Compare({ series, keys, M, mode, show, stats, values }) {
  return <div className="to-cmp">
    <Web keys={keys} M={M} mode={mode} series={series} />
    <div className="tbl-wrap"><table className="tbl">
      <thead><tr><th>Test</th>{series.map((x) => <th key={x.id} className="num"><i className="to-dot" style={{ background: x.color }} />{x.label}</th>)}</tr></thead>
      <tbody>{keys.map((k) => <tr key={k}><td>{M[k].label}<span className="muted small"> · mean {fmt(k, stats[k].mean)} {M[k].unit}</span></td>
        {series.map((x) => <td key={x.id} className="num tnum" style={{ background: heat(x.z[k]) }}>{show(x.z[k])}{values && values[x.id] && values[x.id][k] !== undefined && <span className="muted small"> ({fmt(k, values[x.id][k])})</span>}</td>)}</tr>)}</tbody>
    </table></div>
  </div>;
}
/** Radar: one spoke per test, radius from −3 to +3 SD; the dashed ring is the team mean. */
function Web({ keys, M, mode, series, small }) {
  const S = small ? 200 : 340, c = S / 2, R = S / 2 - (small ? 40 : 58);
  const r = (z) => ((Math.max(-LIM, Math.min(LIM, z)) + LIM) / (2 * LIM)) * R;
  const ang = (i) => -Math.PI / 2 + (i / keys.length) * 2 * Math.PI;
  const pt = (i, rad) => `${c + Math.cos(ang(i)) * rad},${c + Math.sin(ang(i)) * rad}`;
  const ring = (z) => keys.map((_, i) => pt(i, r(z))).join(' ');
  const lab = (z) => (mode === 't' ? String(50 + 10 * z) : (z > 0 ? '+' : '') + z);
  return <svg className={`to-radar${small ? ' sm' : ''}`} viewBox={`0 0 ${S} ${S}`} role="img" aria-label="Web map against the team mean">
    {[-2, 2, LIM].map((z) => <polygon key={z} points={ring(z)} className="grid" />)}
    <polygon points={ring(0)} className="mean" />
    {keys.map((k, i) => <line key={k} x1={c} y1={c} x2={c + Math.cos(ang(i)) * R} y2={c + Math.sin(ang(i)) * R} className="grid" />)}
    {!small && [-2, 0, 2].map((z) => <text key={z} x={c + 3} y={c - r(z) - 2} className="ax">{lab(z)}</text>)}
    {series.map((x) => { const pts = keys.map((k, i) => pt(i, r(x.z[k] ?? 0))); return <g key={x.id}>
      <polygon points={pts.join(' ')} fill={x.color} fillOpacity=".16" stroke={x.color} strokeWidth="2" strokeLinejoin="round" />
      {keys.map((k, i) => x.z[k] !== undefined && <circle key={k} cx={pts[i].split(',')[0]} cy={pts[i].split(',')[1]} r={small ? 2.5 : 3.5} fill={x.color}><title>{`${x.label || ''} ${M[k].label}: ${mode === 't' ? tScore(x.z[k]).toFixed(0) : x.z[k].toFixed(2)}`}</title></circle>)}
    </g>; })}
    {keys.map((k, i) => { const lx = c + Math.cos(ang(i)) * (R + (small ? 6 : 10)), ly = c + Math.sin(ang(i)) * (R + (small ? 6 : 10)); const cos = Math.cos(ang(i));
      return <text key={k} x={lx} y={ly + 4} className="lbl" textAnchor={Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end'}>{M[k].label}</text>; })}
  </svg>;
}
