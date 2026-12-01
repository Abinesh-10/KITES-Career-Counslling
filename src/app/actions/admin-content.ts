"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { intField, slugify } from "@/lib/admin-input";
import { requireAdmin } from "@/lib/auth";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { createAdminClient } from "@/lib/supabase/admin";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const categorySchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().min(2, "Use at least 2 characters.").max(12, "Keep the short label to 12 characters."),
  name: z.string().trim().min(3, "Use at least 3 characters.").max(80),
  summary: z.string().trim().max(300),
  sortOrder: intField(0, 999),
});

export async function saveCategory(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(categorySchema, form);
  if (failure) return failure;
  const fields = { code: data.code, name: data.name, summary: data.summary, sort_order: data.sortOrder };
  const db = createAdminClient();

  if (data.id) {
    if (!uuidField.safeParse(data.id).success) return { ok: false, message: "Invalid category." };
    // the web address (slug) stays fixed so existing links keep working
    const { error } = await db.from("categories").update(fields).eq("id", data.id);
    if (error) return { ok: false, message: "The category couldn’t be saved.", values };
    revalidatePath("/", "layout");
    return { ok: true, message: "Category saved.", values };
  }

  const { error } = await db.from("categories").insert({ ...fields, slug: slugify(data.name) });
  if (error) {
    return { ok: false, message: error.code === "23505" ? "A category with this name already exists." : "The category couldn’t be added.", values };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Category added." };
}

export async function deleteCategory(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuidField.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Invalid category." };
  const { error } = await createAdminClient().from("categories").delete().eq("id", id.data);
  if (error) return { ok: false, message: "Only a category with no videos can be deleted." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Category deleted." };
}

export async function updateEnquiry(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(
    z.object({ id: uuidField, status: z.enum(["new", "contacted", "closed"]), note: z.string().trim().max(2000) }),
    form,
  );
  if (failure) return failure;
  const { error } = await createAdminClient()
    .from("enquiries").update({ status: data.status, admin_note: data.note }).eq("id", data.id);
  if (error) return { ok: false, message: "The enquiry couldn’t be updated.", values };
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Saved.", values };
}

/** Permanent removal, for retention clean-up and deletion requests. */
export async function deleteEnquiry(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuidField.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Invalid enquiry." };
  const { error } = await createAdminClient().from("enquiries").delete().eq("id", id.data);
  if (error) return { ok: false, message: "The enquiry couldn’t be deleted." };
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Enquiry deleted." };
}
