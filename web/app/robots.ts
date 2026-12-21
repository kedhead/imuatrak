import type { MetadataRoute } from "next";

/** Public marketing pages are crawlable; signed-in and per-club pages aren't. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/login", "/embed/", "/open"] }],
    sitemap: "https://imuatrak.app/sitemap.xml",
  };
}
