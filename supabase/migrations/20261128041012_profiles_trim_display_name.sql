-- Display names are trimmed on every write, and a blank one is stored as no name (null),
-- the same rule the profile trigger applies to sign-up metadata (odd/tasks/e1-roles.md L16).

create function public.profiles_normalize_display_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.display_name := nullif(btrim(new.display_name), '');
  return new;
end;
$$;

-- Runs before the 80-character check, so surrounding spaces never count toward the limit.
create trigger profiles_normalize_display_name
  before insert or update of display_name on public.profiles
  for each row execute function public.profiles_normalize_display_name();

revoke execute on function public.profiles_normalize_display_name() from public, anon, authenticated;

-- Rows saved before this migration with surrounding or only spaces.
update public.profiles
set display_name = display_name
where display_name is distinct from nullif(btrim(display_name), '');
