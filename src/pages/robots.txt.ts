import type { APIRoute } from "astro";
import { buildRobotsTxt } from "@/domain/metadata";

export const GET: APIRoute = async ({ url }) => {
  return new Response(buildRobotsTxt(url.origin), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
