import type { Metadata } from "next";
import { Catalogue } from "@/components/catalogue";
import { listCategories } from "@/lib/data/categories";

export const metadata: Metadata = {
  title: "Online career-exploration programmes",
  description: "KITES career-exploration videos for PCM, PCB and Designing students.",
  alternates: { canonical: "/programmes" },
};

export default async function ProgrammesPage() {
  return <Catalogue categories={await listCategories()} />;
}
