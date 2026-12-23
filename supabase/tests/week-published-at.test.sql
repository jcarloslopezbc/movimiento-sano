-- Week published stamp (odd/tasks/push-notifications.md T7b2: S1): `weeks.published_at` is stamped
-- when a week is inserted published or moves unpublished -> published, and it is never overwritten
-- otherwise (published -> published, published -> unpublished, unpublished -> unpublished), so the
-- cron can tell which week became readable in the last 24 h. The existing RLS policies are
-- unchanged: staff keep toggling `is_published` as before.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- Coach for the staff check (the profiles row comes with the auth user).
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000b2c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-00000000b2c0';
insert into public.programs (id, slug, title, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a7b2', 'week-published', 'Semana publicada', 4, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b7b2', '00000000-0000-0000-0000-00000000a7b2', 1, 'Uno');

-- Inserted unpublished: no stamp yet.
insert into public.weeks (block_id, position, is_published) values
  ('00000000-0000-0000-0000-00000000b7b2', 1, false);
select is(
  (select published_at is null from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 1),
  true,
  'a week inserted unpublished carries no stamp');

-- Inserted published: stamped at once.
insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b7b2', 2);
select is(
  (select published_at is not null from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2),
  true,
  'a week inserted published is stamped at once');

-- Keep the stamp to compare against, then: editing a published week keeps it.
create temp table week_stamp as
  select published_at from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2;
update public.weeks set focus_md = 'Ajustada' where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2;
select is(
  (select published_at = (select published_at from week_stamp) from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2),
  true,
  'a published -> published update keeps the stamp');

-- Unpublishing keeps the old stamp (publishing again later must not look like the first time).
update public.weeks set is_published = false where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2;
select is(
  (select published_at = (select published_at from week_stamp) from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2),
  true,
  'a published -> unpublished update keeps the old stamp');

-- Plant an old stamp while the week is unpublished (the trigger does not touch `published_at`
-- there), then publish again: the stamp is replaced with the current time.
update public.weeks set published_at = '2026-01-01 00:00:00+00' where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2;
update public.weeks set is_published = true where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2;
select is(
  (select published_at > '2026-01-01 00:00:00+00'::timestamptz from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 2),
  true,
  'an unpublished -> published update stamps a new time');

-- The gate the notice checks agrees with what she can read.
select is(public.program_week_published('00000000-0000-0000-0000-00000000a7b2', 1, 2), true,
  'the re-published week is readable again');
select is(public.program_week_published('00000000-0000-0000-0000-00000000a7b2', 1, 1), false,
  'the never-published week stays closed');

-- The week that was never published picks up its first stamp when published.
update public.weeks set is_published = true where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 1;
select is(
  (select published_at is not null from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 1),
  true,
  'an unpublished -> published update stamps the week that never had one');

-- Rows published before the column existed stay null on purpose (no retroactive notices): the
-- trigger never stamps a published row whose update does not change the published state.
insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b7b2', 3);
update public.weeks set published_at = null where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 3;
select is(
  (select published_at is null from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 3),
  true,
  'an arbitrary update on a published week never re-stamps it');

-- Staff can still toggle `is_published` as before: unpublish and republish through the RLS they
-- already had, and the republish picks up its stamp like any other one.
insert into public.weeks (block_id, position) values ('00000000-0000-0000-0000-00000000b7b2', 4);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000b2c0", "role": "authenticated"}';
update public.weeks set is_published = false where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 4;
select is(
  (select is_published from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 4),
  false,
  'staff can still unpublish a week');
update public.weeks set is_published = true where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 4;
select is(
  (select is_published from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 4),
  true,
  'staff can still publish a week');
select is(
  (select published_at is not null from public.weeks where block_id = '00000000-0000-0000-0000-00000000b7b2' and position = 4),
  true,
  'the staff republish is stamped like any other');

select * from finish();
rollback;
