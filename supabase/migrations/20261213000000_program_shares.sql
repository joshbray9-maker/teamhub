-- Shared programs (Josh, 2026-12-13): Josh switches a Program Builder program on for a team, and
-- everyone on that team (athletes included) can see it in S&C → Program and print its PDF. Switching
-- it off hides it again. The program itself stays in Josh's private `programs` table; this table
-- only says which program is shared with which team.
--
-- Only the program's author shares it, and only with a team they coach or run (can_edit_team).
-- Team members never read `programs` directly: team_programs() returns just the shared programs
-- of a team the caller belongs to (can_read_team), with the days and the sheet colours of the
-- Program Builder team tab it sits in. Edits to a shared program show up straight away.
create table public.program_shares (
  program_id uuid not null references public.programs on delete cascade,
  team_id uuid not null references public.teams on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (program_id, team_id)
);
create index on public.program_shares (team_id);

alter table public.program_shares enable row level security;
create policy program_shares_read on public.program_shares for select to authenticated
  using (exists (select 1 from programs p where p.id = program_id and p.owner = auth.uid()));
create policy program_shares_add on public.program_shares for insert to authenticated
  with check (exists (select 1 from programs p where p.id = program_id and p.owner = auth.uid()) and can_edit_team(team_id));
create policy program_shares_remove on public.program_shares for delete to authenticated
  using (exists (select 1 from programs p where p.id = program_id and p.owner = auth.uid()));

create or replace function public.team_programs(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_read_team(p_team) then raise exception 'Not a member of this team'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'days', coalesce(p.data->'days', '[]'::jsonb), 'updated_at', p.updated_at, 'shared_at', s.shared_at,
      'palette', (select t->>'palette' from programs m, jsonb_array_elements(coalesce(m.data->'teams', '[]'::jsonb)) t
                  where m.owner = p.owner and m.data->>'pb' = 'meta' and t->>'key' = p.data->>'team' limit 1),
      'group', (select t->>'name' from programs m, jsonb_array_elements(coalesce(m.data->'teams', '[]'::jsonb)) t
                  where m.owner = p.owner and m.data->>'pb' = 'meta' and t->>'key' = p.data->>'team' limit 1))
    order by s.shared_at desc), '[]'::jsonb)
    from program_shares s join programs p on p.id = s.program_id
    where s.team_id = p_team and p.data->>'pb' = '1');
end $$;
revoke all on function public.team_programs(uuid) from public;
grant execute on function public.team_programs(uuid) to authenticated;
