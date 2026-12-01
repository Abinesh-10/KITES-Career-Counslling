"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main id="main" className="container-page py-24">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="mt-3 text-3xl font-extrabold">We couldn’t load this page</h1>
      <p className="mt-4 max-w-md leading-7 text-muted">
        This is usually temporary. Try again, and if you were making a payment, check your dashboard before paying again.
      </p>
      {error.digest && <p className="mt-2 text-xs text-muted">Reference: {error.digest}</p>}
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={reset} className="btn btn-primary">Try again</button>
        <Link href="/" className="btn btn-outline">Go to the home page</Link>
      </div>
    </main>
  );
}
