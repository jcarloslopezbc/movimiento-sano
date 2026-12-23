-- Week published notice (odd/tasks/push-notifications.md T7b2: S1). Stamp when a week of a block
-- became published, so the cron can tell the student whose current week it is that she can train
-- it now: the trigger stamps `published_at` when a week is inserted with `is_published = true` or
-- moves unpublished -> published, and it never overwrites an existing stamp otherwise
-- (published -> published, published -> unpublished, unpublished -> unpublished). Rows published
-- before this column existed stay null on purpose: no retroactive notices. Additive only; no RLS
-- or grant changes.

alter table public.weeks add column published_at timestamptz;

comment on column public.weeks.published_at is
  'When the week became published (T7b2 S1); stamped on insert published or on unpublished -> published, kept otherwise. Null for weeks published before this column existed.';

create function public.stamp_week_published()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_published and (tg_op = 'INSERT' or not old.is_published) then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger stamp_week_published before insert or update on public.weeks
  for each row execute function public.stamp_week_published();
