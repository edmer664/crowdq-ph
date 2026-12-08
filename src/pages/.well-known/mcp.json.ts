import type { APIRoute } from "astro";

export const GET: APIRoute = async ({ url }) => {
  const origin = url.origin;
  const manifest = {
    name: "crowdq-ph",
    title: "CrowdQ PH — Bataan Live Queue & Service Board",
    version: "1.0.0",
    description:
      "Query real-time crowdsourced queue lengths and operational advisories across Bataan clinics, pharmacies, hospitals, government agencies, barangay halls, banks, groceries, transport hubs, and pop-up releases, or submit a rate-limited queue status report.",
    transport: {
      type: "streamable-http",
      endpoint: `${origin}/api/mcp`,
    },
    aeo: {
      llmsTxt: `${origin}/llms.txt`,
      llmsFullTxt: `${origin}/llms-full.txt`,
      snapshotJson: `${origin}/api/snapshot`,
      nearbyCatalogJson: `${origin}/api/nearby`,
    },
    tools: ["search_queues", "get_place_status", "report_queue_status"],
    guardrails: {
      cooldownMinutes: 30,
      agentMaxConsensusWeight: 0.75,
      requiresClientTokenForWrite: true,
      maxRequestBytes: 4096,
    },
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
