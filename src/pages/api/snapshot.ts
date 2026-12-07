import type { APIRoute } from "astro";
import { getBoardSnapshot } from "@/domain/store";

export const GET: APIRoute = async () => {
  try {
    const snapshot = await getBoardSnapshot();
    return new Response(JSON.stringify(snapshot), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
      },
    });
  } catch {
    return new Response(
      JSON.stringify({
        ok: false,
        message: "Unable to load queue board right now.",
      }),
      {
        status: 503,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }
};
