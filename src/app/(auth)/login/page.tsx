import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logIn } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { Notice } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string }> }) {
  const { next, notice } = await searchParams;
  const target = safeNextPath(next, "");
  if (await getViewer()) redirect(target || "/dashboard");

  return (
    <AuthShell
      title="Log in"
      intro="Continue where you left off."
      footer={
        <p>
          New here?{" "}
          <Link className="text-link" href={target ? `/register?next=${encodeURIComponent(target)}` : "/register"}>
            Create an account
          </Link>
        </p>
      }
    >
      {notice === "link-invalid" && (
        <Notice tone="warn" className="mb-5">That email link has expired or was already used. Log in, or request a new one.</Notice>
      )}
      <ActionForm action={logIn}>
        <input type="hidden" name="next" value={target} />
        <Field name="email" label="Email" type="email" autoComplete="email" required />
        <Field name="password" label="Password" type="password" autoComplete="current-password" required />
        <p className="text-sm"><Link href="/forgot-password" className="text-link">Forgot your password?</Link></p>
        <SubmitButton className="btn btn-primary w-full" pendingLabel="Logging in…">Log in</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
