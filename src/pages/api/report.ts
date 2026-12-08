import type { APIRoute } from "astro";
import { submitQueueReport } from "@/domain/store";
import { submitReportSchema } from "@/domain/types";

const MAX_BODY_BYTES = 4096;

function extractClientIp(request: Request, clientAddress?: string): string {
  const netlifyIp = request.headers.get("x-nf-client-connection-ip");
  if (netlifyIp) {
    return netlifyIp;
  }
  if (clientAddress) {
    return clientAddress;
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    return parts[parts.length - 1] || "127.0.0.1";
  }
  return "127.0.0.1";
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return new Response(
      JSON.stringify({ ok: false, message: "Request too large." }),
      {
        status: 413,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  let rawBody: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({ ok: false, message: "Request too large." }),
        {
          status: 413,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        },
      );
    }
    rawBody = JSON.parse(text);
  } catch {
    return new Response(
      JSON.stringify({ ok: false, message: "Invalid JSON body." }),
      {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const parsed = submitReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({
        ok: false,
        message: "Please check your report details and try again.",
      }),
      {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  try {
    const result = await submitQueueReport(
      parsed.data,
      extractClientIp(request, clientAddress),
    );
    if (!result.ok) {
      const status =
        result.code === "COOLDOWN" || result.code === "DAILY_LIMIT" ? 429 : 404;
      return new Response(JSON.stringify(result), {
        status,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response(JSON.stringify(result), {
      status: 201,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response(
      JSON.stringify({
        ok: false,
        message:
          "Service temporarily unavailable. Please try again in a moment.",
      }),
      {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }
};
