import { SectionNav } from "@/components/section-nav";
import { requireUser } from "@/lib/auth";

const ITEMS = [
  { href: "/dashboard", label: "My videos" },
  { href: "/dashboard/bookings", label: "Counselling" },
  { href: "/dashboard/purchases", label: "Payments" },
  { href: "/dashboard/profile", label: "Profile" },
  { href: "/resources", label: "Workbooks" },
];

export const metadata = { robots: { index: false } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <>
      <SectionNav items={ITEMS} label="Dashboard" root="/dashboard" />
      {children}
    </>
  );
}
