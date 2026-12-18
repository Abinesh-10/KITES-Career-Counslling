import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { brand, whatsappLink } from "@/lib/brand";

function Column({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-xs font-semibold text-white/60">{title}</h2>
      <ul className="mt-3">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="inline-block py-2 text-sm text-white/90 underline-offset-4 hover:underline">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SiteFooter() {
  const { email, phone, address, hours, instagramUrl } = brand.contact;
  const whatsapp = whatsappLink();
  const hasContact = Boolean(email || phone || address || hours || whatsapp || instagramUrl);

  return (
    <footer style={{ viewTransitionName: "site-footer" }} className="mt-auto bg-brand-dark text-white">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
        <div>
          <BrandMark inverted />
          <p className="mt-5 font-display text-base font-bold text-turquoise">{brand.tagline}</p>
          <p className="mt-2 max-w-xs text-sm leading-6 text-white/70">{brand.supportingLine}</p>
        </div>
        <Column
          title="Explore"
          links={[
            { href: "/explore-careers", label: "Programmes" },
            { href: "/resources", label: "Student workbooks" },
          ]}
        />
        <Column
          title="KITES"
          links={[
            { href: "/counselling", label: "Book counselling" },
            { href: "/contact", label: "Contact us" },
            { href: "/how-it-works", label: "How viewing works" },
            { href: "/dashboard", label: "Student dashboard" },
          ]}
        />
        <div>
          <h2 className="text-xs font-semibold text-white/60">Contact</h2>
          {hasContact ? (
            <address className="mt-4 space-y-2 text-sm not-italic leading-6 text-white/90">
              {email && <a className="block hover:underline" href={`mailto:${email}`}>{email}</a>}
              {phone && <a className="block hover:underline" href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a>}
              {whatsapp && <a className="block py-1 hover:underline" href={whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              {instagramUrl && <a className="block py-1 hover:underline" href={instagramUrl} target="_blank" rel="noopener noreferrer">Instagram</a>}
              {address && <p>{address}</p>}
              {hours && <p className="text-white/70">{hours}</p>}
            </address>
          ) : (
            <p className="mt-4 text-sm leading-6 text-white/70">Contact details will be published here. Meanwhile, <Link href="/contact#enquiry" className="underline underline-offset-4">send us an enquiry</Link>.</p>
          )}
        </div>
      </div>
      <div className="border-t border-white/15">
        <div className="container-page flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 text-xs text-white/70">
          <p>© {new Date().getFullYear()} {brand.fullName}</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5">
            {[["/privacy", "Privacy"], ["/terms", "Terms and course access"], ["/refund-policy", "Refunds and cancellations"], ["/delivery", "Delivery of videos and sessions"]].map(([href, label]) => (
              <Link key={href} href={href} className="py-2 underline-offset-4 hover:underline">{label}</Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
