/**
 * Content KITES supplies. Admin editing of these is planned for Phase 2;
 * until then a developer edits this file.
 *
 * Add only real, approved information. Empty values show an honest
 * "to be published" state or hide the section.
 */

// Source: the counsellor's public profile, topmate.io/premalatha_n (read 2026-12-01).
// Confirm wording and photo with her before launch. Her profile states no
// degrees or years of experience, so none are shown.
export const counsellor = {
  photo: "/counsellor.webp", // 512x512; replace with a larger original when supplied
  name: "Premalatha",
  role: "Academic Consultant and Founder",
  qualifications: ["Certified Career Analyst"],
  experience: "",
  introduction:
    "Premalatha works with each student to understand their strengths and what they care about, and turns that into a personalised action plan.",
  /** her own words, from the same profile */
  philosophy: "I’m on a mission to help students uncover their true potential and chart a clear path toward their future.",
  linkedinUrl: "https://www.linkedin.com/in/premalatha-narayanakumar/",
};

export type Testimonial = {
  quote: string;
  attribution: string; // only as the person agreed to be named
  relation: "Parent" | "Student";
  /** Must be true: written permission is on file (guardian's, for a minor). */
  permissionOnFile: true;
};

/** The testimonials section stays hidden while this list is empty. */
export const testimonials: Testimonial[] = [];
