import type { APIRoute } from "astro";
import { getPublicOsmCatalog } from "@/domain/osm-catalog";

export const GET: APIRoute = async () => {
  const places = getPublicOsmCatalog();
  return new Response(JSON.stringify({ places }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control":
        "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
    },
  });
};
