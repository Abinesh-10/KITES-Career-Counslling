import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms and course access", robots: { index: false } };

export default function TermsPage() {
  return (
    <LegalPage
      path="/terms"
      title="Terms and course access"
      summary="The rules for using this website, buying videos and booking sessions."
      sections={[
        { title: "Agreement", paragraphs: [
          "By using this website, creating an account, or buying or booking a service from Kitez Career Counselling, you agree to these terms, the privacy policy and the refunds and cancellations policy.",
        ] },
        { title: "Accounts and eligibility", points: [
          "Give accurate information and keep it up to date.",
          "An account is for one student. Keep your password private and do not share the account.",
          "A student under 18 needs a parent or guardian’s permission to register, buy or book. The parent or guardian accepts these terms on the student’s behalf.",
          "Tell us promptly if you think someone else has used your account.",
        ] },
        { title: "Course access", points: [
          "Each video is bought individually. Access is for your personal, non-commercial learning.",
          "A purchase includes two complete viewings. It has no expiry date, subject to that limit.",
          "A video unlocks only after your payment is verified.",
        ] },
        { title: "How viewings are counted", points: [
          "A viewing begins when you press the button to start watching. Opening or refreshing a page does not begin one.",
          "A viewing is used once the required share of the video has actually been played (90% unless a different figure is shown). Skipped parts do not count as watched.",
          "You can pause, close the page and resume later without using another viewing.",
          "An unfinished viewing plays on one device at a time and can be reopened only a limited number of times. Contact us if you reach the limit because of a genuine problem.",
          "Playback faster than 2× is not counted as watched.",
          "After both viewings, playback closes for that purchase.",
        ] },
        { title: "What is not allowed", points: [
          "Recording, copying, downloading, re-uploading, selling or sharing any video or preview.",
          "Showing a video to a paying or public audience.",
          "Interfering with playback tracking, payment, security or another person’s account.",
        ] },
        { title: "Enforcing these terms", paragraphs: [
          "We may suspend an account or withdraw access if these terms are seriously or repeatedly broken. Where reasonable, we will explain why and give you a chance to respond.",
        ] },
        { title: "Prices and payments", points: [
          "Prices are shown in Indian rupees. The price shown at checkout is the price charged for that order.",
          "Razorpay processes online payments under its own terms. If online payment is unavailable, you may pay by UPI straight to Kitez and send us the payment reference. The order is confirmed once we have checked that payment.",
          "If money is received but we cannot complete the order, the payment is marked “Refund due” and refunded as described in the refund policy.",
        ] },
        { title: "Counselling and assessments", points: [
          "A booking is confirmed only after payment is verified. A seat is held for a short time while you pay.",
          "Please be on time. Joining or venue details appear in your dashboard.",
          "Counselling and psychometric assessment are separate services with separate fees.",
          "An assessment describes aptitudes and interests. It is not a medical or psychological diagnosis.",
        ] },
        { title: "No guaranteed outcomes", paragraphs: [
          "Our videos, workbooks and counselling support your decisions. They do not guarantee admission, marks, scholarships, employment or any particular result. Decisions remain with the student and family.",
          "Courses, eligibility rules, fees and dates change. Confirm them with official sources before acting.",
        ] },
        { title: "Content and downloads", paragraphs: [
          "The website, videos and workbooks belong to Kitez or their respective owners. You may download and print the free workbooks for personal or family use. Do not sell or republish them.",
        ] },
        { title: "Availability and responsibility", paragraphs: [
          "We try to keep the service available but cannot promise it will never be interrupted. If a fault on our side stops you from using a purchase, we will restore access or offer a suitable remedy. Nothing in these terms limits rights that cannot be limited under law. Otherwise, our responsibility for a purchase is limited to the amount you paid for it.",
        ] },
        { title: "Changes, law and complaints", paragraphs: [
          "We may update these terms. Changes do not reduce the viewings already included in an existing purchase.",
          "These terms are governed by the laws of India. Please contact us through the Contact page first so that we can try to resolve any complaint.",
        ] },
      ]}
    />
  );
}
