import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Field, SubmitButton } from "@/components/form";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      intro="Enter your account email and we’ll send you a link to set a new password. Open it in this same browser."
      footer={<p><Link href="/login" className="text-link">Back to log in</Link></p>}
    >
      <ActionForm action={requestPasswordReset}>
        <Field name="email" label="Email" type="email" autoComplete="email" required />
        <SubmitButton className="btn btn-primary w-full" pendingLabel="Sending…">Send reset link</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
