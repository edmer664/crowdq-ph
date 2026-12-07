import type { APIRoute } from "astro";
import { getBoardSnapshot } from "@/domain/store";
import {
  OPERATIONAL_BLOCKER_LABELS,
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
} from "@/domain/types";

export const GET: APIRoute = async ({ url }) => {
  const snapshot = await getBoardSnapshot();
  const origin = url.origin;

  const lines: string[] = [
    "# CrowdQ PH — Full Bataan Live Queue Directory",
    "",
    `Generated: ${new Date(snapshot.generatedAtMs).toISOString()}`,
    `Active reports (last 90m): ${snapshot.totalActiveReports}`,
    "",
  ];

  for (const item of snapshot.places) {
    const status = QUEUE_STATUS_META[item.resolvedStatus].label;
    const blockers = item.activeBlockers
      .map((b) => OPERATIONAL_BLOCKER_LABELS[b])
      .join(", ");
    lines.push(`## ${item.place.name}`);
    lines.push(`- Slug: ${item.place.slug}`);
    lines.push(`- URL: ${origin}/place/${item.place.slug}`);
    lines.push(`- Town: ${item.place.municipality}, Bataan`);
    lines.push(`- Category: ${PLACE_CATEGORY_LABELS[item.place.category]}`);
    lines.push(
      `- Status: ${status} (${item.activeReportCount} active reports)`,
    );
    if (blockers) {
      lines.push(`- Advisories: ${blockers}`);
    }
    if (item.latestNote) {
      lines.push(`- Latest note: "${item.latestNote}"`);
    }
    lines.push(`- Hours: ${item.place.typicalHours}`);
    if (item.place.tags.length > 0) {
      lines.push(`- Services: ${item.place.tags.join(", ")}`);
    }
    lines.push("");
  }

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
    },
  });
};
