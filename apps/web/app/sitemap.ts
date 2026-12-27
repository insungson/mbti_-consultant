import type { MetadataRoute } from "next";
import { SITE, sitemapFor } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapFor(SITE);
}
