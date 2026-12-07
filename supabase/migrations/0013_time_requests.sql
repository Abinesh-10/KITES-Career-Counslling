-- Time requests: a student who can't use any listed time asks for another one.
-- Nothing is booked by asking. The counsellor reads the request and approves or declines it.
-- Approving opens that time as a normal one-to-one slot and holds it for the student for a while,
-- so they can pay and confirm it the usual way. Safe to run on a project with data: it only adds.

create table public.time_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete restrict,
  service_id    uuid not null references public.counselling_services (id) on delete restrict,
  starts_at     timestamptz not null,
  student_note  text not null default '' check (char_length(student_note) <= 1000),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  -- what the counsellor tells the student, e.g. why a request was declined
  admin_reply   text not null default '' check (char_length(admin_reply) <= 500),
  -- the slot opened for the student when the request is approved
  slot_id       uuid references public.counselling_slots (id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- asking twice for the same time is one request
create unique index time_requests_one_pending on public.time_requests (user_id, service_id, starts_at) where status = 'pending';
create index time_requests_status_idx on public.time_requests (status, created_at desc);
create index time_requests_user_idx on public.time_requests (user_id, created_at desc);
create index time_requests_service_idx on public.time_requests (service_id);
create index time_requests_slot_idx on public.time_requests (slot_id);
create trigger time_requests_touch before update on public.time_requests
  for each row execute function public.touch_updated_at();

-- Only the server reads and writes requests, always for the signed-in student's own rows or as an admin.
alter table public.time_requests enable row level security;
revoke all on public.time_requests from anon, authenticated;
grant all on public.time_requests to service_role;

-- ───────────────────────────── Approving ─────────────────────────────
-- Opens the requested time and holds it for the student, in one step. Anything that stops it
-- (an off day, the counsellor already busy, the time taken) undoes the whole step and says why.

create function public.approve_time_request(p_request_id uuid, p_hold_hours int default 48)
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
revoke execute on function public.approve_time_request(uuid, int) from public, anon, authenticated;
grant execute on function public.approve_time_request(uuid, int) to service_role;
