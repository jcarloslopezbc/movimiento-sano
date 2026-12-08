-- Support contact for students (odd/tasks/e13-account-screen.md S5): one row, edited by staff in the
-- admin, read by any signed-in user on the account screen. The WhatsApp number is stored as digits
-- only (country code first) and used just to build the wa.me link.
create table public.support_settings (
  id boolean primary key default true check (id),
  whatsapp_number text check (whatsapp_number ~ '^[0-9]{8,15}$'),
  email text check (email ~ '^[^[:space:]@?&,%#/]+@[^[:space:]@?&,%#/]+\.[^[:space:]@?&,%#/]+$' and length(email) <= 254),
  updated_at timestamptz not null default now()
);

comment on table public.support_settings is 'Single row: support WhatsApp number (digits, for wa.me) and email shown to students.';

insert into public.support_settings default values;

create trigger set_updated_at before update on public.support_settings
  for each row execute function public.set_updated_at();

alter table public.support_settings enable row level security;
revoke all on public.support_settings from anon, authenticated;
grant select, update (whatsapp_number, email) on public.support_settings to authenticated;
create policy "support_settings: signed-in users read" on public.support_settings
  for select to authenticated using (true);
create policy "support_settings: staff update" on public.support_settings
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
