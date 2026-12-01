import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { register } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Checkbox, Field, SubmitButton } from "@/components/form";
import { getViewer } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const target = safeNextPath((await searchParams).next, "");
  if (await getViewer()) redirect(target || "/dashboard");

  return (
    <AuthShell
      title="Create your account"
      intro="You need an account to buy videos and book counselling."
      footer={
        <p>
          Already registered?{" "}
          <Link className="text-link" href={target ? `/login?next=${encodeURIComponent(target)}` : "/login"}>Log in</Link>
        </p>
      }
    >
      <ActionForm action={register}>
        <input type="hidden" name="next" value={target} />
        <Field name="fullName" label="Full name" autoComplete="name" required />
        <Field name="email" label="Email" type="email" autoComplete="email" required />
        <Field name="phone" label="Phone number (optional)" type="tel" autoComplete="tel" hint="Helps KITES reach you about counselling bookings." />
        <Field name="password" label="Password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." required />
        <Field name="confirmPassword" label="Confirm password" type="password" autoComplete="new-password" required />
        <Checkbox
          name="acceptTerms"
          label={
            <>
              I accept the <Link href="/terms" className="text-link" target="_blank">terms</Link> and{" "}
              <Link href="/privacy" className="text-link" target="_blank">privacy policy</Link>. If I am under 18, my parent or guardian has read them and permits me to register.
            </>
          }
        />
        <SubmitButton className="btn btn-primary w-full" pendingLabel="Creating account…">Create account</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
