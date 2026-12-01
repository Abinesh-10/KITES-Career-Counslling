-- Career Guidance Platform: core schema, business rules and Row Level Security.
-- Money is stored as integer paise. Timestamps are timestamptz.

-- ───────────────────────────── Tables ─────────────────────────────

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  phone       text not null default '' check (char_length(phone) <= 20),
  role        text not null default 'student' check (role in ('student', 'admin')),
  -- when the account holder accepted the terms (declaring guardian permission if under 18)
  terms_accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.app_settings (
  id                      boolean primary key default true check (id),
  -- share of a video that must actually be played before a view is consumed
  completion_threshold    numeric(4,3) not null default 0.900 check (completion_threshold between 0.5 and 1),
  -- how many times playback of one unfinished viewing may be (re)opened
  max_starts_per_session  int not null default 30 check (max_starts_per_session between 3 and 500),
  hold_minutes            int not null default 15 check (hold_minutes between 5 and 60),
  updated_at              timestamptz not null default now()
);
insert into public.app_settings (id) values (true);

create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  code        text not null,
  name        text not null,
  summary     text not null default '',
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.videos (
  id                      uuid primary key default gen_random_uuid(),
  category_id             uuid not null references public.categories (id) on delete restrict,
  slug                    text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title                   text not null check (char_length(title) between 3 and 160),
  description             text not null default '' check (char_length(description) <= 5000),
  price_paise             int not null check (price_paise between 100 and 10000000),
  duration_seconds        int check (duration_seconds > 0),
  thumbnail_path          text,
  bunny_video_id          text unique,
  upload_status           text not null default 'none'
                            check (upload_status in ('none', 'uploading', 'processing', 'ready', 'failed')),
  preview_bunny_video_id  text,
  preview_enabled         boolean not null default false,
  is_published            boolean not null default false,
  is_featured             boolean not null default false,
  archived_at             timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  -- a video can only be sold once it is playable and its length is known
  constraint publish_requires_playable check (
    not is_published
    or (upload_status = 'ready' and bunny_video_id is not null and duration_seconds is not null and archived_at is null)
  )
);
create index videos_category_idx on public.videos (category_id) where is_published;

create table public.payments (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete restrict,
  kind                 text not null check (kind in ('video', 'counselling')),
  video_id             uuid references public.videos (id) on delete restrict,
  booking_id           uuid,
  description          text not null,
  amount_paise         int not null check (amount_paise >= 100),
  currency             text not null default 'INR',
  status               text not null default 'created'
                         check (status in ('created', 'pending', 'paid', 'failed', 'cancelled', 'needs_refund', 'refunded')),
  razorpay_order_id    text not null unique,
  razorpay_payment_id  text unique,
  failure_reason       text,
  paid_at              timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint payment_target check (
    (kind = 'video' and video_id is not null and booking_id is null)
    or (kind = 'counselling' and booking_id is not null and video_id is null)
  )
);
create index payments_user_idx on public.payments (user_id, created_at desc);
create index payments_status_idx on public.payments (status, created_at desc);

create table public.purchases (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete restrict,
  video_id            uuid not null references public.videos (id) on delete restrict,
  payment_id          uuid not null unique references public.payments (id) on delete restrict,
  status              text not null default 'active' check (status in ('active', 'revoked')),
  views_allowed       int not null default 2 check (views_allowed >= 0),
  views_used          int not null default 0 check (views_used >= 0),
  repurchase_enabled  boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint views_within_allowance check (views_used <= views_allowed)
);
-- one live purchase per student and video, unless an admin enables buying it again
create unique index purchases_one_open_per_video on public.purchases (user_id, video_id)
  where status = 'active' and not repurchase_enabled;
create index purchases_user_idx on public.purchases (user_id);
create index purchases_video_idx on public.purchases (video_id);

create table public.viewing_sessions (
  id                 uuid primary key default gen_random_uuid(),
  purchase_id        uuid not null references public.purchases (id) on delete cascade,
  user_id            uuid not null references public.profiles (id) on delete cascade,
  video_id           uuid not null references public.videos (id) on delete restrict,
  status             text not null default 'active' check (status in ('active', 'completed', 'voided')),
  duration_seconds   int not null check (duration_seconds > 0),
  position_seconds   numeric(10,2) not null default 0,
  covered            int4multirange not null default '{}',
  covered_seconds    int not null default 0,
  credit_budget      numeric(10,2) not null default 3,
  start_count        int not null default 0,
  device_id          text,
  lease_token        uuid,
  lease_expires_at   timestamptz,
  last_heartbeat_at  timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
-- never more than one unfinished viewing per purchase
create unique index viewing_one_active on public.viewing_sessions (purchase_id) where status = 'active';
create index viewing_user_idx on public.viewing_sessions (user_id);

create table public.counselling_services (
  id                uuid primary key default gen_random_uuid(),
  type              text not null check (type in ('individual', 'group')),
  category          text not null default 'counselling' check (category in ('counselling', 'assessment')),
  title             text not null check (char_length(title) between 3 and 160),
  description       text not null default '' check (char_length(description) <= 5000),
  price_paise       int not null check (price_paise between 100 and 10000000),
  duration_minutes  int not null check (duration_minutes between 10 and 480),
  default_capacity  int not null default 1 check (default_capacity between 1 and 1000),
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint individual_is_one_seat check (type <> 'individual' or default_capacity = 1)
);

create table public.counselling_slots (
  id               uuid primary key default gen_random_uuid(),
  service_id       uuid not null references public.counselling_services (id) on delete restrict,
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  capacity         int not null check (capacity between 1 and 1000),
  status           text not null default 'open' check (status in ('open', 'cancelled')),
  -- private joining/venue details, shown only to confirmed attendees
  meeting_details  text not null default '' check (char_length(meeting_details) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (service_id, starts_at)
);
create index slots_upcoming_idx on public.counselling_slots (starts_at) where status = 'open';

create table public.counselling_bookings (
  id               uuid primary key default gen_random_uuid(),
  slot_id          uuid not null references public.counselling_slots (id) on delete restrict,
  user_id          uuid not null references public.profiles (id) on delete restrict,
  status           text not null default 'held' check (status in ('held', 'confirmed', 'expired', 'cancelled')),
  hold_expires_at  timestamptz,
  student_note     text not null default '' check (char_length(student_note) <= 1000),
  admin_note       text not null default '' check (char_length(admin_note) <= 1000),
  cancelled_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index bookings_one_live_per_student on public.counselling_bookings (slot_id, user_id)
  where status in ('held', 'confirmed');
create index bookings_slot_idx on public.counselling_bookings (slot_id, status);
create index bookings_user_idx on public.counselling_bookings (user_id, created_at desc);

alter table public.payments
  add constraint payments_booking_fk foreign key (booking_id)
  references public.counselling_bookings (id) on delete restrict;

-- ───────────────────────────── Triggers ─────────────────────────────

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','app_settings','videos','payments','purchases','viewing_sessions',
                           'counselling_services','counselling_slots','counselling_bookings']
  loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- Every new auth user becomes a student. Sign-up metadata can never set a role.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, phone, terms_accepted_at)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    left(coalesce(new.raw_user_meta_data ->> 'phone', ''), 20),
    case when new.raw_user_meta_data ->> 'accepted_terms' = 'true' then now() end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.sync_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function public.sync_user_email();

create function public.check_slot_capacity() returns trigger language plpgsql set search_path = '' as $$
declare
  service_type text;
  taken int;
begin
  select type into service_type from public.counselling_services where id = new.service_id;
  if service_type = 'individual' and new.capacity <> 1 then
    raise exception 'individual_slot_has_one_seat';
  end if;
  if tg_op = 'UPDATE' then
    select count(*) into taken from public.counselling_bookings
      where slot_id = new.id and (status = 'confirmed' or (status = 'held' and hold_expires_at > now()));
    if new.capacity < taken then
      raise exception 'capacity_below_bookings';
    end if;
  end if;
  return new;
end $$;

create trigger slot_capacity_check before insert or update of capacity on public.counselling_slots
  for each row execute function public.check_slot_capacity();

-- ───────────────────────────── Payments ─────────────────────────────

-- Called only after the server has verified a Razorpay signature (checkout
-- callback or webhook). Safe to call any number of times for the same order.
create function public.fulfill_payment(p_order_id text, p_payment_id text, p_amount_paise int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments;
  booking public.counselling_bookings;
  slot public.counselling_slots;
  taken int;
begin
  select * into pay from public.payments where razorpay_order_id = p_order_id for update;
  if not found then
    return jsonb_build_object('result', 'unknown_order');
  end if;

  if pay.status in ('paid', 'needs_refund', 'refunded') then
    return jsonb_build_object('result', 'already_processed', 'status', pay.status, 'payment_id', pay.id);
  end if;

  if pay.amount_paise <> p_amount_paise then
    return jsonb_build_object('result', 'amount_mismatch');
  end if;

  if pay.kind = 'video' then
    -- serialise purchases of one video by one student
    perform pg_advisory_xact_lock(hashtextextended(pay.user_id::text || pay.video_id::text, 0));

    if exists (select 1 from public.purchases
               where user_id = pay.user_id and video_id = pay.video_id
                 and status = 'active' and not repurchase_enabled) then
      update public.payments set status = 'needs_refund', razorpay_payment_id = p_payment_id,
        paid_at = now(), failure_reason = 'Already purchased' where id = pay.id;
      return jsonb_build_object('result', 'needs_refund', 'payment_id', pay.id);
    end if;

    update public.payments set status = 'paid', razorpay_payment_id = p_payment_id,
      paid_at = now(), failure_reason = null where id = pay.id;
    insert into public.purchases (user_id, video_id, payment_id) values (pay.user_id, pay.video_id, pay.id);
    return jsonb_build_object('result', 'fulfilled', 'payment_id', pay.id);
  end if;

  -- counselling: lock the slot first, then re-check the seat
  select s.* into slot from public.counselling_slots s
    join public.counselling_bookings b on b.slot_id = s.id
    where b.id = pay.booking_id for update of s;
  select * into booking from public.counselling_bookings where id = pay.booking_id for update;

  select count(*) into taken from public.counselling_bookings
    where slot_id = slot.id and id <> booking.id
      and (status = 'confirmed' or (status = 'held' and hold_expires_at > now()));

  if booking.status in ('held', 'expired') and slot.status = 'open' and slot.starts_at > now()
     and taken < slot.capacity
     and not exists (select 1 from public.counselling_bookings o
                     where o.slot_id = slot.id and o.user_id = booking.user_id
                       and o.id <> booking.id and o.status in ('held', 'confirmed')) then
    update public.counselling_bookings set status = 'confirmed', hold_expires_at = null where id = booking.id;
    update public.payments set status = 'paid', razorpay_payment_id = p_payment_id,
      paid_at = now(), failure_reason = null where id = pay.id;
    return jsonb_build_object('result', 'fulfilled', 'payment_id', pay.id);
  end if;

  update public.counselling_bookings set status = 'expired', hold_expires_at = null
    where id = booking.id and status = 'held';
  update public.payments set status = 'needs_refund', razorpay_payment_id = p_payment_id,
    paid_at = now(), failure_reason = 'Seat no longer available' where id = pay.id;
  return jsonb_build_object('result', 'needs_refund', 'payment_id', pay.id);
end $$;

-- A failed or abandoned attempt. Never downgrades a successful payment.
-- Razorpay allows another attempt on the same order, so a later capture can
-- still move a failed payment to paid through fulfill_payment().
create function public.mark_payment_unsuccessful(p_order_id text, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.payments;
begin
  if p_status not in ('failed', 'cancelled', 'pending') then
    raise exception 'invalid_status';
  end if;
  select * into pay from public.payments where razorpay_order_id = p_order_id for update;
  if not found or pay.status not in ('created', 'pending', 'failed', 'cancelled') then
    return;
  end if;
  -- "cancelled" and "pending" only describe an attempt with no outcome yet
  if p_status in ('cancelled', 'pending') and pay.status <> 'created' then
    return;
  end if;
  update public.payments set status = p_status, failure_reason = left(p_reason, 500) where id = pay.id;
  if p_status = 'cancelled' and pay.booking_id is not null then
    update public.counselling_bookings set status = 'expired', hold_expires_at = null
      where id = pay.booking_id and status = 'held';
  end if;
end $$;

-- A refund confirmed by Razorpay withdraws whatever the payment unlocked.
create function public.mark_payment_refunded(p_payment_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.payments;
begin
  select * into pay from public.payments where razorpay_payment_id = p_payment_id for update;
  if not found or pay.status not in ('paid', 'needs_refund') then
    return;
  end if;
  update public.payments set status = 'refunded' where id = pay.id;
  update public.purchases set status = 'revoked' where payment_id = pay.id;
  if pay.booking_id is not null and pay.status = 'paid' then
    update public.counselling_bookings set status = 'cancelled', cancelled_at = now()
      where id = pay.booking_id and status = 'confirmed';
  end if;
end $$;

-- ───────────────────────────── Playback ─────────────────────────────

-- Opens (or resumes) a viewing. A new viewing is created only when
-- p_allow_new is true, so loading a page can never start one.
create function public.start_playback(
  p_user_id uuid, p_video_id uuid, p_device_id text, p_takeover boolean, p_allow_new boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  buy public.purchases;
  vs public.viewing_sessions;
  vid public.videos;
  cfg public.app_settings;
  token uuid := gen_random_uuid();
begin
  select * into cfg from public.app_settings;
  select * into vid from public.videos where id = p_video_id;

  -- prefer a purchase that still has something left; lock it to serialise starts
  select p.* into buy from public.purchases p
    where p.user_id = p_user_id and p.video_id = p_video_id and p.status = 'active'
    order by (p.views_used < p.views_allowed) desc, p.created_at desc
    limit 1 for update;
  if not found then
    return jsonb_build_object('result', 'not_purchased');
  end if;

  if vid.bunny_video_id is null or vid.upload_status <> 'ready' or vid.duration_seconds is null then
    return jsonb_build_object('result', 'unavailable');
  end if;

  select * into vs from public.viewing_sessions
    where purchase_id = buy.id and status = 'active' for update;

  if not found then
    if buy.views_used >= buy.views_allowed then
      return jsonb_build_object('result', 'no_views_left');
    end if;
    if not p_allow_new then
      return jsonb_build_object('result', 'confirm_new_view');
    end if;
    insert into public.viewing_sessions (purchase_id, user_id, video_id, duration_seconds)
      values (buy.id, p_user_id, p_video_id, vid.duration_seconds)
      returning * into vs;
  end if;

  if vs.lease_token is not null and vs.lease_expires_at > clock_timestamp()
     and vs.device_id is distinct from p_device_id and not p_takeover then
    return jsonb_build_object('result', 'in_use');
  end if;

  if vs.start_count >= cfg.max_starts_per_session then
    return jsonb_build_object('result', 'start_limit');
  end if;

  update public.viewing_sessions set
    device_id = p_device_id, lease_token = token,
    lease_expires_at = clock_timestamp() + interval '45 seconds',
    last_heartbeat_at = clock_timestamp(), start_count = start_count + 1,
    -- unused credit never carries across a reopen
    credit_budget = 3
  where id = vs.id;

  return jsonb_build_object(
    'result', 'ok',
    'session_id', vs.id,
    'lease_token', token,
    'position_seconds', vs.position_seconds,
    'duration_seconds', vs.duration_seconds,
    'covered_seconds', vs.covered_seconds,
    'required_seconds', ceil(vs.duration_seconds * cfg.completion_threshold),
    'view_number', buy.views_used + 1,
    'views_allowed', buy.views_allowed,
    'bunny_video_id', vid.bunny_video_id
  );
end $$;

-- Progress report from the player. The server decides what counts: only
-- forward movement that could really have been played in the elapsed time
-- (at up to 2x speed) is added to the covered ranges. Seeking earns nothing.
create function public.record_progress(
  p_user_id uuid, p_session_id uuid, p_lease_token uuid,
  p_from_seconds numeric, p_to_seconds numeric, p_playing boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  vs public.viewing_sessions;
  buy public.purchases;
  cfg public.app_settings;
  elapsed numeric;
  budget numeric;
  moved numeric;
  pos numeric;
  new_covered int4multirange;
  new_total int;
  required int;
  lo int;
  hi int;
begin
  select * into vs from public.viewing_sessions where id = p_session_id and user_id = p_user_id;
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;
  -- same lock order as start_playback: purchase, then session
  select * into buy from public.purchases where id = vs.purchase_id for update;
  select * into vs from public.viewing_sessions where id = p_session_id for update;

  if buy.status <> 'active' then
    return jsonb_build_object('result', 'revoked');
  end if;
  if vs.status = 'completed' then
    return jsonb_build_object('result', 'completed', 'views_remaining', buy.views_allowed - buy.views_used);
  end if;
  if vs.status <> 'active' then
    return jsonb_build_object('result', 'revoked');
  end if;
  if vs.lease_token is distinct from p_lease_token then
    return jsonb_build_object('result', 'superseded');
  end if;

  select * into cfg from public.app_settings;
  required := ceil(vs.duration_seconds * cfg.completion_threshold);
  elapsed := greatest(extract(epoch from clock_timestamp() - vs.last_heartbeat_at), 0);
  budget := least(vs.credit_budget + least(elapsed, 60) * 2.05, 125);

  pos := least(greatest(p_to_seconds, 0), vs.duration_seconds);
  moved := pos - least(greatest(p_from_seconds, 0), vs.duration_seconds);
  new_covered := vs.covered;

  -- Round both ends, so adjoining segments tile exactly. The allowance is charged
  -- for every whole second marked, so tiny reports cannot gain from rounding.
  if moved > 0 and budget > 0 and moved <= budget then
    lo := round(pos - moved);
    hi := least(round(pos), vs.duration_seconds);
    if hi > lo then
      new_covered := vs.covered + int4multirange(int4range(lo, hi));
      budget := budget - greatest(moved, hi - lo);
    end if;
  end if;

  select coalesce(sum(upper(r) - lower(r)), 0) into new_total from unnest(new_covered) as r;

  update public.viewing_sessions set
    covered = new_covered, covered_seconds = new_total, position_seconds = pos,
    credit_budget = budget, last_heartbeat_at = clock_timestamp(),
    lease_expires_at = case when p_playing then clock_timestamp() + interval '45 seconds' else clock_timestamp() end
  where id = vs.id;

  if new_total >= required and buy.views_used < buy.views_allowed then
    update public.viewing_sessions set status = 'completed', completed_at = now() where id = vs.id;
    update public.purchases set views_used = views_used + 1 where id = buy.id;
    return jsonb_build_object('result', 'completed', 'views_remaining', buy.views_allowed - buy.views_used - 1);
  end if;

  return jsonb_build_object('result', 'ok', 'covered_seconds', new_total, 'required_seconds', required);
end $$;

-- ───────────────────────────── Counselling ─────────────────────────────

-- Reserves a seat for a few minutes while the student pays.
create function public.hold_booking(p_user_id uuid, p_slot_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  slot public.counselling_slots;
  service public.counselling_services;
  mine public.counselling_bookings;
  cfg public.app_settings;
  taken int;
begin
  select * into cfg from public.app_settings;
  -- serialise one student's bookings so overlap checks cannot race
  perform pg_advisory_xact_lock(hashtextextended('booking:' || p_user_id::text, 0));

  select * into slot from public.counselling_slots where id = p_slot_id for update;
  if not found or slot.status <> 'open' or slot.starts_at <= now() then
    return jsonb_build_object('result', 'unavailable');
  end if;
  select * into service from public.counselling_services where id = slot.service_id;
  if not service.is_active then
    return jsonb_build_object('result', 'unavailable');
  end if;

  update public.counselling_bookings set status = 'expired', hold_expires_at = null
    where slot_id = slot.id and status = 'held' and hold_expires_at <= now();

  select * into mine from public.counselling_bookings
    where slot_id = slot.id and user_id = p_user_id and status in ('held', 'confirmed');
  if found then
    if mine.status = 'confirmed' then
      return jsonb_build_object('result', 'already_booked');
    end if;
    update public.counselling_bookings set
      hold_expires_at = now() + make_interval(mins => cfg.hold_minutes), student_note = left(p_note, 1000)
      where id = mine.id;
    return jsonb_build_object('result', 'held', 'booking_id', mine.id,
      'amount_paise', service.price_paise, 'title', service.title);
  end if;

  if exists (
    select 1 from public.counselling_bookings b join public.counselling_slots s on s.id = b.slot_id
    where b.user_id = p_user_id
      and (b.status = 'confirmed' or (b.status = 'held' and b.hold_expires_at > now()))
      and s.status = 'open' and s.starts_at < slot.ends_at and s.ends_at > slot.starts_at
  ) then
    return jsonb_build_object('result', 'time_clash');
  end if;

  select count(*) into taken from public.counselling_bookings
    where slot_id = slot.id and (status = 'confirmed' or (status = 'held' and hold_expires_at > now()));
  if taken >= slot.capacity then
    return jsonb_build_object('result', 'full');
  end if;

  insert into public.counselling_bookings (slot_id, user_id, hold_expires_at, student_note)
    values (slot.id, p_user_id, now() + make_interval(mins => cfg.hold_minutes), left(p_note, 1000))
    returning * into mine;
  return jsonb_build_object('result', 'held', 'booking_id', mine.id,
    'amount_paise', service.price_paise, 'title', service.title);
end $$;

create function public.reschedule_booking(p_booking_id uuid, p_new_slot_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  booking public.counselling_bookings;
  old_slot public.counselling_slots;
  new_slot public.counselling_slots;
  taken int;
begin
  select * into new_slot from public.counselling_slots where id = p_new_slot_id for update;
  if not found or new_slot.status <> 'open' or new_slot.starts_at <= now() then
    return jsonb_build_object('result', 'unavailable');
  end if;
  select * into booking from public.counselling_bookings where id = p_booking_id for update;
  if not found or booking.status <> 'confirmed' then
    return jsonb_build_object('result', 'not_confirmed');
  end if;
  select * into old_slot from public.counselling_slots where id = booking.slot_id;
  if old_slot.service_id <> new_slot.service_id then
    return jsonb_build_object('result', 'different_service');
  end if;
  if old_slot.id = new_slot.id then
    return jsonb_build_object('result', 'ok');
  end if;
  if exists (select 1 from public.counselling_bookings
             where slot_id = new_slot.id and user_id = booking.user_id and status in ('held', 'confirmed')) then
    return jsonb_build_object('result', 'already_booked');
  end if;
  select count(*) into taken from public.counselling_bookings
    where slot_id = new_slot.id and (status = 'confirmed' or (status = 'held' and hold_expires_at > now()));
  if taken >= new_slot.capacity then
    return jsonb_build_object('result', 'full');
  end if;
  update public.counselling_bookings set slot_id = new_slot.id where id = booking.id;
  return jsonb_build_object('result', 'ok');
end $$;

-- Remaining seats without exposing who booked them.
create function public.upcoming_slots()
returns table (
  id uuid, service_id uuid, starts_at timestamptz, ends_at timestamptz, capacity int, seats_left int
) language sql stable security definer set search_path = '' as $$
  select s.id, s.service_id, s.starts_at, s.ends_at, s.capacity,
    greatest(s.capacity - count(b.id) filter (
      where b.status = 'confirmed' or (b.status = 'held' and b.hold_expires_at > now())
    ), 0)::int
  from public.counselling_slots s
  join public.counselling_services c on c.id = s.service_id and c.is_active
  left join public.counselling_bookings b on b.slot_id = s.id
  where s.status = 'open' and s.starts_at > now()
  group by s.id
  order by s.starts_at
$$;

-- Venue / joining details, only for the caller's own confirmed bookings.
create function public.my_meeting_details()
returns table (booking_id uuid, meeting_details text)
language sql stable security definer set search_path = '' as $$
  select b.id, s.meeting_details
  from public.counselling_bookings b
  join public.counselling_slots s on s.id = b.slot_id
  where b.user_id = auth.uid() and b.status = 'confirmed' and s.status = 'open'
$$;

-- ───────────────────────────── Reporting ─────────────────────────────

create function public.admin_overview()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'students', (select count(*) from public.profiles where role = 'student'),
    'videos', (select count(*) from public.videos where archived_at is null),
    'published_videos', (select count(*) from public.videos where is_published),
    'purchases', (select count(*) from public.purchases where status = 'active'),
    'revenue_paise', (select coalesce(sum(amount_paise), 0) from public.payments where status = 'paid'),
    'video_revenue_paise', (select coalesce(sum(amount_paise), 0) from public.payments where status = 'paid' and kind = 'video'),
    'counselling_revenue_paise', (select coalesce(sum(amount_paise), 0) from public.payments where status = 'paid' and kind = 'counselling'),
    'needs_refund', (select count(*) from public.payments where status = 'needs_refund')
  )
$$;

create function public.admin_video_sales()
returns table (video_id uuid, title text, sales bigint, revenue_paise bigint)
language sql stable security definer set search_path = '' as $$
  select v.id, v.title, count(p.id), coalesce(sum(p.amount_paise), 0)::bigint
  from public.videos v
  join public.payments p on p.video_id = v.id and p.status = 'paid'
  group by v.id, v.title
  order by 4 desc, 2
$$;

-- ───────────────────────────── Privileges & RLS ─────────────────────────────
-- The browser roles get read-only access to specific columns. All writes go
-- through the server using the service role, after it has authorised the user.

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select on public.categories to anon, authenticated;
grant select (id, category_id, slug, title, description, price_paise, duration_seconds, thumbnail_path,
              preview_enabled, is_published, is_featured, archived_at, created_at)
  on public.videos to anon, authenticated;
grant select on public.counselling_services to anon, authenticated;
grant select (id, service_id, starts_at, ends_at, capacity, status) on public.counselling_slots to anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant select on public.payments to authenticated;
grant select on public.purchases to authenticated;
grant select (id, purchase_id, user_id, video_id, status, duration_seconds, position_seconds,
              covered_seconds, completed_at, created_at, updated_at)
  on public.viewing_sessions to authenticated;
grant select (id, slot_id, user_id, status, hold_expires_at, student_note, cancelled_at, created_at)
  on public.counselling_bookings to authenticated;

grant execute on function public.upcoming_slots() to anon, authenticated;
grant execute on function public.my_meeting_details() to authenticated;

alter table public.profiles             enable row level security;
alter table public.app_settings         enable row level security;
alter table public.categories           enable row level security;
alter table public.videos               enable row level security;
alter table public.payments             enable row level security;
alter table public.purchases            enable row level security;
alter table public.viewing_sessions     enable row level security;
alter table public.counselling_services enable row level security;
alter table public.counselling_slots    enable row level security;
alter table public.counselling_bookings enable row level security;

create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "categories are public" on public.categories for select to anon, authenticated using (true);

create policy "published videos are public" on public.videos for select to anon, authenticated
  using (is_published and archived_at is null);
-- lifetime access: owners keep seeing a video even after it is unpublished
create policy "owners read purchased videos" on public.videos for select to authenticated
  using (exists (select 1 from public.purchases p
                 where p.video_id = videos.id and p.user_id = (select auth.uid()) and p.status = 'active'));

create policy "own payments" on public.payments for select to authenticated using (user_id = (select auth.uid()));
create policy "own purchases" on public.purchases for select to authenticated using (user_id = (select auth.uid()));
create policy "own viewing sessions" on public.viewing_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy "own bookings" on public.counselling_bookings for select to authenticated using (user_id = (select auth.uid()));

create policy "active services are public" on public.counselling_services for select to anon, authenticated using (is_active);
create policy "open slots are public" on public.counselling_slots for select to anon, authenticated using (status = 'open');
-- students can still read the date of a slot they booked, even if cancelled
create policy "booked slots stay readable" on public.counselling_slots for select to authenticated
  using (exists (select 1 from public.counselling_bookings b
                 where b.slot_id = counselling_slots.id and b.user_id = (select auth.uid())));
create policy "booked services stay readable" on public.counselling_services for select to authenticated
  using (exists (select 1 from public.counselling_slots s
                 join public.counselling_bookings b on b.slot_id = s.id
                 where s.service_id = counselling_services.id and b.user_id = (select auth.uid())));

-- ───────────────────────────── Seed: the three categories ─────────────────────────────

insert into public.categories (slug, code, name, summary, sort_order) values
  ('pcm', 'PCM', 'Physics, Chemistry, Mathematics',
   'Beyond engineering: sciences, mathematics, technology and interdisciplinary careers.', 1),
  ('pcb', 'PCB', 'Physics, Chemistry, Biology',
   'Beyond MBBS: healthcare, life sciences, biotechnology and research.', 2),
  ('designing', 'Design', 'Designing',
   'For students exploring design disciplines and what it takes to prepare for them.', 3);
