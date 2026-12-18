import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Delivery of videos and sessions", robots: { index: false } };

// Nothing is shipped: KITES sells videos and counselling sessions. KITES must approve this wording.
export default function DeliveryPage() {
  return (
    <LegalPage
      path="/delivery"
      title="Delivery of videos and sessions"
      summary="What you receive after you pay, and how quickly. Nothing is posted: everything is delivered online."
      sections={[
        { title: "Videos", points: [
          "Videos are delivered online, in your KITES account. Nothing is shipped.",
          "Once your payment is verified, the video unlocks in your account straight away, under “Purchased videos”.",
          "You watch it in your browser. Each purchase includes the number of viewings shown on the video page.",
          "If you paid by UPI straight to KITES, the video unlocks after we have checked the payment. We aim to do this within 1 working day.",
        ] },
        { title: "Counselling and assessment sessions", points: [
          "A session is confirmed once your payment is verified. You can then see it under “My bookings”, with its date and time in Indian Standard Time.",
          "Joining or venue details appear in “My bookings” on your confirmed session. We may also email them to you.",
          "If you paid by UPI straight to KITES, the session is held for you while we check the payment, and confirmed once it is checked.",
          "If you ask for a time that is not listed, nothing is booked until KITES approves it and you pay.",
        ] },
        { title: "If something does not arrive", points: [
          "If your payment went through but the video has not unlocked or the session is not shown, first refresh your dashboard and check “Payments” for its status.",
          "If it is still missing after a few minutes (or one working day for UPI payments), send us a message through the Contact page with your payment reference. We will fix it or refund you, as described in the refund policy.",
        ] },
        { title: "Charges", paragraphs: [
          "There are no delivery or shipping charges. The price you pay is the price shown at checkout.",
        ] },
      ]}
    />
  );
}
