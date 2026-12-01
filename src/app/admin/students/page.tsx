import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage, Pager, Table, pageNumber } from "@/components/admin-ui";
import { adminDb, must } from "@/lib/data/admin";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Students" };
const SIZE = 25;

export default async function Students({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const params = await searchParams;
  const page = pageNumber(params.page);
  // keep only characters that cannot alter PostgREST's filter syntax
  const q = (params.q ?? "").replace(/[^\p{L}\p{N}@._+\- ]/gu, "").trim().slice(0, 80);
  const db = await adminDb();
  let query = db
    .from("profiles")
    .select("id, full_name, email, created_at, purchases(status, views_allowed, views_used)", { count: "exact" })
    .eq("role", "student")
    .order("created_at", { ascending: false })
    .range((page - 1) * SIZE, page * SIZE - 1);
  if (q) query = query.or(`full_name.ilike."%${q}%",email.ilike."%${q}%"`);
  const result = await query;
  const students = must(result);

  return (
    <AdminPage title="Students">
      <form className="mb-5 flex max-w-md gap-2" role="search">
        <label htmlFor="q" className="sr-only">Search by name or email</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search by name or email" className="input" />
        <button className="btn btn-outline">Search</button>
      </form>
      <Table head={["Name", "Email", "Registered", "Videos owned", "Viewings left"]} count={students.length} empty={q ? "No students match that search." : "No students have registered yet."}>
        {students.map((s) => {
          const active = (s.purchases ?? []).filter((p) => p.status === "active");
          return (
            <tr key={s.id}>
              <td data-label="Name"><Link href={`/admin/students/${s.id}`} className="text-link">{s.full_name || "(no name)"}</Link></td>
              <td data-label="Email" className="break-all">{s.email}</td>
              <td data-label="Registered">{formatDate(s.created_at)}</td>
              <td data-label="Videos owned">{active.length}</td>
              <td data-label="Viewings left">{active.reduce((n, p) => n + p.views_allowed - p.views_used, 0)}</td>
            </tr>
          );
        })}
      </Table>
      <Pager page={page} total={result.count ?? 0} pageSize={SIZE} href={(p) => `/admin/students?page=${p}&q=${encodeURIComponent(q)}`} />
    </AdminPage>
  );
}
