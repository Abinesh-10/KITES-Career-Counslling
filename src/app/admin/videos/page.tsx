import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage, Pager, Table, pageNumber } from "@/components/admin-ui";
import { Notice, StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { formatDuration, formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Videos" };
const SIZE = 25;

export default async function AdminVideos({ searchParams }: { searchParams: Promise<{ page?: string; notice?: string }> }) {
  const params = await searchParams;
  const page = pageNumber(params.page);
  const db = await adminDb();
  const result = await db
    .from("videos")
    .select("id, title, price_paise, duration_seconds, upload_status, is_published, archived_at, category:categories(code)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * SIZE, page * SIZE - 1);
  const videos = must(result);

  return (
    <AdminPage title="Videos" actions={<Link href="/admin/videos/new" className="btn btn-primary">Add a video</Link>}>
      {params.notice === "deleted" && <Notice tone="success" className="mb-5">The video was deleted.</Notice>}
      {params.notice === "archived" && <Notice tone="success" className="mb-5">The video has payment history, so it was archived. Buyers keep access.</Notice>}
      <Table head={["Video", "Price", "Length", "Upload", "Listing"]} count={videos.length} empty="No videos yet. Add the first one to start selling.">
        {videos.map((v) => (
          <tr key={v.id}>
            <td data-label="Video">
              <span>
                <Link href={`/admin/videos/${v.id}`} className="text-link">{v.title}</Link>
                <span className="block text-xs text-muted">{(v.category as unknown as { code: string }).code}</span>
              </span>
            </td>
            <td data-label="Price">{formatPrice(v.price_paise)}</td>
            <td data-label="Length">{v.duration_seconds ? formatDuration(v.duration_seconds) : "—"}</td>
            <td data-label="Upload"><StatusBadge status={v.upload_status} /></td>
            <td data-label="Listing"><StatusBadge status={v.archived_at ? "archived" : v.is_published ? "published" : "draft"} /></td>
          </tr>
        ))}
      </Table>
      <Pager page={page} total={result.count ?? 0} pageSize={SIZE} href={(p) => `/admin/videos?page=${p}`} />
    </AdminPage>
  );
}
