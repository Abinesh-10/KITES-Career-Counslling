"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useFormResult } from "@/components/form";

/**
 * Replaces the sign-up form once the account is made, so the student can see that something happened
 * and what to do next. Everything else is shown as the form until then.
 */
export function SignupDone({ children }: { children: React.ReactNode }) {
  const result = useFormResult();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (result.ok) box.current?.focus(); }, [result.ok]);
  if (!result.ok) return <>{children}</>;
  return (
    <div ref={box} tabIndex={-1} role="status" className="rounded-md border border-lagoon/40 bg-wash p-6 outline-none">
      <MailCheck aria-hidden size={28} className="text-lagoon" />
      <h2 className="mt-3 font-display text-xl font-extrabold text-brand">Check your email</h2>
      <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm leading-6">
        <li>Open the email and click the link in it. Then your account is ready.</li>
        <li>It can take a few minutes. If you cannot see it, look in Spam or Promotions.</li>
        <li>Then <Link href="/login" className="text-link">log in</Link> with the email and password you chose.</li>
        <li>Already registered with this email? <Link href="/login" className="text-link">Log in</Link> or <Link href="/forgot-password" className="text-link">reset your password</Link>.</li>
      </ol>
    </div>
  );
}
