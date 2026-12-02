import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EnquiryForm } from "@/components/enquiry-section";
import { Patang } from "@/components/patang";
import { brand, whatsappLink } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Send a counselling enquiry to KITES Career Counselling.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const { email, phone, address, hours, instagramUrl } = brand.contact;
  const whatsapp = whatsappLink();
  const rows = [
    phone && ["Phone", <a key="p" className="text-link" href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>],
    email && ["Email", <a key="e" className="text-link" href={`mailto:${email}`}>{email}</a>],
    instagramUrl && ["Instagram", <a key="i" className="text-link" href={instagramUrl} target="_blank" rel="noopener noreferrer">Follow KITES</a>],
    address && ["Address", address],
    hours && ["Hours", hours],
  ].filter(Boolean) as [string, React.ReactNode][];

  return (
    // the form comes first on every screen size, with other details beside or below it
    <div className="bg-sand">
      <div className="container-page grid gap-x-16 gap-y-10 py-8 sm:py-12 lg:grid-cols-[1fr_1.45fr]">
        <div className="lg:col-start-1 lg:row-start-1">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Talk to KITES</h1>
          <p className="mt-3 text-lg leading-8 text-ink/80">
            Fill in the short form and we’ll reply the way you prefer.
          </p>
        </div>

        <section id="enquiry" aria-label="Counselling enquiry form" className="scroll-mt-24 rounded-md border-t-4 border-brand bg-surface p-5 sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <EnquiryForm />
        </section>

        <div className="lg:col-start-1 lg:row-start-2">
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn btn-primary mb-6">
              <MessageCircle aria-hidden size={18} /> Message us on WhatsApp
            </a>
          )}
          <dl>
            {rows.map(([label, value]) => (
              <div key={label} className="border-t border-brand/25 py-4">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-1 break-words font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-brand/25 pt-4 leading-7 text-ink/80">
            Looking for a dated session? Visit <Link href="/counselling" className="text-link">counselling</Link>.
          </p>
          <Patang className="mt-10 hidden h-24 w-20 rotate-[16deg] lg:block" />
        </div>
      </div>
    </div>
  );
}
