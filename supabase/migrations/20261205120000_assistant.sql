-- Coach assistant storage (odd/tasks/e11-assistant.md S1, S3, S7): the OpenRouter model setting,
-- each staff member's private conversations, and the audit log of what the agent did.

-- S3: one row with the model the assistant talks to.
create table public.agent_settings (
  id boolean primary key default true check (id),
  model text not null default 'nvidia/nemotron-3-ultra-550b-a55b:free'
    check (length(btrim(model)) > 0 and length(model) <= 200),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
comment on table public.agent_settings is 'Single row: the OpenRouter model ID the coach assistant uses. Staff only.';

insert into public.agent_settings default values;

create function public.agent_settings_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;
revoke execute on function public.agent_settings_stamp() from public, anon, authenticated;

create trigger stamp before update on public.agent_settings
  for each row execute function public.agent_settings_stamp();

alter table public.agent_settings enable row level security;
revoke all on public.agent_settings from anon, authenticated;
grant select, update (model) on public.agent_settings to authenticated;
create policy "agent_settings: staff read" on public.agent_settings
  for select to authenticated using ((select public.is_staff()));
create policy "agent_settings: staff update" on public.agent_settings
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

-- S1: conversations belong to the staff member who started them.
create table public.agent_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(btrim(title)) > 0 and length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.agent_conversations is 'Assistant chats. A staff member reads and writes only her own.';
create index agent_conversations_owner_idx on public.agent_conversations (owner_id, updated_at desc);

alter table public.agent_conversations enable row level security;
revoke all on public.agent_conversations from anon, authenticated;
grant select, insert on public.agent_conversations to authenticated;
create policy "agent_conversations: owner read" on public.agent_conversations
  for select to authenticated using (owner_id = (select auth.uid()) and (select public.is_staff()));
create policy "agent_conversations: owner insert" on public.agent_conversations
  for insert to authenticated with check (owner_id = (select auth.uid()) and (select public.is_staff()));

-- Append-only transcript: id orders the messages; message holds one ChatMessage.
create table public.agent_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.agent_conversations (id) on delete cascade,
  message jsonb not null check (jsonb_typeof(message) = 'object'),
  created_at timestamptz not null default now()
);
comment on table public.agent_messages is 'Append-only transcript of an assistant conversation (one ChatMessage per row).';
create index agent_messages_conversation_idx on public.agent_messages (conversation_id, id);

-- A new message moves its conversation to the top of the list.
create function public.agent_messages_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.agent_conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;
revoke execute on function public.agent_messages_touch() from public, anon, authenticated;
create trigger touch after insert on public.agent_messages
  for each row execute function public.agent_messages_touch();

alter table public.agent_messages enable row level security;
revoke all on public.agent_messages from anon, authenticated;
grant select, insert on public.agent_messages to authenticated;
create policy "agent_messages: owner read" on public.agent_messages
  for select to authenticated using (
    (select public.is_staff()) and exists (
      select 1 from public.agent_conversations c where c.id = conversation_id and c.owner_id = (select auth.uid())));
create policy "agent_messages: owner insert" on public.agent_messages
  for insert to authenticated with check (
    (select public.is_staff()) and exists (
      select 1 from public.agent_conversations c where c.id = conversation_id and c.owner_id = (select auth.uid())));

-- S7: audit log. All staff read; a row is inserted as yourself; settling goes through the function.
create table public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.agent_conversations (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete cascade,
  tool text not null check (length(btrim(tool)) > 0),
  input jsonb not null default '{}',
  status text not null check (status in ('done', 'failed', 'pending', 'confirmed', 'rejected')),
  result jsonb,
  summary text,
  confirmed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
comment on table public.agent_actions is
  'Audit log of assistant tool runs: who asked, tool, input, result, who confirmed. Staff read; no direct update.';
create index agent_actions_conversation_idx on public.agent_actions (conversation_id, created_at);

alter table public.agent_actions enable row level security;
revoke all on public.agent_actions from anon, authenticated;
grant select, insert on public.agent_actions to authenticated;
create policy "agent_actions: staff read" on public.agent_actions
  for select to authenticated using ((select public.is_staff()));
create policy "agent_actions: staff insert as self" on public.agent_actions
  for insert to authenticated with check (
    actor_id = (select auth.uid()) and (select public.is_staff()) and exists (
      select 1 from public.agent_conversations c where c.id = conversation_id and c.owner_id = (select auth.uid())));

-- A pending proposal is settled once: confirmed, rejected or failed. Returns no row when it was not
-- pending (already settled, or unknown).
create function public.settle_agent_action(action uuid, new_status text, new_result jsonb)
returns setof public.agent_actions
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if new_status not in ('confirmed', 'rejected', 'failed') then
    raise exception 'invalid status %', new_status using errcode = '22023';
  end if;
  return query
    update public.agent_actions
      set status = new_status, result = new_result, confirmed_by = (select auth.uid()), settled_at = now()
      where id = action and status = 'pending'
        -- Only the owner of the conversation settles its proposals.
        and exists (select 1 from public.agent_conversations c
                    where c.id = conversation_id and c.owner_id = (select auth.uid()))
      returning *;
end;
$$;
revoke execute on function public.settle_agent_action(uuid, text, jsonb) from public, anon;
grant execute on function public.settle_agent_action(uuid, text, jsonb) to authenticated;
