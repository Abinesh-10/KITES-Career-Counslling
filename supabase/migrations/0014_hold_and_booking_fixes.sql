-- Fixes found in the pre-handover audit. Safe to run on a project with data: it only replaces functions.
--
--  1. Clicking "Pay" again no longer SHORTENS a hold (an approved time request is held 48 hours;
--     the click used to cut it to the 15-minute default).
--  2. A UPI claim keeps the seat even if the short hold ran out while the student was paying,
--     as long as nobody else has taken it. Only the first claim for a payment extends the hold.
--  3. Approving a time request now says "that day is off" or "you are already busy then" instead of
--     "this session type is no longer offered".
--  4. A late payment cannot leave a student with two overlapping confirmed sessions.
--  5. Moving a session clears its reminder flag, so the reminder is sent for the new time.

-- 1 ─────────────────────────────────────────────────────────────
create or replace function public.hold_booking_base(p_user_id uuid, p_slot_id uuid, p_note text)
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
    -- a hold only ever gets longer here: a longer one (an approved request, a UPI claim) is kept
    update public.counselling_bookings set
      hold_expires_at = greatest(hold_expires_at, now() + make_interval(mins => cfg.hold_minutes)),
      student_note = left(p_note, 1000)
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

-- 2 ─────────────────────────────────────────────────────────────
create or replace function public.submit_upi_claim(p_user_id uuid, p_payment_id uuid, p_utr text, p_proof_path text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments;
  claim_id uuid;
  earlier int;
begin
  select * into pay from public.payments where id = p_payment_id and user_id = p_user_id for update;
  if not found or pay.method <> 'upi_manual' then
    return jsonb_build_object('result', 'not_found');
  end if;
  if pay.status not in ('created', 'pending') then
    return jsonb_build_object('result', 'not_open');
  end if;
  if exists (select 1 from public.upi_claims where payment_id = pay.id and status = 'pending') then
    return jsonb_build_object('result', 'already_pending');
  end if;
  -- a few waiting claims at most, so one account cannot flood the counsellor's list
  if (select count(*) from public.upi_claims where user_id = p_user_id and status = 'pending') >= 5 then
    return jsonb_build_object('result', 'too_many');
  end if;
  select count(*) into earlier from public.upi_claims where payment_id = pay.id;

  begin
    insert into public.upi_claims (payment_id, user_id, utr, proof_path)
      values (pay.id, p_user_id, p_utr, p_proof_path) returning id into claim_id;
  exception when unique_violation then
    return jsonb_build_object('result', 'utr_used');
  end;

  update public.payments set status = 'pending', failure_reason = null where id = pay.id;

  -- Checking takes longer than a card payment, so keep the seat. The short hold may have run out
  -- while the student was paying: that is fine as long as nobody else has taken the seat.
  -- Only the first claim for a payment extends the hold, so resending cannot hold a seat forever.
  if pay.booking_id is not null and earlier = 0 then
    perform pg_advisory_xact_lock(hashtextextended('counsellor', 0));
    update public.counselling_bookings b
      set status = 'held', hold_expires_at = least(now() + interval '24 hours', s.starts_at)
      from public.counselling_slots s
      where b.id = pay.booking_id and s.id = b.slot_id
        and s.status = 'open' and s.starts_at > now()
        and (
          (b.status = 'held' and b.hold_expires_at > now())
          or (
            b.status in ('held', 'expired')
            and (select count(*) from public.counselling_bookings o
                 where o.slot_id = s.id and o.id <> b.id
                   and (o.status = 'confirmed' or (o.status = 'held' and o.hold_expires_at > now()))) < s.capacity
            and not exists (
              select 1 from public.counselling_bookings o join public.counselling_slots os on os.id = o.slot_id
              where o.user_id = b.user_id and o.id <> b.id and os.status = 'open'
                and (o.status = 'confirmed' or (o.status = 'held' and o.hold_expires_at > now()))
                and os.starts_at < s.ends_at and os.ends_at > s.starts_at)
          )
        );
  end if;
  return jsonb_build_object('result', 'submitted', 'claim_id', claim_id);
end $$;

-- 3 ─────────────────────────────────────────────────────────────
create or replace function public.approve_time_request(p_request_id uuid, p_hold_hours int default 48)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.time_requests;
  svc public.counselling_services;
  s public.counselling_slots;
  held jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('counsellor', 0));
  select * into r from public.time_requests where id = p_request_id for update;
  if not found or r.status <> 'pending' then
    return jsonb_build_object('result', 'not_pending');
  end if;
  select * into svc from public.counselling_services where id = r.service_id;
  if not found or not svc.is_active or svc.type <> 'individual' then
    return jsonb_build_object('result', 'unavailable');
  end if;
  if r.starts_at <= now() then
    return jsonb_build_object('result', 'past');
  end if;

  begin
    select * into s from public.counselling_slots where service_id = r.service_id and starts_at = r.starts_at for update;
    if not found then
      insert into public.counselling_slots (service_id, starts_at, ends_at, capacity)
        values (r.service_id, r.starts_at, r.starts_at + make_interval(mins => svc.duration_minutes), 1)
        returning * into s;
    elsif s.status <> 'open' then
      update public.counselling_slots set status = 'open' where id = s.id returning * into s;
    end if;

    -- say the real reason, instead of a general "unavailable" from the hold step
    if public.is_day_off(s.starts_at, s.ends_at) then
      raise exception 'abx:day_off';
    end if;
    if public.counsellor_busy(s.id, r.user_id, null) then
      raise exception 'abx:busy';
    end if;

    held := public.hold_booking(r.user_id, s.id, r.student_note);
    if held->>'result' <> 'held' then
      raise exception 'abx:%', held->>'result';
    end if;
    update public.counselling_bookings
      set hold_expires_at = now() + make_interval(hours => p_hold_hours)
      where id = (held->>'booking_id')::uuid;
    update public.time_requests set status = 'approved', slot_id = s.id, decided_at = now() where id = r.id;
    return jsonb_build_object('result', 'ok', 'slot_id', s.id, 'booking_id', held->>'booking_id');
  exception when others then
    -- the block above is undone, including a slot it just opened
    if sqlerrm like 'abx:%' then
      return jsonb_build_object('result', substr(sqlerrm, 5));
    end if;
    if sqlerrm = 'day_off' then
      return jsonb_build_object('result', 'day_off');
    end if;
    raise;
  end;
end $$;

-- 4 ─────────────────────────────────────────────────────────────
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
        when exists (
          select 1 from public.counselling_bookings o join public.counselling_slots os on os.id = o.slot_id
          where o.user_id = b.user_id and o.id <> b.id and o.status = 'confirmed' and os.status = 'open'
            and os.starts_at < s.ends_at and os.ends_at > s.starts_at
        ) then 'Student already has another session at that time'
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

-- 5 ─────────────────────────────────────────────────────────────
create or replace function public.reschedule_booking(p_booking_id uuid, p_new_slot_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  before_slot uuid;
  res jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('counsellor', 0));
  if exists (select 1 from public.counselling_slots s
             where s.id = p_new_slot_id and public.is_day_off(s.starts_at, s.ends_at))
     or public.counsellor_busy(p_new_slot_id, null, p_booking_id) then
    return jsonb_build_object('result', 'unavailable');
  end if;
  select slot_id into before_slot from public.counselling_bookings where id = p_booking_id;
  res := public.reschedule_booking_base(p_booking_id, p_new_slot_id);
  -- the new time needs its own reminder
  if res ->> 'result' = 'ok' and before_slot is distinct from p_new_slot_id then
    update public.counselling_bookings set reminder_sent_at = null where id = p_booking_id;
  end if;
  return res;
end $$;
