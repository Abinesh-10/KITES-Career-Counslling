import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage, Pager, Table, pageNumber } from "@/components/admin-ui";
import { StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { formatDateTime, formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Revenue" };
const SIZE = 25;
const FILTERS = [
  ["", "All"], ["paid", "Paid"], ["pending", "Pending"], ["created", "Not completed"], ["failed", "Failed"],
  ["cancelled", "Cancelled"], ["needs_refund", "Refund due"], ["refunded", "Refunded"],
];

export default async function Revenue({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const params = await searchParams;
  const page = pageNumber(params.page);
  const status = FILTERS.some(([value]) => value === params.status) ? params.status! : "";
  const db = await adminDb();
  let query = db
    .from("payments")
    .select("id, kind, description, amount_paise, status, created_at, paid_at, razorpay_order_id, razorpay_payment_id, failure_reason, student:profiles(id, full_name, email)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * SIZE, page * SIZE - 1);
  if (status) query = query.eq("status", status);
  const [overview, sales, list] = await Promise.all([db.rpc("admin_overview"), db.rpc("admin_video_sales"), query]);
  const stats = must(overview);
  const videoSales = must(sales) as { video_id: string; title: string; sales: number; revenue_paise: number }[];
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped join */
  const transactions = must(list) as any[];

  return (
    <AdminPage title="Revenue" intro="Totals include only payments verified as paid. Pending, failed, cancelled, refund-due and refunded payments are excluded. Return refunds by UPI or from the Razorpay dashboard; Razorpay refunds update here by themselves.">
      <dl className="panel grid sm:grid-cols-3 sm:divide-x sm:divide-line">
        {[["Total verified revenue", stats.revenue_paise], ["From videos", stats.video_revenue_paise], ["From counselling", stats.counselling_revenue_paise]].map(([label, value]) => (
          <div key={label} className="p-5">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 font-display text-2xl font-extrabold text-brand">{formatPrice(value as number)}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mb-3 mt-10 text-lg font-bold">Sales by video</h2>
      <Table head={["Video", "Paid sales", "Revenue"]} count={videoSales.length} empty="No verified video sales yet.">
        {videoSales.map((v) => (
          <tr key={v.video_id}>
            <td data-label="Video"><Link href={`/admin/videos/${v.video_id}`} className="text-link">{v.title}</Link></td>
            <td data-label="Paid sales">{v.sales}</td>
            <td data-label="Revenue">{formatPrice(v.revenue_paise)}</td>
          </tr>
        ))}
      </Table>

      <h2 className="mb-3 mt-10 text-lg font-bold">Transaction history</h2>
      <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <Link
            key={label} href={value ? `/admin/revenue?status=${value}` : "/admin/revenue"}
            aria-current={status === value ? "page" : undefined}
            className="btn btn-outline btn-sm aria-[current=page]:border-brand aria-[current=page]:bg-brand aria-[current=page]:text-white"
          >
            {label}
          </Link>
        ))}
      </nav>
      <Table head={["Item and student", "Date", "Amount", "Status", "References"]} count={transactions.length} empty="No transactions match.">
        {transactions.map((p) => (
          <tr key={p.id}>
            <td data-label="Item">
              <span>
                <span className="block font-semibold">{p.description}</span>
                <Link href={`/admin/students/${p.student.id}`} className="text-link text-xs">{p.student.full_name || p.student.email}</Link>
              </span>
            </td>
            <td data-label="Date">{formatDateTime(p.paid_at ?? p.created_at)}</td>
            <td data-label="Amount">{formatPrice(p.amount_paise)}</td>
            <td data-label="Status"><span><StatusBadge status={p.status} />{p.failure_reason && <span className="mt-1 block text-xs text-muted">{p.failure_reason}</span>}</span></td>
            <td data-label="References" className="break-all font-mono text-xs text-muted"><span>{p.razorpay_order_id}<br />{p.razorpay_payment_id}</span></td>
          </tr>
        ))}
      </Table>
      <Pager page={page} total={list.count ?? 0} pageSize={SIZE} href={(p) => `/admin/revenue?page=${p}&status=${status}`} />
    </AdminPage>
  );
}
