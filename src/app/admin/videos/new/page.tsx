import type { Metadata } from "next";
import { AdminPage } from "@/components/admin-ui";
import { VideoForm } from "@/components/video-form";
import { adminDb, must } from "@/lib/data/admin";

export const metadata: Metadata = { title: "Add a video" };

export default async function NewVideo() {
  const db = await adminDb();
  const categories = must(await db.from("categories").select("id, name").order("sort_order"));
  return (
    <AdminPage title="Add a video" intro="Save the details first. The video file is uploaded on the next screen, and nothing is on sale until you publish it.">
      <div className="max-w-2xl"><VideoForm categories={categories} /></div>
    </AdminPage>
  );
}
