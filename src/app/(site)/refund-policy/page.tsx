import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Refunds and cancellations", robots: { index: false } };

// The time limits below are proposals. KITES must approve or change them.
export default function RefundPolicyPage() {
  return (
    <LegalPage
      path="/refund-policy"
      title="Refunds and cancellations"
      summary="When you can get your money back, how to cancel or move a booking, and how refunds are paid."
      sections={[
        { title: "Video purchases", points: [
          "You can ask for a full refund within 7 days of purchase if you have not started any viewing.",
          "Once you start a viewing, the video is not refundable.",
          "If a video cannot be played because of a fault on our side that we cannot fix, we will restore your viewing or refund the purchase.",
          "A weak internet connection or an unsupported device on your side does not qualify for a refund. A free preview, where offered, helps you check playback first.",
        ] },
        { title: "Cancelling a counselling or assessment booking", paragraphs: ["Timing is measured from the scheduled start of your session."], points: [
          "48 hours or more before: a full refund, or move to another available date.",
          "Between 24 and 48 hours before: you can move to another available date once. No refund.",
          "Less than 24 hours before, or if you do not attend: no refund.",
          "Once an assessment has been started or its report prepared, it is not refundable.",
        ] },
        { title: "Packages and part-used services", paragraphs: [
          "If you bought several sessions together and cancel part-way, any refund covers only unused parts, after allowing for the regular price of the parts already delivered.",
        ] },
        { title: "If KITES cancels or reschedules", points: [
          "You can choose another date or a full refund. This also applies if a group session is cancelled.",
          "We will tell you as early as we reasonably can.",
        ] },
        { title: "Failed, duplicate and unfulfilled payments", points: [
          "A failed or cancelled payment unlocks nothing. If your account was debited, your bank or Razorpay normally reverses it.",
          "If a payment succeeds but the order cannot be completed, for example because the last seat has gone or you already own the video, it is marked “Refund due” and refunded in full.",
          "If you were charged twice for the same item, the extra payment is refunded in full.",
        ] },
        { title: "How to ask", paragraphs: [
          "Send a message through the form on our Contact page and choose “Something else”. We will contact you to confirm the details. Please keep the order and payment references shown under Payments in your dashboard ready. Online cancellation is not available yet.",
        ] },
        { title: "How refunds are paid", points: [
          "We aim to review a request within 2 working days.",
          "Approved refunds are started within 5 working days, to the original payment method: through Razorpay for online payments, and by UPI back to the account that paid for UPI payments.",
          "Your bank usually shows the money 5 to 7 working days after that. Timing depends on the bank.",
          "A full refund withdraws the video access or booking that the payment gave.",
        ] },
        { title: "Your legal rights", paragraphs: ["This policy does not remove any right you have under consumer protection or other applicable law."] },
      ]}
    />
  );
}
