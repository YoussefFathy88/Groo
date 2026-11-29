-- AI check-in guard (2026-11-29, docs/gate.md §1): connected apps (tokens with a client_id
-- claim, see 20261129150000_server_hardening.sql) log one at a time, like one tap in the app.
--  - INSERT: only count = 1 (MCP log_habit's first log of the day).
--  - UPDATE: only count = old count + 1 (MCP log_habit). Lowering, keeping or jumping is refused.
--  - DELETE: already refused by the restrictive policy "AI clients cannot delete check-ins".
-- App sessions (no client_id) are unchanged: the long-press fix sheet may still set any count.
-- A trigger, not a policy: RLS WITH CHECK cannot see the old row.
create function private.guard_ai_check_in()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'client_id') is null then
    return new;
  end if;
  if tg_op = 'INSERT' and new.count <> 1 then
    raise exception 'connected apps log one at a time' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.count <> old.count + 1 then
    raise exception 'connected apps log one at a time' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function private.guard_ai_check_in() from public, anon;

create trigger check_ins_guard_ai
  before insert or update of count on public.check_ins
  for each row execute function private.guard_ai_check_in();
