-- AI check-in guard (2026-11-29, docs/gate.md §1): connected apps (tokens with a client_id
-- claim, see 20261129150000_server_hardening.sql) can only add to a log, never take away.
--  - INSERT: allowed (the table already forces count 1-10; MCP log_habit inserts 1).
--  - UPDATE: only to a higher count (MCP log_habit does +1). Lowering or keeping it is refused.
--  - DELETE: already refused by the restrictive policy "AI clients cannot delete check-ins".
-- App sessions (no client_id) are unchanged: the long-press fix sheet may still lower counts.
-- A trigger, not a policy: RLS WITH CHECK cannot see the old row.
create function private.guard_ai_check_in_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'client_id') is not null and new.count <= old.count then
    raise exception 'connected apps can only add to a check-in' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function private.guard_ai_check_in_update() from public, anon;

create trigger check_ins_guard_ai_update
  before update of count on public.check_ins
  for each row execute function private.guard_ai_check_in_update();
