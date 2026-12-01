import type { Metadata } from "next";
import Link from "next/link";
import { updatePassword } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { getViewer } from "@/lib/auth";

export const metadata: Metadata = { title: "Set a new password" };

export default async function ResetPasswordPage() {
  const viewer = await getViewer();
  return (
    <AuthShell
      title="Set a new password"
      intro={viewer ? `Choose a new password for ${viewer.email}.` : "Open the reset link from your email to use this page."}
      footer={<p><Link href="/dashboard" className="text-link">Go to my dashboard</Link></p>}
    >
      {viewer ? (
        <ActionForm action={updatePassword}>
          <Field name="password" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." required />
          <Field name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" required />
          <SubmitButton className="btn btn-primary w-full" pendingLabel="Saving…">Save new password</SubmitButton>
        </ActionForm>
      ) : (
        <Link href="/forgot-password" className="btn btn-primary w-full">Request a reset link</Link>
      )}
    </AuthShell>
  );
}
