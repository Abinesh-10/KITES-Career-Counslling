import { Patang } from "@/components/patang";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* a kite rides a thin line across the top as the page is scrolled (see globals.css, "scroll-kite") */}
      <div aria-hidden className="scroll-kite">
        <span className="scroll-kite-line" />
        <span className="scroll-kite-icon"><Patang className="h-5 w-4" /></span>
      </div>
      <SiteHeader />
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
