import { z } from "zod";
import { aggregatePlaceSnapshot } from "./consensus";
import { buildDirectionsUrl, formatDistanceKm, haversineKm } from "./geo";
import { BATAAN_OSM_CATALOG } from "./osm-catalog";
import { DAY_OF_WEEK_FULL_LABELS, formatHourLabel } from "./peak-hours";
import {
  getBoardSnapshot,
  getPlaceSnapshotBySlug,
  submitQueueReport,
} from "./store";
import {
  BATAAN_MUNICIPALITIES,
  OPERATIONAL_BLOCKER_LABELS,
  OPERATIONAL_BLOCKERS,
  PLACE_CATEGORIES,
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  QUEUE_STATUSES,
  submitReportSchema,
} from "./types";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const searchQueuesArgsSchema = z.object({
  query: z.string().trim().max(100).optional().default(""),
  municipality: z.enum(BATAAN_MUNICIPALITIES).optional(),
  category: z.enum(PLACE_CATEGORIES).optional(),
  includeNearby: z.boolean().optional().default(false),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  limit: z.number().int().min(1).max(20).optional().default(10),
});

const getPlaceArgsSchema = z.object({
  slug: z.string().trim().min(2).max(120),
});

export const MCP_TOOLS = [
  {
    name: "search_queues",
    description:
      "Search live queue lengths and operational advisories across Bataan clinics, pharmacies, hospitals, government agencies (SSS, LTO, PSA, NBI, Police Clearance), municipal/barangay halls, banks, groceries, fast food, transport hubs, and pop-up releases. Supports service keywords, optional OpenStreetMap nearby catalog expansion, and lat/lng proximity sorting.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Optional keyword such as rabies, nbi, police clearance, sss, bpi, mercury drug, ayuda, or barangay name",
        },
        municipality: {
          type: "string",
          enum: [...BATAAN_MUNICIPALITIES],
        },
        category: {
          type: "string",
          enum: [...PLACE_CATEGORIES],
        },
        includeNearby: {
          type: "boolean",
          description:
            "Set true to also search the full OpenStreetMap Bataan establishment catalog (banks, pharmacies, clinics, groceries, fast food, transport hubs, barangay halls)",
        },
        lat: {
          type: "number",
          description: "Optional latitude for nearest-first sorting",
        },
        lng: {
          type: "number",
          description: "Optional longitude for nearest-first sorting",
        },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
      },
    },
  },
  {
    name: "get_place_status",
    description:
      "Get the full live queue status, operational blockers, recent crowd notes, hours, and Google Maps link for a specific Bataan place slug.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: {
          type: "string",
          description: "Place slug returned by search_queues",
        },
      },
    },
  },
  {
    name: "report_queue_status",
    description:
      "Submit a live queue status update on behalf of a citizen currently on-site. Guarded by 30-minute per-device cooldown, CGNAT subnet burst down-weighting, and a 0.75 agent consensus weight cap.",
    inputSchema: {
      type: "object",
      required: ["placeId", "status", "clientToken"],
      properties: {
        placeId: { type: "string", description: "Target place slug or ID" },
        status: { type: "string", enum: [...QUEUE_STATUSES] },
        blockers: {
          type: "array",
          items: { type: "string", enum: [...OPERATIONAL_BLOCKERS] },
          maxItems: 5,
        },
        note: { type: "string", maxLength: 140 },
        clientToken: {
          type: "string",
          minLength: 8,
          maxLength: 128,
          description: "Stable per-user pseudonymous token (never raw PII)",
        },
      },
    },
  },
] as const;

export async function handleMcpRequest(
  req: JsonRpcRequest,
  rawIp: string,
  origin: string,
): Promise<JsonRpcResponse> {
  const id = req.id ?? null;

  if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
    };
  }

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: {
          name: "crowdq-ph",
          version: "1.0.0",
        },
      },
    };
  }

  if (req.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS },
    };
  }

  if (req.method === "tools/call") {
    const toolName =
      typeof req.params?.name === "string" ? req.params.name : "";
    const args = (req.params?.arguments ?? {}) as Record<string, unknown>;

    if (toolName === "search_queues") {
      const parsed = searchQueuesArgsSchema.safeParse(args);
      if (!parsed.success) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Invalid search_queues arguments." },
        };
      }

      const board = await getBoardSnapshot();
      const shouldIncludeOsm =
        parsed.data.includeNearby ||
        parsed.data.category === "bank" ||
        parsed.data.category === "retail_food" ||
        parsed.data.category === "transport";
      const activeIds = new Set(board.places.map((item) => item.place.id));
      const candidatePool = shouldIncludeOsm
        ? [
            ...board.places,
            ...BATAAN_OSM_CATALOG.filter((p) => !activeIds.has(p.id)).map((p) =>
              aggregatePlaceSnapshot(p, [], board.generatedAtMs),
            ),
          ]
        : board.places;
      const terms = parsed.data.query
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

      const matches = candidatePool
        .filter((item) => {
          if (
            parsed.data.municipality &&
            item.place.municipality !== parsed.data.municipality
          ) {
            return false;
          }
          if (
            parsed.data.category &&
            item.place.category !== parsed.data.category
          ) {
            return false;
          }
          if (terms.length === 0) {
            return true;
          }
          const haystack = [
            item.place.name,
            item.place.municipality,
            item.place.address,
            PLACE_CATEGORY_LABELS[item.place.category],
            ...item.place.tags,
            item.latestNote ?? "",
          ]
            .join(" ")
            .toLowerCase();
          return terms.every((term) => haystack.includes(term));
        })
        .map((item) => {
          const distanceKm =
            typeof parsed.data.lat === "number" &&
            typeof parsed.data.lng === "number" &&
            typeof item.place.lat === "number" &&
            typeof item.place.lng === "number"
              ? haversineKm(
                  parsed.data.lat,
                  parsed.data.lng,
                  item.place.lat,
                  item.place.lng,
                )
              : null;
          return { item, distanceKm };
        });

      if (
        typeof parsed.data.lat === "number" &&
        typeof parsed.data.lng === "number"
      ) {
        matches.sort(
          (a, b) =>
            (a.distanceKm ?? Number.POSITIVE_INFINITY) -
            (b.distanceKm ?? Number.POSITIVE_INFINITY),
        );
      }

      const results = matches
        .slice(0, parsed.data.limit)
        .map(({ item, distanceKm }) => ({
          slug: item.place.slug,
          name: item.place.name,
          municipality: item.place.municipality,
          category: PLACE_CATEGORY_LABELS[item.place.category],
          status: item.resolvedStatus,
          statusLabel: QUEUE_STATUS_META[item.resolvedStatus].label,
          activeReportCount: item.activeReportCount,
          isDisputed: item.isDisputed,
          advisories: item.activeBlockers.map(
            (b) => OPERATIONAL_BLOCKER_LABELS[b],
          ),
          latestNote: item.latestNote,
          distance: distanceKm !== null ? formatDistanceKm(distanceKm) : null,
          url: `${origin}/place/${item.place.slug}`,
          directionsUrl: buildDirectionsUrl(item.place),
        }));

      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  generatedAt: new Date(board.generatedAtMs).toISOString(),
                  count: results.length,
                  results,
                },
                null,
                2,
              ),
            },
          ],
        },
      };
    }

    if (toolName === "get_place_status") {
      const parsed = getPlaceArgsSchema.safeParse(args);
      if (!parsed.success) {
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32602,
            message: "Invalid get_place_status arguments.",
          },
        };
      }

      const found = await getPlaceSnapshotBySlug(parsed.data.slug);
      if (!found) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: `Location "${parsed.data.slug}" not found.`,
              },
            ],
          },
        };
      }

      const peakHoursSummary =
        found.peakHours && found.peakHours.totalSampleCount > 0
          ? {
              totalSampleCount: found.peakHours.totalSampleCount,
              windowDays: found.peakHours.windowDays,
              busiestHour: found.peakHours.busiestHour
                ? {
                    hourLabel: formatHourLabel(
                      found.peakHours.busiestHour.hour,
                    ),
                    typicalStatus: found.peakHours.busiestHour.typicalStatus,
                    sampleCount: found.peakHours.busiestHour.sampleCount,
                  }
                : null,
              currentTimeInsight:
                found.peakHours.currentSlotInsight.scope === "none"
                  ? "No past data available yet for this time of day."
                  : {
                      scope: found.peakHours.currentSlotInsight.scope,
                      day: DAY_OF_WEEK_FULL_LABELS[
                        found.peakHours.currentSlotInsight.dayOfWeek
                      ],
                      hourLabel: formatHourLabel(
                        found.peakHours.currentSlotInsight.hour,
                      ),
                      typicalStatus:
                        found.peakHours.currentSlotInsight.typicalStatus,
                      sampleCount:
                        found.peakHours.currentSlotInsight.sampleCount,
                    },
            }
          : {
              totalSampleCount: 0,
              note: "No peak hours data available yet.",
            };

      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  slug: found.place.slug,
                  name: found.place.name,
                  municipality: found.place.municipality,
                  address: found.place.address,
                  typicalHours: found.place.typicalHours,
                  status: found.resolvedStatus,
                  statusLabel: QUEUE_STATUS_META[found.resolvedStatus].label,
                  activeReportCount: found.activeReportCount,
                  isDisputed: found.isDisputed,
                  advisories: found.activeBlockers.map(
                    (b) => OPERATIONAL_BLOCKER_LABELS[b],
                  ),
                  recentReports: found.recentReports,
                  peakHours: peakHoursSummary,
                  url: `${origin}/place/${found.place.slug}`,
                  directionsUrl: buildDirectionsUrl(found.place),
                },
                null,
                2,
              ),
            },
          ],
        },
      };
    }

    if (toolName === "report_queue_status") {
      const parsed = submitReportSchema.safeParse(args);
      if (!parsed.success) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: "Invalid report payload. Provide placeId, valid status, and clientToken (min 8 chars).",
              },
            ],
          },
        };
      }

      const outcome = await submitQueueReport(
        parsed.data,
        rawIp,
        Date.now(),
        "mcp",
      );
      if (!outcome.ok) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: outcome.message }],
          },
        };
      }

      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                ok: true,
                reportId: outcome.reportId,
                guardrail:
                  "Accepted with MCP agent weight cap (max 0.75) and 30m cooldown.",
              }),
            },
          ],
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unknown tool: ${toolName}` },
    };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Unsupported MCP method: ${req.method}` },
  };
}
