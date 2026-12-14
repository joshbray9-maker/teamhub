// S&C → Program (Josh, 2026-12-13): the Program Builder programs Josh switched on for this team.
// Everyone on the team (athletes included) reads them here through team_programs() and can print
// the same one-page-per-day PDF Josh exports. Read only: programs are edited in Program Builder.
import { useState } from 'react';
import { useHub } from '../lib/hub.jsx';
import { fmtStamp } from '../lib/util.js';
import { paletteOf, PALETTES, restLabel, fileName, isBlocked } from '../lib/pb/model.js';
import { exportPdf } from '../lib/pb/pdf.js';
import Icon from '../components/Icon.jsx';

export default function TeamProgram({ programs }) {
  const H = useHub();
  const [i, setI] = useState(0);
  if (!programs.length) return <div className="empty"><b>No program shared yet.</b>When your coach switches a training program on for this team, it shows up here and you can print it.</div>;
  const P = programs[Math.min(i, programs.length - 1)];
  const pal = paletteOf({ palette: P.palette, name: P.group || '' });
  const print = (days, extra) => exportPdf(days, fileName(P.name + (extra ? ' - ' + extra : '')), pal).catch((e) => H.toast('Could not make the PDF: ' + e.message));
  const C = PALETTES[pal];
  return <>
    {programs.length > 1 && <div className="seg tp-pick" role="tablist" aria-label="Programs">{programs.map((x, k) => <button key={x.id} className={x === P ? 'on' : ''} onClick={() => setI(k)}>{x.name}</button>)}</div>}
    <section className="card">
      <div className="card-head"><div><h2>{P.name}</h2>
        <span className="muted small">{P.days.length} day{P.days.length === 1 ? '' : 's'} · updated {fmtStamp(P.updated_at)}</span></div>
        <button className="btn primary" onClick={() => print(P.days)} disabled={!P.days.length}><Icon n="report" /> Print PDF</button></div>
      <p className="muted small" style={{ margin: 0 }}>The PDF has one page per training day, with boxes to write your sets in.</p>
    </section>
    {P.days.map((d, di) => <section key={di} className="card tp-day">
      <div className="tp-dhead" style={{ background: C.title }}>
        <div><div className="tp-block">{d.block}</div><h3>{d.title || `Day ${di + 1}`}</h3>{d.sub && <div className="tp-sub">{d.sub}</div>}</div>
        <div className="tp-dact">{d.tag && <span className="tp-tag" style={{ background: C.tag, color: C.tagFg }}>{d.tag}</span>}
          <button className="btn sm" onClick={() => print([d], (d.title || 'Day ' + (di + 1)).replace(/:.*/, ''))}>Print this day</button></div>
      </div>
      <div className="tbl-wrap"><table className="tbl tp-tbl">
        <thead><tr><th>Exercise</th>{(d.weeks || []).map((w, k) => <th key={k} className="num">{w}</th>)}</tr></thead>
        {(d.sections || []).map((s, si) => <tbody key={si}>
          <tr className="tp-sec" style={{ background: C.sec }}><td colSpan={(d.weeks || []).length + 1}><b>{s.title}</b>{restLabel(s.rest) && <span className="muted small"> · {restLabel(s.rest)}</span>}</td></tr>
          {(s.rows || []).filter((r) => r.name).map((r, ri) => <tr key={ri}>
            <td><b>{r.name}</b>{(r.tempo || restLabel(r.rest)) && <div className="muted small">{[r.tempo && 'Tempo ' + r.tempo, restLabel(r.rest)].filter(Boolean).join(' · ')}</div>}</td>
            {(d.weeks || []).map((_, k) => { const c = (r.cells || [])[k] || {}; return <td key={k} className={`num tp-cell ${isBlocked(c.rx) ? 'off' : ''}`}>
              {isBlocked(c.rx) ? '' : <>{c.rx}{c.load && <div className="muted small">{c.load}</div>}</>}</td>; })}
          </tr>)}
        </tbody>)}
      </table></div>
      {(d.notes || []).filter((n) => String(n).trim()).length > 0 && <div className="tp-notes">{d.notes.filter((n) => String(n).trim()).map((n, k) => <div key={k} className="small">{n}</div>)}</div>}
    </section>)}
  </>;
}
