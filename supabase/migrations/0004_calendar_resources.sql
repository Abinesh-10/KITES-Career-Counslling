-- Counsellor off days, and admin-managed downloadable resources.

-- ───────────────────────────── Off days ─────────────────────────────
-- Whole days, in Indian Standard Time, on which the counsellor takes no
-- sessions. Notes are private: browser roles cannot read this table.

create table public.closed_days (
  day         date primary key,
  note        text not null default '' check (char_length(note) <= 200),
  created_at  timestamptz not null default now()
);
alter table public.closed_days enable row level security;
revoke all on public.closed_days from anon, authenticated;
grant all on public.closed_days to service_role;

create function public.is_day_off(p_starts timestamptz, p_ends timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.closed_days
    where day between (p_starts at time zone 'Asia/Kolkata')::date
                  and ((p_ends - interval '1 second') at time zone 'Asia/Kolkata')::date
  )
$$;

-- no new open slot can be created or moved onto an off day
create function public.check_slot_day() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'open' and public.is_day_off(new.starts_at, new.ends_at) then
    raise exception 'day_off';
  end if;
  return new;
end $$;

create trigger slot_day_check before insert or update of starts_at, ends_at on public.counselling_slots
  for each row execute function public.check_slot_day();

-- students are not offered slots that fall on an off day
create or replace function public.upcoming_slots()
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
  where s.status = 'open' and s.starts_at > now() and not public.is_day_off(s.starts_at, s.ends_at)
  group by s.id
  order by s.starts_at
$$;

-- The booking functions from 0001 are kept, with an off-day check in front.

alter function public.hold_booking(uuid, uuid, text) rename to hold_booking_base;
create function public.hold_booking(p_user_id uuid, p_slot_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.counselling_slots s
             where s.id = p_slot_id and public.is_day_off(s.starts_at, s.ends_at)) then
    return jsonb_build_object('result', 'unavailable');
  end if;
  return public.hold_booking_base(p_user_id, p_slot_id, p_note);
end $$;

alter function public.reschedule_booking(uuid, uuid) rename to reschedule_booking_base;
create function public.reschedule_booking(p_booking_id uuid, p_new_slot_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.counselling_slots s
             where s.id = p_new_slot_id and public.is_day_off(s.starts_at, s.ends_at)) then
    return jsonb_build_object('result', 'unavailable');
  end if;
  return public.reschedule_booking_base(p_booking_id, p_new_slot_id);
end $$;

-- A payment that completes after the day was marked off must not take a seat.
alter function public.fulfill_payment(text, text, int) rename to fulfill_payment_base;
create function public.fulfill_payment(p_order_id text, p_payment_id text, p_amount_paise int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pay public.payments;
begin
  select * into pay from public.payments where razorpay_order_id = p_order_id for update;
  if found and pay.kind = 'counselling' and pay.status not in ('paid', 'needs_refund', 'refunded')
     and pay.amount_paise = p_amount_paise
     and exists (select 1 from public.counselling_bookings b
                 join public.counselling_slots s on s.id = b.slot_id
                 where b.id = pay.booking_id and b.status <> 'confirmed'
                   and public.is_day_off(s.starts_at, s.ends_at)) then
    update public.counselling_bookings set status = 'expired', hold_expires_at = null
      where id = pay.booking_id and status = 'held';
    update public.payments set status = 'needs_refund', razorpay_payment_id = p_payment_id,
      paid_at = now(), failure_reason = 'Counsellor unavailable on that day' where id = pay.id;
    return jsonb_build_object('result', 'needs_refund', 'payment_id', pay.id);
  end if;
  return public.fulfill_payment_base(p_order_id, p_payment_id, p_amount_paise);
end $$;

-- new functions are executable by everyone by default: lock them to the server
revoke execute on function
  public.is_day_off(timestamptz, timestamptz),
  public.hold_booking(uuid, uuid, text),
  public.reschedule_booking(uuid, uuid),
  public.fulfill_payment(text, text, int)
  from public, anon, authenticated;
grant execute on function
  public.is_day_off(timestamptz, timestamptz),
  public.hold_booking(uuid, uuid, text),
  public.reschedule_booking(uuid, uuid),
  public.fulfill_payment(text, text, int)
  to service_role;

-- ───────────────────────────── Resources ─────────────────────────────
-- Free downloadable PDFs. file_path is either a file shipped with the site
-- (starts with "/") or an object name in the "resources" storage bucket.

create table public.resources (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('workbook', 'material')),
  title         text not null check (char_length(title) between 3 and 160),
  detail        text not null default '' check (char_length(detail) <= 300),
  file_path     text not null unique check (char_length(file_path) <= 200),
  file_size     int check (file_size > 0),
  is_published  boolean not null default false,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger resources_touch before update on public.resources
  for each row execute function public.touch_updated_at();

alter table public.resources enable row level security;
revoke all on public.resources from anon, authenticated;
grant select on public.resources to anon, authenticated;
grant all on public.resources to service_role;
create policy "published resources are public" on public.resources for select to anon, authenticated
  using (is_published);

insert into public.resources (kind, title, detail, file_path, is_published, sort_order) values
  ('workbook', 'Know Yourself Workbook', 'Interests, strengths and how you like to work.', '/resources/know-yourself-workbook.pdf', true, 1),
  ('workbook', 'Stream Comparison Worksheet', 'Put PCM, PCB, design and other options side by side.', '/resources/stream-comparison-worksheet.pdf', true, 2),
  ('workbook', 'Course and College Comparison Sheet', 'Record what you find for three shortlisted options.', '/resources/course-college-comparison.pdf', true, 3),
  ('material', 'Counselling Session Preparation', 'For students and parents, before a session.', '/resources/counselling-preparation.pdf', true, 4),
  ('material', 'Questions to Ask About Any Course', 'A checklist on the course, admission and college.', '/resources/questions-about-any-course.pdf', true, 5);
