-- Limits unpaid seat holds, and adds indexes for foreign keys. Removes nothing.

-- Each hold blocks the counsellor's time for several minutes without payment.
-- Without a limit, one account could reserve a whole day of quarter hours.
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
  -- two other unpaid holds at most; retrying the same time is always allowed
  if (select count(*) from public.counselling_bookings
      where user_id = p_user_id and slot_id <> p_slot_id
        and status = 'held' and hold_expires_at > now()) >= 2 then
    return jsonb_build_object('result', 'too_many_holds');
  end if;
  return public.hold_booking_base(p_user_id, p_slot_id, p_note);
end $$;

create index if not exists payments_booking_idx on public.payments (booking_id);
create index if not exists payments_video_idx on public.payments (video_id);
create index if not exists viewing_video_idx on public.viewing_sessions (video_id);
