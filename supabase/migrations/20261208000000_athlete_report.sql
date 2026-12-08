-- Athlete report visibility (Josh, 2026-12-08): coaches switch, per team, whether athletes can
-- open their own report, and which parts of it: their testing results (every testing day),
-- their progress (latest vs first, best, charts with the team median) and their self-assessment
-- summary. Saved in settings, key 'athlete_view' = {"on": bool, "results": bool, "progress": bool,
-- "assess": bool}; coaches write it (settings policy: can_edit_team).
--
-- Athletes still cannot read test_results, test_sessions, checkins or self_assessments. my_report()
-- is the only way in: it answers for the caller's own player (my_player) only, and leaves out
-- every part that is switched off, so the switch holds on the server, not just in the app.
-- Team medians are aggregates of team testing days only, and only where at least 3 athletes have
-- a result, so a median never shows one other athlete's number.
create or replace function public.my_report(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pid uuid := my_player(p_team);
  v jsonb;
  tf date;
  r_on boolean; p_on boolean; a_on boolean;
  out jsonb;
begin
  if pid is null then raise exception 'Only an athlete on this team has a report here'; end if;
  select value into v from settings where team_id = p_team and key = 'athlete_view';
  v := coalesce(v, '{}'::jsonb);
  if not coalesce((v->>'on')::boolean, false) then return jsonb_build_object('on', false); end if;
  r_on := coalesce((v->>'results')::boolean, false);
  p_on := coalesce((v->>'progress')::boolean, false);
  a_on := coalesce((v->>'assess')::boolean, false);
  out := jsonb_build_object('on', true, 'player', pid, 'results', r_on, 'progress', p_on, 'assess', a_on);

  if r_on or p_on then
    out := out || jsonb_build_object(
      'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'tested_on', s.tested_on, 'battery', s.battery, 'individual', s.individual) order by s.tested_on), '[]'::jsonb)
        from test_sessions s where s.team_id = p_team and exists (select 1 from test_results r where r.session_id = s.id and r.player_id = pid)),
      'mine', (select coalesce(jsonb_agg(jsonb_build_object('session_id', r.session_id, 'player_id', r.player_id, 'values', r.values)), '[]'::jsonb)
        from test_results r join test_sessions s on s.id = r.session_id where s.team_id = p_team and r.player_id = pid));
  end if;

  if p_on then
    select g.team_from into tf from gym_config g where g.team_id = p_team;
    out := out || jsonb_build_object('team_from', tf, 'medians', (
      select coalesce(jsonb_agg(jsonb_build_object('tested_on', q.d, 'k', q.k, 'median', q.m) order by q.d), '[]'::jsonb) from (
        select s.tested_on d, e.key k, percentile_cont(0.5) within group (order by (e.value #>> '{}')::numeric) m
        from test_sessions s join test_results r on r.session_id = s.id cross join lateral jsonb_each(r.values) e
        where s.team_id = p_team and not s.individual and (tf is null or s.tested_on >= tf) and jsonb_typeof(e.value) = 'number'
        group by s.id, s.tested_on, e.key having count(*) >= 3) q));
  end if;

  if a_on then
    out := out || jsonb_build_object(
      'checkins', (select coalesce(jsonb_agg(jsonb_build_object('player_id', c.player_id, 'date', c.date, 'practice_rpe', c.practice_rpe, 'gym_rpe', c.gym_rpe)), '[]'::jsonb)
        from checkins c where c.player_id = pid),
      'assessments', (select coalesce(jsonb_agg(jsonb_build_object('player_id', a.player_id, 'game_id', a.game_id, 'game_date', a.game_date, 'opponent', a.opponent, 'answers', a.answers)), '[]'::jsonb)
        from self_assessments a where a.player_id = pid),
      'questions', (select value from settings where team_id = p_team and key = 'assess_questions'));
  end if;
  return out;
end $$;
revoke all on function public.my_report(uuid) from public;
grant execute on function public.my_report(uuid) to authenticated;
