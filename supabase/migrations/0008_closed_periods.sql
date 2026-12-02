-- Part-day unavailability: the counsellor is free on a date, but not between two times.
-- Notes are private: browser roles cannot read this table.

create table public.closed_periods (
  id          uuid primary key default gen_random_uuid(),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null check (ends_at > starts_at),
  note        text not null default '' check (char_length(note) <= 200),
  created_at  timestamptz not null default now()
);
create index closed_periods_range_idx on public.closed_periods (starts_at, ends_at);
alter table public.closed_periods enable row level security;
revoke all on public.closed_periods from anon, authenticated;
grant all on public.closed_periods to service_role;

-- Every place that already refuses an off day (new slots, the list students see, booking,
-- moving a booking, late payments) calls this, so a closed period is honoured by all of them.
create or replace function public.is_day_off(p_starts timestamptz, p_ends timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.closed_days
    where day between (p_starts at time zone 'Asia/Kolkata')::date
                  and ((p_ends - interval '1 second') at time zone 'Asia/Kolkata')::date
  ) or exists (
    select 1 from public.closed_periods
    where starts_at < p_ends and ends_at > p_starts
  )
$$;

revoke execute on function public.is_day_off(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.is_day_off(timestamptz, timestamptz) to service_role;
