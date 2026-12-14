// A strength client's Program page (Josh, 2026-12-14): the Program Builder programs switched on
// for this client, read only, with the same printable PDF as S&C → Program.
import { useEffect, useState } from 'react';
import { useHub } from '../lib/hub.jsx';
import PageHead from '../components/PageHead.jsx';
import TeamProgram from './TeamProgram.jsx';

export default function ClientProgram() {
  const H = useHub();
  const [progs, setProgs] = useState(null);
  useEffect(() => { let live = true; H.api.teamPrograms(H.teamId).then((x) => live && setProgs(x || [])).catch(() => live && setProgs([])); return () => { live = false; }; }, [H.api, H.teamId]);
  return <>
    <PageHead title="Program" actions={H.isOwner && <button className="btn" onClick={() => H.openOrg('programs')}>Open Program Builder</button>} />
    {progs === null ? <div className="loading">Loading…</div> : <TeamProgram programs={progs} />}
    {H.isCoach && <p className="muted small">Programs are written in Program Builder. To show one here, open it there and switch {H.team.name} on under “Athletes see it”.</p>}
  </>;
}
