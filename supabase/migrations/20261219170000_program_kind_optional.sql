-- E25 expand (odd/tasks/e25-drop-program-kind.md S2): the app no longer reads or writes a program's
-- kind, so new programs are saved without one. The column and enum are dropped in a later migration,
-- once the app that ignores them is deployed. Existing rows keep their value.

alter table public.programs
  alter column kind drop not null;

comment on column public.programs.kind is 'Deprecated (E25): no longer read or written; dropped after the expand deploy.';
