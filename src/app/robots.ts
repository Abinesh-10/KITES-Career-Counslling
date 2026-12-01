import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/dashboard", "/api/", "/payment/", "/auth/", "/videos/*/watch"] },
    sitemap: `${publicEnv.siteUrl}/sitemap.xml`,
  };
}
