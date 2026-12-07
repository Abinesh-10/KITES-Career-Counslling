-- Parent or guardian consent for students under 18.
-- Safe to run on a project with accounts: it only adds columns (old accounts stay blank)
-- and replaces the function that creates a profile at sign-up.
--
-- This records what was declared at sign-up. It does not verify who declared it.
-- Students can read their own row but cannot change these columns: the browser
-- role may update only full_name and phone (0001).

alter table public.profiles
  add column age_group text check (age_group in ('adult', 'minor')),
  add column parent_name text not null default '',
  add column parent_phone text not null default '',
  add column parent_consent_at timestamptz;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := new.raw_user_meta_data;
  age text := case when meta ->> 'age_group' in ('adult', 'minor') then meta ->> 'age_group' end;
  minor boolean := coalesce(age = 'minor', false);
begin
  insert into public.profiles
    (id, email, full_name, phone, terms_accepted_at, age_group, parent_name, parent_phone, parent_consent_at)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(meta ->> 'full_name', ''), 120),
    left(coalesce(meta ->> 'phone', ''), 20),
    case when meta ->> 'accepted_terms' = 'true' then now() end,
    age,
    case when minor then left(coalesce(meta ->> 'parent_name', ''), 120) else '' end,
    case when minor then left(coalesce(meta ->> 'parent_phone', ''), 20) else '' end,
    case when minor and meta ->> 'parent_consent' = 'true' then now() end
  );
  return new;
end $$;
