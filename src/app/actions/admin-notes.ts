"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { parseForm, uuidField, type ActionState } from "@/lib/forms";
import { createAdminClient } from "@/lib/supabase/admin";

// Server Actions are public HTTP endpoints: every export starts with requireAdmin().

const bodyField = z.string().trim().min(1, "Write the note first.").max(4000, "Keep a note under 4,000 characters.");
const saved = (message: string): ActionState => {
  revalidatePath("/admin", "layout");
  return { ok: true, message };
};

export async function addNote(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(
    z.object({ studentId: uuidField, bookingId: z.union([uuidField, z.literal("")]), body: bodyField }),
    form,
  );
  if (failure) return failure;
  const db = createAdminClient();

  if (data.bookingId) {
    const booking = await db.from("counselling_bookings")
      .select("id").eq("id", data.bookingId).eq("user_id", data.studentId).maybeSingle();
    if (!booking.data) return { ok: false, message: "That session doesn’t belong to this student.", values };
  }
  const { error } = await db.from("counsellor_notes")
    .insert({ student_id: data.studentId, booking_id: data.bookingId || null, body: data.body });
  if (error) return { ok: false, message: "The note couldn’t be saved. Your text is still here.", values };
  return saved("Note saved.");
}

export async function updateNote(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { data, values, failure } = parseForm(z.object({ id: uuidField, body: bodyField }), form);
  if (failure) return failure;
  const { error } = await createAdminClient().from("counsellor_notes").update({ body: data.body }).eq("id", data.id);
  if (error) return { ok: false, message: "The note couldn’t be saved.", values };
  return { ...saved("Note updated."), values };
}

export async function deleteNote(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuidField.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "Invalid note." };
  const { error } = await createAdminClient().from("counsellor_notes").delete().eq("id", id.data);
  if (error) return { ok: false, message: "The note couldn’t be deleted." };
  return saved("Note deleted.");
}
