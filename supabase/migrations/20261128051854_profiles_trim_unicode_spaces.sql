-- Display names are trimmed of tabs, line breaks and Unicode spaces too, not only ASCII
-- spaces (odd/tasks/e1-roles.md L22). One function holds the rule; the sign-up trigger and
-- the write trigger both use it.

-- Trims every kind of whitespace from both ends: \s (space, tab, line breaks), next line
-- (listed explicitly: \s only covers it in some locales), no-break
-- space, Ogham space, the U+2000-U+200A spaces, line/paragraph separators, narrow no-break,
-- math and ideographic spaces, plus the invisible zero-width space and BOM. Spaces inside
-- the name are kept. A blank result is null (no name).
create function public.normalize_display_name(name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    pg_catalog.regexp_replace(
      name,
      '^[\s\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\s\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]+$',
      '', 'g'),
    '');
$$;

-- The write trigger runs as the signed-in user, so authenticated needs to call the helper.
revoke execute on function public.normalize_display_name(text) from public, anon;
grant execute on function public.normalize_display_name(text) to authenticated;

create or replace function public.profiles_normalize_display_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.display_name := public.normalize_display_name(new.display_name);
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  -- Truncated to the column limit so long metadata never blocks creating the auth user;
  -- trimmed again after the cut so it never ends in a blank.
  values (new.id, public.normalize_display_name(
    left(public.normalize_display_name(new.raw_user_meta_data ->> 'display_name'), 80)));
  return new;
end;
$$;

-- Rows saved before this migration with surrounding tabs, line breaks or Unicode spaces.
update public.profiles
set display_name = display_name
where display_name is distinct from public.normalize_display_name(display_name);
