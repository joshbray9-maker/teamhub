// S&C → Tests → Team overview: kept simple for coaches. Where each athlete ranks on the team per
// test (1 = best) and whether they're improving (▲/▼ vs their own previous result), drawn over the
// sport's surface; compare two athletes or the positions. Ranks only (lib/testing.js teamRanking):
// no scores, thresholds or flags.
import { useMemo, useState } from 'react';
import { useHub, useMetrics } from '../lib/hub.jsx';
import { fmtDate } from '../lib/util.js';
import { teamRanking, teamSessions, metricOrder, testProfile, fmt, BATTERIES } from '../lib/testing.js';
import { Surface } from './SportSurface.jsx';

const MPAL = ['#2563eb', '#ea580c', '#7c3aed', '#059669', '#db2777', '#0891b2', '#a16207', '#4f46e5', '#dc2626', '#0d9488', '#9333ea', '#65a30d', '#be185d', '#1e40af', '#b45309', '#334155', '#15803d'];
const UP = '#15803d', DOWN = '#dc2626';
const TREND = { up: ['▲', 'Improving', UP], down: ['▼', 'Declining', DOWN], mixed: ['◆', 'Mixed', '#a16207'] };
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const arrow = (c) => (c === 'up' ? '▲' : c === 'down' ? '▼' : c === 'same' ? '=' : '');

export default function TeamOverview({ d }) {
  const H = useHub();
  const M = useMetrics();
  const profile = testProfile(H.team, H.orgOf(H.team));
  const counted = useMemo(() => teamSessions(d.sessions, d.teamFrom), [d]);
  const [sid, setSid] = useState(''); // '' = each athlete's latest
  const [cmp, setCmp] = useState('team');
  const [off, setOff] = useState({});
  const [a, setA] = useState(''), [b, setB] = useState('');
  const all = useMemo(() => metricOrder(profile).filter((k) => M[k] && !M[k].text && !M[k].neutral), [profile, M]); // bodyweight, EUR… have no "better"
  const full = useMemo(() => teamRanking(counted, d.results, all, sid || null), [counted, d.results, all, sid]);
  const avail = all.filter((k) => Object.values(full.cells).some((c) => c[k]));
  const keys = avail.filter((k) => !off[k]);
  const { cells, order } = useMemo(() => teamRanking(counted, d.results, keys, sid || null), [counted, d.results, keys.join(), sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const col = Object.fromEntries(avail.map((k, i) => [k, MPAL[i % MPAL.length]]));
  const byId = Object.fromEntries(d.players.map((p) => [p.id, p]));
  const rows = order.filter((o) => byId[o.pid]).map((o) => ({ ...o, p: byId[o.pid], c: cells[o.pid] }));
  const name = (p) => `${p.num ? `#${p.num} ` : ''}${p.name}`;
  const ra = rows.find((r) => r.pid === a) || rows[0], rb = rows.find((r) => r.pid === b) || rows.find((r) => r !== ra);
  const scored = counted.filter((s) => d.results.some((r) => r.session_id === s.id));
  const count = (t) => rows.filter((r) => r.trend === t).length;
  const first = rows.filter((r) => !r.trend).length;

  if (!avail.length) return <section className="card"><div className="card-head"><div><h2>Team overview</h2></div></div><p className="muted" style={{ margin: 0 }}>The team overview appears once a team testing session has results.</p></section>;
  return <section className="card to">
    <div className="card-head"><div><h2>Team overview</h2><span className="muted small">Where each athlete ranks on the team for each test (<b>1 = best</b>, fastest for timed tests), and whether they're improving: <b style={{ color: UP }}>▲</b> better than their own last result, <b style={{ color: DOWN }}>▼</b> worse.</span></div></div>
    <div className="to-ctl">
      <label className="small">Testing <select className="select" value={sid} onChange={(e) => setSid(e.target.value)}>
        <option value="">Each athlete's latest</option>
        {[...scored].reverse().map((s) => <option key={s.id} value={s.id}>{fmtDate(s.tested_on, true)} · {BATTERIES[s.battery].label}</option>)}
      </select></label>
      <label className="small">Compare <select className="select" value={cmp} onChange={(e) => setCmp(e.target.value)}>
        <option value="team">Whole team</option><option value="two">Two athletes</option><option value="pos">By position</option>
      </select></label>
      {cmp === 'two' && rows.length > 1 && <>
        <select className="select" aria-label="First athlete" value={ra.pid} onChange={(e) => setA(e.target.value)}>{rows.map((r) => <option key={r.pid} value={r.pid}>{name(r.p)}</option>)}</select>
        <span className="muted small">vs</span>
        <select className="select" aria-label="Second athlete" value={rb.pid} onChange={(e) => setB(e.target.value)}>{rows.map((r) => <option key={r.pid} value={r.pid}>{name(r.p)}</option>)}</select>
      </>}
    </div>
    <div className="tr-legend to-metrics" aria-label="Tests shown">{avail.map((k) => <button key={k} className={off[k] ? 'off' : ''} aria-pressed={!off[k]} onClick={() => setOff({ ...off, [k]: !off[k] })}><i style={{ background: col[k] }} />{M[k].label}</button>)}</div>
    {!keys.length ? <p className="muted">Switch on at least one test.</p> : <>
      <div className="to-sum">{['up', 'mixed', 'down'].map((t) => <span key={t} style={{ color: TREND[t][2] }}><b>{TREND[t][0]} {count(t)}</b> {TREND[t][1].toLowerCase()}</span>)}
        {first > 0 && <span className="muted"><b>{first}</b> first test</span>}</div>
      {cmp === 'two' ? (rows.length < 2 ? <p className="muted">Comparing needs two athletes with results.</p> : <Two pair={[ra, rb]} keys={keys} M={M} name={name} />)
        : cmp === 'pos' ? <Positions rows={rows} keys={keys} M={M} />
          : <Board rows={rows} keys={keys} M={M} col={col} name={name} sport={H.team && H.team.sport} />}
    </>}
  </section>;
}

const val = (M, k, v) => `${fmt(k, v)}${M[k].unit ? ` ${M[k].unit}` : ''}`;
const tip = (M, k, x) => `${M[k].long}: ${val(M, k, x.value)} · ${ord(x.rank)} of ${x.n}${x.prev !== null ? ` · last time ${val(M, k, x.prev)} (${fmtDate(x.prevDate)})` : ' · first test'}`;

/** The team ranked best to worst overall (average of their ranks), one column per test, over the sport's surface. */
function Board({ rows, keys, M, col, name, sport }) {
  const NM = 170, CW = 62, RT = 160, TOP = 40, RH = 32, BOT = 14;
  const x0 = NM, x1 = NM + keys.length * CW + 20, W = x1 + RT, h = TOP + rows.length * RH + BOT;
  const cx = (i) => x0 + 10 + i * CW + CW / 2;
  return <div className="tbl-wrap"><svg className="to-rank" style={{ minWidth: Math.min(W, 640), maxWidth: W * 1.25 }} viewBox={`0 0 ${W} ${h}`} role="img" aria-label="Team ranking by test, with who is improving">
    <Surface sport={sport} x0={x0} y0={TOP - 12} x1={x1} y1={h - BOT + 6} cx={(x0 + x1) / 2} sd={(x1 - x0) / 6} id="to-srf" />
    <text x={NM - 8} y={TOP - 20} className="ax" textAnchor="end">team rank</text>
    {keys.map((k, i) => <text key={k} x={cx(i)} y={TOP - 20} className="hd" textAnchor="middle" fill={col[k]}>{M[k].label}</text>)}
    <text x={x1 + 12} y={TOP - 20} className="ax">vs their last test</text>
    {rows.map((r, j) => { const y = TOP + j * RH + RH / 2; return <g key={r.pid}>
      <text x={NM - 8} y={y + 4} className="nm" textAnchor="end"><tspan className="ps">{ord(r.pos)}</tspan>{'  '}{name(r.p)}</text>
      <rect x={x0 + 4} y={y - 12} width={x1 - x0 - 8} height={24} rx={12} className="track" />
      {keys.map((k, i) => { const x = r.c[k]; return x && <g key={k}><title>{tip(M, k, x)}</title>
        <circle cx={cx(i) - 6} cy={y} r="10" fill={col[k]} />
        <text x={cx(i) - 6} y={y + 4} className="rk" textAnchor="middle">{x.rank}</text>
        {x.change && <text x={cx(i) + 8} y={y + 4} className="ch" fill={x.change === 'up' ? UP : x.change === 'down' ? DOWN : '#64748b'}>{arrow(x.change)}</text>}</g>; })}
      <text x={x1 + 12} y={y + 4} className="st" fill={r.trend ? TREND[r.trend][2] : '#64748b'}>{r.trend ? `${TREND[r.trend][0]} ${TREND[r.trend][1]}` : 'First test'}<tspan className="sx">{r.trend ? `  ${r.up}▲ ${r.down}▼` : ''}</tspan></text>
    </g>; })}
  </svg></div>;
}
function Two({ pair, keys, M, name }) {
  const best = (k) => { const [x, y] = pair.map((r) => r.c[k]); if (!x || !y || x.rank === y.rank) return null; return x.rank < y.rank ? 0 : 1; };
  return <div className="tbl-wrap"><table className="tbl to-two">
    <thead><tr><th>Test</th>{pair.map((r) => <th key={r.pid} className="num">{name(r.p)}<div className="muted small">{ord(r.pos)} on the team</div></th>)}</tr></thead>
    <tbody>{keys.map((k) => <tr key={k}><td>{M[k].label}</td>{pair.map((r, i) => { const x = r.c[k]; return <td key={r.pid} className="num tnum" title={x ? tip(M, k, x) : ''}>
      {x ? <>{best(k) === i ? <b>{val(M, k, x.value)}</b> : val(M, k, x.value)} <span className="muted small">{ord(x.rank)}</span> <span style={{ color: x.change === 'up' ? UP : x.change === 'down' ? DOWN : undefined }}>{arrow(x.change)}</span></> : <span className="muted">–</span>}</td>; })}</tr>)}</tbody>
    <tfoot><tr><td>Improving</td>{pair.map((r) => <td key={r.pid} className="num" style={{ color: r.trend ? TREND[r.trend][2] : undefined }}>{r.trend ? `${TREND[r.trend][1]} · ${r.up}▲ ${r.down}▼` : 'First test'}</td>)}</tr></tfoot>
  </table><p className="muted small">Bold = the better of the two on that test.</p></div>;
}
function Positions({ rows, keys, M }) {
  const g = {}; rows.forEach((r) => { const k = (r.p.position || '').trim() || 'No position'; (g[k] = g[k] || []).push(r); });
  const names = Object.keys(g).sort((x, y) => (x === 'No position') - (y === 'No position') || x.localeCompare(y));
  const avgRank = (list, k) => { const v = list.map((r) => r.c[k] && r.c[k].rank).filter(Boolean); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  return <div className="tbl-wrap"><table className="tbl">
    <thead><tr><th>Position</th><th className="num">Athletes</th>{keys.map((k) => <th key={k} className="num">{M[k].label}</th>)}<th className="num">Improving</th></tr></thead>
    <tbody>{names.map((n) => { const list = g[n]; return <tr key={n}><td><b>{n}</b></td><td className="num">{list.length}</td>
      {keys.map((k) => { const v = avgRank(list, k), best = Math.min(...names.map((m) => avgRank(g[m], k) ?? Infinity)); return <td key={k} className="num tnum">{v === null ? '–' : v === best ? <b>{v.toFixed(1)}</b> : v.toFixed(1)}</td>; })}
      <td className="num"><span style={{ color: UP }}>{list.filter((r) => r.trend === 'up').length}▲</span> <span style={{ color: DOWN }}>{list.filter((r) => r.trend === 'down').length}▼</span></td></tr>; })}</tbody>
  </table><p className="muted small">Average team rank of the position's athletes on each test (lower = better; bold = best position).</p></div>;
}
