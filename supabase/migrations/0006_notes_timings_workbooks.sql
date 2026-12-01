-- Counsellor notes, one-counsellor booking rule, and workbooks-only downloads.

-- ───────────────────────────── Notes ─────────────────────────────
-- The counsellor's private records about a student, optionally tied to one
-- session. Browser roles have no access, so students can never read them.

create table public.counsellor_notes (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles (id) on delete cascade,
  booking_id  uuid references public.counselling_bookings (id) on delete set null,
  body        text not null check (char_length(body) between 1 and 4000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index counsellor_notes_student_idx on public.counsellor_notes (student_id, created_at desc);
create index counsellor_notes_booking_idx on public.counsellor_notes (booking_id);
create trigger counsellor_notes_touch before update on public.counsellor_notes
  for each row execute function public.touch_updated_at();

alter table public.counsellor_notes enable row level security;
revoke all on public.counsellor_notes from anon, authenticated;
grant all on public.counsellor_notes to service_role;

-- ───────────────────────────── One counsellor ─────────────────────────────
-- There is one counsellor, so a booking (or a seat being paid for) takes that
-- time away from every other slot that overlaps it, whatever the service.

create function public.counsellor_busy(p_slot_id uuid, p_except_user uuid, p_except_booking uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.counselling_slots mine
    join public.counselling_slots other
      on other.id <> mine.id and other.status = 'open'
     and other.starts_at < mine.ends_at and other.ends_at > mine.starts_at
    join public.counselling_bookings b on b.slot_id = other.id
    where mine.id = p_slot_id
      and (b.status = 'confirmed' or (b.status = 'held' and b.hold_expires_at > now()))
      and b.user_id is distinct from p_except_user
      and b.id is distinct from p_except_booking
  )
$$;

create or replace function public.upcoming_slots()
returns table (
  id uuid, service_id uuid, starts_at timestamptz, ends_at timestamptz, capacity int, seats_left int
) language sql stable security definer set search_path = '' as $$
  select s.id, s.service_id, s.starts_at, s.ends_at, s.capacity,
    case when public.counsellor_busy(s.id, null, null) then 0
    else greatest(s.capacity - count(b.id) filter (
      where b.status = 'confirmed' or (b.status = 'held' and b.hold_expires_at > now())
    ), 0)::int end
  from public.counselling_slots s
  join public.counselling_services c on c.id = s.service_id and c.is_active
  left join public.counselling_bookings b on b.slot_id = s.id
  where s.status = 'open' and s.starts_at > now() and not public.is_day_off(s.starts_at, s.ends_at)
  group by s.id
  order by s.starts_at, s.id
$$;

-- Each of these takes the same lock first, so two bookings cannot slip past
-- the check at the same moment.

create or replace function public.hold_booking(p_user_id uuid, p_slot_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('counsellor', 0));
  -- the student's own overlapping booking is reported as a time clash below
  if exists (select 1 from public.counselling_slots s
             where s.id = p_slot_id and public.is_day_off(s.starts_at, s.ends_at))
     or public.counsellor_busy(p_slot_id, p_user_id, null) then
    return jsonb_build_object('result', 'unavailable');
  end if;
  return public.hold_booking_base(p_user_id, p_slot_id, p_note);
end $$;

create or replace function public.reschedule_booking(p_booking_id uuid, p_new_slot_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('counsellor', 0));
  if exists (select 1 from public.counselling_slots s
             where s.id = p_new_slot_id and public.is_day_off(s.starts_at, s.ends_at))
     or public.counsellor_busy(p_new_slot_id, null, p_booking_id) then
    return jsonb_build_object('result', 'unavailable');
  end if;
  return public.reschedule_booking_base(p_booking_id, p_new_slot_id);
end $$;

create or replace function public.fulfill_payment(p_order_id text, p_payment_id text, p_amount_paise int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments;
  reason text;
begin
  perform pg_advisory_xact_lock(hashtextextended('counsellor', 0));
  select * into pay from public.payments where razorpay_order_id = p_order_id for update;
  if found and pay.kind = 'counselling' and pay.status not in ('paid', 'needs_refund', 'refunded')
     and pay.amount_paise = p_amount_paise then
    select case
        when public.is_day_off(s.starts_at, s.ends_at) then 'Counsellor unavailable on that day'
        when public.counsellor_busy(s.id, b.user_id, b.id) then 'Counsellor already booked at that time'
      end into reason
    from public.counselling_bookings b
    join public.counselling_slots s on s.id = b.slot_id
    where b.id = pay.booking_id and b.status <> 'confirmed';

    if reason is not null then
      update public.counselling_bookings set status = 'expired', hold_expires_at = null
        where id = pay.booking_id and status = 'held';
      update public.payments set status = 'needs_refund', razorpay_payment_id = p_payment_id,
        paid_at = now(), failure_reason = reason where id = pay.id;
      return jsonb_build_object('result', 'needs_refund', 'payment_id', pay.id);
    end if;
  end if;
  return public.fulfill_payment_base(p_order_id, p_payment_id, p_amount_paise);
end $$;

revoke execute on function public.counsellor_busy(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.counsellor_busy(uuid, uuid, uuid) to service_role;

-- ───────────────────────────── Workbooks only ─────────────────────────────

delete from public.resources
  where file_path in ('/resources/counselling-preparation.pdf', '/resources/questions-about-any-course.pdf');
alter table public.resources drop column kind;
