-- Weekly unavailability, students moving their own sessions, and email bookkeeping. Removes nothing.

-- ───────────────────────────── Every week ─────────────────────────────
-- Repeating unavailability, e.g. every Sunday, or every weekday 1 pm to 2 pm.
-- weekday follows ISO numbering: 1 = Monday … 7 = Sunday. A whole day is 00:00 to 24:00.
create table public.weekly_closures (
  id         uuid primary key default gen_random_uuid(),
  weekday    smallint not null check (weekday between 1 and 7),
  from_time  time not null default '00:00',
  to_time    time not null default '24:00',
  note       text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  check (to_time > from_time)
);
alter table public.weekly_closures enable row level security;
revoke all on public.weekly_closures from anon, authenticated;
grant all on public.weekly_closures to service_role;

-- Off days, unavailable hours and weekly rules, in Indian time. Everything that refuses an off day calls this.
create or replace function public.is_day_off(p_starts timestamptz, p_ends timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.closed_days
    where day between (p_starts at time zone 'Asia/Kolkata')::date
                  and ((p_ends - interval '1 second') at time zone 'Asia/Kolkata')::date
  ) or exists (
    select 1 from public.closed_periods
    where starts_at < p_ends and ends_at > p_starts
  ) or exists (
    select 1 from public.weekly_closures w,
      lateral (select (p_starts at time zone 'Asia/Kolkata') as s, (p_ends at time zone 'Asia/Kolkata') as e) t
    where w.weekday = extract(isodow from t.s)
      and t.s::time < w.to_time
      -- a session ending at or after midnight runs to the end of its start day
      and (case when t.e::date > t.s::date then time '24:00' else t.e::time end) > w.from_time
  )
$$;
revoke execute on function public.is_day_off(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.is_day_off(timestamptz, timestamptz) to service_role;

-- ──────────────────────── Students moving a session ────────────────────────
-- 0 turns it off. Otherwise a student may move a session up to this many hours before it starts.
alter table public.app_settings
  add column student_reschedule_hours int not null default 24 check (student_reschedule_hours between 0 and 720);

alter table public.counselling_bookings
  add column student_reschedules int not null default 0 check (student_reschedules between 0 and 10),
  -- set once each email has been sent, so the payment webhook and the browser can't both send it
  add column confirmation_sent_at timestamptz,
  add column reminder_sent_at timestamptz;
