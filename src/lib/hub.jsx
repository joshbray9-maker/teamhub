// App state: the signed-in user's organizations and teams, the selected team/org/page, the
// selected team's data, plus toasts and dialogs. Components call `save(...)` for writes:
// they update local state first, then the backend; a failed write shows a toast and reloads.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { applyTheme, store, SWATCHES, MENUS, SISTER, MED_PAGES, ATHLETE_PAGES, CLIENT_PAGES } from './util.js';
import Modal from '../components/Modal.jsx';
import { metricsFor, testProfile } from './testing.js';

const Ctx = createContext(null);
export const useHub = () => useContext(Ctx);
/** The current team's tests with its own names (BCS hockey uses the coach's headings). */
export const useMetrics = () => { const H = useHub(); return metricsFor(testProfile(H.team, H.orgOf(H.team))); };

const EMPTY = { league: { groups: [], games: [] }, events: [], notifs: [], sc: { weeks: {}, days: {} }, coach: null, candidates: [], lastRun: null, injuries: [] };

export function HubProvider({ api, user, children }) {
  const [hub, setHub] = useState(null); // {orgs, teams, prefs}
  const [teamId, setTeamId] = useState(store.get('team') || null);
  const [orgId, setOrgId] = useState(store.get('org') || null);
  const [page, setPage] = useState(store.get('page') || 'home');
  const [tdata, setTdata] = useState(EMPTY);
  const [orgData, setOrgData] = useState({});
  const [pending, setPending] = useState(0);
  const [toastMsg, setToastMsg] = useState(null);
  const [dialogs, setDialogs] = useState([]);
  const toastT = useRef();
  const curTeam = useRef(teamId);
  curTeam.current = teamId;

  const toast = useCallback((m) => { setToastMsg(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToastMsg(null), 2600); }, []);

  const reloadHub = useCallback(async () => { const h = await api.loadHub(user); setHub(h); return h; }, [api, user]);
  useEffect(() => { reloadHub().catch((e) => toast('Could not load: ' + e.message)); }, [reloadHub, toast]);

  const teams = hub ? hub.teams : [];
  const orgs = hub ? hub.orgs : [];
  const prefs = hub ? hub.prefs : {};
  const team = teams.find((t) => t.id === teamId) || null;
  const orgOf = (t) => orgs.find((o) => o.id === (t && t.org_id)) || null;
  const roleOf = (t) => (orgOf(t) || {}).role || null;
  const role = roleOf(team);
  const isCoach = role === 'admin' || role === 'coach';
  const isAdmin = role === 'admin';
  // sports med: Injury report (edit), S&C, Athlete reports and Master schedule only (read)
  const isMed = role === 'sportsmed';
  const seesMed = isCoach || isMed; // injuries and testing results
  // athlete: a player's own account; reads like a viewer, on fewer pages, plus their own self-assessment
  const isAthlete = role === 'athlete';

  const teamList = useMemo(() => {
    const order = prefs.teamOrder || [];
    return [...teams].sort((a, b) => { const ia = order.indexOf(a.id), ib = order.indexOf(b.id); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (a.sort_order - b.sort_order); });
  }, [teams, prefs.teamOrder]);
  // 'all' = every team, grouped by organization (the all-teams S&C master schedule)
  const orgTeams = useCallback((oid) => (oid === 'all' ? orgs.flatMap((o) => teamList.filter((t) => t.org_id === o.id)) : teamList.filter((t) => t.org_id === oid)), [teamList, orgs]);
  // Josh's all-teams S&C view: only for someone who is admin of every organization with teams.
  // UI only; what it shows is still limited by RLS to the teams this user can read.
  const withTeams = orgs.filter((o) => teams.some((t) => t.org_id === o.id));
  const isOwner = withTeams.length > 0 && withTeams.every((o) => o.role === 'admin');
  // 'programs' = Josh's own program builder, outside any team (also owner-only)
  const viewOrg = orgId === 'all' ? (isOwner ? { id: 'all', name: 'All teams · S&C', all: true, role: 'admin' } : null)
    : orgId === 'programs' ? (isOwner ? { id: 'programs', name: 'Program Builder', programs: true, role: 'admin' } : null)
    // 'compare' = Josh's S&C testing comparison across every team (also owner-only)
    : orgId === 'clients' ? (isOwner ? { id: 'clients', name: 'Clients', clients: true, role: 'admin' } : null)
    : orgId === 'compare' ? (isOwner ? { id: 'compare', name: 'Team comparison', compare: true, role: 'admin' } : null)
    : orgId ? orgs.find((o) => o.id === orgId) || null : null;

  // pick a team once loaded
  useEffect(() => { if (hub && !team) { const first = teamList[0]; setTeamId(first ? first.id : null); } }, [hub, team, teamList]);
  useEffect(() => { store.set('team', teamId || ''); }, [teamId]);
  useEffect(() => { store.set('org', orgId || ''); }, [orgId]);
  useEffect(() => { store.set('page', page); }, [page]);

  const reloadTeam = useCallback(async () => {
    if (!teamId || !hub) return;
    const t = hub.teams.find((x) => x.id === teamId); if (!t) return;
    const r = (hub.orgs.find((o) => o.id === t.org_id) || {}).role;
    const d = await api.loadTeamData(teamId, r === 'admin' || r === 'coach', r === 'sportsmed');
    if (curTeam.current === teamId) setTdata(d); // ignore a late answer for a team we've left
  }, [api, teamId, hub]);
  useEffect(() => { setTdata({ ...EMPTY, _loading: true }); reloadTeam().catch((e) => toast('Could not load team: ' + e.message)); }, [teamId, hub && hub.teams.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // "who's on TeamHub": a heartbeat about once a minute while the app is open and visible
  useEffect(() => {
    if (!user) return;
    const beat = () => { if (document.visibilityState === 'visible') api.touchSeen().catch(() => {}); };
    beat(); const id = setInterval(beat, 60000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', beat); };
  }, [api, user]);

  const reloadOrg = useCallback(async () => {
    if (!orgId || orgId === 'programs' || orgId === 'compare' || orgId === 'clients') return; const ids = orgTeams(orgId).map((t) => t.id);
    setOrgData(await api.loadOrgData(ids));
  }, [api, orgId, orgTeams]);
  useEffect(() => { if (orgId && hub) reloadOrg().catch((e) => toast('Could not load schedule: ' + e.message)); }, [orgId, hub, reloadOrg, toast]);

  // theme follows the team (or the org's first team)
  useEffect(() => {
    const t = viewOrg ? orgTeams(viewOrg.id)[0] : team;
    applyTheme(t ? t.color : SWATCHES[0]);
  }, [team, viewOrg, orgTeams]);

  /** Run a backend write; `optimistic` is applied to tdata first. */
  const save = useCallback(async (fn, { optimistic, reload } = {}) => {
    if (optimistic) setTdata((d) => optimistic(d));
    setPending((n) => n + 1);
    try { const r = await fn(api); if (reload) await reloadTeam(); return r; }
    catch (e) { toast(/permission|row-level|policy/i.test(e.message || '') ? 'You have view-only access.' : 'Could not save. ' + (e.message || 'Try again.')); await reloadTeam().catch(() => {}); throw e; }
    finally { setPending((n) => n - 1); }
  }, [api, reloadTeam, toast]);

  const savePrefs = useCallback((patch) => {
    setHub((h) => ({ ...h, prefs: { ...h.prefs, ...patch } }));
    api.savePrefs(user, { ...prefs, ...patch }).catch(() => toast('Could not save your layout.'));
  }, [api, user, prefs, toast]);

  const menuAvailable = useCallback((m, t = team) => {
    const r = roleOf(t); const coach = r === 'admin' || r === 'coach';
    // a private client's team shows only its calendar, its program and a few basics
    const cp = (t && t.clientProgram) || '';
    if (m.client ? m.client !== cp : cp && !CLIENT_PAGES.includes(m.id)) return false;
    if (r === 'sportsmed') return MED_PAGES.includes(m.id);
    if (r === 'athlete') return ATHLETE_PAGES.includes(m.id) && !(m.sports && !(t && m.sports.includes(t.sport)));
    if (m.coach && !coach) return false;
    if (m.admin && r !== 'admin') return false;
    if (m.sports && !(t && m.sports.includes(t.sport))) return false;
    return true;
  }, [team, orgs]); // eslint-disable-line react-hooks/exhaustive-deps

  // a page this role can't open (e.g. sports med landing on Home) goes to the first one it can
  useEffect(() => {
    if (!team) return; const m = MENUS.find((x) => x.id === page);
    if (m && !menuAvailable(m)) { const first = MENUS.find((x) => menuAvailable(x)); if (first) setPage(first.id); }
  }, [team, page, menuAvailable]);

  const selectTeam = useCallback((id) => {
    const t = teams.find((x) => x.id === id);
    setOrgId(null); setTeamId(id);
    // stay on the same page; swap to the sport's sister page when needed
    const m = MENUS.find((x) => x.id === page);
    if (t && m && !menuAvailable(m, t)) setPage(SISTER[m.id] && menuAvailable(MENUS.find((x) => x.id === SISTER[m.id]), t) ? SISTER[m.id] : 'home');
  }, [teams, page, menuAvailable]);

  const openDialog = useCallback((render) => {
    const id = Math.random();
    const close = () => setDialogs((ds) => ds.filter((d) => d.id !== id));
    setDialogs((ds) => [...ds, { id, render, close }]);
    return close;
  }, []);
  const confirm = useCallback((title, msg, ok = 'Delete') => new Promise((res) => {
    const done = (close, v) => { close(); res(v); };
    openDialog((close) => <Modal title={title} onClose={() => done(close, false)}
      actions={<><button className="btn" onClick={() => done(close, false)}>Cancel</button><button className="btn primary" onClick={() => done(close, true)}>{ok}</button></>}>
      <p style={{ margin: 0 }}>{msg}</p></Modal>);
  }), [openDialog]);

  const value = {
    api, user, hub, orgs, teams, teamList, orgTeams, prefs, savePrefs, reloadHub, setHub,
    team, teamId, role, isCoach, isAdmin, isMed, seesMed, isAthlete, isOwner, orgOf, roleOf, selectTeam, menuAvailable,
    viewOrg, openOrg: (id) => setOrgId(id), closeOrg: () => setOrgId(null), orgData, reloadOrg,
    page, go: (p) => { setPage(p); window.scrollTo(0, 0); },
    tdata, setTdata, reloadTeam, save, pending,
    toast, toastMsg, openDialog, dialogs, confirm,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
