-- Staff cannot read auth.users, but manual grants and payment lists need an email
-- (odd/tasks/e3-payments.md S5): two staff-only lookups instead of opening the table.

-- One user by email (case and surrounding spaces ignored); empty when there is none.
create function public.find_user_by_email(lookup text)
returns table (user_id uuid, email text, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = 'insufficient_privilege';
  end if;
  return query
  select u.id, u.email::text, p.display_name
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where lower(u.email) = lower(btrim(lookup));
end;
$$;

-- The emails of a list of users (a page of payments or enrollments).
create function public.user_emails(ids uuid[])
returns table (user_id uuid, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = 'insufficient_privilege';
  end if;
  return query select u.id, u.email::text from auth.users u where u.id = any (ids);
end;
$$;

revoke execute on function public.find_user_by_email(text) from public, anon;
grant execute on function public.find_user_by_email(text) to authenticated;
revoke execute on function public.user_emails(uuid[]) from public, anon;
grant execute on function public.user_emails(uuid[]) to authenticated;
