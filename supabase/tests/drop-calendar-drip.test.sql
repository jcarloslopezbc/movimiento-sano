-- E21 contract (odd/tasks/e21-week-by-completion.md S7): the calendar drip is gone. Positions are stored
-- (`program_positions`), so the coach override column and the drip functions are dropped.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

select hasnt_column('public', 'enrollments', 'unlock_offset', 'enrollments no longer has unlock_offset');
select hasnt_function('public', 'enrollment_current_block', 'the calendar drip function is gone');
select hasnt_function('public', 'enrollment_position', 'the calendar position function is gone');
select hasnt_function('public', 'seed_program_positions', 'the one-time backfill is gone');

select * from finish();
rollback;
