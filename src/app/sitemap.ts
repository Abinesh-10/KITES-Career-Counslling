import type { MetadataRoute } from "next";
import { listVideos } from "@/lib/data/catalog";
import { listCategories } from "@/lib/data/categories";
import { publicEnv } from "@/lib/env";

const PAGES = ["", "/explore-careers", "/counselling", "/programmes", "/resources", "/how-it-works", "/contact"];

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, catalogue] = await Promise.all([listCategories(), listVideos()]);
  return [
    ...PAGES,
    ...categories.map((c) => `/programmes/${c.slug}`),
    ...catalogue.videos.map((v) => `/videos/${v.slug}`),
  ].map((path) => ({ url: `${publicEnv.siteUrl}${path}` }));
}
