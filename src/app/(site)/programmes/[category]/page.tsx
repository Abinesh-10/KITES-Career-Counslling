import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Catalogue } from "@/components/catalogue";
import { listCategories } from "@/lib/data/categories";

type Props = { params: Promise<{ category: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category: slug } = await params;
  const category = (await listCategories()).find((c) => c.slug === slug);
  if (!category) return { title: "Programme not found" };
  return {
    title: `${category.code} career-exploration programme`,
    description: category.summary,
    alternates: { canonical: `/programmes/${slug}` },
  };
}

export default async function CategoryPage({ params }: Props) {
  const { category: slug } = await params;
  const categories = await listCategories();
  const category = categories.find((c) => c.slug === slug);
  if (!category) notFound();
  return <Catalogue category={category} categories={categories} />;
}
