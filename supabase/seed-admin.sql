-- Make an account an admin (sees /admin in the app). Run by hand, never from a migration.
--
-- Live (Supabase dashboard → SQL editor), once Joee has signed up in the app:
--   insert into private.admins (user_id)
--   select id from auth.users where email = '<joee''s sign-in email>'
--   on conflict do nothing;
--
-- Remove an admin:
--   delete from private.admins where user_id = (select id from auth.users where email = '<email>');
--
-- Local stack only (test account), e.g.
--   docker exec -i supabase_db_Groo psql -U postgres -d postgres < supabase/seed-admin.sql
insert into private.admins (user_id)
select id from auth.users where email = 'a.demo@groo.test'
on conflict do nothing;
