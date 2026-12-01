import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin-ui";
import { ServiceForm } from "@/components/service-form";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "New service" };

export default async function NewService({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  await requireAdmin();
  const type = (await searchParams).type === "group" ? "group" : "individual";
  return (
    <AdminPage
      title={type === "group" ? "New group service" : "New one-to-one service"}
      intro="After creating it, you can add its dates and times."
      actions={<Link href="/admin/counselling" className="btn btn-outline btn-sm">All services</Link>}
    >
      <div className="panel max-w-2xl p-5 sm:p-7">
        {/* keyed so switching type starts a clean form */}
        <ServiceForm key={type} newType={type} />
      </div>
    </AdminPage>
  );
}
