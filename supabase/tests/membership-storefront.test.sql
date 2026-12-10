-- Plans on sale in the storefront (odd/tasks/e18-membership.md T4, S8): a signed-in student reads the
-- titles of the published programs of every plan on sale, even programs she has no enrollment in and
-- that have no offer of their own; never those of plans off sale or of unpublished programs.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e3801', 'ana@storefront-plan.test');
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-0000000e38a1', 'sf-plan-uno', 'Fuerza', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-0000000e38a2', 'sf-plan-borrador', 'Borrador', 'core_sano', 8, false);
insert into public.membership_plans (id, title, is_active) values
  ('00000000-0000-0000-0000-0000000e38b1', 'Total', true),
  ('00000000-0000-0000-0000-0000000e38b2', 'Apagado', false);
insert into public.membership_plan_programs (plan_id, program_id) values
  ('00000000-0000-0000-0000-0000000e38b1', '00000000-0000-0000-0000-0000000e38a1'),
  ('00000000-0000-0000-0000-0000000e38b1', '00000000-0000-0000-0000-0000000e38a2'),
  ('00000000-0000-0000-0000-0000000e38b2', '00000000-0000-0000-0000-0000000e38a1');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000e3801", "role": "authenticated"}';
select is(
  (select array_agg(row(plan_id, title)::text) from public.membership_plan_programs_on_sale()
    where plan_id in ('00000000-0000-0000-0000-0000000e38b1', '00000000-0000-0000-0000-0000000e38b2')),
  array[row('00000000-0000-0000-0000-0000000e38b1'::uuid, 'Fuerza')::text],
  'a student reads the published program titles of plans on sale only'
);
select is((select count(*)::int from public.programs where id = '00000000-0000-0000-0000-0000000e38a1'), 0, 'the programs table itself stays closed to her');
reset role;
set local role anon;
select throws_ok($$select * from public.membership_plan_programs_on_sale()$$, '42501', null, 'anonymous visitors cannot read it');

select * from finish();
rollback;
