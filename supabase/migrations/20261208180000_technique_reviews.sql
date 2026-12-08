-- Paid technique reviews (odd/tasks/e15-technique-review.md T1, S1-S2).
-- technique_review_settings: one row with the price staff edit in the admin and whether the review is
-- on sale. technique_reviews: one row per paid card checkout ("one payment buys one review"). The
-- server writes reviews with the service role (payment webhook, video upload); students only read
-- their own; staff read all and answer through answer_technique_review().

create table public.technique_review_settings (
  id boolean primary key default true check (id),
  -- Stripe's minimum charge in MXN is 10.00.
  price_mxn numeric(10, 2) not null default 350 check (price_mxn >= 10 and price_mxn <= 99999.99),
  is_active boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table public.technique_review_settings is 'Single row: price of one technique review and whether students can buy it.';

insert into public.technique_review_settings default values;

create trigger set_updated_at before update on public.technique_review_settings
  for each row execute function public.set_updated_at();

alter table public.technique_review_settings enable row level security;
revoke all on public.technique_review_settings from anon, authenticated;
grant select, update (price_mxn, is_active) on public.technique_review_settings to authenticated;
create policy "technique_review_settings: signed-in users read" on public.technique_review_settings
  for select to authenticated using (true);
create policy "technique_review_settings: staff update" on public.technique_review_settings
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create table public.technique_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Stripe Checkout Session that paid for it; unique so a replayed webhook records nothing new.
  provider_session_id text not null unique,
  price_cents integer not null check (price_cents > 0),
  paid_at timestamptz not null default now(),
  status text not null default 'awaiting_upload' check (status in ('awaiting_upload', 'submitted', 'answered')),
  exercise text check (char_length(exercise) between 1 and 200),
  note text check (char_length(note) <= 1000),
  -- Bunny Stream video in the private review library; set when the upload permission is issued.
  video_provider_id text unique,
  video_library_id text,
  submitted_at timestamptz,
  -- 3 business days after the upload (S5), computed by the server when it submits.
  due_at timestamptz,
  answer text check (char_length(answer) <= 4000 and char_length(btrim(answer)) >= 1),
  answered_at timestamptz,
  answered_by uuid references auth.users (id) on delete set null,
  -- When the retention job deleted the video from Bunny (S7); the written answer stays.
  video_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint technique_reviews_submitted_complete check (
    status = 'awaiting_upload'
    or (video_provider_id is not null and exercise is not null and submitted_at is not null and due_at is not null)
  ),
  constraint technique_reviews_answered_complete check (
    status <> 'answered' or (answer is not null and answered_at is not null)
  )
);

comment on table public.technique_reviews is 'One paid technique review: payment, uploaded video, deadline and the coach''s written answer.';

create index technique_reviews_user_idx on public.technique_reviews (user_id, paid_at desc);
create index technique_reviews_inbox_idx on public.technique_reviews (status, due_at);

create trigger set_updated_at before update on public.technique_reviews
  for each row execute function public.set_updated_at();

alter table public.technique_reviews enable row level security;
revoke all on public.technique_reviews from anon, authenticated;
grant select on public.technique_reviews to authenticated;
create policy "technique_reviews: owner or staff read" on public.technique_reviews
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_staff()));

-- Records one paid checkout as a review waiting for its video. Returns false when the session was
-- already recorded (Stripe retries the webhook). Only the server calls it (service role).
create function public.record_technique_review_payment(session_id text, buyer uuid, amount_cents integer)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with inserted as (
    insert into public.technique_reviews (provider_session_id, user_id, price_cents)
    values (session_id, buyer, amount_cents)
    on conflict (provider_session_id) do nothing
    returning 1
  )
  select exists (select 1 from inserted);
$$;

revoke execute on function public.record_technique_review_payment(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.record_technique_review_payment(text, uuid, integer) to service_role;

-- Staff answer a submitted review once; records who answered and when.
create function public.answer_technique_review(review uuid, answer_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff answer reviews' using errcode = '42501';
  end if;
  update public.technique_reviews
    set answer = btrim(answer_text), answered_at = now(), answered_by = (select auth.uid()), status = 'answered'
    where id = review and status = 'submitted';
  if not found then
    raise exception 'review not submitted';
  end if;
end;
$$;

revoke execute on function public.answer_technique_review(uuid, text) from public, anon;
grant execute on function public.answer_technique_review(uuid, text) to authenticated;
