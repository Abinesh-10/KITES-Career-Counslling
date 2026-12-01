-- Counselling enquiries from parents and students. Only the server can read or
-- write them; browser roles have no access at all.

create table public.enquiries (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  parent_name     text not null check (char_length(parent_name) between 2 and 120),
  student_name    text not null check (char_length(student_name) between 2 and 120),
  education_level text not null check (char_length(education_level) <= 60),
  stream          text not null default '' check (char_length(stream) <= 60),
  guidance_area   text not null check (char_length(guidance_area) <= 80),
  phone           text not null check (phone ~ '^[0-9]{10,15}$'),
  contact_method  text not null check (contact_method in ('phone', 'whatsapp')),
  consented_at    timestamptz not null default now(),
  status          text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  admin_note      text not null default '' check (char_length(admin_note) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index enquiries_status_idx on public.enquiries (status, created_at desc);
create index enquiries_phone_idx on public.enquiries (phone, created_at desc);

create trigger enquiries_touch before update on public.enquiries
  for each row execute function public.touch_updated_at();

-- The public form is unauthenticated, so submissions are rate limited here.
create function public.submit_enquiry(
  p_parent_name text, p_student_name text, p_level text, p_stream text,
  p_area text, p_phone text, p_contact_method text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ref text;
begin
  perform pg_advisory_xact_lock(hashtextextended('enquiry:' || p_phone, 0));
  if (select count(*) from public.enquiries
      where phone = p_phone and created_at > now() - interval '24 hours') >= 3 then
    return jsonb_build_object('result', 'too_many');
  end if;
  if (select count(*) from public.enquiries where created_at > now() - interval '1 minute') >= 20 then
    return jsonb_build_object('result', 'busy');
  end if;
  insert into public.enquiries (parent_name, student_name, education_level, stream, guidance_area, phone, contact_method)
    values (p_parent_name, p_student_name, p_level, p_stream, p_area, p_phone, p_contact_method)
    returning reference into ref;
  return jsonb_build_object('result', 'ok', 'reference', ref);
end $$;

alter table public.enquiries enable row level security;
revoke all on public.enquiries from anon, authenticated;
revoke execute on function public.submit_enquiry(text, text, text, text, text, text, text) from public, anon, authenticated;
grant all on public.enquiries to service_role;
grant execute on function public.submit_enquiry(text, text, text, text, text, text, text) to service_role;
