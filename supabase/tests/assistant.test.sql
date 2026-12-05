-- Assistant storage (odd/tasks/e11-assistant.md S1, S3, S7): the model setting is staff-only with a
-- default, a staff member reads only their own conversations, messages are append-only, and the
-- action log is staff-readable, insert-as-self, and settled once through settle_agent_action.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000b01', 'coach1@test.local'),
  ('00000000-0000-0000-0000-000000000b02', 'coach2@test.local'),
  ('00000000-0000-0000-0000-000000000b03', 'student@test.local');
update public.profiles set role = 'coach' where user_id in
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b02');

-- S3: default model.
select is((select model from public.agent_settings), 'nvidia/nemotron-3-ultra-550b-a55b:free', 'the default model is nemotron free');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b01", "role": "authenticated"}';
select lives_ok($$update public.agent_settings set model = 'anthropic/claude-sonnet-4.5'$$, 'staff change the model');
select is((select model from public.agent_settings), 'anthropic/claude-sonnet-4.5', 'the model changed');
select throws_ok($$update public.agent_settings set model = ''$$, '23514', null, 'an empty model is refused');
select is((select updated_by from public.agent_settings), '00000000-0000-0000-0000-000000000b01'::uuid, 'who changed it is recorded');

-- S1: conversations and messages are private to their owner.
insert into public.agent_conversations (id, owner_id, title) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-000000000b01', 'Mine');
select lives_ok($$insert into public.agent_messages (conversation_id, message) values
  ('00000000-0000-0000-0000-00000000c001', '{"role":"user","content":"hola"}'),
  ('00000000-0000-0000-0000-00000000c001', '{"role":"assistant","content":"hola!"}')$$, 'the owner appends messages');
select results_eq($$select message->>'role' from public.agent_messages order by id$$, $$values ('user'), ('assistant')$$,
  'messages come back in order');
select throws_ok($$insert into public.agent_conversations (owner_id, title) values ('00000000-0000-0000-0000-000000000b02', 'Forged')$$,
  '42501', null, 'a coach cannot create a conversation for someone else');
select throws_ok($$update public.agent_messages set message = '{"role":"user","content":"x"}'$$, '42501', null, 'messages cannot be edited');
select throws_ok($$delete from public.agent_messages$$, '42501', null, 'messages cannot be deleted');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b02", "role": "authenticated"}';
select is((select count(*)::int from public.agent_conversations), 0, 'another coach sees no conversations of hers');
select is((select count(*)::int from public.agent_messages), 0, 'another coach sees no messages of hers');
select throws_ok($$insert into public.agent_messages (conversation_id, message) values
  ('00000000-0000-0000-0000-00000000c001', '{"role":"user","content":"intruder"}')$$, '42501', null,
  'another coach cannot append to her conversation');

-- S7: actions.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b01", "role": "authenticated"}';
select lives_ok($$insert into public.agent_actions (id, conversation_id, actor_id, tool, input, status, summary) values
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-000000000b01',
   'publish_program', '{"programId":"p"}', 'pending', 'Publish it')$$, 'staff log an action as themselves');
select throws_ok($$insert into public.agent_actions (conversation_id, actor_id, tool, input, status) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-000000000b02', 'x', '{}', 'done')$$,
  '42501', null, 'an action cannot be logged as someone else');
select throws_ok($$update public.agent_actions set status = 'confirmed'$$, '42501', null, 'actions have no direct update');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b02", "role": "authenticated"}';
select is((select count(*)::int from public.agent_actions where id = '00000000-0000-0000-0000-00000000a001'), 1,
  'all staff read the action log');
select is((select count(*)::int from public.settle_agent_action('00000000-0000-0000-0000-00000000a001', 'confirmed', '{}')), 0,
  'another coach cannot settle an action of her conversation');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b01", "role": "authenticated"}';
select is((select status from public.settle_agent_action('00000000-0000-0000-0000-00000000a001', 'confirmed', '{"ok":true}')), 'confirmed',
  'the owner settles a pending action');
select is((select confirmed_by from public.agent_actions where id = '00000000-0000-0000-0000-00000000a001'),
  '00000000-0000-0000-0000-000000000b01'::uuid, 'who confirmed it is recorded');
select is((select count(*)::int from public.settle_agent_action('00000000-0000-0000-0000-00000000a001', 'rejected', '{}')), 0,
  'a settled action is not settled twice');
select is((select status from public.agent_actions where id = '00000000-0000-0000-0000-00000000a001'), 'confirmed', 'the first settlement stands');

-- Students and anonymous visitors.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000b03", "role": "authenticated"}';
select is((select count(*)::int from public.agent_settings), 0, 'a student reads no assistant settings');
select is_empty($$update public.agent_settings set model = 'x' returning 1$$, 'a student cannot update settings');
select is((select count(*)::int from public.agent_actions), 0, 'a student reads no actions');
select throws_ok($$select * from public.settle_agent_action('00000000-0000-0000-0000-00000000a001', 'rejected', '{}')$$, '42501', null,
  'a student cannot settle');
reset role;
set local role anon;
select throws_ok($$select * from public.agent_actions$$, '42501', null, 'anonymous visitors read nothing');
reset role;

select * from finish();
rollback;
