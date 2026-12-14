// Clients (Josh, 2026-12-14): private clients outside the school teams. Each client is a team of
// their own (with one roster player and an athlete invite link), so their sign-in only ever sees
// their own calendar and program. Two kinds: a strength program (a Program Builder program
// switched on for them) or a running program (the month calendar in RunProgram.jsx).
import { useEffect, useState } from 'react';
import { useHub } from '../lib/hub.jsx';
import { CLIENT_PROGRAMS, SWATCHES, slugify } from '../lib/util.js';
import Modal from '../components/Modal.jsx';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';

const NEW_ORG = '__new';
const DEFAULT_ORG = 'Private clients';

export default function Clients() {
  const H = useHub();
  const list = H.teamList.filter((t) => t.clientProgram);
  const open = (t) => { H.selectTeam(t.id); H.go(t.clientProgram === 'running' ? 'running' : 'program'); };
  const add = () => H.openDialog((c) => <ClientForm close={c} onDone={open} />);
  return <>
    <header className="page-head"><div><div className="eyebrow">Only you</div><h1>Clients</h1></div>
      <div className="head-actions"><button className="btn primary" onClick={add}><Icon n="plus" /> New client</button></div></header>
    {!list.length ? <div className="empty"><b>No clients yet.</b>Add a client to give them their own sign-in with a calendar and a strength or running program.
      <button className="btn primary" onClick={add}><Icon n="plus" /> New client</button></div>
      : <div className="cl-grid">{list.map((t) => <button key={t.id} className="card cl-card" onClick={() => open(t)}>
        <Logo t={t} /><span className="cl-txt"><b>{t.name}</b><span className="muted small">{CLIENT_PROGRAMS[t.clientProgram]} · {(H.orgOf(t) || {}).name}</span></span><Icon n="chev" /></button>)}</div>}
    <p className="muted small">To invite a client again or see who has joined, open the client and use Members &amp; sharing in the team menu.</p>
  </>;
}

/** New client: makes the team, its roster player and an athlete invite link (copied for you). */
export function ClientForm({ close, onDone }) {
  const H = useHub();
  const adminOrgs = H.orgs.filter((o) => o.role === 'admin');
  const home = adminOrgs.find((o) => /client/i.test(o.name));
  const [f, setF] = useState({ name: '', kind: 'running', color: SWATCHES[7], org: home ? home.id : NEW_ORG, orgName: DEFAULT_ORG, program: '' });
  const [progs, setProgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target ? e.target.value : e });
  useEffect(() => { H.api.listPrograms().then((l) => setProgs(l.filter((p) => p.data && p.data.pb === 1))).catch(() => {}); }, [H.api]);

  const submit = async () => {
    const name = f.name.trim(); if (!name) { H.toast('Give the client a name.'); return; }
    setBusy(true);
    try {
      let org = f.org;
      if (org === NEW_ORG) { const n = f.orgName.trim() || DEFAULT_ORG; org = (await H.api.createOrg(n, slugify(n) + '-' + Date.now().toString(36))).id; }
      const team = await H.api.saveTeam({ org_id: org, name, school: name, sport: 'client', level: '', color: f.color, logo: null, leagueName: '', leagueUrl: '', syncUrl: '', syncEnabled: false, sort_order: H.teams.length, clientProgram: f.kind });
      const [p] = await H.api.savePlayers(team.id, [{ name }]);
      const token = await H.api.createInviteLink(org, { label: name, role: 'athlete', player: p.id });
      if (f.kind === 'strength' && f.program) await H.api.setProgramShare(f.program, team.id, true);
      await H.reloadHub();
      const url = `${location.origin}/join/${token}`;
      navigator.clipboard.writeText(url).then(() => H.toast('Client added. Invite link copied'), () => H.toast('Client added'));
      setMade({ team, url });
    } catch (e) { H.toast('Could not add the client: ' + e.message); }
    setBusy(false);
  };

  if (made) return <Modal title="Client added" onClose={() => { close(); onDone && onDone(made.team); }}
    actions={<button className="btn primary" onClick={() => { close(); onDone && onDone(made.team); }}>Open {made.team.name}</button>}>
    <p style={{ margin: 0 }}>Send this link to <b>{made.team.name}</b>. It signs them in to their own calendar and {f.kind === 'running' ? 'running program' : 'program'}, and nothing else.</p>
    <div className="cl-link"><input className="input" readOnly value={made.url} onFocus={(e) => e.target.select()} />
      <button className="btn" onClick={() => navigator.clipboard.writeText(made.url).then(() => H.toast('Invite link copied'))}>Copy</button></div>
    {f.kind === 'strength' && !f.program && <p className="muted small" style={{ margin: 0 }}>Build their program in Program Builder, then switch {made.team.name} on under “Athletes see it”.</p>}
  </Modal>;

  return <Modal title="New client" onClose={close}
    actions={<><button className="btn" onClick={close}>Cancel</button><button className="btn primary" onClick={submit} disabled={busy}>{busy ? 'Adding…' : 'Add client'}</button></>}>
    <label className="field"><span>Client name</span><input className="input" value={f.name} onChange={set('name')} placeholder="First and last name" autoFocus /></label>
    <div className="field"><span>Program</span><div className="cl-kinds">
      {Object.entries(CLIENT_PROGRAMS).map(([k, v]) => <button type="button" key={k} className={`cl-kind ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k })} aria-pressed={f.kind === k}>
        <Icon n={k === 'running' ? 'cal' : 'dumbbell'} /><b>{v}</b>
        <span className="muted small">{k === 'running' ? 'A Monday–Sunday calendar you write workouts into. They log each run; weekly km add up.' : 'The same format as Program Builder, with a printable PDF.'}</span></button>)}
    </div></div>
    {f.kind === 'strength' && <label className="field"><span>Program to switch on now (optional)</span>
      <select className="select" value={f.program} onChange={set('program')}><option value="">Later, from Program Builder</option>{progs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    <div className="field"><span>Colour</span><div className="swatches">{SWATCHES.map((c) => <button type="button" key={c} className={`sw ${c === f.color ? 'on' : ''}`} style={{ background: c }} onClick={() => setF({ ...f, color: c })} aria-label={c} />)}</div></div>
    <div className="row2">
      <label className="field"><span>Organization</span><select className="select" value={f.org} onChange={set('org')}>
        {adminOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}<option value={NEW_ORG}>New organization…</option></select></label>
      {f.org === NEW_ORG ? <label className="field"><span>New organization name</span><input className="input" value={f.orgName} onChange={set('orgName')} /></label>
        : <div className="hint" style={{ alignSelf: 'end' }}>Clients can share one organization: each still sees only their own team.</div>}
    </div>
  </Modal>;
}
