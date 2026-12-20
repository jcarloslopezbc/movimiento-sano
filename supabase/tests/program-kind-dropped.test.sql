-- E25 (odd/tasks/e25-drop-program-kind.md S2, S3): a program has no kind any more.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

select lives_ok(
  $$insert into public.programs (slug, title, duration_weeks) values ('sin-tipo-test', 'Sistema de Fuerza Progresiva', 48)$$,
  'a program needs no kind');
select hasnt_column('public', 'programs', 'kind', 'programs has no kind column');
select hasnt_type('public', 'program_kind', 'the program_kind enum is gone');

select * from finish();
rollback;
