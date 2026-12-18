"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { CheckoutButton } from "@/components/checkout-button";
import { RequestTime } from "@/components/request-time";
import { SeatSky } from "@/components/seat-sky";
import { TimePicker } from "@/components/time-picker";
import { UpiPay } from "@/components/upi-pay";
import type { Service } from "@/lib/data/counselling";
import { formatDateTime, formatPrice } from "@/lib/format";

type Props = { service: Service; signedIn: boolean; paymentsReady: boolean; upiReady?: boolean; offDays?: string[] };

export function BookingPicker({ service, signedIn, paymentsReady, upiReady = false, offDays = [] }: Props) {
  const [slotId, setSlotId] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"listed" | "request">("listed");
  const noteId = useId();
  const group = service.type === "group";
  const selected = service.slots.find((s) => s.id === slotId && s.seatsLeft > 0);
  // a one-to-one time that is already taken is no use to the next student, so only free ones are listed
  const listed = group ? service.slots : service.slots.filter((s) => s.seatsLeft > 0);

  // one-to-one students can also ask for a time that isn't listed; group dates are fixed
  const canRequest = !group;
  if (!service.slots.length && !canRequest) {
    return <p className="text-sm text-muted">No dates are open right now. Please check back later.</p>;
  }
  const requesting = canRequest && (mode === "request" || !listed.length);
  const tab = "rounded-sm border px-3 py-2 text-sm font-semibold aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white border-line-strong bg-surface text-brand";

  // side by side when the card is wide enough, stacked otherwise
  return (
    <div className="@container">
      {canRequest && (
        <div role="group" aria-label="How to choose a time" className="mb-5 flex flex-wrap gap-2">
          {listed.length > 0 && <button type="button" className={tab} aria-pressed={!requesting} onClick={() => setMode("listed")}>Choose a listed time</button>}
          <button type="button" className={tab} aria-pressed={requesting} onClick={() => setMode("request")}>Ask for another time</button>
        </div>
      )}
      {requesting ? <>
        {!listed.length && <p className="mb-4 rounded-sm border border-line bg-paper p-3 text-sm leading-6">All the listed times are taken right now. Tell us the day and time you would like, and Kitez will reply.</p>}
        <RequestTime service={service} signedIn={signedIn} offDays={offDays} />
      </> : <div className="grid grid-cols-1 gap-6 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] @3xl:gap-8">
        <div className="@container min-w-0">
          {group ? (
            <fieldset>
              <legend className="label mb-2">Upcoming dates</legend>
              <div className="max-h-80 space-y-2 overflow-y-auto p-1">
                {service.slots.map((slot) => {
                  const full = slot.seatsLeft < 1;
                  return (
                    <label
                      key={slot.id}
                      className="flex min-h-14 cursor-pointer items-center gap-3 rounded-sm border border-line-strong bg-surface px-3 py-2.5 has-[:checked]:border-lagoon has-[:checked]:bg-wash has-[:disabled]:cursor-not-allowed has-[:disabled]:bg-sand"
                    >
                      <input
                        type="radio" name={`slot-${service.id}`} value={slot.id} disabled={full}
                        checked={slotId === slot.id} onChange={() => setSlotId(slot.id)}
                        className="size-4 shrink-0 accent-lagoon"
                      />
                      <span className="flex flex-1 flex-wrap justify-between gap-x-3 text-sm">
                        <span className="font-semibold">{formatDateTime(slot.startsAt)}</span>
                        <span className={full ? "font-semibold text-danger" : "text-muted"}>
                          {full ? "Full" : `${slot.seatsLeft} of ${slot.capacity} seats left`}
                        </span>
                        <span className="basis-full"><SeatSky capacity={slot.capacity} seatsLeft={slot.seatsLeft} /></span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            <TimePicker slots={listed} selected={slotId} onSelect={setSlotId} />
          )}
        </div>

        <div className="space-y-4 self-start rounded-md border border-line bg-paper p-4 sm:p-5">
          <div role="status">
            <p className="text-sm font-bold text-muted">Your booking</p>
            <p className={`mt-1 font-display text-lg font-extrabold leading-snug ${selected ? "text-brand" : "text-muted"}`}>
              {selected ? formatDateTime(selected.startsAt) : group ? "Choose a date" : "Choose a time"}
            </p>
            <p className="mt-1 text-sm text-muted">{service.durationMinutes} minutes · {formatPrice(service.pricePaise)}</p>
          </div>
          {signedIn && (
            <div className="field">
              <label htmlFor={noteId} className="label">What would you like help with? (optional)</label>
              <textarea id={noteId} className="input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          )}
          {signedIn && !paymentsReady && !upiReady ? (
            <p className="text-sm font-medium text-warn">Online payment isn’t available yet, so bookings are closed.</p>
          ) : !selected ? (
            <button type="button" disabled className="btn btn-primary w-full">{signedIn ? "Book" : "Log in to book"}</button>
          ) : !signedIn ? (
            <Link href="/login?next=/counselling" className="btn btn-primary w-full">Log in to book</Link>
          ) : (
            <>
              {paymentsReady ? (
                <>
                  <CheckoutButton endpoint="/api/checkout/counselling" payload={{ slotId: selected.id, note }} className="btn btn-accent w-full">
                    {group ? "Reserve a seat" : "Book this time"} · {formatPrice(service.pricePaise)}
                  </CheckoutButton>
                  {upiReady && <UpiPay endpoint="/api/checkout/counselling" payload={{ slotId: selected.id, note }} />}
                </>
              ) : (
                <UpiPay endpoint="/api/checkout/counselling" payload={{ slotId: selected.id, note }} primary>
                  {group ? "Reserve a seat" : "Book this time"} by UPI · {formatPrice(service.pricePaise)}
                </UpiPay>
              )}
              <p className="hint">Your seat is held briefly while you pay, and confirmed once payment is verified.</p>
            </>
          )}
        </div>
      </div>}
    </div>
  );
}
