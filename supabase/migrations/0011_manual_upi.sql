-- Manual UPI payments: a fallback for when online payment is unavailable.
-- The student pays the counsellor's UPI ID, then sends the 12-digit UTR and a screenshot.
-- An admin checks the money in the bank or UPI app and approves or rejects the claim.
-- Approving runs the same fulfill_payment() step as Razorpay, so access, seats and
-- refund handling behave identically. Safe to run on a project with data: it only adds.

alter table public.app_settings
  add column upi_id text not null default '' check (char_length(upi_id) <= 100),
  add column upi_payee_name text not null default '' check (char_length(upi_payee_name) <= 100);

alter table public.payments
  add column method text not null default 'razorpay' check (method in ('razorpay', 'upi_manual'));

create table public.upi_claims (
  id             uuid primary key default gen_random_uuid(),
  payment_id     uuid not null references public.payments (id) on delete restrict,
  user_id        uuid not null references public.profiles (id) on delete restrict,
  utr            text not null check (utr ~ '^[0-9]{12}$'),
  -- object name in the private "payment-proofs" bucket; cleared when the file is deleted
  proof_path     text check (char_length(proof_path) <= 200),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reject_reason  text not null default '' check (char_length(reject_reason) <= 500),
  -- what fulfill_payment() answered when this claim was approved
  outcome        text,
  reviewed_by    uuid references public.profiles (id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index upi_claims_one_pending on public.upi_claims (payment_id) where status = 'pending';
-- one UTR can back one live claim, so the same transfer cannot unlock two orders
create unique index upi_claims_utr_live on public.upi_claims (utr) where status in ('pending', 'approved');
create index upi_claims_user_idx on public.upi_claims (user_id, created_at desc);
create index upi_claims_status_idx on public.upi_claims (status, created_at desc);
create index upi_claims_reviewer_idx on public.upi_claims (reviewed_by);
create trigger upi_claims_touch before update on public.upi_claims
  for each row execute function public.touch_updated_at();

alter table public.upi_claims enable row level security;
revoke all on public.upi_claims from anon, authenticated;
grant all on public.upi_claims to service_role;
-- a student may see the state of their own claims, never the screenshot path
grant select (id, payment_id, user_id, utr, status, reject_reason, created_at) on public.upi_claims to authenticated;
create policy "own upi claims" on public.upi_claims for select to authenticated using (user_id = (select auth.uid()));

-- ───────────────────────────── Sending a claim ─────────────────────────────

create function public.submit_upi_claim(p_user_id uuid, p_payment_id uuid, p_utr text, p_proof_path text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments;
  claim_id uuid;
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

  begin
    insert into public.upi_claims (payment_id, user_id, utr, proof_path)
      values (pay.id, p_user_id, p_utr, p_proof_path) returning id into claim_id;
  exception when unique_violation then
    return jsonb_build_object('result', 'utr_used');
  end;

  update public.payments set status = 'pending', failure_reason = null where id = pay.id;

  -- checking takes longer than a card payment, so keep a seat that is still validly held
  if pay.booking_id is not null then
    update public.counselling_bookings b
      set hold_expires_at = least(now() + interval '24 hours', s.starts_at)
      from public.counselling_slots s
      where b.id = pay.booking_id and s.id = b.slot_id
        and b.status = 'held' and b.hold_expires_at > now();
  end if;
  return jsonb_build_object('result', 'submitted', 'claim_id', claim_id);
end $$;

-- ───────────────────────────── Checking a claim ─────────────────────────────

create function public.review_upi_claim(p_claim_id uuid, p_admin uuid, p_approve boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  claim public.upi_claims;
  pay public.payments;
  fulfilled jsonb;
begin
  select * into claim from public.upi_claims where id = p_claim_id for update;
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;
  if claim.status <> 'pending' then
    return jsonb_build_object('result', 'already_reviewed', 'status', claim.status);
  end if;
  select * into pay from public.payments where id = claim.payment_id;

  if p_approve then
    fulfilled := public.fulfill_payment(pay.razorpay_order_id, 'upi_' || claim.utr, pay.amount_paise);
    if fulfilled ->> 'result' not in ('fulfilled', 'needs_refund') then
      return fulfilled;
    end if;
    update public.upi_claims set status = 'approved', outcome = fulfilled ->> 'result',
      reviewed_by = p_admin, reviewed_at = now() where id = claim.id;
    return fulfilled || jsonb_build_object('order_id', pay.razorpay_order_id);
  end if;

  update public.upi_claims set status = 'rejected', reject_reason = left(coalesce(p_reason, ''), 500),
    reviewed_by = p_admin, reviewed_at = now() where id = claim.id;
  -- the student can send the right details again
  update public.payments set status = 'created' where id = pay.id and status = 'pending';
  -- but the seat is not held for long after a rejection
  if pay.booking_id is not null then
    update public.counselling_bookings
      set hold_expires_at = least(hold_expires_at, now() + interval '1 hour')
      where id = pay.booking_id and status = 'held' and hold_expires_at > now();
  end if;
  return jsonb_build_object('result', 'rejected', 'order_id', pay.razorpay_order_id);
end $$;

-- new functions are executable by everyone by default: lock them to the server
revoke execute on function
  public.submit_upi_claim(uuid, uuid, text, text),
  public.review_upi_claim(uuid, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function
  public.submit_upi_claim(uuid, uuid, text, text),
  public.review_upi_claim(uuid, uuid, boolean, text)
  to service_role;
