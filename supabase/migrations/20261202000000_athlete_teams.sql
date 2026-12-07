-- Athletes on more than one team (Josh, 2026-12-07): an admin can switch on extra teams for an
-- athlete account (e.g. a player on both the U16 and U18 rosters). On each extra team they can be
-- matched to that team's roster player (member_teams.player_id), so their self-assessment and chat
-- name work there too; with no match they still see the team, like a viewer on the athlete pages.
-- The team of the player the account was made for always stays on.
alter table public.member_teams add column player_id uuid references public.players on delete set null;

-- The signed-in athlete's roster player on a team: the account's own player, else the one matched
-- on that team. Null for anyone who isn't an athlete on that team.
create or replace function public.my_player(p_team uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from teams t join memberships m on m.org_id = t.org_id and m.user_id = auth.uid() and m.role = 'athlete'
    join players p on p.team_id = t.id
      and (p.id = m.player_id or p.id in (select x.player_id from member_teams x where x.user_id = m.user_id and x.team_id = t.id))
  where t.id = p_team and team_role(t.id) = 'athlete'
  order by (p.id = m.player_id) desc limit 1
$$;
revoke execute on function public.my_player(uuid) from public, anon, authenticated;

-- An athlete's teams: [{ team, player }] (player may be null). The home team is always kept.
create or replace function public.set_athlete_teams(p_org uuid, p_user uuid, p_links jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare home uuid; l jsonb := coalesce(p_links, '[]'::jsonb);
begin
  if org_role(p_org) is distinct from 'admin' then raise exception 'Only an organization admin can change team access'; end if;
  if (select role from memberships where org_id = p_org and user_id = p_user) is distinct from 'athlete' then raise exception 'That account is not an athlete'; end if;
  if exists (select 1 from jsonb_array_elements(l) x where (x->>'team')::uuid not in (select id from teams where org_id = p_org)) then
    raise exception 'A chosen team is not in this organization';
  end if;
  if exists (select 1 from jsonb_array_elements(l) x where nullif(x->>'player', '') is not null
      and not exists (select 1 from players p where p.id = (x->>'player')::uuid and p.team_id = (x->>'team')::uuid)) then
    raise exception 'A chosen player is not on that team';
  end if;
  select p.team_id into home from memberships m join players p on p.id = m.player_id join teams t on t.id = p.team_id and t.org_id = m.org_id
    where m.org_id = p_org and m.user_id = p_user;
  delete from member_teams where org_id = p_org and user_id = p_user;
  insert into member_teams (org_id, user_id, team_id, player_id)
    select distinct on (s.t) p_org, p_user, s.t, s.pl from (
      select (x->>'team')::uuid t, nullif(x->>'player', '')::uuid pl from jsonb_array_elements(l) x
      union all select home, null where home is not null) s
    order by s.t, s.pl nulls last;
  -- an athlete with no team rows would see every team: never allowed
  if not exists (select 1 from member_teams where org_id = p_org and user_id = p_user) then
    raise exception 'Switch on at least one team';
  end if;
end $$;
revoke execute on function public.set_athlete_teams(uuid, uuid, jsonb) from public, anon;
grant execute on function public.set_athlete_teams(uuid, uuid, jsonb) to authenticated;

-- set_member_teams is for staff; "every team" must never reach an athlete account
create or replace function public.set_member_teams(p_org uuid, p_user uuid, p_teams uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if org_role(p_org) is distinct from 'admin' then raise exception 'Only an organization admin can change team access'; end if;
  if (select role from memberships where org_id = p_org and user_id = p_user) = 'athlete' then raise exception 'Use the athlete team list for an athlete account'; end if;
  if exists (select 1 from unnest(coalesce(p_teams, '{}')) x where x not in (select id from teams where org_id = p_org)) then
    raise exception 'A chosen team is not in this organization';
  end if;
  delete from member_teams where org_id = p_org and user_id = p_user;
  if coalesce(array_length(p_teams, 1), 0) > 0 and (select role from memberships where org_id = p_org and user_id = p_user) <> 'admin' then
    insert into member_teams (org_id, user_id, team_id) select p_org, p_user, unnest(p_teams);
  end if;
end $$;

-- the athlete's own link, on whichever of their teams they're looking at
create or replace function public.my_assess_token(p_team uuid) returns text
language sql stable security definer set search_path = public as $$
  select l.token from self_assess_links l where l.player_id = my_player(p_team)
$$;

-- chat: an athlete shows as their roster name on that team
create or replace function public.chat_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.author := coalesce(
    (select p.name from players p where p.id = my_player(new.team_id)),
    (select coalesce(nullif(btrim(display_name), ''), email) from profiles where id = auth.uid()), '');
  new.created_at := now();
  new.body := btrim(new.body);
  return new;
end $$;

-- merging two profiles also repoints an athlete's match on that team (same as before otherwise)
create or replace function public.merge_players(p_keep uuid, p_drop uuid) returns void
language plpgsql security definer set search_path = public as $$
declare k players; d players;
begin
  select * into k from players where id = p_keep;
  select * into d from players where id = p_drop;
  if k.id is null or d.id is null then raise exception 'Player not found'; end if;
  if k.id = d.id then return; end if;
  if k.team_id <> d.team_id then raise exception 'Both profiles have to be on the same team: move one first'; end if;
  if not can_edit_team(k.team_id) then raise exception 'You need coach or admin access to this team to merge players'; end if;

  update test_results r set values = x.values || r.values, updated_at = now()
    from test_results x where r.player_id = p_keep and x.player_id = p_drop and x.session_id = r.session_id;
  delete from test_results where player_id = p_drop and session_id in (select session_id from test_results where player_id = p_keep);
  update test_results set player_id = p_keep where player_id = p_drop;

  update game_stats s set stats = x.stats || s.stats, updated_at = now()
    from game_stats x where s.player_id = p_keep and x.player_id = p_drop and x.game_id = s.game_id;
  delete from game_stats where player_id = p_drop and game_id in (select game_id from game_stats where player_id = p_keep);
  update game_stats set player_id = p_keep where player_id = p_drop;

  delete from self_assessments where player_id = p_drop and game_id is not null
    and game_id in (select game_id from self_assessments where player_id = p_keep and game_id is not null);
  update self_assessments set player_id = p_keep where player_id = p_drop;
  delete from self_assess_links where player_id = p_drop;

  -- check-ins: one per day per player; the kept profile's day wins
  delete from checkins where player_id = p_drop and date in (select date from checkins where player_id = p_keep);
  update checkins set player_id = p_keep where player_id = p_drop;

  update ipps i set data = x.data || i.data, updated_at = now()
    from ipps x where i.player_id = p_keep and x.player_id = p_drop and x.team_id = i.team_id;
  delete from ipps where player_id = p_drop and team_id in (select team_id from ipps where player_id = p_keep);
  update ipps set player_id = p_keep where player_id = p_drop;

  update injuries set player_id = p_keep where player_id = p_drop;
  update scat_tests set player_id = p_keep where player_id = p_drop;
  update memberships set player_id = p_keep where player_id = p_drop;
  update invites set player_id = p_keep where player_id = p_drop;
  update member_teams set player_id = p_keep where player_id = p_drop;

  update lineups set slots = replace(slots::text, p_drop::text, p_keep::text)::jsonb
    where team_id = k.team_id and slots::text like '%' || p_drop::text || '%';
  update gym_config set overrides = (overrides - p_drop::text)
      || case when overrides ? p_keep::text then '{}'::jsonb else jsonb_build_object(p_keep::text, overrides -> p_drop::text) end
    where team_id = k.team_id and overrides ? p_drop::text;

  update settings s set value = jsonb_set(s.value, '{rows}', coalesce((
      select jsonb_agg(case when r->>'player_id' = p_drop::text then jsonb_set(r, '{player_id}', to_jsonb(p_keep::text)) else r end)
      from jsonb_array_elements(s.value->'rows') r
      where not (r->>'player_id' = p_drop::text and exists (select 1 from jsonb_array_elements(s.value->'rows') q where q->>'player_id' = p_keep::text))), '[]'::jsonb))
    where s.team_id = k.team_id and s.key = 'league_stats' and jsonb_typeof(s.value->'rows') = 'array' and s.value::text like '%' || p_drop::text || '%';

  update players set
    num = coalesce(nullif(k.num, ''), d.num), position = coalesce(nullif(k.position, ''), d.position),
    shoots = coalesce(nullif(k.shoots, ''), d.shoots), year = coalesce(nullif(k.year, ''), d.year),
    height = coalesce(nullif(k.height, ''), d.height), weight = coalesce(nullif(k.weight, ''), d.weight),
    hometown = coalesce(nullif(k.hometown, ''), d.hometown), photo = coalesce(nullif(k.photo, ''), d.photo),
    active = k.active or d.active
  where id = p_keep;
  delete from players where id = p_drop;
end $$;
revoke execute on function public.merge_players(uuid, uuid) from public, anon;
grant execute on function public.merge_players(uuid, uuid) to authenticated;
