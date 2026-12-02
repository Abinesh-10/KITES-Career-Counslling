"use server";

import { after } from "next/server";
import { enquirySchema } from "@/lib/enquiry";
import { isSupabaseConfigured } from "@/lib/env";
import { isAdminDbConfigured } from "@/lib/env.server";
import { parseForm, type ActionState } from "@/lib/forms";
import { notifyNewEnquiry } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

const received = (reference: string): ActionState => ({
  ok: true,
  message: `Thank you. We’ve received your enquiry${reference ? ` (reference ${reference})` : ""}. KITES will contact you using the method you chose.`,
});

export async function submitEnquiry(_: ActionState, form: FormData): Promise<ActionState> {
  // a field people never see; only automated form fillers complete it
  if (form.get("website")) return received("");

  const { data, values, failure } = parseForm(enquirySchema, form);
  if (failure) return failure;
  if (!isSupabaseConfigured || !isAdminDbConfigured()) {
    return { ok: false, message: "Enquiries can’t be received online yet, so nothing was sent. Please try again later.", values };
  }

  const { data: result, error } = await createAdminClient().rpc("submit_enquiry", {
    p_parent_name: data.parentName,
    p_student_name: data.studentName,
    p_level: data.level,
    p_stream: data.stream,
    p_area: data.area,
    p_phone: data.phone,
    p_contact_method: data.contactMethod,
  });
  if (error) {
    console.error("submit_enquiry failed", error.message);
    return { ok: false, message: "Your enquiry couldn’t be sent. Please try again.", values };
  }
  if (result.result === "too_many") {
    return { ok: false, message: "We already have your recent enquiries for this number and will be in touch.", values };
  }
  if (result.result !== "ok") {
    return { ok: false, message: "We’re receiving many enquiries right now. Please try again in a minute.", values };
  }
  after(() => notifyNewEnquiry({
    reference: result.reference, parentName: data.parentName, studentName: data.studentName,
    level: data.level, area: data.area, phone: data.phone, contactMethod: data.contactMethod,
  }));
  return received(result.reference);
}
