import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { BrandMark } from "@/components/brand-mark";
import { DesktopNav, MobileNav } from "@/components/nav-menu";
import { getViewer } from "@/lib/auth";

/** Visitors see Explore careers under Programmes; the videos open up once they are signed in. */
const itemsFor = (signedIn: boolean) => [
  { href: "/", label: "Home" },
  signedIn
    ? { href: "/programmes", label: "Programmes", also: ["/explore-careers"] }
    : { href: "/explore-careers", label: "Programmes" },
  { href: "/counselling", label: "Counselling" },
  { href: "/resources", label: "Workbooks" },
  { href: "/contact", label: "Contact" },
];

export async function SiteHeader() {
  const viewer = await getViewer();
  const ITEMS = itemsFor(Boolean(viewer));
  const home = viewer?.role === "admin" ? { href: "/admin", label: "Admin panel" } : { href: "/dashboard", label: "My dashboard" };

  return (
    <header style={{ viewTransitionName: "site-header" }} className="header-scroll sticky top-0 z-30 border-b border-line bg-paper">
      <div className="container-page flex h-[4.5rem] items-center justify-between gap-4">
        <BrandMark />
        <DesktopNav items={ITEMS} />
        <div className="hidden items-center gap-1 min-[1200px]:flex">
          {viewer ? (
            <>
              <Link href={home.href} className="btn btn-primary btn-sm">{home.label}</Link>
              <form action={signOut}>
                <button className="btn btn-sm text-brand hover:text-lagoon">Log out</button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-sm text-brand hover:text-lagoon">Log in</Link>
              <Link href="/register" className="btn btn-primary btn-sm">Sign up</Link>
            </>
          )}
        </div>
        <MobileNav
          items={ITEMS}
          footer={
            viewer ? (
              <>
                <Link href={home.href} className="btn btn-primary">{home.label}</Link>
                <form action={signOut}>
                  <button className="btn btn-outline w-full">Log out</button>
                </form>
              </>
            ) : (
              <>
                <Link href="/register" className="btn btn-primary">Create account</Link>
                <Link href="/login" className="btn btn-outline">Log in</Link>
              </>
            )
          }
        />
      </div>
    </header>
  );
}
