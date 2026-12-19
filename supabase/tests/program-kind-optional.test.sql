-- E25 expand (odd/tasks/e25-drop-program-kind.md S2): a program is saved without a kind.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

select lives_ok(
  $$insert into public.programs (slug, title, duration_weeks) values ('sin-tipo-test', 'Sistema de Fuerza Progresiva', 48)$$,
  'a program needs no kind');

select * from finish();
rollback;
