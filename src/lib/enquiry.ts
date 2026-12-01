import { z } from "zod";

export const EDUCATION_LEVELS = ["Class 8 or below", "Classes 9–10", "Classes 11–12", "Undergraduate", "Other"];
export const ENQUIRY_STREAMS = ["PCM", "PCB", "Designing", "Commerce", "Humanities", "Not decided yet"];
export const GUIDANCE_AREAS = [
  "Stream selection",
  "Career aptitude and psychometric analysis",
  "Personal career counselling",
  "Courses, colleges and admissions",
  "Online video programmes",
  "Something else",
];

const person = (message: string) => z.string().trim().min(2, message).max(120, "That name is too long.");
const choice = (options: string[], message: string) =>
  z.string({ error: message }).refine((v) => options.includes(v), message);

/** Accepts common formats and stores digits only, with India's code for 10-digit mobiles. */
export const enquiryPhone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]+$/, "Enter a phone number using digits only.")
  .transform((v) => v.replace(/\D/g, ""))
  .transform((v) => (/^[6-9]\d{9}$/.test(v) ? `91${v}` : /^0[6-9]\d{9}$/.test(v) ? `91${v.slice(1)}` : v))
  .refine((v) => v.length >= 11 && v.length <= 15, "Enter a 10-digit mobile number, or include the country code.");

export const enquirySchema = z.object({
  parentName: person("Enter the parent’s or guardian’s name."),
  studentName: person("Enter the student’s name."),
  level: choice(EDUCATION_LEVELS, "Choose the current class or level."),
  stream: z.string().refine((v) => v === "" || ENQUIRY_STREAMS.includes(v), "Choose a stream from the list."),
  area: choice(GUIDANCE_AREAS, "Choose what you need guidance with."),
  phone: enquiryPhone,
  contactMethod: z.enum(["phone", "whatsapp"], { error: "Choose how we should contact you." }),
  consent: z.literal("on", { error: "We need your permission before we can contact you." }),
});
