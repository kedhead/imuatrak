import type { MetadataRoute } from "next";
import { SPORTS } from "@/lib/sports";

const BASE = "https://imuatrak.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE}/`, changeFrequency: "weekly", priority: 1 },
    ...SPORTS.map((s) => ({ url: `${BASE}/${s.slug}`, changeFrequency: "monthly" as const, priority: 0.8 })),
    { url: `${BASE}/support`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${BASE}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BASE}/terms`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
