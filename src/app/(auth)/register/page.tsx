import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { register } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Checkbox, Field, SubmitButton } from "@/components/form";
import { SignupDone } from "@/components/signup-done";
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
        <SignupDone>
        <input type="hidden" name="next" value={target} />
        <Field name="fullName" label="Full name" autoComplete="name" required />
        <Field name="email" label="Email" type="email" autoComplete="email" required />
        <Field name="phone" label="Phone number (optional)" type="tel" autoComplete="tel" hint="Helps Kitez reach you about counselling bookings." />
        <Field name="password" label="Password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." required />
        <Field name="confirmPassword" label="Confirm password" type="password" autoComplete="new-password" required />
        <div className="group/age space-y-5">
          <Field name="ageGroup" label="Your age" as="select" defaultValue="" required>
            <option value="" disabled>Choose one</option>
            <option value="adult">18 or older</option>
            <option value="minor">Under 18</option>
          </Field>
          <fieldset className="hidden space-y-5 rounded-md border border-line bg-surface p-4 group-has-[option[value=minor]:checked]/age:block">
            <legend className="px-1 text-sm font-bold text-brand">Parent or guardian</legend>
            <p className="text-sm leading-6 text-muted">Because you are under 18, please fill this in together with a parent or guardian.</p>
            <Field name="parentName" label="Parent or guardian’s name" autoComplete="off" />
            <Field name="parentPhone" label="Parent or guardian’s phone number" type="tel" autoComplete="off" />
            <Checkbox
              name="parentConsent"
              label="I am this student’s parent or guardian. I agree to the account being created and to Kitez using these details as described in the privacy policy."
            />
          </fieldset>
        </div>
        <Checkbox
          name="acceptTerms"
          label={
            <>
              I accept the <Link href="/terms" className="text-link" target="_blank">terms</Link> and{" "}
              <Link href="/privacy" className="text-link" target="_blank">privacy policy</Link>.
            </>
          }
        />
        <SubmitButton className="btn btn-primary w-full" pendingLabel="Creating account…">Create account</SubmitButton>
        </SignupDone>
      </ActionForm>
    </AuthShell>
  );
}
