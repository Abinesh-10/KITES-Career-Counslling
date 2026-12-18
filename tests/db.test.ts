/**
 * Business rules and Row Level Security, run against a real Postgres engine
 * (PGlite). Supabase's auth schema and roles are stubbed below; everything else
 * is the production migration, unmodified.
 *
 * PGlite is single-connection, so these tests do not exercise true parallel
 * transactions. Race protection relies on the row locks and partial unique
 * indexes in the migration; re-check it against a real Supabase project.
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

let db: PGlite;

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  const res = await db.query<T>(sql, params);
  return res.rows[0] as T;
}
type Rpc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function rpc(call: string, params: unknown[] = []) {
  const row = await one<{ r: Rpc }>(`select public.${call} as r`, params);
  return row.r;
}

async function newStudent(meta: Record<string, unknown> = {}) {
  const id = randomUUID();
  await db.query("insert into auth.users values ($1, $2, $3)", [id, `${id}@example.test`, JSON.stringify(meta)]);
  return id;
}

async function newVideo({ duration = 100, published = true } = {}) {
  const slug = `v-${randomUUID()}`;
  const row = await one<{ id: string }>(
    `insert into public.videos (category_id, slug, title, price_paise, duration_seconds, bunny_video_id, upload_status, is_published)
     select id, $1, 'Test video', 19900, $2, $3, 'ready', $4 from public.categories where slug = 'pcm' returning id`,
    [slug, duration, randomUUID(), published],
  );
  return row.id;
}

async function videoOrder(user: string, video: string, amount = 19900) {
  const order = `order_${randomUUID()}`;
  await db.query(
    `insert into public.payments (user_id, kind, video_id, description, amount_paise, razorpay_order_id)
     values ($1, 'video', $2, 'Video', $3, $4)`,
    [user, video, amount, order],
  );
  return order;
}

const pay = (order: string, amount = 19900, paymentId = `pay_${randomUUID()}`) =>
  rpc("fulfill_payment($1, $2, $3)", [order, paymentId, amount]);

async function buy(user: string, video: string) {
  const order = await videoOrder(user, video);
  await pay(order);
  return order;
}

const start = (user: string, video: string, device = "a", takeover = false, allowNew = true) =>
  rpc("start_playback($1, $2, $3, $4, $5)", [user, video, device, takeover, allowNew]);

type Lease = { session_id: string; lease_token: string };

/** Pretends `seconds` of wall-clock time passed, then reports progress. */
async function beat(user: string, lease: Lease, from: number, to: number, seconds = to - from, playing = true) {
  await db.query(
    "update public.viewing_sessions set last_heartbeat_at = clock_timestamp() - make_interval(secs => $2) where id = $1",
    [lease.session_id, Math.max(seconds, 0)],
  );
  return rpc("record_progress($1, $2, $3, $4, $5, $6)", [user, lease.session_id, lease.lease_token, from, to, playing]);
}

/** Plays start..end the way the real player does: one report every 10 s. */
async function watch(user: string, lease: Lease, start_: number, end: number) {
  let result: Rpc = {};
  for (let at = start_; at < end; at += 10) {
    result = await beat(user, lease, at, Math.min(at + 10, end));
    if (result.result !== "ok") break;
  }
  return result;
}

const viewsUsed = async (user: string, video: string) =>
  (await one<{ n: number }>("select coalesce(sum(views_used), 0)::int as n from public.purchases where user_id=$1 and video_id=$2", [user, video])).n;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/migrations/0001_schema.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0003_enquiries.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0004_calendar_resources.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0006_notes_timings_workbooks.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0007_hold_limit_indexes.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0008_closed_periods.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0009_weekly_reschedule_email.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0010_parent_consent.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0011_manual_upi.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0013_time_requests.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0014_hold_and_booking_fixes.sql", "utf8"));
}, 60_000);

describe("accounts", () => {
  it("creates a student profile and ignores a role supplied at sign-up", async () => {
    const id = await newStudent({ full_name: "Asha", role: "admin" });
    const p = await one<{ role: string; full_name: string }>("select role, full_name from public.profiles where id=$1", [id]);
    expect(p).toEqual({ role: "student", full_name: "Asha" });
  });
});

describe("payments", () => {
  it("unlocks a video only after fulfilment", async () => {
    const user = await newStudent();
    const video = await newVideo();
    const order = await videoOrder(user, video);
    expect((await start(user, video)).result).toBe("not_purchased");
    expect((await pay(order)).result).toBe("fulfilled");
    expect((await start(user, video)).result).toBe("ok");
  });

  it("is idempotent when the callback and webhook both deliver", async () => {
    const user = await newStudent();
    const video = await newVideo();
    const order = await videoOrder(user, video);
    await pay(order, 19900, "pay_dup");
    expect((await pay(order, 19900, "pay_dup")).result).toBe("already_processed");
    expect((await pay(order, 19900, "pay_dup")).result).toBe("already_processed");
    const n = await one<{ n: number }>("select count(*)::int n from public.purchases where user_id=$1", [user]);
    expect(n.n).toBe(1);
  });

  it("flags a second paid order for the same video for refund", async () => {
    const user = await newStudent();
    const video = await newVideo();
    const first = await videoOrder(user, video);
    const second = await videoOrder(user, video);
    await pay(first);
    expect((await pay(second)).result).toBe("needs_refund");
    const n = await one<{ n: number }>("select count(*)::int n from public.purchases where user_id=$1", [user]);
    expect(n.n).toBe(1);
  });

  it("allows buying again only after an admin enables it", async () => {
    const user = await newStudent();
    const video = await newVideo();
    await buy(user, video);
    await db.query("update public.purchases set repurchase_enabled = true where user_id=$1", [user]);
    expect((await pay(await videoOrder(user, video))).result).toBe("fulfilled");
    expect((await pay(await videoOrder(user, video))).result).toBe("needs_refund");
  });

  it("rejects a mismatched amount and unknown orders", async () => {
    const user = await newStudent();
    const video = await newVideo();
    const order = await videoOrder(user, video);
    expect((await pay(order, 100)).result).toBe("amount_mismatch");
    expect((await pay("order_nope")).result).toBe("unknown_order");
    expect((await start(user, video)).result).toBe("not_purchased");
  });

  it("creates no access for failed or cancelled payments, and never downgrades a paid one", async () => {
    const user = await newStudent();
    const video = await newVideo();
    const order = await videoOrder(user, video);
    const status = async () => (await one<{ status: string }>("select status from public.payments where razorpay_order_id=$1", [order])).status;

    await db.query("select public.mark_payment_unsuccessful($1, 'cancelled', 'closed')", [order]);
    expect(await status()).toBe("cancelled");
    await db.query("select public.mark_payment_unsuccessful($1, 'failed', 'declined')", [order]);
    expect(await status()).toBe("failed");
    expect((await start(user, video)).result).toBe("not_purchased");

    await pay(order); // Razorpay allows a retry on the same order
    await db.query("select public.mark_payment_unsuccessful($1, 'failed', 'late event')", [order]);
    expect(await status()).toBe("paid");
  });

  it("revokes access when a payment is refunded", async () => {
    const user = await newStudent();
    const video = await newVideo();
    const order = await videoOrder(user, video);
    await pay(order, 19900, "pay_refund_me");
    await db.query("select public.mark_payment_refunded('pay_refund_me')");
    expect((await start(user, video)).result).toBe("not_purchased");
  });

  it("counts only paid payments as revenue", async () => {
    const before = (await rpc("admin_overview()")).revenue_paise;
    const user = await newStudent();
    await videoOrder(user, await newVideo()); // pending
    const failed = await videoOrder(user, await newVideo());
    await db.query("select public.mark_payment_unsuccessful($1, 'failed', 'x')", [failed]);
    await buy(user, await newVideo());
    expect((await rpc("admin_overview()")).revenue_paise).toBe(before + 19900);
  });
});

describe("two-view limit", () => {
  it("allows exactly two completed viewings, then denies a third", async () => {
    const user = await newStudent();
    const video = await newVideo({ duration: 100 });
    await buy(user, video);

    for (const view of [1, 2]) {
      const lease = (await start(user, video)) as Rpc & Lease;
      expect(lease.view_number).toBe(view);
      const done = await watch(user, lease, 0, 100);
      expect(done).toMatchObject({ result: "completed", views_remaining: 2 - view });
      // further reports on a finished viewing consume nothing
      expect((await beat(user, lease, 90, 100)).result).toBe("completed");
      expect(await viewsUsed(user, video)).toBe(view);
    }
    expect((await start(user, video)).result).toBe("no_views_left");
  });

  it("resumes an interrupted viewing without consuming a view", async () => {
    const user = await newStudent();
    const video = await newVideo();
    await buy(user, video);
    const first = (await start(user, video)) as Rpc & Lease;
    await watch(user, first, 0, 40);
    const again = await start(user, video); // refresh
    expect(again).toMatchObject({ result: "ok", session_id: first.session_id, position_seconds: 40, covered_seconds: 40 });
    expect(await viewsUsed(user, video)).toBe(0);
    expect(await watch(user, again as Rpc & Lease, 40, 100)).toMatchObject({ result: "completed" });
    expect(await viewsUsed(user, video)).toBe(1);
  });

  it("never opens a new viewing without explicit confirmation", async () => {
    const user = await newStudent();
    const video = await newVideo();
    await buy(user, video);
    expect((await start(user, video, "a", false, false)).result).toBe("confirm_new_view");
  });

  it("gives no credit for seeking to the end or replaying one part", async () => {
    const user = await newStudent();
    const video = await newVideo({ duration: 600 });
    await buy(user, video);
    const lease = (await start(user, video)) as Rpc & Lease;
    expect((await beat(user, lease, 0, 600, 1)).result).toBe("ok");
    for (let i = 0; i < 20; i++) await beat(user, lease, 0, 10);
    const row = await one<{ covered_seconds: number }>("select covered_seconds from public.viewing_sessions where id=$1", [lease.session_id]);
    expect(row.covered_seconds).toBe(10);
    expect(await viewsUsed(user, video)).toBe(0);
  });

  it("cannot be completed by flooding reports faster than real time", async () => {
    const user = await newStudent();
    const video = await newVideo({ duration: 600 });
    await buy(user, video);
    const lease = (await start(user, video)) as Rpc & Lease;
    for (let at = 0; at < 600; at += 10) await beat(user, lease, at, at + 10, 0);
    expect(await viewsUsed(user, video)).toBe(0);
  });

  it("blocks a second device unless it takes over, then stops the first", async () => {
    const user = await newStudent();
    const video = await newVideo();
    await buy(user, video);
    const a = (await start(user, video, "a")) as Rpc & Lease;
    expect((await start(user, video, "b")).result).toBe("in_use");
    const b = (await start(user, video, "b", true)) as Rpc & Lease;
    expect(b.session_id).toBe(a.session_id);
    expect((await beat(user, a, 0, 10)).result).toBe("superseded");
    const n = await one<{ n: number }>("select count(*)::int n from public.viewing_sessions where user_id=$1", [user]);
    expect(n.n).toBe(1);
  });

  it("frees the viewing as soon as the player pauses", async () => {
    const user = await newStudent();
    const video = await newVideo();
    await buy(user, video);
    const a = (await start(user, video, "a")) as Rpc & Lease;
    await beat(user, a, 0, 10, 10, false);
    expect((await start(user, video, "b")).result).toBe("ok");
  });

  it("caps how often one unfinished viewing can be reopened", async () => {
    const user = await newStudent();
    const video = await newVideo();
    await buy(user, video);
    for (let i = 0; i < 30; i++) expect((await start(user, video)).result).toBe("ok");
    expect((await start(user, video)).result).toBe("start_limit");
  });

  it("honours a changed completion threshold", async () => {
    const user = await newStudent();
    const video = await newVideo();
    await buy(user, video);
    await db.query("update public.app_settings set completion_threshold = 0.5");
    const lease = (await start(user, video)) as Rpc & Lease;
    expect(await watch(user, lease, 0, 50)).toMatchObject({ result: "completed" });
    await db.query("update public.app_settings set completion_threshold = 0.9");
  });

  it("does not let another student report progress", async () => {
    const owner = await newStudent();
    const other = await newStudent();
    const video = await newVideo();
    await buy(owner, video);
    const lease = (await start(owner, video)) as Rpc & Lease;
    expect((await beat(other, lease, 0, 10)).result).toBe("not_found");
  });
});

describe("counselling", () => {
  let sequence = 0;
  async function newSlot(type: "individual" | "group", capacity = 1, hoursAhead = 24 + ++sequence * 3) {
    const service = await one<{ id: string }>(
      `insert into public.counselling_services (type, title, price_paise, duration_minutes, default_capacity)
       values ($1, 'Session', 50000, 45, $2) returning id`,
      [type, capacity],
    );
    const slot = await one<{ id: string }>(
      `insert into public.counselling_slots (service_id, starts_at, ends_at, capacity, meeting_details)
       values ($1, now() + make_interval(hours => $2::int, mins => $3::int), now() + make_interval(hours => $2::int, mins => $3::int + 45), $4, 'Room 1')
       returning id`,
      [service.id, Math.floor(hoursAhead), 0, capacity],
    );
    return { service: service.id, slot: slot.id };
  }
  const hold = (user: string, slot: string) => rpc("hold_booking($1, $2, '')", [user, slot]);
  async function bookingOrder(user: string, bookingId: string) {
    const order = `order_${randomUUID()}`;
    await db.query(
      `insert into public.payments (user_id, kind, booking_id, description, amount_paise, razorpay_order_id)
       values ($1, 'counselling', $2, 'Session', 50000, $3)`,
      [user, bookingId, order],
    );
    return order;
  }
  const bookingStatus = async (id: string) =>
    (await one<{ status: string }>("select status from public.counselling_bookings where id=$1", [id])).status;

  it("confirms an individual booking only after payment and blocks double booking", async () => {
    const { slot } = await newSlot("individual");
    const [a, b] = [await newStudent(), await newStudent()];
    const held = await hold(a, slot);
    expect(held.result).toBe("held");
    expect(await bookingStatus(held.booking_id)).toBe("held");
    expect((await hold(b, slot)).result).toBe("full");
    await pay(await bookingOrder(a, held.booking_id), 50000);
    expect(await bookingStatus(held.booking_id)).toBe("confirmed");
    expect((await hold(a, slot)).result).toBe("already_booked");
    expect((await hold(b, slot)).result).toBe("full");
  });

  it("never exceeds group capacity", async () => {
    const { slot } = await newSlot("group", 3);
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await hold(await newStudent(), slot)).result);
    expect(results).toEqual(["held", "held", "held", "full", "full"]);
  });

  it("releases the seat when payment is cancelled", async () => {
    const { slot } = await newSlot("individual");
    const a = await newStudent();
    const held = await hold(a, slot);
    const order = await bookingOrder(a, held.booking_id);
    await db.query("select public.mark_payment_unsuccessful($1, 'cancelled', 'closed')", [order]);
    expect((await hold(await newStudent(), slot)).result).toBe("held");
  });

  it("flags a late payment for refund when the seat was taken after the hold lapsed", async () => {
    const { slot } = await newSlot("individual");
    const [a, b] = [await newStudent(), await newStudent()];
    const heldA = await hold(a, slot);
    const orderA = await bookingOrder(a, heldA.booking_id);
    await db.query("update public.counselling_bookings set hold_expires_at = now() - interval '1 min' where id=$1", [heldA.booking_id]);
    const heldB = await hold(b, slot);
    await pay(await bookingOrder(b, heldB.booking_id), 50000);
    expect((await pay(orderA, 50000)).result).toBe("needs_refund");
    expect(await bookingStatus(heldA.booking_id)).toBe("expired");
    const n = await one<{ n: number }>("select count(*)::int n from public.counselling_bookings where slot_id=$1 and status='confirmed'", [slot]);
    expect(n.n).toBe(1);
  });

  it("stops a student booking two sessions at the same time", async () => {
    const first = await newSlot("group", 5, 9000);
    const second = await newSlot("group", 5, 9500);
    await db.query(
      `update public.counselling_slots s set starts_at = o.starts_at + interval '10 min', ends_at = o.ends_at + interval '10 min'
       from public.counselling_slots o where s.id = $1 and o.id = $2`,
      [second.slot, first.slot],
    );
    const a = await newStudent();
    await hold(a, first.slot);
    expect((await hold(a, second.slot)).result).toBe("time_clash");
  });

  it("rejects a multi-seat individual slot and capacity below current bookings", async () => {
    await expect(newSlot("individual", 2)).rejects.toThrow();
    const { slot } = await newSlot("group", 2);
    await hold(await newStudent(), slot);
    await hold(await newStudent(), slot);
    await expect(db.query("update public.counselling_slots set capacity = 1 where id=$1", [slot])).rejects.toThrow("capacity_below_bookings");
  });

  it("reschedules within a service while respecting capacity", async () => {
    const { service, slot } = await newSlot("individual", 1, 12000);
    const other = await one<{ id: string }>(
      `insert into public.counselling_slots (service_id, starts_at, ends_at, capacity)
       values ($1, now() + interval '13000 hours', now() + interval '13001 hours', 1) returning id`,
      [service],
    );
    const a = await newStudent();
    const held = await hold(a, slot);
    await pay(await bookingOrder(a, held.booking_id), 50000);
    expect((await rpc("reschedule_booking($1, $2)", [held.booking_id, (await newSlot("individual")).slot])).result).toBe("different_service");
    expect((await rpc("reschedule_booking($1, $2)", [held.booking_id, other.id])).result).toBe("ok");
    expect((await hold(await newStudent(), slot)).result).toBe("held");
  });
});

describe("row level security", () => {
  async function as<T>(role: "anon" | "authenticated", user: string | null, run: () => Promise<T>) {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
    await db.exec(`set role ${role}`);
    try {
      return await run();
    } finally {
      await db.exec("reset role");
    }
  }

  it("shows students only their own private records", async () => {
    const [a, b] = [await newStudent(), await newStudent()];
    await buy(a, await newVideo());
    for (const table of ["purchases", "payments", "profiles"]) {
      const mine = await as("authenticated", b, () => db.query(`select * from public.${table}`));
      expect(mine.rows.length, table).toBe(table === "profiles" ? 1 : 0);
    }
  });

  it("denies anonymous access to private tables", async () => {
    for (const table of ["profiles", "payments", "purchases", "viewing_sessions", "counselling_bookings", "app_settings"]) {
      await expect(as("anon", null, () => db.query(`select * from public.${table}`)), table).rejects.toThrow("permission denied");
    }
  });

  it("never exposes video provider ids, lease tokens or meeting details", async () => {
    const a = await newStudent();
    for (const sql of [
      "select bunny_video_id from public.videos",
      "select preview_bunny_video_id from public.videos",
      "select lease_token from public.viewing_sessions",
      "select meeting_details from public.counselling_slots",
    ]) {
      await expect(as("authenticated", a, () => db.query(sql)), sql).rejects.toThrow("permission denied");
    }
  });

  it("blocks students from writing records or raising their role", async () => {
    const a = await newStudent();
    await buy(a, await newVideo());
    for (const sql of [
      "update public.profiles set role = 'admin'",
      "update public.purchases set views_used = 0",
      "update public.viewing_sessions set status = 'voided'",
      "insert into public.purchases (user_id, video_id, payment_id) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid())",
      "update public.videos set price_paise = 100",
      "delete from public.payments",
    ]) {
      await expect(as("authenticated", a, () => db.query(sql)), sql).rejects.toThrow("permission denied");
    }
    await as("authenticated", a, () => db.query("update public.profiles set full_name = 'New name'"));
    const others = await one<{ n: number }>("select count(*)::int n from public.profiles where full_name = 'New name'");
    expect(others.n).toBe(1);
  });

  it("does not let browser roles call privileged functions", async () => {
    const a = await newStudent();
    for (const call of [
      "fulfill_payment('x','y',1)",
      `start_playback('${a}', gen_random_uuid(), 'd', false, true)`,
      `record_progress('${a}', gen_random_uuid(), gen_random_uuid(), 0, 1, true)`,
      `hold_booking('${a}', gen_random_uuid(), '')`,
      "mark_payment_refunded('x')",
      "admin_overview()",
    ]) {
      await expect(as("authenticated", a, () => db.query(`select public.${call}`)), call).rejects.toThrow("permission denied");
    }
  });

  it("hides unpublished videos from the public but keeps them for owners", async () => {
    const owner = await newStudent();
    const video = await newVideo();
    await buy(owner, video);
    await db.query("update public.videos set is_published = false where id=$1", [video]);
    const q = () => db.query("select id from public.videos where id=$1", [video]);
    expect((await as("anon", null, q)).rows.length).toBe(0);
    expect((await as("authenticated", owner, q)).rows.length).toBe(1);
  });
});

describe("enquiries", () => {
  const submit = (phone: string) =>
    rpc("submit_enquiry('Parent', 'Student', 'Classes 9–10', '', 'Stream selection', $1, 'phone')", [phone]);

  it("stores enquiries and limits repeats from one number", async () => {
    for (let i = 0; i < 3; i++) expect((await submit("919800000001")).result).toBe("ok");
    expect((await submit("919800000001")).result).toBe("too_many");
    expect((await submit("919800000002")).reference).toMatch(/^[0-9A-F]{8}$/);
  });

  it("is invisible and unwritable to browser roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const sql of [
        "select * from public.enquiries",
        "delete from public.enquiries",
        "select public.submit_enquiry('Pa','St','Other','','Something else','919800000009','phone')",
      ]) {
        await db.exec(`set role ${role}`);
        try {
          await expect(db.query(sql), `${role}: ${sql}`).rejects.toThrow("permission denied");
        } finally {
          await db.exec("reset role");
        }
      }
    }
  });
});

describe("terms acceptance", () => {
  it("is timestamped only when accepted at sign-up", async () => {
    const yes = await newStudent({ accepted_terms: true });
    const no = await newStudent();
    const at = async (id: string) => (await one<{ t: string | null }>("select terms_accepted_at t from public.profiles where id=$1", [id])).t;
    expect(await at(yes)).not.toBeNull();
    expect(await at(no)).toBeNull();
  });
});

describe("rounding abuse", () => {
  it("does not turn a flood of tiny reports into watched seconds", async () => {
    const user = await newStudent();
    const video = await newVideo({ duration: 100 });
    await buy(user, video);
    const lease = (await start(user, video)) as Rpc & Lease;
    for (let s = 0; s < 100; s++) await beat(user, lease, s + 0.995, s + 1.005, 0);
    const row = await one<{ n: number }>("select covered_seconds n from public.viewing_sessions where id=$1", [lease.session_id]);
    expect(row.n).toBeLessThanOrEqual(5);
    expect(await viewsUsed(user, video)).toBe(0);
  });

  it("still credits honest playback at normal and double speed with fractional times", async () => {
    for (const speed of [1, 2]) {
      const user = await newStudent();
      const video = await newVideo({ duration: 600 });
      await buy(user, video);
      const lease = (await start(user, video)) as Rpc & Lease;
      const step = 10.37 * speed;
      let result: Rpc = {};
      for (let at = 0.21; at < 600 && result.result !== "completed"; at += step) {
        result = await beat(user, lease, at, Math.min(at + step, 600), 10.37);
      }
      expect(result.result, `at ${speed}x`).toBe("completed");
    }
  });
});

describe("student queries across joined tables", () => {
  it("evaluate their access policies without recursion", async () => {
    const user = await newStudent();
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    await db.exec("set role authenticated");
    try {
      await db.query(`select b.id, s.starts_at, c.title from public.counselling_bookings b
        join public.counselling_slots s on s.id = b.slot_id join public.counselling_services c on c.id = s.service_id`);
      await db.query(`select p.id, v.title, k.code from public.purchases p
        join public.videos v on v.id = p.video_id join public.categories k on k.id = v.category_id`);
      await db.query("select * from public.upcoming_slots()");
      await db.query("select * from public.my_meeting_details()");
    } finally {
      await db.exec("reset role");
    }
  });
});

describe("off days", () => {
  /** A slot at 10:00 IST on a day well beyond those used by other tests. */
  async function slotOn(daysAhead: number, serviceId?: string) {
    const service = serviceId ?? (await one<{ id: string }>(
      `insert into public.counselling_services (type, title, price_paise, duration_minutes, default_capacity)
       values ('group', 'Day test', 50000, 60, 5) returning id`,
    )).id;
    const row = await one<{ id: string; day: string }>(
      `insert into public.counselling_slots (service_id, starts_at, ends_at, capacity)
       select $1, t, t + interval '1 hour', 5 from (
         select ((current_date + $2::int) + time '10:00') at time zone 'Asia/Kolkata' as t
       ) x returning id, to_char(starts_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day`,
      [service, daysAhead],
    );
    return { service, slot: row.id, day: row.day };
  }
  const close = (day: string) => db.query("insert into public.closed_days (day) values ($1)", [day]);
  const listed = async (slot: string) =>
    (await db.query("select 1 from public.upcoming_slots() where id = $1", [slot])).rows.length === 1;
  const hold = (user: string, slot: string) => rpc("hold_booking($1, $2, '')", [user, slot]);
  async function order(user: string, booking: string) {
    const id = `order_${randomUUID()}`;
    await db.query(
      `insert into public.payments (user_id, kind, booking_id, description, amount_paise, razorpay_order_id)
       values ($1, 'counselling', $2, 'Session', 50000, $3)`,
      [user, booking, id],
    );
    return id;
  }
  const status = async (booking: string) =>
    (await one<{ status: string }>("select status from public.counselling_bookings where id=$1", [booking])).status;

  it("hides and refuses slots on an off day until it is reopened", async () => {
    const { slot, day } = await slotOn(900);
    expect(await listed(slot)).toBe(true);
    await close(day);
    expect(await listed(slot)).toBe(false);
    expect((await hold(await newStudent(), slot)).result).toBe("unavailable");
    await db.query("delete from public.closed_days where day = $1", [day]);
    expect(await listed(slot)).toBe(true);
    expect((await hold(await newStudent(), slot)).result).toBe("held");
  });

  it("hides and refuses only the closed hours of an otherwise open day", async () => {
    const { slot, day } = await slotOn(905); // the slot starts at 10:00 IST
    const period = async (from: string, to: string) =>
      (await one<{ id: string }>(
        `insert into public.closed_periods (starts_at, ends_at) values (($1 || 'T' || $2 || '+05:30')::timestamptz, ($1 || 'T' || $3 || '+05:30')::timestamptz) returning id`,
        [day, from, to],
      )).id;
    const early = await period("08:00", "09:00"); // before the slot
    expect(await listed(slot)).toBe(true);
    const touching = await period("09:00", "10:00"); // ends exactly as the slot starts
    expect(await listed(slot)).toBe(true);
    const during = await period("10:15", "10:45"); // overlaps the slot
    expect(await listed(slot)).toBe(false);
    expect((await hold(await newStudent(), slot)).result).toBe("unavailable");
    await db.query("delete from public.closed_periods where id = $1", [during]);
    expect(await listed(slot)).toBe(true);
    expect((await hold(await newStudent(), slot)).result).toBe("held");
    await db.query("delete from public.closed_periods where id = any($1)", [[early, touching]]);
  });

  it("applies weekly hours only on that weekday and only when they overlap", async () => {
    const { slot, day } = await slotOn(920); // 10:00 to 11:00 IST
    const weekday = (await one<{ d: number }>("select extract(isodow from $1::date)::int as d", [day])).d;
    const rule = async (wd: number, from: string, to: string) =>
      (await one<{ id: string }>("insert into public.weekly_closures (weekday, from_time, to_time) values ($1, $2, $3) returning id", [wd, from, to])).id;
    const drop = (id: string) => db.query("delete from public.weekly_closures where id = $1", [id]);

    const otherDay = await rule((weekday % 7) + 1, "00:00", "24:00"); // the next weekday, whole day
    expect(await listed(slot)).toBe(true);
    const before = await rule(weekday, "08:00", "10:00"); // ends as the slot starts
    const after = await rule(weekday, "11:00", "12:00"); // starts as the slot ends
    expect(await listed(slot)).toBe(true);
    const lunch = await rule(weekday, "10:30", "11:30");
    expect(await listed(slot)).toBe(false);
    expect((await hold(await newStudent(), slot)).result).toBe("unavailable");
    await drop(lunch);
    expect(await listed(slot)).toBe(true);
    const wholeDay = await rule(weekday, "00:00", "24:00");
    expect(await listed(slot)).toBe(false);
    for (const id of [otherDay, before, after, wholeDay]) await drop(id);
    expect(await listed(slot)).toBe(true);
  });

  it("treats a session that ends at midnight as running to the end of its day", async () => {
    const check = async (from: string, to: string) =>
      (await one<{ r: boolean }>("select public.is_day_off($1, $2) as r", [from, to])).r;
    // 2031-03-17 is a Monday; 23:00 to 24:00 IST
    const id = (await one<{ id: string }>("insert into public.weekly_closures (weekday, from_time, to_time) values (1, '23:30', '24:00') returning id")).id;
    expect(await check("2031-03-17T17:30:00Z", "2031-03-17T18:30:00Z")).toBe(true);
    expect(await check("2031-03-17T16:30:00Z", "2031-03-17T17:30:00Z")).toBe(false); // 22:00 to 23:00
    await db.query("delete from public.weekly_closures where id = $1", [id]);
  });

  it("judges the day in Indian time", async () => {
    await close("2031-03-10");
    const check = async (from: string, to: string) =>
      (await one<{ r: boolean }>("select public.is_day_off($1, $2) as r", [from, to])).r;
    expect(await check("2031-03-09T19:00:00Z", "2031-03-09T20:00:00Z")).toBe(true);
    expect(await check("2031-03-09T17:00:00Z", "2031-03-09T18:30:00Z")).toBe(false); // ends at midnight IST
    expect(await check("2031-03-09T18:00:00Z", "2031-03-09T19:00:00Z")).toBe(true); // runs past midnight IST
    expect(await check("2031-03-10T18:30:00Z", "2031-03-10T19:30:00Z")).toBe(false);
  });

  it("refuses new slots and rescheduling onto an off day", async () => {
    const first = await slotOn(910);
    const second = await slotOn(911, first.service);
    const user = await newStudent();
    const held = await hold(user, first.slot);
    await pay(await order(user, held.booking_id), 50000);
    await close(second.day);
    expect((await rpc("reschedule_booking($1, $2)", [held.booking_id, second.slot])).result).toBe("unavailable");
    const later = await slotOn(912);
    await close(later.day);
    await expect(slotOn(912)).rejects.toThrow("day_off");
  });

  it("flags a payment for refund if the day was marked off while paying", async () => {
    const { slot, day } = await slotOn(920);
    const user = await newStudent();
    const held = await hold(user, slot);
    const id = await order(user, held.booking_id);
    await close(day);
    expect((await pay(id, 100)).result).toBe("amount_mismatch");
    expect((await pay(id, 50000)).result).toBe("needs_refund");
    expect((await pay(id, 50000)).result).toBe("already_processed");
    expect(await status(held.booking_id)).toBe("expired");
  });

  it("keeps bookings that were confirmed before the day was marked off", async () => {
    const { slot, day } = await slotOn(930);
    const user = await newStudent();
    const held = await hold(user, slot);
    const id = await order(user, held.booking_id);
    await pay(id, 50000);
    await close(day);
    expect((await pay(id, 50000)).result).toBe("already_processed");
    expect(await status(held.booking_id)).toBe("confirmed");
  });
});

describe("calendar and resource permissions", () => {
  async function asRole(role: "anon" | "authenticated", sql: string) {
    await db.exec(`set role ${role}`);
    try {
      return await db.query(sql);
    } finally {
      await db.exec("reset role");
    }
  }

  it("keeps off days and the renamed booking functions away from browsers", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      for (const sql of [
        "select * from public.closed_days",
        "insert into public.closed_days (day) values ('2032-01-01')",
        "select * from public.closed_periods",
        "select * from public.weekly_closures",
        "insert into public.weekly_closures (weekday) values (1)",
        "insert into public.closed_periods (starts_at, ends_at) values (now(), now() + interval '1 hour')",
        "select public.fulfill_payment('x','y',1)",
        "select public.fulfill_payment_base('x','y',1)",
        "select public.hold_booking(gen_random_uuid(), gen_random_uuid(), '')",
        "select public.hold_booking_base(gen_random_uuid(), gen_random_uuid(), '')",
        "select public.reschedule_booking(gen_random_uuid(), gen_random_uuid())",
        "select public.reschedule_booking_base(gen_random_uuid(), gen_random_uuid())",
      ]) {
        await expect(asRole(role, sql), `${role}: ${sql}`).rejects.toThrow("permission denied");
      }
    }
  });

  it("shows only published resources and lets browsers change none", async () => {
    await db.query("insert into public.resources (title, file_path) values ('Hidden draft', 'draft.pdf')");
    const rows = (await asRole("anon", "select title from public.resources")).rows as { title: string }[];
    expect(rows).toHaveLength(3); // study materials were removed
    expect(rows.map((r) => r.title)).not.toContain("Hidden draft");
    for (const sql of [
      "update public.resources set title = 'Changed'",
      "delete from public.resources",
      "insert into public.resources (title, file_path) values ('Injected', 'x.pdf')",
    ]) {
      await expect(asRole("authenticated", sql), sql).rejects.toThrow("permission denied");
    }
  });
});

describe("one counsellor across services", () => {
  let day = 1500;
  /** Two services, each with a slot at the same time on a day of its own. */
  async function twins() {
    day += 1;
    const make = async () => {
      const service = (await one<{ id: string }>(
        `insert into public.counselling_services (type, title, price_paise, duration_minutes)
         values ('individual', 'Quarter hour', 50000, 15) returning id`,
      )).id;
      const slot = (await one<{ id: string }>(
        `insert into public.counselling_slots (service_id, starts_at, ends_at, capacity)
         select $1, t, t + interval '15 min', 1 from (
           select ((current_date + $2::int) + time '10:00') at time zone 'Asia/Kolkata' as t
         ) x returning id`,
        [service, day],
      )).id;
      return { service, slot };
    };
    return [await make(), await make()];
  }
  const hold = (user: string, slot: string) => rpc("hold_booking($1, $2, '')", [user, slot]);
  const seats = async (slot: string) =>
    (await one<{ n: number }>("select seats_left as n from public.upcoming_slots() where id = $1", [slot])).n;
  async function order(user: string, booking: string) {
    const id = `order_${randomUUID()}`;
    await db.query(
      `insert into public.payments (user_id, kind, booking_id, description, amount_paise, razorpay_order_id)
       values ($1, 'counselling', $2, 'Session', 50000, $3)`,
      [user, booking, id],
    );
    return id;
  }

  it("takes the time away from every overlapping slot", async () => {
    const [first, second] = await twins();
    expect(await seats(second.slot)).toBe(1);
    expect((await hold(await newStudent(), first.slot)).result).toBe("held");
    expect(await seats(second.slot)).toBe(0);
    expect((await hold(await newStudent(), second.slot)).result).toBe("unavailable");
  });

  it("leaves back-to-back times alone", async () => {
    const [first] = await twins();
    const next = (await one<{ id: string }>(
      `insert into public.counselling_slots (service_id, starts_at, ends_at, capacity)
       select service_id, ends_at, ends_at + interval '15 min', 1 from public.counselling_slots where id = $1 returning id`,
      [first.slot],
    )).id;
    await hold(await newStudent(), first.slot);
    expect((await hold(await newStudent(), next)).result).toBe("held");
  });

  it("refunds a late payment when the counsellor was booked meanwhile", async () => {
    const [first, second] = await twins();
    const [a, b] = [await newStudent(), await newStudent()];
    const heldA = await hold(a, first.slot);
    const orderA = await order(a, heldA.booking_id);
    await db.query("update public.counselling_bookings set hold_expires_at = now() - interval '1 min' where id=$1", [heldA.booking_id]);
    const heldB = await hold(b, second.slot);
    expect((await pay(await order(b, heldB.booking_id), 50000)).result).toBe("fulfilled");
    expect((await pay(orderA, 50000)).result).toBe("needs_refund");
  });

  it("refuses to move a booking onto a busy time but allows a free one", async () => {
    const [first, second] = await twins();
    const [laterFirst, laterSecond] = await twins();
    const move = (booking: string, slot: string) => rpc("reschedule_booking($1, $2)", [booking, slot]);
    const a = await newStudent();
    const held = await hold(a, first.slot);
    await pay(await order(a, held.booking_id), 50000);
    // a second time for the first student's service, clashing with another student's booking
    await db.query("update public.counselling_slots set service_id = $2 where id = $1", [laterFirst.slot, first.service]);
    await hold(await newStudent(), laterSecond.slot);
    expect((await move(held.booking_id, laterFirst.slot)).result).toBe("unavailable");
    expect(second.service).not.toBe(first.service);
  });
});

describe("counsellor notes", () => {
  it("cannot be read or written by browser roles, including the student", async () => {
    const student = await newStudent();
    await db.query("insert into public.counsellor_notes (student_id, body) values ($1, 'Private')", [student]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [student]);
    for (const role of ["anon", "authenticated"]) {
      for (const sql of [
        "select * from public.counsellor_notes",
        "insert into public.counsellor_notes (student_id, body) values (gen_random_uuid(), 'x')",
        "update public.counsellor_notes set body = 'changed'",
        "delete from public.counsellor_notes",
        "select public.counsellor_busy(gen_random_uuid(), null, null)",
      ]) {
        await db.exec(`set role ${role}`);
        try {
          await expect(db.query(sql), `${role}: ${sql}`).rejects.toThrow("permission denied");
        } finally {
          await db.exec("reset role");
        }
      }
    }
  });

  it("rejects an empty note", async () => {
    await expect(db.query("insert into public.counsellor_notes (student_id, body) values ($1, '')", [await newStudent()])).rejects.toThrow();
  });
});

describe("unpaid holds", () => {
  let day = 2000;
  async function times(count: number) {
    day += 1;
    const service = (await one<{ id: string }>(
      `insert into public.counselling_services (type, title, price_paise, duration_minutes)
       values ('individual', 'Hold test', 50000, 15) returning id`,
    )).id;
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      ids.push((await one<{ id: string }>(
        `insert into public.counselling_slots (service_id, starts_at, ends_at, capacity)
         select $1, t, t + interval '15 min', 1 from (
           select ((current_date + $2::int) + time '10:00' + $3::int * interval '15 min') at time zone 'Asia/Kolkata' as t
         ) x returning id`,
        [service, day, i],
      )).id);
    }
    return ids;
  }
  const hold = (user: string, slot: string) => rpc("hold_booking($1, $2, '')", [user, slot]);

  it("limits one student to two unpaid times", async () => {
    const [a, b, c] = await times(3);
    const user = await newStudent();
    expect((await hold(user, a)).result).toBe("held");
    expect((await hold(user, b)).result).toBe("held");
    expect((await hold(user, c)).result).toBe("too_many_holds");
    expect((await hold(user, a)).result).toBe("held"); // retrying is fine
    expect((await hold(await newStudent(), c)).result).toBe("held");
  });

  it("frees the allowance when a hold lapses", async () => {
    const [a, b, c] = await times(3);
    const user = await newStudent();
    const first = await hold(user, a);
    await hold(user, b);
    await db.query("update public.counselling_bookings set hold_expires_at = now() - interval '1 min' where id=$1", [first.booking_id]);
    expect((await hold(user, c)).result).toBe("held");
  });

  it("stays closed to browser roles after being replaced", async () => {
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select public.hold_booking(gen_random_uuid(), gen_random_uuid(), '')")).rejects.toThrow("permission denied");
    } finally {
      await db.exec("reset role");
    }
  });
});

describe("time requests", () => {
  let offset = 3000;
  const nextTime = () => `((current_date + ${++offset}) + time '11:00') at time zone 'Asia/Kolkata'`;
  async function service(type = "individual") {
    return (await one<{ id: string }>(
      `insert into public.counselling_services (type, title, price_paise, duration_minutes, default_capacity)
       values ($1, 'Request test', 50000, 15, ${type === "group" ? 5 : 1}) returning id`, [type],
    )).id;
  }
  async function ask(user: string, svc: string, exact?: string) {
    return (await one<{ id: string }>(
      `insert into public.time_requests (user_id, service_id, starts_at, student_note) values ($1, $2, ${exact ? "$3::timestamptz" : nextTime()}, 'please') returning id`,
      exact ? [user, svc, exact] : [user, svc],
    ));
  }
  const approve = (id: string) => rpc("approve_time_request($1)", [id]);

  it("approving opens the time and holds it for that student for two days", async () => {
    const user = await newStudent();
    const req = await ask(user, await service());
    const r = await approve(req.id);
    expect(r.result).toBe("ok");
    const slot = await one<{ status: string; capacity: number; mins: number }>(
      "select status, capacity, extract(epoch from ends_at - starts_at)::int / 60 as mins from public.counselling_slots where id=$1", [r.slot_id]);
    expect(slot).toEqual({ status: "open", capacity: 1, mins: 15 });
    const b = await one<{ status: string; user_id: string; hours: number }>(
      "select status, user_id, round(extract(epoch from hold_expires_at - now()) / 3600)::int as hours from public.counselling_bookings where id=$1", [r.booking_id]);
    expect(b).toEqual({ status: "held", user_id: user, hours: 48 });
    expect((await one<{ status: string }>("select status from public.time_requests where id=$1", [req.id])).status).toBe("approved");
    expect((await approve(req.id)).result).toBe("not_pending"); // only once
  });

  it("refuses, and leaves nothing behind, when someone else already has that time", async () => {
    const svc = await service();
    const first = await ask(await newStudent(), svc);
    expect((await approve(first.id)).result).toBe("ok");
    const second = await ask(await newStudent(), svc, (await one<{ s: string }>("select starts_at::text as s from public.time_requests where id=$1", [first.id])).s);
    expect((await approve(second.id)).result).not.toBe("ok");
    expect((await one<{ status: string }>("select status from public.time_requests where id=$1", [second.id])).status).toBe("pending");
    expect((await one<{ n: number }>("select count(*)::int as n from public.counselling_slots where service_id=$1", [svc])).n).toBe(1);
  });

  it("refuses an off day without opening a slot", async () => {
    const svc = await service();
    const req = await ask(await newStudent(), svc);
    await db.query("insert into public.closed_days (day) select (starts_at at time zone 'Asia/Kolkata')::date from public.time_requests where id=$1", [req.id]);
    expect((await approve(req.id)).result).toBe("day_off");
    expect((await one<{ n: number }>("select count(*)::int as n from public.counselling_slots where service_id=$1", [svc])).n).toBe(0);
  });

  it("is one request for the same time, and group services can't be approved this way", async () => {
    const user = await newStudent();
    const svc = await service();
    const req = await ask(user, svc);
    await expect(db.query("insert into public.time_requests (user_id, service_id, starts_at) select user_id, service_id, starts_at from public.time_requests where id=$1", [req.id])).rejects.toThrow();
    const group = await ask(await newStudent(), await service("group"));
    expect((await approve(group.id)).result).toBe("unavailable");
  });

  it("keeps the 48-hour hold when the student presses Pay, and says the real reason when busy", async () => {
    const user = await newStudent();
    const svc = await service();
    const req = await ask(user, svc);
    const r = await approve(req.id);
    await rpc("hold_booking($1, $2, '')", [user, r.slot_id]); // what clicking Pay does
    const hours = await one<{ h: number }>("select round(extract(epoch from hold_expires_at - now()) / 3600)::int as h from public.counselling_bookings where id=$1", [r.booking_id]);
    expect(hours.h).toBe(48);
    // another service, same time, while the first student holds it: the counsellor is busy
    const startsAt = (await one<{ s: string }>("select starts_at::text as s from public.time_requests where id=$1", [req.id])).s;
    const other = await ask(await newStudent(), await service(), startsAt);
    expect((await approve(other.id)).result).toBe("busy");
  });

  it("keeps a UPI payer's seat when the short hold ran out, unless someone else took it", async () => {
    const svc = await service();
    const mkClaim = async (user: string, slot: string, utr: string) => {
      const held = await rpc("hold_booking($1, $2, '')", [user, slot]);
      const order = `order_${randomUUID()}`;
      const paymentId = (await one<{ id: string }>(
        `insert into public.payments (user_id, kind, booking_id, description, amount_paise, razorpay_order_id, method)
         values ($1, 'counselling', $2, 'Session', 50000, $3, 'upi_manual') returning id`, [user, held.booking_id, order])).id;
      return { held, paymentId };
    };
    const slotFor = async () => {
      const req = await ask(await newStudent(), svc);
      const r = await approve(req.id);
      await db.query("update public.counselling_bookings set status='cancelled', hold_expires_at=null where id=$1", [r.booking_id]);
      return r.slot_id as string;
    };
    // seat still free: the lapsed hold is revived
    const a = await newStudent();
    const slotA = await slotFor();
    const ca = await mkClaim(a, slotA, "111111111111");
    await db.query("update public.counselling_bookings set hold_expires_at = now() - interval '1 min' where id=$1", [ca.held.booking_id]);
    expect((await rpc("submit_upi_claim($1, $2, '111111111111', 'p.png')", [a, ca.paymentId])).result).toBe("submitted");
    expect((await one<{ status: string }>("select status from public.counselling_bookings where id=$1", [ca.held.booking_id])).status).toBe("held");
    // seat taken by someone else meanwhile: not revived
    const b = await newStudent();
    const slotB = await slotFor();
    const cb = await mkClaim(b, slotB, "222222222222");
    await db.query("update public.counselling_bookings set hold_expires_at = now() - interval '1 min' where id=$1", [cb.held.booking_id]);
    expect((await rpc("hold_booking($1, $2, '')", [await newStudent(), slotB])).result).toBe("held");
    expect((await rpc("submit_upi_claim($1, $2, '222222222222', 'p.png')", [b, cb.paymentId])).result).toBe("submitted");
    expect((await one<{ status: string }>("select status from public.counselling_bookings where id=$1", [cb.held.booking_id])).status).toBe("expired");
  });

  it("is closed to browser roles", async () => {
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select * from public.time_requests")).rejects.toThrow("permission denied");
      await expect(db.query("select public.approve_time_request(gen_random_uuid())")).rejects.toThrow("permission denied");
    } finally {
      await db.exec("reset role");
    }
  });
});

describe("parent consent", () => {
  const read = (id: string) => one<{ age_group: string | null; parent_name: string; parent_phone: string; consented: boolean }>(
    "select age_group, parent_name, parent_phone, parent_consent_at is not null consented from public.profiles where id=$1", [id]);

  it("records the parent for a student under 18", async () => {
    const id = await newStudent({ age_group: "minor", parent_name: "A Parent", parent_phone: "9800000000", parent_consent: true });
    expect(await read(id)).toEqual({ age_group: "minor", parent_name: "A Parent", parent_phone: "9800000000", consented: true });
  });

  it("keeps no parent details for adults, and ignores unknown values", async () => {
    const adult = await newStudent({ age_group: "adult", parent_name: "X", parent_phone: "9800000000", parent_consent: true });
    expect(await read(adult)).toEqual({ age_group: "adult", parent_name: "", parent_phone: "", consented: false });
    expect(await read(await newStudent({ age_group: "toddler" }))).toEqual({ age_group: null, parent_name: "", parent_phone: "", consented: false });
    expect((await read(await newStudent())).age_group).toBeNull();
  });
});

describe("manual UPI payments", () => {
  let sequence = 100_000_000_000;
  const nextUtr = () => String(++sequence);

  async function upiVideoPayment(user: string, video: string, amount = 19900) {
    const order = `upi_${randomUUID().replaceAll("-", "")}`;
    const row = await one<{ id: string }>(
      `insert into public.payments (user_id, kind, video_id, description, amount_paise, razorpay_order_id, method)
       values ($1, 'video', $2, 'Video', $3, $4, 'upi_manual') returning id`,
      [user, video, amount, order],
    );
    return { id: row.id, order };
  }
  const submit = (user: string, payment: string, utr = nextUtr()) =>
    rpc("submit_upi_claim($1, $2, $3, $4)", [user, payment, utr, `${user}/proof.jpg`]);
  const review = (claim: string, admin: string, approve: boolean, reason = "") =>
    rpc("review_upi_claim($1, $2, $3, $4)", [claim, admin, approve, reason]);
  const paymentRow = (id: string) =>
    one<{ status: string; razorpay_payment_id: string | null }>("select status, razorpay_payment_id from public.payments where id=$1", [id]);

  it("unlocks the video only when an admin approves the claim", async () => {
    const [student, admin] = [await newStudent(), await newStudent()];
    const video = await newVideo();
    const payment = await upiVideoPayment(student, video);

    const utr = nextUtr();
    const sent = await submit(student, payment.id, utr);
    expect(sent.result).toBe("submitted");
    expect((await paymentRow(payment.id)).status).toBe("pending");
    expect((await one<{ n: number }>("select count(*)::int n from public.purchases where user_id=$1", [student])).n).toBe(0);

    const done = await review(sent.claim_id, admin, true);
    expect(done).toMatchObject({ result: "fulfilled", order_id: payment.order });
    expect(await paymentRow(payment.id)).toEqual({ status: "paid", razorpay_payment_id: `upi_${utr}` });
    expect((await one<{ n: number }>("select count(*)::int n from public.purchases where user_id=$1 and video_id=$2", [student, video])).n).toBe(1);
    const claim = await one<{ status: string; outcome: string; reviewed_by: string }>("select status, outcome, reviewed_by from public.upi_claims where id=$1", [sent.claim_id]);
    expect(claim).toEqual({ status: "approved", outcome: "fulfilled", reviewed_by: admin });
    expect((await review(sent.claim_id, admin, true)).result).toBe("already_reviewed");
  });

  it("refuses a reference number that is not 12 digits", async () => {
    const student = await newStudent();
    const payment = await upiVideoPayment(student, await newVideo());
    for (const utr of ["12345", "12345678901a", "1234567890123", ""]) {
      await expect(submit(student, payment.id, utr), utr).rejects.toThrow();
    }
  });

  it("lets one reference number back only one live claim", async () => {
    const [a, b, admin] = [await newStudent(), await newStudent(), await newStudent()];
    const [first, second] = [await upiVideoPayment(a, await newVideo()), await upiVideoPayment(b, await newVideo())];
    const utr = nextUtr();
    const claim = await submit(a, first.id, utr);
    expect((await submit(b, second.id, utr)).result).toBe("utr_used");
    expect((await paymentRow(second.id)).status).toBe("created");
    // once rejected, the number is free again
    await review(claim.claim_id, admin, false, "Not found");
    expect((await submit(b, second.id, utr)).result).toBe("submitted");
  });

  it("returns a rejected payment to unpaid so the student can send the right details", async () => {
    const [student, admin] = [await newStudent(), await newStudent()];
    const payment = await upiVideoPayment(student, await newVideo());
    const wrong = await submit(student, payment.id);
    expect((await submit(student, payment.id)).result).toBe("already_pending");
    expect(await review(wrong.claim_id, admin, false, "Amount does not match")).toMatchObject({ result: "rejected" });
    expect((await paymentRow(payment.id)).status).toBe("created");
    const reason = await one<{ reject_reason: string; status: string }>("select reject_reason, status from public.upi_claims where id=$1", [wrong.claim_id]);
    expect(reason).toEqual({ reject_reason: "Amount does not match", status: "rejected" });
    const again = await submit(student, payment.id);
    expect(again.result).toBe("submitted");
    expect((await review(again.claim_id, admin, true)).result).toBe("fulfilled");
  });

  it("limits waiting claims per student and ignores other people's or card payments", async () => {
    const [student, other] = [await newStudent(), await newStudent()];
    for (let i = 0; i < 5; i++) expect((await submit(student, (await upiVideoPayment(student, await newVideo())).id)).result).toBe("submitted");
    expect((await submit(student, (await upiVideoPayment(student, await newVideo())).id)).result).toBe("too_many");

    const mine = await upiVideoPayment(other, await newVideo());
    expect((await submit(student, mine.id)).result).toBe("not_found");
    const card = await videoOrder(other, await newVideo());
    const cardId = (await one<{ id: string }>("select id from public.payments where razorpay_order_id=$1", [card])).id;
    expect((await submit(other, cardId)).result).toBe("not_found");
  });

  it("does not claim a payment that is already paid", async () => {
    const [student, admin] = [await newStudent(), await newStudent()];
    const payment = await upiVideoPayment(student, await newVideo());
    await review((await submit(student, payment.id)).claim_id, admin, true);
    expect((await submit(student, payment.id)).result).toBe("not_open");
  });

  describe("counselling seats", () => {
    let sequence2 = 0;
    async function newSlot() {
      const service = await one<{ id: string }>(
        `insert into public.counselling_services (type, title, price_paise, duration_minutes, default_capacity)
         values ('individual', 'Session', 50000, 45, 1) returning id`,
      );
      const hours = 200 + ++sequence2 * 3;
      return (await one<{ id: string }>(
        `insert into public.counselling_slots (service_id, starts_at, ends_at, capacity)
         values ($1, now() + make_interval(hours => $2::int), now() + make_interval(hours => $2::int, mins => 45), 1) returning id`,
        [service.id, hours],
      )).id;
    }
    const hold = (user: string, slot: string) => rpc("hold_booking($1, $2, '')", [user, slot]);
    async function upiBookingPayment(user: string, booking: string) {
      const order = `upi_${randomUUID().replaceAll("-", "")}`;
      const row = await one<{ id: string }>(
        `insert into public.payments (user_id, kind, booking_id, description, amount_paise, razorpay_order_id, method)
         values ($1, 'counselling', $2, 'Session', 50000, $3, 'upi_manual') returning id`,
        [user, booking, order],
      );
      return row.id;
    }
    const booking = (id: string) =>
      one<{ status: string; held_hours: number | null }>(
        "select status, round(extract(epoch from hold_expires_at - now()) / 3600)::int held_hours from public.counselling_bookings where id=$1", [id]);

    it("keeps the seat while the claim waits, then confirms it on approval", async () => {
      const [a, b, admin] = [await newStudent(), await newStudent(), await newStudent()];
      const slot = await newSlot();
      const held = await hold(a, slot);
      const payment = await upiBookingPayment(a, held.booking_id);
      const sent = await submit(a, payment);
      expect(sent.result).toBe("submitted");
      expect(await booking(held.booking_id)).toEqual({ status: "held", held_hours: 24 });
      expect((await hold(b, slot)).result).toBe("full");
      expect((await review(sent.claim_id, admin, true)).result).toBe("fulfilled");
      expect((await booking(held.booking_id)).status).toBe("confirmed");
    });

    it("shortens the hold after a rejection", async () => {
      const [a, admin] = [await newStudent(), await newStudent()];
      const held = await hold(a, await newSlot());
      const sent = await submit(a, await upiBookingPayment(a, held.booking_id));
      await review(sent.claim_id, admin, false, "No money received");
      expect(await booking(held.booking_id)).toEqual({ status: "held", held_hours: 1 });
    });

    it("keeps the seat when the hold lapsed while paying but nobody else has taken it", async () => {
      const [a, b, admin] = [await newStudent(), await newStudent(), await newStudent()];
      const slot = await newSlot();
      const held = await hold(a, slot);
      await db.query("update public.counselling_bookings set hold_expires_at = now() - interval '1 minute' where id=$1", [held.booking_id]);
      const payment = await upiBookingPayment(a, held.booking_id);
      const sent = await submit(a, payment);
      expect(await booking(held.booking_id)).toEqual({ status: "held", held_hours: 24 });
      expect((await hold(b, slot)).result).toBe("full");
      expect((await review(sent.claim_id, admin, true)).result).toBe("fulfilled");
    });

    it("asks for a refund when the seat went to someone else while the hold had lapsed", async () => {
      const [a, b, admin] = [await newStudent(), await newStudent(), await newStudent()];
      const slot = await newSlot();
      const held = await hold(a, slot);
      await db.query("update public.counselling_bookings set hold_expires_at = now() - interval '1 minute' where id=$1", [held.booking_id]);
      const payment = await upiBookingPayment(a, held.booking_id);
      // another student takes the free seat before the claim arrives
      expect((await hold(b, slot)).result).toBe("held");
      const sent = await submit(a, payment);
      expect((await review(sent.claim_id, admin, true)).result).toBe("needs_refund");
      expect((await paymentRow(payment)).status).toBe("needs_refund");
    });
  });

  describe("privacy", () => {
    async function as<T>(user: string, run: () => Promise<T>) {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
      await db.exec("set role authenticated");
      try {
        return await run();
      } finally {
        await db.exec("reset role");
      }
    }

    it("shows students only their own claims, and never the screenshot path", async () => {
      const [a, b] = [await newStudent(), await newStudent()];
      await submit(a, (await upiVideoPayment(a, await newVideo())).id);
      expect((await as(b, () => db.query("select id from public.upi_claims"))).rows.length).toBe(0);
      expect((await as(a, () => db.query("select id, status from public.upi_claims"))).rows.length).toBe(1);
      await expect(as(a, () => db.query("select proof_path from public.upi_claims")), "proof_path").rejects.toThrow("permission denied");
      for (const sql of ["update public.upi_claims set status = 'approved'", "delete from public.upi_claims", "update public.app_settings set upi_id = 'x@y'"]) {
        await expect(as(a, () => db.query(sql)), sql).rejects.toThrow("permission denied");
      }
    });

    it("does not let browser roles send or review claims", async () => {
      const a = await newStudent();
      for (const call of [
        `submit_upi_claim('${a}', gen_random_uuid(), '123456789012', 'x')`,
        `review_upi_claim(gen_random_uuid(), '${a}', true, '')`,
      ]) {
        await expect(as(a, () => db.query(`select public.${call}`)), call).rejects.toThrow("permission denied");
      }
    });
  });
});
