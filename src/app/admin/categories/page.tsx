import type { Metadata } from "next";
import { deleteCategory, saveCategory } from "@/app/actions/admin-content";
import { AdminPage } from "@/components/admin-ui";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { adminDb, must } from "@/lib/data/admin";

export const metadata: Metadata = { title: "Categories" };

type Row = { id: string; code: string; name: string; summary: string; sort_order: number };

function CategoryForm({ category }: { category?: Row }) {
  return (
    <ActionForm action={saveCategory} className="space-y-4">
      {category && <input type="hidden" name="id" value={category.id} />}
      <div className="grid gap-4 sm:grid-cols-[1fr_2fr_6rem]">
        <Field name="code" label="Short label" defaultValue={category?.code} maxLength={12} required />
        <Field name="name" label="Full name" defaultValue={category?.name} maxLength={80} required />
        <Field name="sortOrder" label="Order" inputMode="numeric" defaultValue={category?.sort_order ?? 10} required />
      </div>
      <Field name="summary" label="One-line description" defaultValue={category?.summary} maxLength={300} />
      <SubmitButton className="btn btn-outline btn-sm">{category ? "Save" : "Add category"}</SubmitButton>
    </ActionForm>
  );
}

export default async function Categories() {
  const db = await adminDb();
  const rows = must(await db.from("categories").select("id, code, name, summary, sort_order, videos(count)").order("sort_order").order("name"));

  return (
    <AdminPage title="Categories" intro="Categories group videos on the website. Lower order numbers appear first.">
      <div className="max-w-3xl space-y-4">
        {rows.map((category) => {
          const count = (category.videos as unknown as { count: number }[])[0]?.count ?? 0;
          return (
            <section key={category.id} className="panel p-5">
              <h2 className="mb-4 font-bold">{category.name} <span className="text-sm font-normal text-muted">· {count} {count === 1 ? "video" : "videos"}</span></h2>
              <CategoryForm category={category} />
              {count === 0 && (
                <ActionForm action={deleteCategory} confirm={`Delete the category “${category.name}”?`} className="mt-3 space-y-2">
                  <input type="hidden" name="id" value={category.id} />
                  <SubmitButton className="btn btn-danger btn-sm">Delete category</SubmitButton>
                </ActionForm>
              )}
            </section>
          );
        })}
        <section className="pt-6">
          <h2 className="mb-4 text-lg font-bold">New category</h2>
          <CategoryForm />
        </section>
      </div>
    </AdminPage>
  );
}
