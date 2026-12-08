import type { APIRoute } from "astro";
import { getBoardSnapshot } from "@/domain/store";
import { OPERATIONAL_BLOCKER_LABELS, QUEUE_STATUS_META } from "@/domain/types";

export const GET: APIRoute = async ({ url }) => {
  const snapshot = await getBoardSnapshot();
  const origin = url.origin;
  const live = snapshot.places.filter((item) => item.activeReportCount > 0);

  const lines: string[] = [
    "# CrowdQ PH",
    "",
    "> Real-time crowdsourced queue lengths and service availability board for Bataan, Philippines (hospitals, clinics, pharmacies, NBI, police clearance, SSS, LTO, PSA, municipal/barangay halls, banks, groceries, transport hubs, and pop-up releases).",
    "",
    `Updated: ${new Date(snapshot.generatedAtMs).toISOString()}`,
    `Active reports (last 90m): ${snapshot.totalActiveReports}`,
    `Total listed locations: ${snapshot.places.length}`,
    "",
    "## Machine-Readable Endpoints",
    `- Full live directory (plain text): ${origin}/llms-full.txt`,
    `- JSON board snapshot: ${origin}/api/snapshot`,
    `- Nearby OpenStreetMap Bataan catalog: ${origin}/api/nearby`,
    `- MCP discovery manifest: ${origin}/.well-known/mcp.json`,
    `- MCP Streamable HTTP endpoint (JSON-RPC 2.0): ${origin}/api/mcp`,
    "",
    "## Currently Live Queues in Bataan",
  ];

  if (live.length === 0) {
    lines.push(
      "- No active queue reports in the last 90 minutes. Check /llms-full.txt for all listed Bataan locations.",
    );
  } else {
    for (const item of live) {
      const statusLabel = QUEUE_STATUS_META[item.resolvedStatus].label;
      const blockers = item.activeBlockers
        .map((b) => OPERATIONAL_BLOCKER_LABELS[b])
        .join(", ");
      const extra = [
        blockers ? `Advisories: ${blockers}` : "",
        item.latestNote ? `Note: "${item.latestNote}"` : "",
      ]
        .filter(Boolean)
        .join(" | ");
      lines.push(
        `- [${item.place.name}](${origin}/place/${item.place.slug}) (${item.place.municipality}): ${statusLabel} (${item.activeReportCount} report${item.activeReportCount === 1 ? "" : "s"})${extra ? ` — ${extra}` : ""}`,
      );
    }
  }

  lines.push(
    "",
    "## AI Agent Reporting Guardrails",
    "- AI agents may query `search_queues` and `get_place_status` freely via MCP.",
    "- Write tool `report_queue_status` enforces a 30-minute per-device cooldown per venue, CGNAT subnet burst down-weighting, and a 0.75 maximum consensus weight cap for automated reports.",
  );

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
    },
  });
};
