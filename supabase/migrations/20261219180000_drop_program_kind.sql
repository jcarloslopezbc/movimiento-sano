-- E25 contract (odd/tasks/e25-drop-program-kind.md S3): the app deployed since 20261219170000 never
-- reads or writes a program's kind, so the column and its enum go. The values only labelled programs
-- in the CMS list; nothing else depended on them.
alter table public.programs drop column kind;

drop type public.program_kind;
