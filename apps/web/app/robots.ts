import type { MetadataRoute } from "next";
import { SITE, robotsFor } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return robotsFor(SITE);
}
