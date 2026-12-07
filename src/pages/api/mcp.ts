import type { APIRoute } from "astro";
import { handleMcpRequest, type JsonRpcRequest } from "@/domain/mcp-handler";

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

export const GET: APIRoute = async ({ url }) => {
  return new Response(
    JSON.stringify({
      name: "crowdq-ph",
      protocol: "MCP Streamable HTTP (JSON-RPC 2.0)",
      endpoint: `${url.origin}/api/mcp`,
      discovery: `${url.origin}/.well-known/mcp.json`,
      llmsTxt: `${url.origin}/llms.txt`,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    },
  );
};

export const POST: APIRoute = async ({ request, clientAddress, url }) => {
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Request exceeds 4 KB limit." },
      }),
      {
        status: 413,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  let body: JsonRpcRequest;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Request exceeds 4 KB limit." },
        }),
        {
          status: 413,
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        },
      );
    }
    body = JSON.parse(text) as JsonRpcRequest;
  } catch {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON." },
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
    const response = await handleMcpRequest(
      body,
      extractClientIp(request, clientAddress),
      url.origin,
    );
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: body?.id ?? null,
        error: { code: -32603, message: "Internal MCP server error." },
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }
};
