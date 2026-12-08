import type { APIRoute } from "astro";
import { buildSitemapXml, type SitemapEntry } from "@/domain/metadata";
import { BATAAN_OSM_CATALOG } from "@/domain/osm-catalog";
import { getBoardSnapshot } from "@/domain/store";

export const GET: APIRoute = async ({ url }) => {
  const snapshot = await getBoardSnapshot();
  const generatedIso = new Date(snapshot.generatedAtMs).toISOString();
  const entries: SitemapEntry[] = [
    {
      path: "/",
      lastmod: generatedIso,
      changefreq: "hourly",
      priority: 1.0,
    },
    {
      path: "/board",
      lastmod: generatedIso,
      changefreq: "always",
      priority: 0.9,
    },
    {
      path: "/saved",
      lastmod: generatedIso,
      changefreq: "daily",
      priority: 0.7,
    },
    {
      path: "/status",
      lastmod: generatedIso,
      changefreq: "hourly",
      priority: 0.6,
    },
  ];

  for (const item of snapshot.places) {
    entries.push({
      path: `/place/${item.place.slug}`,
      lastmod: new Date(
        item.lastReportedAtMs ?? item.place.createdAtMs,
      ).toISOString(),
      changefreq: item.activeReportCount > 0 ? "hourly" : "daily",
      priority: item.activeReportCount > 0 ? 0.8 : 0.7,
    });
  }

  for (const place of BATAAN_OSM_CATALOG) {
    entries.push({
      path: `/place/${place.slug}`,
      changefreq: "weekly",
      priority: 0.5,
    });
  }

  return new Response(buildSitemapXml(url.origin, entries), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
};
