import { Download } from "lucide-react";
import type { Metadata } from "next";
import { Notice, PageHeader } from "@/components/ui";
import { WorkbookCover } from "@/components/workbook-cover";
import { listResources } from "@/lib/data/resources";
import { publicEnv } from "@/lib/env";
import { formatFileSize, resourceUrl } from "@/lib/resources";

export const metadata: Metadata = {
  title: "Student workbooks",
  description: "Free downloadable career exploration workbooks for students.",
  alternates: { canonical: "/resources" },
};

export default async function ResourcesPage() {
  const { resources, error } = await listResources();

  return (
    <>
      <PageHeader title="Student workbooks" intro="Print them, or fill them in on paper at your own pace. All are free PDF downloads." />
      <div className="container-page space-y-16 py-12 sm:py-16">
        {error && <Notice tone="error">Downloads couldn’t be loaded. Please refresh in a moment.</Notice>}
        {!error && resources.length === 0 && <Notice>No downloads are available yet.</Notice>}
        {resources.length > 0 && <section aria-label="Workbooks">
          <ul className="grid gap-8 md:grid-cols-3">
            {resources.map((item, index) => (
              <li key={item.id}>
                <a href={resourceUrl(item, publicEnv.supabaseUrl)} download className="group block">
                  <WorkbookCover title={item.title} number={index + 1} />
                  <span className="mt-4 block leading-7 text-muted">{item.detail}</span>
                  <span className="mt-2 inline-flex items-center gap-2 py-2 font-bold text-lagoon underline-offset-4 group-hover:underline">
                    <Download aria-hidden size={17} /> Download PDF{item.fileSize ? `, ${formatFileSize(item.fileSize)}` : ""}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>}

      </div>
    </>
  );
}
