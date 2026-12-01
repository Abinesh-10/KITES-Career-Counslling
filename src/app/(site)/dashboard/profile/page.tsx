import type { Metadata } from "next";
import Link from "next/link";
import { updateProfile } from "@/app/actions/auth";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const viewer = await requireUser("/dashboard/profile");
  return (
    <>
      <PageHeader title="Profile" />
      <div className="container-page grid gap-12 py-10 lg:grid-cols-[minmax(0,28rem)_1fr]">
        <ActionForm action={updateProfile}>
          <Field name="fullName" label="Full name" autoComplete="name" defaultValue={viewer.fullName} required />
          <Field name="phone" label="Phone number (optional)" type="tel" autoComplete="tel" defaultValue={viewer.phone} />
          <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
        </ActionForm>
        <div className="space-y-6 text-sm lg:border-l lg:border-line lg:pl-12">
          <div>
            <h2 className="text-base font-bold">Email address</h2>
            <p className="mt-1 break-all">{viewer.email}</p>
            <p className="hint mt-1">Contact KITES if this needs to change.</p>
          </div>
          <div>
            <h2 className="text-base font-bold">Password</h2>
            <Link href="/reset-password" className="text-link mt-1 inline-block py-1">Change password</Link>
          </div>
        </div>
      </div>
    </>
  );
}
