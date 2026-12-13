// S&C → Tests → Team overview: kept simple for coaches. One table, best to lowest: each athlete's
// results with their team rank per test (1 = best), % change since their last result and overall
// progress in %; compare two athletes or the positions. Ranks only (lib/testing.js teamRanking):
// no scores, thresholds or flags.
import { Fragment, useMemo, useState } from 'react';
import { useHub, useMetrics } from '../lib/hub.jsx';
import { fmtDate } from '../lib/util.js';
import { teamRanking, teamSessions, metricOrder, testProfile, fmt, BATTERIES } from '../lib/testing.js';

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
  const byId = Object.fromEntries(d.players.map((p) => [p.id, p]));
  const rows = order.filter((o) => byId[o.pid]).map((o) => ({ ...o, p: byId[o.pid], c: cells[o.pid] }));
  const name = (p) => `${p.num ? `#${p.num} ` : ''}${p.name}`;
  const ra = rows.find((r) => r.pid === a) || rows[0], rb = rows.find((r) => r.pid === b) || rows.find((r) => r !== ra);
  const scored = counted.filter((s) => d.results.some((r) => r.session_id === s.id));

  if (!avail.length) return <section className="card"><div className="card-head"><div><h2>Team overview</h2></div></div><p className="muted" style={{ margin: 0 }}>The team overview appears once a team testing session has results.</p></section>;
  return <section className="card to">
    <div className="card-head"><div><h2>Team overview</h2><span className="muted small">Athletes ranked from best to lowest, with each result, their place on the team and their % change since their last test and since their first test (<b style={{ color: UP }}>+</b> better, <b style={{ color: DOWN }}>−</b> worse).</span></div></div>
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
    <div className="tr-legend to-metrics" aria-label="Tests shown">{avail.map((k) => <button key={k} className={off[k] ? 'off' : ''} aria-pressed={!off[k]} onClick={() => setOff({ ...off, [k]: !off[k] })}>{M[k].label}</button>)}</div>
    {!keys.length ? <p className="muted">Switch on at least one test.</p> : <>
      {cmp === 'two' ? (rows.length < 2 ? <p className="muted">Comparing needs two athletes with results.</p> : <Two pair={[ra, rb]} keys={keys} M={M} name={name} />)
        : cmp === 'pos' ? <Positions rows={rows} keys={keys} M={M} />
          : <Board rows={rows} keys={keys} M={M} name={name} />}
    </>}
  </section>;
}

const val = (M, k, v) => `${fmt(k, v)}${M[k].unit ? ` ${M[k].unit}` : ''}`;
const tip = (M, k, x) => `${M[k].long}: ${val(M, k, x.value)} · ${ord(x.rank)} of ${x.n}${x.prev !== null ? ` · last time ${val(M, k, x.prev)} (${fmtDate(x.prevDate)})` : ' · first test'}${x.first !== null && x.firstDate !== x.prevDate ? ` · first test ${val(M, k, x.first)} (${fmtDate(x.firstDate)})` : ''}`;

const pctTxt = (x) => (x === null || x === undefined ? '' : `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`);
const pctCol = (x) => (x > 0 ? UP : x < 0 ? DOWN : undefined);
/** The team ranked best to worst overall (average of their ranks): each test's result with its team
 *  rank and % change since the athlete's last and first results, then their overall progress in %
 *  (both). */
const Pct = ({ x, bold }) => (x === null || x === undefined ? <span className="muted">–</span> : bold ? <b style={{ color: pctCol(x) }}>{pctTxt(x)}</b> : <span style={{ color: pctCol(x) }}>{pctTxt(x)}</span>);
function Board({ rows, keys, M, name }) {
  return <div className="tbl-wrap"><table className="tbl to-tbl">
    <thead><tr><th className="num" rowSpan={2}>Rank</th><th rowSpan={2}>Athlete</th><th className="num grp" colSpan={2}>Overall progress</th>{keys.map((k) => <th key={k} className="num grp" colSpan={3} title={M[k].long}>{M[k].label}{M[k].unit && <span className="muted"> ({M[k].unit})</span>}</th>)}</tr>
      <tr className="sub"><th className="num grp">Since last</th><th className="num">Since first</th>{keys.map((k) => <Fragment key={k}><th className="num grp">Result</th><th className="num">Since last</th><th className="num">Since first</th></Fragment>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={r.pid}>
      <td className="num"><b>{r.pos}</b></td><td>{name(r.p)}{r.p.position && <span className="muted small"> · {r.p.position}</span>}</td>
      {r.progress === null ? <td className="num grp" colSpan={2}><span className="muted small">First test</span></td> : <>
        <td className="num tnum grp to-prog"><Pct x={r.progress} bold /><div className="muted small">{r.up}▲ {r.down}▼</div></td>
        <td className="num tnum to-prog"><Pct x={r.progressFirst} bold /></td></>}
      {keys.map((k) => { const x = r.c[k]; return x ? <Fragment key={k}>
        <td className="num tnum grp" title={tip(M, k, x)}><b>{fmt(k, x.value)}</b> <span className="muted small">{ord(x.rank)}</span></td>
        <td className="num tnum"><Pct x={x.pct} /></td><td className="num tnum"><Pct x={x.pctFirst} /></td></Fragment>
        : <td key={k} className="num grp muted" colSpan={3} title="no result">–</td>; })}
    </tr>)}</tbody>
  </table><p className="muted small">Rank = place on the team for that test (1st = best, fastest for timed tests); Since last = % change since the athlete's last result, Since first = since their first test (+ = better, a faster time counts as +; with two tests they're the same). Overall progress = the average of those % changes. Rows run from best to lowest overall (average of the ranks).</p></div>;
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
