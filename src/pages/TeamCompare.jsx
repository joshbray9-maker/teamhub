// Team comparison (Josh only): every team's S&C testing side by side, across organizations
// (BCS, Universel, Bishop's…). For each team: the average of each athlete's latest result per test
// and the average % change since their previous result (lib/testing.js teamCompare). A bar chart
// for one test, one for overall progress, and a table of every test. Averages only: different
// sports and ages run different batteries, so a team only shows on the tests it ran.
// UI-only gate (H.isOwner, like All teams · S&C); what loads is still limited by RLS.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useHub } from '../lib/hub.jsx';
import { SPORTS } from '../lib/util.js';
import { sheetOrder } from '../lib/master.js';
import { METRICS, fmt, teamCompare, compareOrder } from '../lib/testing.js';
import Icon from '../components/Icon.jsx';

const UP = '#15803d', DOWN = '#dc2626';
const KEYS = Object.keys(METRICS).filter((k) => !METRICS[k].text && !METRICS[k].neutral); // bodyweight, EUR… have no "better"
const pctTxt = (p) => (p === null || p === undefined ? '—' : `${p > 0 ? '+' : ''}${(p * 100).toFixed(1)}%`);
const pctCol = (p) => (p > 0 ? UP : p < 0 ? DOWN : undefined);
const unit = (k) => (METRICS[k].unit ? ` ${METRICS[k].unit}` : '');

export default function TeamCompare() {
  const H = useHub();
  const teams = useMemo(() => sheetOrder(H.orgTeams('all')), [H.orgTeams]);
  const [data, setData] = useState(null), [err, setErr] = useState('');
  const [off, setOff] = useState({}), [k, setK] = useState(''), [since, setSince] = useState('last');
  useEffect(() => {
    let live = true;
    Promise.all(teams.map(async (t) => { const [x, players] = await Promise.all([H.api.listTests(t.id), H.api.listPlayers(t.id)]); return { id: t.id, ...x, players }; }))
      .then((d) => live && setData(d)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [teams, H.api]);

  const summary = useMemo(() => (data ? teamCompare(data, KEYS) : {}), [data]);
  const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
  const shown = teams.filter((t) => !off[t.id] && summary[t.id] && summary[t.id].athletes);
  const sub = Object.fromEntries(shown.map((t) => [t.id, summary[t.id]]));
  const tests = KEYS.filter((x) => shown.some((t) => sub[t.id].tests[x]));
  const key = tests.includes(k) ? k : tests[0];
  const org = (t) => (H.orgOf(t) || {}).name || '';

  return <>
    <header className="page-head"><div><div className="eyebrow">S&C testing · only you can see this</div><h1>Team comparison</h1></div>
      <div className="head-actions"><button className="btn" onClick={() => window.print()}><Icon n="clipboard" /> Print</button></div></header>
    {err ? <section className="card"><p className="muted" style={{ margin: 0 }}>Could not load testing: {err}</p></section>
      : !data ? <div className="loading">Loading every team's testing…</div> : <>
      <section className="card">
        <div className="card-head"><div><h2>Teams</h2><span className="muted small">Each team's average uses every athlete's latest result. Teams only appear on the tests they ran.</span></div></div>
        <div className="tr-legend to-metrics" aria-label="Teams shown">{teams.map((t) => { const s = summary[t.id], none = !s || !s.athletes;
          return <button key={t.id} className={off[t.id] || none ? 'off' : ''} aria-pressed={!off[t.id] && !none} disabled={none} title={none ? 'No testing yet' : ''} onClick={() => setOff({ ...off, [t.id]: !off[t.id] })}>
            <i className="tdot" style={{ background: t.color }} /> {t.name}{none ? ' · no tests' : ''}</button>; })}</div>
      </section>

      {!tests.length ? <section className="card"><p className="muted" style={{ margin: 0 }}>No testing results for the chosen teams yet.</p></section> : <>
        <section className="card">
          <div className="card-head"><div><h2>{METRICS[key].long}</h2><span className="muted small">Team average, best first{METRICS[key].lower ? ' (fastest time first)' : ''} · average % change since each athlete's last test and since their first test</span></div>
            <select className="select" style={{ width: 'auto' }} value={key} onChange={(e) => setK(e.target.value)} aria-label="Test">
              {tests.map((x) => <option key={x} value={x}>{METRICS[x].long}</option>)}</select></div>
          <Bars rows={compareOrder(sub, key).map((id) => ({ t: byId[id], org: org(byId[id]), c: sub[id].tests[key] }))}
            value={(r) => r.c.avg} label={(r) => `${fmt(key, r.c.avg)}${unit(key)}`} head={<><span>Since last</span><span>Since first</span><span>Athletes</span></>}
            side={(r) => <><span><P x={r.c.progress} /></span><span><P x={r.c.progressFirst} /></span><span className="muted">{r.c.n}</span></>} />
        </section>

        <section className="card">
          <div className="card-head"><div><h2>Who's improving</h2><span className="muted small">Average % change across every test, since each athlete's {since === 'last' ? 'last' : 'first'} test (positive = better)</span></div>
            <div className="seg">{[['last', 'Since last test'], ['first', 'Since first test']].map(([v, l]) => <button key={v} className={since === v ? 'on' : ''} onClick={() => setSince(v)}>{l}</button>)}</div></div>
          <Diverging rows={(() => { const f = since === 'last' ? 'progress' : 'progressFirst'; return shown.filter((t) => sub[t.id][f] !== null).sort((a, b) => sub[b.id][f] - sub[a.id][f]).map((t) => ({ t, org: org(t), p: sub[t.id][f], n: sub[t.id].athletes })); })()} />
        </section>

        <section className="card">
          <div className="card-head"><div><h2>Every test</h2><span className="muted small">Team averages · bold = best team on that test · % change since the last and the first test · click a test to chart it</span></div></div>
          <div className="tbl-wrap"><table className="tbl tc-tbl">
            <thead><tr><th rowSpan={2}>Team</th><th className="num" rowSpan={2}>Athletes</th><th className="num grp" colSpan={2}>Overall progress</th>
              {tests.map((x) => <th key={x} colSpan={3} className={`num grp tc-th ${x === key ? 'on' : ''}`} onClick={() => setK(x)}>{METRICS[x].label}{METRICS[x].unit && <span className="muted"> ({METRICS[x].unit})</span>}</th>)}</tr>
              <tr className="sub"><th className="num grp">Since last</th><th className="num">Since first</th>{tests.map((x) => <Fragment key={x}><th className="num grp">Average</th><th className="num">Since last</th><th className="num">Since first</th></Fragment>)}</tr></thead>
            <tbody>{shown.map((t) => { const s = sub[t.id];
              return <tr key={t.id}><td><b><i className="tdot tc-dot" style={{ background: t.color }} />{t.name}</b><div className="muted small">{org(t)} · {SPORTS[t.sport] || ''}</div></td>
                <td className="num tnum">{s.athletes}</td>
                <td className="num tnum grp"><P x={s.progress} bold /></td><td className="num tnum"><P x={s.progressFirst} bold /></td>
                {tests.map((x) => { const c = s.tests[x], best = c && compareOrder(sub, x)[0] === t.id;
                  return c ? <Fragment key={x}><td className="num tnum grp">{best ? <b>{fmt(x, c.avg)}</b> : fmt(x, c.avg)}{c.progress === null && <div className="small muted">n={c.n}</div>}</td>
                    <td className="num tnum"><P x={c.progress} /></td><td className="num tnum"><P x={c.progressFirst} /></td></Fragment>
                    : <td key={x} colSpan={3} className="num grp muted">—</td>; })}
              </tr>; })}</tbody>
          </table></div>
        </section>
      </>}
    </>}
  </>;
}

/** One % change, coloured; a dash when there is none. */
function P({ x, bold }) {
  if (x === null || x === undefined) return <span className="muted">—</span>;
  return bold ? <b style={{ color: pctCol(x) }}>{pctTxt(x)}</b> : <span style={{ color: pctCol(x) }}>{pctTxt(x)}</span>;
}

/** Horizontal bars from zero, one per team. */
function Bars({ rows, value, label, side, head }) {
  const max = Math.max(...rows.map(value), 0) || 1;
  return <div className="tc-bars">{head && <div className="tc-row tc-headrow"><div /><div /><div className="tc-side tc-cols small muted">{head}</div></div>}{rows.map((r, i) => <div key={r.t.id} className="tc-row">
    <div className="tc-name"><span className="tc-pos">{i + 1}</span><span><b>{r.t.name}</b><span className="muted small"> {r.org}</span></span></div>
    <div className="tc-track"><div className="tc-bar" style={{ width: `${(value(r) / max) * 82}%`, background: r.t.color }} /><span className="tc-val tnum">{label(r)}</span></div>
    <div className="tc-side tc-cols small tnum">{side(r)}</div>
  </div>)}</div>;
}

/** Bars either side of 0 % (green = better, red = worse). */
function Diverging({ rows }) {
  if (!rows.length) return <p className="muted small" style={{ margin: 0 }}>No team has been tested twice yet.</p>;
  const max = Math.max(...rows.map((r) => Math.abs(r.p))) || 1;
  return <div className="tc-bars">{rows.map((r) => <div key={r.t.id} className="tc-row">
    <div className="tc-name"><i className="tdot" style={{ background: r.t.color }} /><span><b>{r.t.name}</b><span className="muted small"> {r.org}</span></span></div>
    <div className="tc-div"><div className="tc-half neg">{r.p < 0 && <div className="tc-bar" style={{ width: `${(-r.p / max) * 100}%`, background: DOWN }} />}</div>
      <div className="tc-half pos">{r.p > 0 && <div className="tc-bar" style={{ width: `${(r.p / max) * 100}%`, background: UP }} />}</div></div>
    <div className="tc-side small tnum"><b style={{ color: pctCol(r.p) }}>{pctTxt(r.p)}</b> <span className="muted">· {r.n} athlete{r.n === 1 ? '' : 's'}</span></div>
  </div>)}</div>;
}
