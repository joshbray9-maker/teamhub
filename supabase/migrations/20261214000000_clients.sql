-- Private clients (Josh, 2026-12-14): a client is a team of its own with one athlete, so they get
-- their own sign-in, calendar and program through the usual team access rules. client_program
-- says which program the client follows: 'strength' (a Program Builder program switched on for
-- them, as for any team) or 'running' (the running calendar below). '' = a normal team.
alter table public.teams add column client_program text not null default ''
  check (client_program in ('', 'strength', 'running'));

-- Running program: sessions written by the coach on a day; the athlete logs how it went.
-- planned_km is the coach's distance for the week's planned total; distance_km is what the
-- athlete ran (counted in the completed total when completed is true).
create table public.run_sessions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  day date not null,
  sort int not null default 0,
  title text not null default '',
  plan text not null default '',
  planned_km numeric(6,2),
  completed boolean,                 -- null = not logged yet
  rpe int check (rpe between 1 and 10),
  time_total text not null default '', -- 'h:mm:ss' or 'mm:ss'
  avg_pace text not null default '',   -- 'm:ss' per km
  distance_km numeric(6,2),
  notes text not null default '',      -- the athlete's own note
  updated_at timestamptz not null default now()
);
create index on public.run_sessions (team_id, day);
alter table public.run_sessions enable row level security;
create policy run_select on public.run_sessions for select to authenticated using (can_read_team(team_id));
create policy run_insert on public.run_sessions for insert to authenticated with check (can_edit_team(team_id));
create policy run_update on public.run_sessions for update to authenticated using (can_edit_team(team_id)) with check (can_edit_team(team_id));
create policy run_delete on public.run_sessions for delete to authenticated using (can_edit_team(team_id));

-- The athlete's log on a session: only the result fields, only on their own team.
create or replace function public.log_run(p_id uuid, p_completed boolean, p_rpe int, p_time text, p_pace text, p_km numeric, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select team_id into t from run_sessions where id = p_id;
  if t is null or not coalesce(team_role(t) = 'athlete' or can_edit_team(t), false) then raise exception 'Not your session'; end if;
  update run_sessions set completed = p_completed, rpe = p_rpe, time_total = left(coalesce(p_time, ''), 20),
    avg_pace = left(coalesce(p_pace, ''), 20), distance_km = p_km, notes = left(coalesce(p_notes, ''), 2000), updated_at = now()
  where id = p_id;
end $$;
revoke execute on function public.log_run(uuid, boolean, int, text, text, numeric, text) from public, anon;
grant execute on function public.log_run(uuid, boolean, int, text, text, numeric, text) to authenticated;
