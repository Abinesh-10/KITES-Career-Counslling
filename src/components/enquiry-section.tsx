import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { submitEnquiry } from "@/app/actions/enquiry";
import { ActionForm, Checkbox, Field, SubmitButton } from "@/components/form";
import { KiteDelivery } from "@/components/kite-delivery";
import { Patang } from "@/components/patang";
import { whatsappLink } from "@/lib/brand";
import { EDUCATION_LEVELS, ENQUIRY_STREAMS, GUIDANCE_AREAS } from "@/lib/enquiry";

const options = (values: string[]) => values.map((v) => <option key={v} value={v}>{v}</option>);

export function EnquiryForm() {
  return (
    <ActionForm action={submitEnquiry}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="parentName" label="Parent or guardian’s name" autoComplete="name" required />
        <Field name="studentName" label="Student’s name" autoComplete="off" required />
        <Field name="level" label="Current class or level" as="select" defaultValue="" required>
          <option value="" disabled>Choose one</option>
          {options(EDUCATION_LEVELS)}
        </Field>
        <Field name="stream" label="Academic stream (if applicable)" as="select" defaultValue="">
          <option value="">Not applicable</option>
          {options(ENQUIRY_STREAMS)}
        </Field>
        <Field name="area" label="Guidance needed" as="select" defaultValue="" required className="sm:col-span-2">
          <option value="" disabled>Choose one</option>
          {options(GUIDANCE_AREAS)}
        </Field>
        <Field name="phone" label="Phone number" type="tel" inputMode="tel" autoComplete="tel" required />
        <Field name="contactMethod" label="Preferred contact method" as="select" defaultValue="phone">
          <option value="phone">Phone call</option>
          <option value="whatsapp">WhatsApp</option>
        </Field>
      </div>
      <div className="hidden" aria-hidden="true">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <Checkbox
        name="consent"
        label={
          <>
            I am the parent or guardian, or have their permission. KITES may contact me about this enquiry, as described in the{" "}
            <Link href="/privacy" className="text-link">privacy policy</Link>.
          </>
        }
      />
      <SubmitButton className="btn btn-accent w-full sm:w-auto" pendingLabel="Sending…">
        <span data-kite-icon className="inline-block"><Patang className="h-5 w-4 -rotate-12" /></span>
        Send enquiry
      </SubmitButton>
      <KiteDelivery />
    </ActionForm>
  );
}

export function EnquirySection() {
  const whatsapp = whatsappLink();
  return (
    <section id="enquiry" aria-labelledby="enquiry-heading" className="scroll-mt-20 bg-sand">
      <div className="container-page grid gap-10 py-16 sm:py-20 lg:grid-cols-[1fr_1.35fr] lg:gap-16">
        <div>
          <h2 id="enquiry-heading" className="text-4xl font-extrabold leading-tight">Tell us where you are. We’ll help with what comes next.</h2>
          <p className="mt-5 text-lg leading-8 text-ink/80">
            Parents and students can send a short enquiry. We ask only for what we need to get back to you.
          </p>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-primary mt-8">
              <MessageCircle aria-hidden size={18} /> Message us on WhatsApp
            </a>
          )}
        </div>
        <div className="rounded-md border-t-4 border-brand bg-surface p-5 sm:p-8">
          <EnquiryForm />
        </div>
      </div>
    </section>
  );
}
