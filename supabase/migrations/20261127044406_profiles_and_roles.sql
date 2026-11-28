-- Profiles and roles (docs/technical-spec.md §4.2, §4.4).
-- Every auth user has one profile. The role lives here, not in the JWT, so RLS and the app
-- read it through has_role() and a change applies immediately.

create type public.app_role as enum ('student', 'coach', 'admin');

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'student',
  display_name text check (char_length(display_name) <= 80),
  timezone text not null default 'America/Mexico_City',
  created_at timestamptz not null default now()
);

comment on table public.profiles is 'One row per auth user: role (student, coach, admin), display name and IANA time zone.';

-- Time zones must be IANA names Postgres knows (used to compute "today" per student).
create function public.profiles_check_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'unknown time zone: %', new.timezone using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger profiles_check_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.profiles_check_timezone();

-- True when the signed-in user has the given role. security definer so policies can call it
-- without recursing into the profiles policies.
create function public.has_role(wanted public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where user_id = (select auth.uid()) and role = wanted
  );
$$;

-- Creates the profile of every new auth user (accounts come from the admin API or a purchase).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  -- Truncated to the column limit so long metadata never blocks creating the auth user.
  values (new.id, nullif(btrim(left(btrim(new.raw_user_meta_data ->> 'display_name'), 80)), ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users created before this migration.
insert into public.profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- Only an admin changes roles, and the project always keeps at least one admin
-- (otherwise the next admin can only be set with SQL as postgres).
create function public.set_role(target uuid, new_role public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'only an admin can change roles' using errcode = 'insufficient_privilege';
  end if;
  if new_role <> 'admin' then
    -- Lock the admin rows so two admins stepping down at once cannot both pass the check.
    perform 1 from public.profiles where role = 'admin' for update;
    if exists (select 1 from public.profiles where user_id = target and role = 'admin')
       and (select count(*) from public.profiles where role = 'admin') = 1 then
      raise exception 'the last admin cannot lose the admin role';
    end if;
  end if;
  update public.profiles set role = new_role where user_id = target;
  if not found then
    raise exception 'profile not found: %', target using errcode = 'no_data_found';
  end if;
end;
$$;

-- Privileges: no anonymous access; signed-in users read (filtered by RLS) and edit only
-- their display name and time zone. Rows are created by the trigger, removed with the user.
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, timezone) on public.profiles to authenticated;

create policy "profiles: own row, or staff reads all"
  on public.profiles for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.has_role('coach'))
    or (select public.has_role('admin'))
  );

create policy "profiles: users update their own row"
  on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke execute on function public.has_role(public.app_role) from public, anon;
grant execute on function public.has_role(public.app_role) to authenticated;
revoke execute on function public.set_role(uuid, public.app_role) from public, anon;
grant execute on function public.set_role(uuid, public.app_role) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.profiles_check_timezone() from public, anon, authenticated;
