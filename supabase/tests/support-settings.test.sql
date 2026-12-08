-- support_settings: one row, read by any signed-in user, updated only by staff.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000f501', 'student@support.test'),
  ('00000000-0000-0000-0000-00000000f5c0', 'coach@support.test');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-00000000f5c0';

select is((select count(*)::int from public.support_settings), 1, 'there is exactly one settings row');
select throws_ok($$insert into public.support_settings (id) values (false)$$, '23514', null, 'a second row is refused');
select throws_ok($$update public.support_settings set whatsapp_number = '+52 55'$$, '23514', null, 'the number is digits only');
select throws_ok($$update public.support_settings set email = 'soporte@'$$, '23514', null, 'an invalid email is refused');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000f501","role":"authenticated"}', true);
select is((select count(*)::int from public.support_settings), 1, 'a student reads the support contact');
update public.support_settings set whatsapp_number = '5215500000000';
select is((select whatsapp_number from public.support_settings), null, 'a student cannot change it');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000f5c0","role":"authenticated"}', true);
update public.support_settings set whatsapp_number = '5215512345678', email = 'soporte@movimientosano.mx';
select is((select whatsapp_number || ' ' || email from public.support_settings), '5215512345678 soporte@movimientosano.mx', 'staff update it');

reset role;
set local role anon;
select throws_ok($$select * from public.support_settings$$, '42501', null, 'anonymous visitors cannot read it');

select * from finish();
rollback;
