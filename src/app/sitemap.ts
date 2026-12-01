import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number, changeFrequency: "weekly" | "monthly") => ({
    url: `${SITE.url}${path}`,
    changeFrequency,
    priority,
    images: path === "" ? [`${SITE.url}/opengraph-image`] : undefined,
  });
  return [
    page("", 1, "weekly"),
    page("/demo", 0.8, "monthly"),
    page("/signup", 0.7, "monthly"),
    page("/login", 0.3, "monthly"),
    page("/contact", 0.4, "monthly"),
    page("/terms", 0.2, "monthly"),
    page("/privacy", 0.2, "monthly"),
    page("/refund-policy", 0.2, "monthly"),
    page("/shipping-policy", 0.2, "monthly"),
  ];
}
