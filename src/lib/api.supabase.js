// Data access against Supabase. Every call runs as the signed-in user, so the database's RLS
// rules decide what each person can read or change; nothing here is a permission check.
import { supabase } from './supabaseClient.js';

const ok = ({ data, error }) => { if (error) throw error; return data; };

/* ---------- row <-> app shapes ---------- */
const teamIn = (t) => ({ id: t.id, org_id: t.org_id, name: t.name, school: t.school, sport: t.sport, level: t.level, color: t.color, logo: t.logo_url, leagueName: t.league_name, leagueUrl: t.league_url, syncUrl: t.sync_url, syncEnabled: t.sync_enabled, sort_order: t.sort_order, created_at: t.created_at, clientProgram: t.client_program || '' });
const num = (v) => (v === null || v === undefined || v === '' ? null : +v);
const runIn = (r) => ({ ...r, planned_km: num(r.planned_km), distance_km: num(r.distance_km) });
const runOut = (r) => ({ id: r.id, day: r.day, sort: r.sort || 0, title: r.title || '', plan: r.plan || '', planned_km: num(r.planned_km), completed: r.completed ?? null, rpe: r.rpe || null, time_total: r.time_total || '', avg_pace: r.avg_pace || '', distance_km: num(r.distance_km), notes: r.notes || '' });
const teamOut = (t) => ({ org_id: t.org_id, name: t.name, school: t.school || '', sport: t.sport, level: t.level, color: t.color, logo_url: t.logo || null, league_name: t.leagueName || '', league_url: t.leagueUrl || '', sync_url: t.syncUrl || '', sync_enabled: t.syncEnabled !== false, sort_order: t.sort_order ?? 0, client_program: t.clientProgram || '' });
const gameIn = (g) => ({ id: g.id, date: g.date, time: g.time, home: g.home, away: g.away, hs: g.home_score, as: g.away_score, venue: g.venue, round: g.round, source: g.source, ext_id: g.ext_id, sync_flag: g.sync_flag, sync_changes: g.sync_changes });
const gameOut = (teamId, g) => ({ team_id: teamId, date: g.date, time: g.time || '', home: g.home, away: g.away, home_score: g.hs ?? null, away_score: g.as ?? null, venue: g.venue || '', round: g.round || '', source: g.source || 'manual', ext_id: g.ext_id || null });
const eventOut = (teamId, e) => ({ team_id: teamId, date: e.date, time: e.time || '', title: e.title, kind: e.kind === 'practice' ? 'practice' : 'event', location: e.location || '', ext_id: e.ext_id || null,
  // only when the caller sets it, so a form without an end time doesn't clear one
  ...('end_time' in e ? { end_time: (e.time && e.end_time) || null } : {}) });
const scDayIn = (d) => ({ theme: d.theme, intensity: d.intensity, ...(d.time ? { time: d.time } : {}), ...(d.end_time ? { end: d.end_time } : {}), ...(d.note ? { note: d.note } : {}), ...(d.pdf_color ? { pdfColor: d.pdf_color } : {}) });
const notifIn = (n) => ({ id: n.id, text: n.text, read: n.read, ts: Date.parse(n.created_at) });
const chatIn = (m) => ({ id: m.id, channel: m.channel || 'team', user_id: m.user_id, author: m.author, body: m.body, ts: Date.parse(m.created_at) });

async function saveRows(table, rows) {
  const upd = rows.filter((r) => r.id), ins = rows.filter((r) => !r.id).map(({ id, ...r }) => r);
  const out = [];
  if (upd.length) out.push(...ok(await supabase.from(table).upsert(upd).select()));
  if (ins.length) out.push(...ok(await supabase.from(table).insert(ins).select()));
  return out;
}

export const api = {
  /* ---------- auth ---------- */
  async getUser() { const { data } = await supabase.auth.getSession(); return data.session ? data.session.user : null; },
  onAuthChange(cb) { const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(s ? s.user : null)); return () => data.subscription.unsubscribe(); },
  async signIn(email, password) { ok(await supabase.auth.signInWithPassword({ email, password })); },
  async signUp(email, password, back) { return ok(await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + (back || '') } })); },
  async signOut() { await supabase.auth.signOut(); },
  async resetPassword(email) { ok(await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/reset' })); },
  async updatePassword(password) { ok(await supabase.auth.updateUser({ password })); },

  /* ---------- hub ---------- */
  async loadHub(user) {
    const [mem, orgs, teams, prefs] = await Promise.all([
      supabase.from('memberships').select('org_id, role').eq('user_id', user.id),
      supabase.from('organizations').select('*'),
      supabase.from('teams').select('*').order('sort_order').order('created_at'),
      supabase.from('user_settings').select('value').eq('user_id', user.id).maybeSingle(),
    ]);
    const roles = Object.fromEntries(ok(mem).map((m) => [m.org_id, m.role]));
    const og = ok(orgs);
    const orgLogo = Object.fromEntries(og.map((o) => [o.id, o.logo_url || null]));
    // orgLogo: the organization's logo, shown for teams without their own (never saved on the team)
    return { orgs: og.map((o) => ({ ...o, role: roles[o.id] || null })), teams: ok(teams).map((t) => ({ ...teamIn(t), orgLogo: orgLogo[t.org_id] })), prefs: (ok(prefs) || {}).value || {} };
  },
  async savePrefs(user, value) { ok(await supabase.from('user_settings').upsert({ user_id: user.id, value })); },

  async loadTeamData(teamId, canEdit, med = false) {
    const q = (t) => supabase.from(t).select('*').eq('team_id', teamId);
    const [games, events, standings, notifs, weeks, days, settings, coach, cands, run, inj] = await Promise.all([
      q('games').order('date'), q('events').order('date'), q('standings').maybeSingle(),
      q('notifications').order('created_at', { ascending: false }).limit(60),
      q('sc_weeks'), q('sc_days'), q('settings'),
      canEdit ? q('coach_notes').maybeSingle() : Promise.resolve({ data: null }),
      canEdit ? q('sync_candidates').eq('status', 'open').order('found_at') : Promise.resolve({ data: [] }),
      supabase.from('sync_runs').select('*').eq('team_id', teamId).order('ran_at', { ascending: false }).limit(1).maybeSingle(),
      // injuries: admins, coaches and sports med only (RLS); everyone else gets none
      canEdit || med ? q('injuries').order('updated_at', { ascending: false }) : Promise.resolve({ data: [] }),
    ]);
    const st = ok(standings), set = Object.fromEntries(ok(settings).map((s) => [s.key, s.value])), c = ok(coach), r = ok(run);
    return {
      league: { groups: st ? st.groups : [], updatedAt: st ? Date.parse(st.updated_at) : null, games: ok(games).map(gameIn) },
      events: ok(events),
      notifs: ok(notifs).map(notifIn),
      sc: {
        weeks: Object.fromEntries(ok(weeks).map((w) => [w.week_start, { phase: w.phase, week: w.season_week }])),
        days: Object.fromEntries(ok(days).map((d) => [d.date, scDayIn(d)])),
        loads: set.sc_loads, band: set.sc_band,
      },
      coach: canEdit ? (c ? { notes: c.notes, todos: c.todos } : { notes: '', todos: [] }) : null,
      candidates: ok(cands),
      lastRun: r ? { ok: r.ok, message: r.message, ts: Date.parse(r.ran_at) } : null,
      injuries: ok(inj),
    };
  },
  async loadOrgData(teamIds) {
    if (!teamIds.length) return {};
    const [g, e, s, w] = await Promise.all([supabase.from('games').select('*').in('team_id', teamIds), supabase.from('events').select('*').in('team_id', teamIds),
      supabase.from('sc_days').select('*').in('team_id', teamIds), supabase.from('sc_weeks').select('*').in('team_id', teamIds)]);
    const out = Object.fromEntries(teamIds.map((id) => [id, { games: [], events: [], sc: {}, weeks: {} }]));
    ok(g).forEach((x) => out[x.team_id].games.push(gameIn(x)));
    ok(e).forEach((x) => out[x.team_id].events.push(x));
    ok(s).forEach((x) => { out[x.team_id].sc[x.date] = scDayIn(x); });
    ok(w).forEach((x) => { out[x.team_id].weeks[x.week_start] = { phase: x.phase, week: x.season_week }; });
    return out;
  },

  /* ---------- games / events / league ---------- */
  async saveGames(teamId, games) { return (await saveRows('games', games.map((g) => ({ id: g.id, ...gameOut(teamId, g) })))).map(gameIn); },
  async deleteGame(id) { ok(await supabase.from('games').delete().eq('id', id)); },
  async clearGameFlag(id) { ok(await supabase.from('games').update({ sync_flag: null, sync_changes: null }).eq('id', id)); },
  async saveEvents(teamId, events) { return saveRows('events', events.map((e) => ({ id: e.id, ...eventOut(teamId, e) }))); },
  async deleteEvent(id) { ok(await supabase.from('events').delete().eq('id', id)); },
  async saveStandings(teamId, groups) { ok(await supabase.from('standings').upsert({ team_id: teamId, groups, updated_at: new Date().toISOString() })); },
  async addNotif(teamId, text) { return notifIn(ok(await supabase.from('notifications').insert({ team_id: teamId, text }).select().single())); },
  async markNotifs(teamId, ids) { let q = supabase.from('notifications').update({ read: true }).eq('team_id', teamId); if (ids) q = q.in('id', ids); ok(await q); },
  async clearNotifs(teamId) { ok(await supabase.from('notifications').delete().eq('team_id', teamId)); },
  async resolveCandidate(id, status) { ok(await supabase.from('sync_candidates').update({ status }).eq('id', id)); },
  async syncNow(teamId) { const { data, error } = await supabase.functions.invoke('league-sync', { body: { team_id: teamId } }); if (error) throw error; return data; },

  /* ---------- S&C ---------- */
  async saveScDay(teamId, date, x) {
    if (!x) return ok(await supabase.from('sc_days').delete().eq('team_id', teamId).eq('date', date));
    ok(await supabase.from('sc_days').upsert({ team_id: teamId, date, theme: x.theme || '', intensity: x.intensity || '', time: x.time || null, end_time: (x.time && x.end) || null, note: x.note || '', pdf_color: x.pdfColor || null }));
  },
  async saveScWeek(teamId, mk, w) { ok(await supabase.from('sc_weeks').upsert({ team_id: teamId, week_start: mk, phase: w.phase || '', season_week: w.week || '' })); },
  async removeScWeek(teamId, mk, lastDay) {
    ok(await supabase.from('sc_weeks').delete().eq('team_id', teamId).eq('week_start', mk));
    ok(await supabase.from('sc_days').delete().eq('team_id', teamId).gte('date', mk).lte('date', lastDay));
  },
  /** Imported S&C plan: upserts the given days and weeks, leaves the rest alone. */
  async saveScBulk(teamId, days, weeks) {
    const d = Object.entries(days).map(([date, x]) => ({ team_id: teamId, date, theme: x.theme || '', intensity: x.intensity || '', note: x.note || '', pdf_color: null }));
    const w = Object.entries(weeks).map(([mk, x]) => ({ team_id: teamId, week_start: mk, phase: x.phase || '', season_week: x.week || '' }));
    if (d.length) ok(await supabase.from('sc_days').upsert(d));
    if (w.length) ok(await supabase.from('sc_weeks').upsert(w));
  },
  async saveSetting(teamId, key, value) { ok(await supabase.from('settings').upsert({ team_id: teamId, key, value })); },
  async saveCoach(teamId, c) { ok(await supabase.from('coach_notes').upsert({ team_id: teamId, notes: c.notes || '', todos: c.todos || [], updated_at: new Date().toISOString() })); },

  /* ---------- chat ---------- */
  /** One channel's newest `limit` messages (oldest first), or the ones before `beforeTs`.
   *  Channels: 'team' (everyone in the org) and 'staff' (admins + coaches; RLS enforces it). */
  async listChat(teamId, { channel = 'team', beforeTs, limit = 100 } = {}) {
    let q = supabase.from('chat_messages').select('*').eq('team_id', teamId).eq('channel', channel).order('created_at', { ascending: false }).limit(limit);
    if (beforeTs) q = q.lt('created_at', new Date(beforeTs).toISOString());
    return ok(await q).map(chatIn).reverse();
  },
  async sendChat(teamId, body, channel = 'team') { return chatIn(ok(await supabase.from('chat_messages').insert({ team_id: teamId, channel, body }).select().single())); },
  async deleteChat(id) { ok(await supabase.from('chat_messages').delete().eq('id', id)); },
  /** Live updates for one team's chat. Realtime only delivers rows this user may read. */
  subscribeChat(teamId, channel, { onAdd, onRemove }) {
    const ch = supabase.channel(`chat:${teamId}:${channel}`)
      // Realtime filters on one column, so the channel is checked here
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `team_id=eq.${teamId}` }, (p) => { if ((p.new.channel || 'team') === channel) onAdd(chatIn(p.new)); })
      // delete events can't be filtered by team and carry only the id; ids from other teams are ignored
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_messages' }, (p) => p.old && onRemove(p.old.id))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  },

  /* ---------- roster ---------- */
  async listPlayers(teamId) { return ok(await supabase.from('players').select('*').eq('team_id', teamId).order('created_at')); },
  /** Insert or update players (rows with an id are updated). */
  async savePlayers(teamId, players) {
    return saveRows('players', players.map((p) => ({ id: p.id, team_id: teamId, num: p.num || '', name: p.name, position: p.position || '', shoots: p.shoots || '', year: p.year || '', height: p.height || '', weight: p.weight || '', hometown: p.hometown || '', active: p.active !== false, source: p.source || 'manual', ...(p.photo !== undefined ? { photo: p.photo } : {}) })));
  },
  async deletePlayer(id) { ok(await supabase.from('players').delete().eq('id', id)); },
  /** Moves a player (with their injuries) to another team; see the move_player() function. */
  async movePlayer(id, teamId) { ok(await supabase.rpc('move_player', { p_player: id, p_team: teamId })); },
  /** Merges two profiles of one player on a team: p_drop's records move to p_keep, then p_drop is deleted. */
  async mergePlayers(keepId, dropId) { ok(await supabase.rpc('merge_players', { p_keep: keepId, p_drop: dropId })); },
  /** Stores a player photo in the private bucket; returns its path (saved on the player). */
  async uploadPlayerPhoto(teamId, blob) {
    const path = `${teamId}/p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    ok(await supabase.storage.from('player-photos').upload(path, blob, { contentType: 'image/jpeg' }));
    return path;
  },
  /** Short-lived links for photo paths: { path: url } */
  async photoUrls(paths) {
    const list = [...new Set(paths.filter(Boolean))]; if (!list.length) return {};
    const r = ok(await supabase.storage.from('player-photos').createSignedUrls(list, 3600));
    return Object.fromEntries(r.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  },

  /* ---------- injuries (staff only) ---------- */
  async saveInjuries(teamId, list) {
    const text = ['player_id', 'status', 'injury', 'body_area', 'side', 'details', 'limitations'], dates = ['injured_on', 'return_practice', 'return_play', 'cleared_on'];
    return saveRows('injuries', list.map((i) => ({ id: i.id, team_id: teamId,
      ...Object.fromEntries(text.map((c) => [c, i[c] ?? ''])), ...Object.fromEntries(dates.map((c) => [c, i[c] || null])) })));
  },
  async deleteInjury(id) { ok(await supabase.from('injuries').delete().eq('id', id)); },
  /** SCAT6 tests of the team's players (staff only, RLS). */
  async listScats(teamId) {
    return ok(await supabase.from('scat_tests').select('*, players!inner(team_id)').eq('players.team_id', teamId).order('tested_on')).map(({ players, ...t }) => t);
  },
  async saveScat(t) {
    const row = { player_id: t.player_id, tested_on: t.tested_on, kind: t.kind, injury_id: t.injury_id || null, examiner: t.examiner || '', data: t.data || {}, notes: t.notes || '' };
    return ok(t.id ? await supabase.from('scat_tests').update(row).eq('id', t.id).select().single() : await supabase.from('scat_tests').insert(row).select().single());
  },
  async deleteScat(id) { ok(await supabase.from('scat_tests').delete().eq('id', id)); },

  /* ---------- programs (private to their author) ---------- */
  async listPrograms() { return ok(await supabase.from('programs').select('*').order('updated_at', { ascending: false })); },
  async saveProgram(p) {
    const row = { name: p.name || 'Untitled program', folder: p.folder || '', data: p.data || {} };
    return ok(p.id ? await supabase.from('programs').update(row).eq('id', p.id).select().single() : await supabase.from('programs').insert(row).select().single());
  },
  async deleteProgram(id) { ok(await supabase.from('programs').delete().eq('id', id)); },
  /** Which programs are shared with which teams (the author's own shares only). */
  async listProgramShares() { return ok(await supabase.from('program_shares').select('program_id, team_id, shared_at')); },
  async setProgramShare(programId, teamId, on) {
    if (on) ok(await supabase.from('program_shares').upsert({ program_id: programId, team_id: teamId }, { onConflict: 'program_id,team_id', ignoreDuplicates: true }));
    else ok(await supabase.from('program_shares').delete().eq('program_id', programId).eq('team_id', teamId));
  },
  /** The programs shared with a team, for anyone on it (team_programs checks membership). */
  async teamPrograms(teamId) { return ok(await supabase.rpc('team_programs', { p_team: teamId })) || []; },

  /* ---------- running programs (clients) ---------- */
  async listRuns(teamId) { return ok(await supabase.from('run_sessions').select('*').eq('team_id', teamId).order('day').order('sort')).map(runIn); },
  /** Coach: insert or update sessions (the whole row). */
  async saveRuns(teamId, list) { return (await saveRows('run_sessions', list.map((r) => ({ ...runOut(r), team_id: teamId })))).map(runIn); },
  async deleteRuns(ids) { if (ids.length) ok(await supabase.from('run_sessions').delete().in('id', ids)); },
  /** Athlete (or coach): the result fields only. */
  async logRun(r) { ok(await supabase.rpc('log_run', { p_id: r.id, p_completed: r.completed, p_rpe: r.rpe, p_time: r.time_total || '', p_pace: r.avg_pace || '', p_km: r.distance_km, p_notes: r.notes || '' })); },

  /* ---------- IPPs (staff only) ---------- */
  /** The team's IPPs: { base: data|null, players: { [player_id]: { data, updated_at } } }. */
  async listIpps(teamId) {
    const rows = ok(await supabase.from('ipps').select('player_id,data,updated_at').eq('team_id', teamId));
    const b = rows.find((r) => !r.player_id);
    return { base: b ? b.data : null, baseAt: b ? b.updated_at : null, players: Object.fromEntries(rows.filter((r) => r.player_id).map((r) => [r.player_id, { data: r.data, updated_at: r.updated_at }])) };
  },
  /** Saves the base IPP (playerId null) or an athlete's IPP. */
  async saveIpp(teamId, playerId, data) { ok(await supabase.from('ipps').upsert({ team_id: teamId, player_id: playerId || null, data }, { onConflict: 'team_id,player_key' })); },
  async deleteIpp(teamId, playerId) { ok(await supabase.from('ipps').delete().eq('team_id', teamId).eq('player_key', playerId || 'base')); },
  /* ---------- player self-assessments ---------- */
  /** Staff: each player's personal link token, { [player_id]: token }. */
  async listAssessLinks(teamId) {
    const rows = ok(await supabase.from('self_assess_links').select('player_id, token, players!inner(team_id)').eq('players.team_id', teamId));
    return Object.fromEntries(rows.map((r) => [r.player_id, r.token]));
  },
  /** Staff: a new link for a player (the old one stops working); returns the token. */
  async resetAssessLink(playerId) {
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    ok(await supabase.from('self_assess_links').upsert({ player_id: playerId, token }));
    return token;
  },
  /** Staff: every self-assessment by the team's players, newest game first. */
  async listSelfAssessments(teamId) {
    const rows = ok(await supabase.from('self_assessments').select('id, player_id, game_id, game_date, opponent, answers, submitted_at, updated_at, players!inner(team_id)')
      .eq('players.team_id', teamId).order('game_date', { ascending: false }));
    return rows.map(({ players, ...r }) => r);
  },
  async deleteSelfAssessment(id) { ok(await supabase.from('self_assessments').delete().eq('id', id)); },
  /** Public (no sign-in): what a player's link shows, or null. */
  async assessView(token) { return ok(await supabase.rpc('assess_view', { p_token: token })); },
  async assessSubmit(token, gameId, answers) { return ok(await supabase.rpc('assess_submit', { p_token: token, p_game: gameId, p_answers: answers })); },
  /** Staff: the team's daily check-ins (RPE after practice and gym), newest first. Read in pages
   *  of 1000 (a season of a full roster is several thousand rows). */
  async listCheckins(teamId) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const rows = ok(await supabase.from('checkins').select('player_id, date, practice_rpe, gym_rpe, note, submitted_at, updated_at, players!inner(team_id)')
        .eq('players.team_id', teamId).order('date', { ascending: false }).order('player_id').range(i, i + 999));
      out.push(...rows.map(({ players, ...r }) => r)); if (rows.length < 1000) return out;
    }
  },
  async deleteCheckin(playerId, date) { ok(await supabase.from('checkins').delete().eq('player_id', playerId).eq('date', date)); },
  async checkinSubmit(token, date, practice, gym, note) { return ok(await supabase.rpc('checkin_submit', { p_token: token, p_date: date, p_practice: practice ?? null, p_gym: gym ?? null, p_note: note || '' })); },
  /** A signed-in athlete's own link token for this team, or null. */
  /** The athlete's own report: only the parts their coach switched on (my_report checks it). */
  async myReport(teamId) { return ok(await supabase.rpc('my_report', { p_team: teamId })); },
  async myAssessToken(teamId) { return ok(await supabase.rpc('my_assess_token', { p_team: teamId })); },
  /** Reads a public roster page through the roster-import function: { tables } or throws. */
  async fetchRosterPage(teamId, url) {
    const { data, error } = await supabase.functions.invoke('roster-import', { body: { team_id: teamId, url } });
    if (error) throw new Error(/not found|failed to send|404/i.test(error.message) ? 'The roster import function isn\'t set up in Supabase yet (see README: Roster import from a website).' : error.message);
    if (data.error) throw new Error(data.error);
    return data;
  },
  async getSetting(teamId, key) { const r = ok(await supabase.from('settings').select('value').eq('team_id', teamId).eq('key', key).maybeSingle()); return r ? r.value : null; },

  /* ---------- game day lines ---------- */
  /** All of a team's lines: { default: {slots, updatedAt}, <gameId>: {...} } */
  async listLineups(teamId) {
    const rows = ok(await supabase.from('lineups').select('key, slots, opponent, updated_at').eq('team_id', teamId));
    return Object.fromEntries(rows.map((r) => [r.key, { slots: r.slots || {}, opponent: r.opponent || '', updatedAt: Date.parse(r.updated_at) }]));
  },
  async saveLineup(teamId, key, slots, opponent = '') {
    ok(await supabase.from('lineups').upsert({ team_id: teamId, key, game_id: key === 'default' ? null : key, slots, opponent, updated_at: new Date().toISOString() }));
  },
  async deleteLineup(teamId, key) { ok(await supabase.from('lineups').delete().eq('team_id', teamId).eq('key', key)); },

  /* ---------- S&C testing (staff only) ---------- */
  async listTests(teamId) {
    const [s, r, g] = await Promise.all([supabase.from('test_sessions').select('*').eq('team_id', teamId).order('tested_on'), supabase.from('test_results').select('session_id, player_id, values').eq('team_id', teamId),
      supabase.from('gym_config').select('team_from').eq('team_id', teamId).maybeSingle()]);
    return { sessions: ok(s), results: ok(r), teamFrom: (ok(g) || {}).team_from || null };
  },
  async createTestSession(teamId, tested_on, battery) { return ok(await supabase.from('test_sessions').insert({ team_id: teamId, tested_on, battery }).select().single()); },
  /** patch: {battery, individual} */
  async updateTestSession(id, patch) { ok(await supabase.from('test_sessions').update(patch).eq('id', id)); },
  /** First date whose testing counts in team averages ('' / null = all). */
  async setTeamAveragesFrom(teamId, date) { ok(await supabase.from('gym_config').upsert({ team_id: teamId, team_from: date || null })); },
  async deleteTestSession(id) { ok(await supabase.from('test_sessions').delete().eq('id', id)); },
  /** rows: [{player_id, values}]; a row with no values removes that player's results for the session. */
  async saveTestResults(teamId, sessionId, rows) {
    const keep = rows.filter((r) => Object.keys(r.values).length), drop = rows.filter((r) => !Object.keys(r.values).length).map((r) => r.player_id);
    if (keep.length) ok(await supabase.from('test_results').upsert(keep.map((r) => ({ session_id: sessionId, player_id: r.player_id, team_id: teamId, values: r.values, updated_at: new Date().toISOString() }))));
    if (drop.length) ok(await supabase.from('test_results').delete().eq('session_id', sessionId).in('player_id', drop));
  },
  async getGymConfig(teamId) { return ok(await supabase.from('gym_config').select('targets, overrides, leaderboard').eq('team_id', teamId).maybeSingle()) || { targets: {}, overrides: {}, leaderboard: true }; },
  /** Each active player's best result per test (see the leaderboard() function); members can call it. */
  async leaderboard(teamId) { return ok(await supabase.rpc('leaderboard', { p_team: teamId })); },
  async setLeaderboardShared(teamId, on) { ok(await supabase.from('gym_config').upsert({ team_id: teamId, leaderboard: on })); },
  async saveGymConfig(teamId, c) { ok(await supabase.from('gym_config').upsert({ team_id: teamId, targets: c.targets || {}, overrides: c.overrides || {}, updated_at: new Date().toISOString() })); },

  /* ---------- practice plans (staff only) ---------- */
  async listPractices(teamId) { return ok(await supabase.from('practice_plans').select('*').eq('team_id', teamId).order('practice_on', { ascending: false })); },
  async savePractice(teamId, p) {
    const row = { team_id: teamId, practice_on: p.practice_on, start_time: p.start_time || '', location: p.location || '', focus: p.focus || '', notes: p.notes || '', blocks: p.blocks || [] };
    return ok(p.id ? await supabase.from('practice_plans').update(row).eq('id', p.id).select().single() : await supabase.from('practice_plans').insert(row).select().single());
  },
  async deletePractice(id) { ok(await supabase.from('practice_plans').delete().eq('id', id)); },
  async listDrills(teamId) { return ok(await supabase.from('drills').select('*').eq('team_id', teamId).order('title')); },
  async saveDrill(teamId, d) { const row = { team_id: teamId, title: d.title, type: d.type || '', minutes: d.minutes || 10, notes: d.notes || '' }; return ok(d.id ? await supabase.from('drills').update(row).eq('id', d.id).select().single() : await supabase.from('drills').insert(row).select().single()); },
  async deleteDrill(id) { ok(await supabase.from('drills').delete().eq('id', id)); },

  /* ---------- playbook ---------- */
  async listPlays(teamId) { return ok(await supabase.from('plays').select('*').eq('team_id', teamId).order('category').order('sort_order').order('name')); },
  async savePlay(teamId, p) {
    const row = { team_id: teamId, name: p.name, category: p.category || 'sets', surface: p.surface || 'court', call: p.call || '', notes: p.notes || '', locked: !!p.locked, frames: p.frames || [], sort_order: p.sort_order || 0 };
    return ok(p.id ? await supabase.from('plays').update(row).eq('id', p.id).select().single() : await supabase.from('plays').insert(row).select().single());
  },
  async deletePlay(id) { ok(await supabase.from('plays').delete().eq('id', id)); },

  /* ---------- game stats ---------- */
  async listGameStats(teamId) { return ok(await supabase.from('game_stats').select('game_id, player_id, stats').eq('team_id', teamId)); },
  /** rows: [{player_id, stats}] for one game; a row with no stats removes it. */
  async saveGameStats(teamId, gameId, rows) {
    const keep = rows.filter((r) => Object.keys(r.stats).length), drop = rows.filter((r) => !Object.keys(r.stats).length).map((r) => r.player_id);
    if (keep.length) ok(await supabase.from('game_stats').upsert(keep.map((r) => ({ game_id: gameId, player_id: r.player_id, team_id: teamId, stats: r.stats, updated_at: new Date().toISOString() }))));
    if (drop.length) ok(await supabase.from('game_stats').delete().eq('game_id', gameId).in('player_id', drop));
  },

  /* ---------- spectator links (org admins) ---------- */
  async listSpectatorLinks(orgId) { return ok(await supabase.from('spectator_links').select('*').eq('org_id', orgId).order('created_at', { ascending: false })); },
  async saveSpectatorLink(orgId, l) {
    const row = { org_id: orgId, label: l.label || '', team_ids: l.team_ids && l.team_ids.length ? l.team_ids : null, show_stats: !!l.show_stats, revoked: !!l.revoked };
    return ok(l.id ? await supabase.from('spectator_links').update(row).eq('id', l.id).select().single() : await supabase.from('spectator_links').insert(row).select().single());
  },
  async deleteSpectatorLink(id) { ok(await supabase.from('spectator_links').delete().eq('id', id)); },
  /** Public (no sign-in): what a spectator link shows, or null. */
  async spectatorView(token) { return ok(await supabase.rpc('spectator_view', { p_token: token })); },

  /* ---------- my profile ---------- */
  async getMyProfile(user) { return ok(await supabase.from('profiles').select('id, email, display_name, title, phone, bio, photo').eq('id', user.id).maybeSingle()) || { id: user.id, email: user.email }; },
  async saveMyProfile(user, p) { ok(await supabase.from('profiles').update({ display_name: p.display_name || '', title: p.title || '', phone: p.phone || '', bio: p.bio || '', photo: p.photo || null }).eq('id', user.id)); },
  async uploadAvatar(user, blob) { const path = `${user.id}/a-${Date.now()}.jpg`; ok(await supabase.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg' })); return path; },
  async avatarUrls(paths) {
    const list = [...new Set(paths.filter(Boolean))]; if (!list.length) return {};
    const r = ok(await supabase.storage.from('avatars').createSignedUrls(list, 3600));
    return Object.fromEntries(r.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  },
  /** An organization's admins and coaches with their profiles (visible to its members). */
  async listStaff(orgId) {
    const mem = ok(await supabase.from('memberships').select('user_id, role').eq('org_id', orgId).in('role', ['admin', 'coach']));
    if (!mem.length) return [];
    const prof = ok(await supabase.from('profiles').select('id, email, display_name, title, phone, bio, photo').in('id', mem.map((m) => m.user_id)));
    const by = Object.fromEntries(prof.map((p) => [p.id, p]));
    return mem.map((m) => ({ ...(by[m.user_id] || { id: m.user_id, email: '' }), role: m.role }));
  },

  /* ---------- data center ---------- */
  async listDatasets(teamId) { return ok(await supabase.from('datasets').select('*').eq('team_id', teamId).order('recorded_on', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })); },
  async saveDataset(teamId, d) {
    const row = { team_id: teamId, title: d.title, kind: d.kind, recorded_on: d.recorded_on || null, columns: d.columns, rows: d.rows, shared: !!d.shared, source: d.source || '' };
    return ok(d.id ? await supabase.from('datasets').update(row).eq('id', d.id).select().single() : await supabase.from('datasets').insert(row).select().single());
  },
  async deleteDataset(id) { ok(await supabase.from('datasets').delete().eq('id', id)); },

  /* ---------- teams / orgs / members ---------- */
  async saveTeam(t) {
    const row = teamOut(t);
    if (t.id) return teamIn(ok(await supabase.from('teams').update(row).eq('id', t.id).select().single()));
    // a new team: insert, then read it back. insert().select() fails RLS here because the read
    // policy (can_read_team) can't see the row inside the same statement that creates it.
    const id = crypto.randomUUID();
    ok(await supabase.from('teams').insert({ ...row, id }));
    return teamIn(ok(await supabase.from('teams').select().eq('id', id).single()));
  },
  async deleteTeam(id) { ok(await supabase.from('teams').delete().eq('id', id)); },
  async uploadLogo(teamId, blob) {
    const path = `${teamId}/logo-${Date.now()}.png`;
    ok(await supabase.storage.from('logos').upload(path, blob, { contentType: 'image/png', upsert: true }));
    return supabase.storage.from('logos').getPublicUrl(path).data.publicUrl;
  },
  async createOrg(name, slug) { const id = ok(await supabase.rpc('create_org', { p_name: name, p_slug: slug })); return { id, name, slug, public_schedule: false, role: 'admin' }; },
  async updateOrg(id, patch) { ok(await supabase.from('organizations').update(patch).eq('id', id)); },
  async listMembers(orgId) {
    const [m, inv, mt] = await Promise.all([supabase.from('memberships').select('user_id, role, player_id').eq('org_id', orgId), supabase.from('invites').select('id, email, label, role, team_ids, token, player_id').eq('org_id', orgId),
      supabase.from('member_teams').select('user_id, team_id, player_id').eq('org_id', orgId)]);
    const mem = ok(m); const ids = mem.map((x) => x.user_id);
    const [prof, act] = ids.length ? await Promise.all([supabase.from('profiles').select('id, email').in('id', ids).then(ok), supabase.from('user_activity').select('user_id, seen_at').in('user_id', ids).then(ok)]) : [[], []];
    const em = Object.fromEntries(prof.map((p) => [p.id, p.email])), seen = Object.fromEntries(act.map((a) => [a.user_id, a.seen_at]));
    // teams: the teams a member is limited to, or null for every team
    // links: an athlete's roster player on each extra team, { [team_id]: player_id }
    const lim = {}, links = {}; ok(mt).forEach((r) => { (lim[r.user_id] = lim[r.user_id] || []).push(r.team_id); if (r.player_id) (links[r.user_id] = links[r.user_id] || {})[r.team_id] = r.player_id; });
    return [...mem.map((x) => ({ user_id: x.user_id, email: em[x.user_id] || '(unknown)', role: x.role, player_id: x.player_id, teams: lim[x.user_id] || null, links: links[x.user_id] || {}, seen_at: seen[x.user_id] || null })),
      ...(ok(inv) || []).map((x) => ({ id: x.id, email: x.email || '', label: x.label || '', role: x.role, player_id: x.player_id, pending: true, token: x.token, teams: x.team_ids && x.team_ids.length ? x.team_ids : null }))];
  },
  async inviteMember(orgId, email, role, teams = null, label = '') {
    const r = ok(await supabase.rpc('invite_member', { p_org: orgId, p_email: email, p_role: role, p_teams: teams && teams.length ? teams : null }));
    if (r === 'invited' && label.trim()) ok(await supabase.from('invites').update({ label: label.trim().slice(0, 80) }).eq('org_id', orgId).eq('email', email.trim().toLowerCase()));
    return r;
  },
  /** An invite link with no email: whoever opens it joins with this role and these teams. Returns its token.
   *  An athlete link is for one `player`; the database sets its team from the player. */
  async createInviteLink(orgId, { label = '', role, teams = null, player = null }) {
    return ok(await supabase.from('invites').insert({ org_id: orgId, label: label.trim().slice(0, 80), role, team_ids: role !== 'admin' && teams && teams.length ? teams : null, player_id: role === 'athlete' ? player : null }).select('token').single()).token;
  },
  /** Limits a member to these teams (null = every team). */
  async setMemberTeams(orgId, m, teams) {
    const t = teams && teams.length ? teams : null;
    if (m.pending) ok(await supabase.from('invites').update({ team_ids: t }).eq('id', m.id));
    else ok(await supabase.rpc('set_member_teams', { p_org: orgId, p_user: m.user_id, p_teams: t }));
  },
  /** An athlete's teams: [{ team, player }] (player: their roster player there, or null). Their own team stays on. */
  async setAthleteTeams(orgId, m, links) { ok(await supabase.rpc('set_athlete_teams', { p_org: orgId, p_user: m.user_id, p_links: links })); },
  async setMemberRole(orgId, m, role) {
    if (m.pending) ok(await supabase.from('invites').update({ role }).eq('id', m.id));
    else ok(await supabase.from('memberships').update({ role }).eq('org_id', orgId).eq('user_id', m.user_id));
  },
  async removeMember(orgId, m) {
    if (m.pending) ok(await supabase.from('invites').delete().eq('id', m.id));
    else ok(await supabase.from('memberships').delete().eq('org_id', orgId).eq('user_id', m.user_id));
  },

  /** Records that the signed-in person has TeamHub open (see user_activity); admins see it in Members. */
  async touchSeen() { ok(await supabase.rpc('touch_seen')); },
  /** An invite link: { org_name, role, email, label, teams (names, null = every team) }, or null when it was used or removed. */
  async inviteInfo(token) { const r = ok(await supabase.rpc('invite_info', { p_token: token })); return (r && r[0]) || null; },
  /** Joins with an invite link; returns the organization id, or null when it was already used. */
  async acceptInvite(token) { return ok(await supabase.rpc('accept_invite', { p_token: token })); },

  /* ---------- public ---------- */
  async publicSchedule(slug) { return ok(await supabase.rpc('public_schedule', { p_slug: slug })); },
};
