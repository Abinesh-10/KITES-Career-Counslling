import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy policy", robots: { index: false } };

export default function PrivacyPage() {
  return (
    <LegalPage
      path="/privacy"
      title="Privacy policy"
      summary="What KITES collects, why we collect it, who processes it and the choices you have."
      sections={[
        { title: "Who this policy covers", paragraphs: [
          "KITES Career Counselling (“KITES”, “we”) operates this website. This policy applies to students, parents, guardians and anyone who sends us an enquiry.",
        ] },
        { title: "Information we collect", paragraphs: ["We ask only for what we need to provide the service."], points: [
          "Account details: name, email address, an optional phone number, whether you are 18 or older, and when you accepted the terms.",
          "For students under 18: a parent or guardian’s name and phone number, and when their consent was given.",
          "Enquiries: parent or guardian’s name, student’s name, class or level, academic stream, the guidance you need, phone number, preferred contact method and when you gave permission to be contacted.",
          "Purchases and bookings: what you bought or booked, amounts, order and payment references, payment status, and any note you add to a booking.",
          "Counselling records: the counsellor’s own notes about discussions with a student and what to follow up. Only authorised administrators can see them in the system.",
          "Video use: how much of a purchased video has been played, your saved position, and how many viewings you have completed.",
          "Technical data: our hosting and service providers may record information such as IP address, browser type and time of request to run and protect the service.",
        ] },
        { title: "Payment information", paragraphs: [
          "Payments are processed by Razorpay. Your card, bank and UPI credentials are entered with Razorpay. KITES does not receive or store them. We keep the payment references and status.",
          "If online payment is unavailable, you may pay straight to KITES’s UPI ID instead. We then keep the 12-digit UTR (bank reference) you give us and the screenshot you upload, so that we can check the payment. Only authorised administrators can see them, and we delete the screenshot about three months after the payment has been checked.",
        ] },
        { title: "How we use information", points: [
          "To create and secure your account.",
          "To give you the videos you bought and to apply the two-viewing limit.",
          "To take, confirm and manage counselling and assessment bookings.",
          "To reply to your enquiry by the method you chose.",
          "To verify payments, handle refunds and keep required financial records.",
          "To prevent misuse and to fix problems.",
        ] },
        { title: "Consent", paragraphs: [
          "We process your information with your consent, given when you register or send an enquiry, and as needed to provide what you ask for or to meet legal duties. You may withdraw consent at any time by contacting us. Withdrawing it may mean we can no longer provide some services, and it does not affect earlier processing.",
        ] },
        { title: "Students under 18", points: [
          "A person under 18 should register, send an enquiry, buy or book only with the permission and involvement of a parent or guardian.",
          "Registration asks for a parent or guardian’s details and consent, and the enquiry form asks you to confirm permission. We may ask a parent or guardian to confirm it further.",
          "We do not use students’ information for advertising or behavioural tracking.",
          "A parent or guardian may ask to see, correct or delete their child’s information.",
        ] },
        { title: "Sharing", paragraphs: ["We do not sell personal information. It is shared only as needed with:"], points: [
          "Supabase, for our database and sign-in.",
          "Razorpay, for payments and refunds.",
          "Bunny Stream, for delivering videos.",
          "Google Calendar, if KITES connects it, which holds the times of booked sessions and the names of the students attending.",
          "Our website hosting provider.",
          "Authorities, where the law requires it.",
        ] },
        { title: "Where information is processed", paragraphs: [
          "Some providers may process information outside India. We use them only to run the service, subject to applicable law.",
        ] },
        { title: "Cookies and local storage", paragraphs: [
          "We use cookies to keep you signed in. The video player stores an identifier on your device so that you can resume and so that one viewing plays on one device at a time. The video and payment providers may set their own cookies. We do not add advertising or analytics trackers.",
        ] },
        { title: "Keeping and protecting information", paragraphs: [
          "We keep information only as long as needed for the service, for our legitimate records and to meet legal duties. Enquiries that are no longer needed can be deleted. Some payment records must be kept for tax or legal reasons.",
          "We use access controls so that students see only their own records and administration is limited to authorised accounts. No online service can promise complete security.",
        ] },
        { title: "Your rights", points: [
          "Ask what information we hold about you and how it is used.",
          "Ask us to correct or update it. You can change your name and phone number in your profile.",
          "Ask us to delete it, unless we must keep it by law.",
          "Withdraw consent, raise a complaint, or nominate someone to exercise your rights as the law allows.",
        ] },
        { title: "Contact and changes", paragraphs: [
          "To use these rights or raise a privacy concern, send us a message through the form on our Contact page and choose “Something else”. If you are not satisfied with our response, you may have the right to complain to the data protection authority under Indian law.",
          "We may update this policy. The current version will be published on this page.",
        ] },
      ]}
    />
  );
}
