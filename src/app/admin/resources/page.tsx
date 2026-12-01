import type { Metadata } from "next";
import { deleteResource, setResourcePublished, updateResource } from "@/app/actions/admin-resources";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, EditPanel, Field, SubmitButton } from "@/components/form";
import { ResourceUploader } from "@/components/resource-uploader";
import { StatusBadge } from "@/components/ui";
import { adminDb, must } from "@/lib/data/admin";
import { publicEnv } from "@/lib/env";
import { formatFileSize, resourceUrl } from "@/lib/resources";

export const metadata: Metadata = { title: "Workbooks" };

export default async function AdminResources() {
  const db = await adminDb();
  const resources = must(await db.from("resources")
    .select("id, title, detail, file_path, file_size, is_published, sort_order")
    .order("sort_order").order("created_at").limit(500));

  return (
    <AdminPage title="Student workbooks" intro="Free PDF downloads shown on the Workbooks page.">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <section className="panel self-start p-5">
          <h2 className="mb-4 text-lg font-bold">Upload a PDF</h2>
          <ResourceUploader />
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold">All workbooks</h2>
          {resources.length === 0 && <p className="panel px-4 py-6 text-sm text-muted">Nothing has been uploaded yet.</p>}
          <ul className="space-y-3">
            {resources.map((r) => (
              <li key={r.id} className="panel p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="break-words font-bold">{r.title}</p>
                    <p className="text-sm text-muted">
                      {r.file_size ? formatFileSize(r.file_size) : "Supplied with the website"}
                    </p>
                    <a href={resourceUrl({ filePath: r.file_path, title: r.title }, publicEnv.supabaseUrl)} className="text-link text-sm">Download to check</a>
                  </div>
                  <StatusBadge status={r.is_published ? "published" : "draft"} />
                </div>
                <div className="mt-3 flex flex-wrap items-start gap-3">
                  <ActionForm action={setResourcePublished} className="space-y-2">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="publish" value={r.is_published ? "false" : "true"} />
                    <SubmitButton className="btn btn-outline btn-sm">{r.is_published ? "Hide" : "Show"}</SubmitButton>
                  </ActionForm>
                  <ActionForm action={deleteResource} confirm="Delete this workbook? An uploaded file is removed permanently." className="space-y-2">
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton className="btn btn-danger btn-sm">Delete</SubmitButton>
                  </ActionForm>
                </div>
                <EditPanel className="mt-3" label="Edit details">
                  <ActionForm action={updateResource} className="mt-3 space-y-3">
                    <input type="hidden" name="id" value={r.id} />
                    <Field name="title" label="Title" defaultValue={r.title} maxLength={160} />
                    <Field name="detail" label="Short description" defaultValue={r.detail} maxLength={300} />
                    <Field name="sortOrder" label="Order (lower comes first)" inputMode="numeric" defaultValue={r.sort_order} />
                    <SubmitButton className="btn btn-outline btn-sm">Save</SubmitButton>
                  </ActionForm>
                </EditPanel>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AdminPage>
  );
}
