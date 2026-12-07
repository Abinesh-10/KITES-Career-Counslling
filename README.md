# KITES Career Counselling

[![Tests](https://github.com/Abinesh-10/KITES-Career-Counslling/actions/workflows/ci.yml/badge.svg)](https://github.com/Abinesh-10/KITES-Career-Counslling/actions/workflows/ci.yml)

**Discover. Explore. Choose.** Public website, student portal, paid video
programmes, counselling bookings, enquiries and an admin panel with a
bookings calendar and download uploads.

Built with Next.js 16 (App Router), React, TypeScript, Tailwind CSS 4, Supabase
(Postgres and Auth), Bunny Stream and Razorpay.

> **Status:** in development, not ready to launch. Sign-in, the student and admin
> pages, bookings and Google Calendar run against a test Supabase project. Real
> payments (Razorpay), video playback (Bunny Stream) and email have not been run.
> See [Test status](#test-status).

## Setup

Requires Node.js 22 or later.

```bash
npm install
cp .env.example .env.local     # then fill in the values
npm run dev                    # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run preview` | Fast production copy on http://localhost:3001, on this computer only. Use it to judge speed or to demonstrate. It does not update when code changes (run it again), and has no Building mode button: sign in on port 3000 first and the browser keeps you signed in on both |
| `npm run typecheck` | TypeScript check |
| `npm test` | Database-rule and logic tests (no accounts or Docker needed) |
| `node scripts/make-workbooks.mjs` | Rebuild the downloadable PDF workbooks after editing their text |

Without any settings the public pages still load. Sign-in, enquiries, payments,
uploads and playback say they are unavailable; nothing is simulated. The
Programmes pages show six listings marked **Sample** (no video, not buyable,
from `src/lib/data/samples.ts`). They disappear once Supabase is configured, so
real videos must be uploaded before the live site shows any.

## Environment variables

| Variable | Where to find it | Secret |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Your site address, without a trailing slash | No |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > API | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same page (anon or publishable key) | No |
| `SUPABASE_SERVICE_ROLE_KEY` | Same page | **Yes** |
| `RAZORPAY_KEY_ID` | Razorpay > API Keys (`rzp_test_…` first) | No |
| `RAZORPAY_KEY_SECRET` | Same page | **Yes** |
| `RAZORPAY_WEBHOOK_SECRET` | The secret you choose when creating the webhook | **Yes** |
| `BUNNY_LIBRARY_ID` | Bunny > Stream library > API | No |
| `BUNNY_API_KEY` | Stream library API key | **Yes** |
| `BUNNY_STREAM_SIGNING_KEY` | The library's *token authentication key* (not the API key) | **Yes** |
| `BUNNY_CDN_HOSTNAME` | Reserved; the app does not currently use it | No |
| `GOOGLE_CALENDAR_ID` | Optional. Google Calendar > the calendar's settings > Integrate calendar | No |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Optional. `client_email` in the service account's JSON key | No |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Optional. `private_key` in the same file, on one line with its `\n` kept | **Yes** |
| `RESEND_API_KEY` | Optional. Resend > API Keys. See [Email notifications](#email-notifications-optional) | **Yes** |
| `ADMIN_NOTIFY_EMAIL` | Optional. Where the counsellor is emailed | No |
| `EMAIL_FROM` | Optional. Sender address on a domain verified in Resend | No |
| `CRON_SECRET` | Optional. A long random string that protects the reminder job | **Yes** |

Never commit `.env.local`. `NEXT_PUBLIC_` values are built into the site, so
rebuild after changing them.

## Database setup

1. Create a **new** Supabase project. The migrations expect an empty schema.
2. In the SQL Editor, run these in order:
   1. `supabase/migrations/0001_schema.sql`: tables, business rules, Row Level Security, three categories
   2. `supabase/migrations/0002_storage.sql`: thumbnail bucket
   3. `supabase/migrations/0003_enquiries.sql`: counselling enquiries
   4. `supabase/migrations/0004_calendar_resources.sql`: off days and downloadable resources
   5. `supabase/migrations/0005_resource_storage.sql`: PDF bucket
   6. `supabase/migrations/0006_notes_timings_workbooks.sql`: counsellor notes, one-counsellor booking rule, workbooks only
   7. `supabase/migrations/0007_hold_limit_indexes.sql`: at most two other unpaid holds per student, plus indexes (removes nothing)
   8. `supabase/migrations/0008_closed_periods.sql`: unavailable for part of a day
   9. `supabase/migrations/0009_weekly_reschedule_email.sql`: weekly off times, student rescheduling, email records
   10. `supabase/migrations/0010_parent_consent.sql`: age group and parent or guardian consent
   11. `supabase/migrations/0011_manual_upi.sql`: backup payment straight to a UPI ID, checked by hand
   12. `supabase/migrations/0013_time_requests.sql`: students asking for a time that isn't listed (run 0012 first if you use payment proofs)
   12. `supabase/migrations/0012_payment_proofs_bucket.sql`: private bucket for payment screenshots

How access works:

- Browser roles can only read, and only permitted columns. Students see only their own records.
- Bunny video IDs, playback lease tokens and meeting details are never readable by browser roles.
- Payments, viewing counts and seat limits are enforced by Postgres functions that only the server can call.
- Admin pages and actions check the admin role on the server before using the service-role key.

## Authentication setup

In Supabase > Authentication:

1. Enable the **Email** provider and keep **Confirm email** on.
2. Set the minimum password length to 10.
3. Set **Site URL** to `NEXT_PUBLIC_SITE_URL`, and add `<site>/auth/confirm**` to the redirect URLs.
4. Configure custom SMTP before launch. The built-in sender is heavily rate limited.
5. Recommended: change the email templates so links also work when opened on another device:
   - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`

   With the default templates, a link must be opened in the browser that requested it.
   With these templates, a new student lands on the dashboard after confirming.

## Admin account

Register normally on the website and confirm the email. Then run this in the
Supabase SQL Editor:

```sql
update public.profiles set role = 'admin' where email = 'the-admin-email';
```

There is no way to become an admin through the website. Use a strong, unique
password for admin accounts.

## Building mode (local development only)

Set `DEV_LOGIN=true` in `.env.local` and run `npm run dev`. A **Building mode**
button appears at the bottom right, with **Enter as admin** and **Enter as
student**. Use **Log out** to switch back to a signed-out visitor.

The first use of each creates a real, password-free account in the connected
Supabase project (`building-admin@kites.test`, `building-student@kites.test`).
No email is sent.

It runs only when all of these are true: the development server, `DEV_LOGIN=true`,
and a request from this computer. `npm run dev` listens on this computer only, so
to try the site from a phone you must change that script, and should set
`DEV_LOGIN` to empty first. Never run `next dev` on a shared or public server.

**Before launch:** remove `DEV_LOGIN`, and delete both accounts (Supabase >
Authentication > Users) if this project will hold real data. The admin one has
full admin rights.

## Bunny Stream setup

1. Create a Stream video library.
2. In its security settings:
   - **Turn on embed view token authentication.** Without it, anyone who learns a video ID can play it.
   - Restrict allowed domains to your site.
   - Block direct file access, and keep MP4 fallback and downloads off.
3. In the player settings, limit playback speed to **2× or lower**. Faster playback is not counted as watched.
4. Copy the library ID, API key and token authentication key into the environment.

Uploading: *Admin > Videos > Add a video*, save the details, then choose the
file. It uploads directly from the browser to Bunny (resumable) with a progress
bar. When processing finishes, **Publish** becomes possible. A free preview needs
its own short clip; never upload the full video as the preview.

## Email notifications (optional)

Without these settings nothing is emailed and everything else works. With them:

| When | Who is emailed |
|---|---|
| A new enquiry arrives | The counsellor (`ADMIN_NOTIFY_EMAIL`) |
| A session is booked and paid | The student (confirmation) and the counsellor |
| KITES moves or cancels a session | The student |
| A student changes their own session time | The counsellor |
| The day before a session | The student (reminder, sent at 9:00 am IST) |

1. Create a free account at [resend.com](https://resend.com) and an API key (*Sending access*). Put it in `RESEND_API_KEY`.
2. Set `ADMIN_NOTIFY_EMAIL` to the counsellor's address.
3. **Students only receive email once your domain is verified in Resend** (add the DNS records it shows), then set `EMAIL_FROM`, e.g. `KITES Career Counselling <bookings@your-domain.in>`. Until then Resend only delivers to the address the Resend account was created with.
4. Reminders: set `CRON_SECRET` to a long random string. On Vercel, `vercel.json` already runs `/api/cron/reminders` daily at 03:30 UTC (9:00 am IST). On another host, call that address daily with the header `Authorization: Bearer <CRON_SECRET>`.

Each email is sent at most once (confirmations and reminders are recorded on the booking), and a failed email never blocks a booking or payment.

## Razorpay setup (test mode)

1. Use **Test Mode** keys.
2. Enable automatic payment capture.
3. Add a webhook to `https://<your-domain>/api/webhooks/razorpay` with a long random secret, subscribed to:
   `payment.captured`, `order.paid`, `payment.authorized`, `payment.failed`, `refund.processed`.
4. For local testing, expose your machine with an HTTPS tunnel and use that address.

A purchase is unlocked only when the server verifies Razorpay's signature and
confirms the money was captured, or receives a signed webhook. Repeated
notifications are harmless. If money arrives but the order cannot be completed
(already owned, or the seat has gone), it is marked **Refund due**. Issue refunds
in the Razorpay dashboard; a **full** refund withdraws access.

## Backup payment by UPI

If Razorpay is unavailable, students can pay straight to the counsellor's UPI ID.
It is **off until you add a UPI ID** in *Admin > Settings*.

1. The student sees a QR code, the UPI ID and a "KITES-XXXXXXXX" reference. They pay the exact amount.
2. They enter the 12-digit **UTR** from their UPI app and attach a screenshot.
3. The claim appears in *Admin > Revenue > UPI payments* (and by email, if email is set up).
4. The admin finds the **same UTR and amount in the bank or UPI app**, then presses **Approve** (or **Reject** with a reason the student sees).

Approving runs the same step as a Razorpay payment, so the video unlocks or the seat is confirmed in the same way. Notes:

- Screenshots can be edited. The check is the bank record, not the picture.
- One UTR can back one live claim, and a student can have five waiting at most.
- A counselling seat is held for up to 24 hours while a claim waits, and for one hour after a rejection.
- Screenshots live in a private bucket, are shown to admins through links that last ten minutes, and are deleted 90 days after a claim is checked (by the daily reminder job).
- Refunds for UPI payments are paid back by hand. If the item became unavailable, the claim shows **Refund due**.
- Use a business account's UPI ID. A personal ID that receives many payments can be flagged by the bank.

## Calendar and off days

*Admin > Calendar* shows a month of appointments. Select a date to see who is
booked, or to mark it off or reopen it. Leave can be marked as a range of up to
92 days. Off days are whole days in Indian Standard Time.

On an off day, students are not shown any slot and cannot book or be moved into
one, and admins cannot add one. A payment that completes after the day was
marked off is flagged **Refund due**. Bookings already confirmed are **not**
cancelled: the admin is told how many there are, and must reschedule or cancel
them and tell the students.

## Counselling timings

Create a one-to-one service under *Admin > Appointments > Services and timings*
(15 minutes is the default) and press **Manage**. A service has three tabs:

- **Timings**: seven dates at a time. Select a time to see who booked it, edit
  its joining details or cancel it.
- **Add times**: pick a range of up to 31 days and the hours (8 am to 8 pm by
  default), or add a single time. Off days, past times, existing times and
  Google busy times are skipped. A cancelled time is not reopened by running it
  again.
- **Details**: title, description, fee and whether it shows on the website.

Students pick a date, then **Morning** (8 am to 12 noon) or **Afternoon &
evening** (12 noon to 8 pm), then an hour, then a 15-minute time. Group
sessions are still listed by date with their seats.

### Times that aren't listed

On a one-to-one service a student can press **Ask for another time**, pick any day and time
(8 am to 8 pm, on the quarter hour, at least 12 hours ahead and within 60 days) and send it.
Nothing is booked or paid by asking, and a student can have three requests waiting. It appears
in *Admin > Appointments > Time requests* (with a count on the menu, and an email to
`ADMIN_NOTIFY_EMAIL`).

**Approve** opens that time as a normal slot and holds it for the student for 48 hours, then
emails them. They pay from *My bookings* the usual way, and it is confirmed on payment. Approval
is refused, and nothing is opened, if the day is off, you already have something at that time,
or the student has two other unpaid times. **Decline** tells the student, with an optional
message. Group sessions can't be requested.

There is **one counsellor**: once a time is booked or being paid for, every
overlapping time in any service becomes unavailable. A second counsellor would
need a change to this rule.

## Notes

Admins can keep private notes on each appointment (Calendar and Bookings), on
each student (the student page shows all of them), and on each enquiry. Students
cannot read them through the website. Notes may concern children: record only
what is needed, and remember that a request to see or delete a child's data
covers them. Deleting a student account deletes their notes.

## Google Calendar setup (optional)

The site works without this. When connected, each slot with a confirmed booking
appears in the counsellor's calendar (session name and student names, with a
link to the admin panel), and is updated after a booking is cancelled or moved.
Busy times in that calendar stop an admin adding a slot over them, and stop the
first booking of a slot.

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and enable the **Google Calendar API**.
2. Create a **service account** (it needs no project roles), then create a **JSON key** for it. Keep the file private and out of the project folder.
3. In Google Calendar, open the counsellor's calendar settings, choose **Share with specific people**, add the service account's email address and give it **Make changes to events**. A calendar used only for work is safest, because this access lets the key read and change every event in the shared calendar.
4. Put the calendar ID, service account email and private key in the environment and restart. For a person's main calendar, the ID is their Gmail address.
5. Open *Admin > Calendar*. It should say **Connected**. Press **Sync now** to send existing bookings.

Things to know:

- Only events marked **Busy** block time. All-day events are often marked Free, so use an off day in the admin panel for full days.
- All-day or timed events added in Google do not appear as off days on the admin month grid. The selected day lists its Google busy times.
- A slot that clashes with a Google event may still be listed; the student is told it is unavailable when they try to book.
- If Google cannot be reached, bookings and payments still go through and the clash check is skipped. Use **Sync now** afterwards.
- Google does not send changes to the website. Deleting or moving a KITES event in Google does not cancel or move the booking.
- Off days marked on the site appear in Google as a red all-day banner, "KITES closed", with the private note in the title. Reopening the day removes it. Off days added in Google do not close the site.
- No Google Meet links or calendar invitations are created.

## Student workbooks

*Admin > Content > Workbooks* uploads PDFs up to 15 MB, and edits, orders, hides
or deletes them. The three supplied workbooks are listed there too. All are free
public downloads. **Hide** only removes the listing: anyone who already has the
direct link can still open the file, so delete anything that must not be shared.
An upload interrupted after the file is sent can leave an unlisted file in the
`resources` bucket.

## How the two-view limit works

- A viewing starts only when the student presses the button. Loading or refreshing a page starts nothing.
- The player reports the sections actually played. The server merges them and counts only movement that was possible in the elapsed time (up to 2×). Skipping and replaying the same part add nothing.
- One viewing is used when the covered share reaches the threshold (default 90%, set in *Admin > Settings*).
- Only one unfinished viewing exists per purchase, and one player at a time holds it.
- If progress cannot be saved, reports are retried and playback pauses. A network failure does not use a viewing.
- Admins can grant an extra viewing, reset the reopening limit, allow a repurchase, or revoke access.

## Known limitations

**Video protection**

- **Screen recording and other copying cannot be prevented.** This is not DRM.
- Watch progress comes from the student's browser. Someone technical enough to **block the progress reports** could keep watching an unfinished viewing without it being counted. The reopening limit (default 30) and short-lived player links reduce this but do not eliminate it.
- A signed player link keeps working until it expires (1 to 6 hours), so it could be shared within that time. Domain restriction in Bunny reduces casual sharing. Confirm how your library behaves.
- Parallel playback is stopped by the normal player, but a modified client could ignore that. It still cannot earn extra completed viewings.
- Replacing a video file can leave the old file in the Bunny library; delete it there if no longer needed.

**Product**

- Email is optional and sends nothing until it is set up. No SMS or WhatsApp messages are sent automatically: the admin pages open WhatsApp with a message ready to send.
- No meeting links are generated. Admins type joining details into each slot.
- Off days are whole days; *Unavailable for part of a day* blocks some hours on an otherwise open date. *Every week* repeats a whole weekday or some hours of it (for example lunch every weekday), and appears in Google as one repeating red event.
- Students can change their own session time up to the number of hours set in *Settings* (default 24, `0` turns it off), at most twice per session; the counsellor is emailed when they do.
- When a day or some hours are closed over a booked session, *Admin > Calendar* lists it under **Students to look after**: pick a new free time, press **Move session**, then send the ready-made WhatsApp message. Sessions are never cancelled automatically.
- Videos are for signed-in students. Visitors see Explore Careers.
- Page text is in the page files; the counsellor profile is in `src/content/site.ts`. Testimonials and featured videos are not shown on the current home page. Admin editing is Phase 2.
- The supplied workbooks' wording, and the Designing text on Explore Careers, need the counsellor's review.
- Branding is a temporary kite wordmark. Contact details are in `src/lib/brand.ts` and stay hidden while empty.
- The privacy, terms and refund pages are **drafts**. They need client and legal approval.
- Under-18s must give a parent or guardian's name, phone number and consent when registering. This **records** what was typed; it does not verify that a parent did it. Check what the law requires before launch.
- Enquiries have a basic rate limit and a hidden spam field, but no CAPTCHA. One determined sender could use up the shared per-minute limit.
- Times are shown in Indian Standard Time.

## Security

- Every admin action checks for an admin on the server. Payment and playback endpoints refuse other sites and signed-out requests.
- Row Level Security is on for every table. Off days, notes, enquiries and settings have no browser access at all.
- A Content Security Policy limits outside scripts, frames and connections to Razorpay, Bunny and Supabase (see `next.config.ts`). It allows inline scripts, which Next.js needs, so it is not a complete defence against script injection. **If you add another outside service, add it there.**
- Supabase's advisor warns about two functions browsers may call. This is intended: `upcoming_slots` returns seats left without names, and `my_meeting_details` returns only the caller's confirmed bookings.
- Turn on **leaked password protection** in Supabase (Authentication settings) if your plan offers it.

## Test status

**Automatic checks.** Every push to `main` runs the type check, the tests and a
production build on GitHub Actions (`.github/workflows/ci.yml`).

- Database tests use PGlite (real Postgres) with stand-ins for Supabase's auth schema and roles. They cover viewing limits, payments, refunds, seat capacity, double booking, the one-counsellor rule, unpaid-hold limits, off days, rescheduling, notes privacy, parent consent, enquiry limits and Row Level Security.
- Timings, calendar dates, building-mode safety and Google request signing are tested without contacting outside services.

**Checked by hand against the test Supabase project** (December 2026)

- Signed-out, cross-site and forged-cookie requests were refused.
- A student account went through sign-in, being refused the admin panel, the dashboard, and changing a session time. Its payments were **simulated** in the database.
- Google Calendar shows off days.

**Not yet tested: required before launch**

- [ ] Apply any migration the live project does not have yet
- [ ] Registration (adult and under 18), email confirmation, password reset
- [ ] Bunny: upload, interrupted upload, processing status, preview, signed playback, direct access refused
- [ ] Player: progress, resume, completion, second view, third refused, offline, two devices
- [ ] UPI backup: set a test UPI ID, pay it from a real UPI app, send the UTR and a screenshot, approve and reject from the admin page, check the QR code opens a UPI app on Android and iPhone
- [ ] Razorpay test mode: success, failure, cancellation, webhook delivery and redelivery, refund. **Watch the browser console for Content Security Policy blocks**: checkout itself has not run under the policy
- [ ] Counselling: both types, full group, two people taking the last seat **at the same moment** (PGlite cannot test true concurrency)
- [ ] Email: enquiry, confirmation, reschedule and reminder
- [ ] Real Android and iPhone devices, keyboard-only use, screen reader
- [ ] Rate-limit settings suitable for the host

## Deploying

1. Import the repository into Vercel (or another Node host).
2. Add the environment variables. Set `NEXT_PUBLIC_SITE_URL` to the live domain.
3. Update the Supabase Site URL, Bunny allowed domains and Razorpay webhook address.
4. Complete the test checklist in test mode, **then** switch to Razorpay live keys and a live webhook.
5. Add the sitemap (`/sitemap.xml`) to Google Search Console. No analytics or advertising trackers are installed.

Vercel's free Hobby plan is for non-commercial use, so move to a paid plan (Pro)
before real payments start, or use another host. `vercel.json` sets the server
region to Mumbai (`bom1`), next to the Supabase project, and schedules the daily
reminder job. `netlify.toml` and `netlify/functions/reminders.mjs` are a backup
for Netlify, which is slower for this project because its servers default to
Ohio. Check Supabase plan limits (backups and pausing of inactive free projects)
before relying on a free tier.

## Project layout

```
src/app/(site)/     public pages and student dashboard
src/app/(auth)/     login, registration, password reset
src/app/admin/      admin panel
src/app/api/        playback, checkout and webhook endpoints
src/app/actions/    server actions (forms)
src/components/     shared UI
src/lib/            data access, auth, integrations, validation
src/content/        counsellor profile and testimonials
scripts/            workbook generator
supabase/migrations database schema and rules
tests/              automated tests
```

## Later phases

Courses can be added as new `courses`, `lessons` (linking to `videos`) and
course-access tables, leaving individual video purchases unchanged. Resources
would use a `resources` table with a private storage bucket and signed
downloads. A searchable career library has not been built; Explore Careers
currently covers PCM, PCB and Designing.
