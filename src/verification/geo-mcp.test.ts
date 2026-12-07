import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BATAAN_SEED_PLACES } from "@/domain/bataan-seed";
import {
  buildDirectionsUrl,
  formatDistanceKm,
  haversineKm,
} from "@/domain/geo";
import { handleMcpRequest } from "@/domain/mcp-handler";

describe("Formal Verification: Geo Distance, Service Tags & Guarded MCP Invariants", () => {
  it("satisfies metric identity, symmetry, and bounds for haversineKm and valid Bataan seed coordinates", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -89, max: 89, noNaN: true }),
        fc.double({ min: -179, max: 179, noNaN: true }),
        fc.double({ min: -89, max: 89, noNaN: true }),
        fc.double({ min: -179, max: 179, noNaN: true }),
        (latA, lngA, latB, lngB) => {
          expect(haversineKm(latA, lngA, latA, lngA)).toBeCloseTo(0, 9);
          const dAB = haversineKm(latA, lngA, latB, lngB);
          const dBA = haversineKm(latB, lngB, latA, lngA);
          expect(dAB).toBeGreaterThanOrEqual(0);
          expect(dAB).toBeLessThanOrEqual(20_050);
          expect(Math.abs(dAB - dBA)).toBeLessThan(1e-6);
        },
      ),
      { numRuns: 150 },
    );

    expect(formatDistanceKm(0.42)).toBe("400 m");
    expect(formatDistanceKm(3.46)).toBe("3.5 km");

    for (const place of BATAAN_SEED_PLACES) {
      expect(place.tags.length).toBeGreaterThan(0);
      expect(place.lat).toBeGreaterThanOrEqual(14.3);
      expect(place.lat).toBeLessThanOrEqual(15.0);
      expect(place.lng).toBeGreaterThanOrEqual(120.2);
      expect(place.lng).toBeLessThanOrEqual(120.7);
      expect(buildDirectionsUrl(place)).toContain("google.com/maps");
    }
  });

  it("serves valid JSON-RPC 2.0 MCP tools, intent search, proximity sort, and write guardrails", async () => {
    const init = await handleMcpRequest(
      { jsonrpc: "2.0", id: 1, method: "initialize" },
      "127.0.0.1",
      "https://crowdq-ph.netlify.app",
    );
    expect(init.error).toBeUndefined();
    expect(init.result).toBeDefined();

    const list = await handleMcpRequest(
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      "127.0.0.1",
      "https://crowdq-ph.netlify.app",
    );
    const tools = (list.result as { tools: { name: string }[] }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      "search_queues",
      "get_place_status",
      "report_queue_status",
    ]);

    const searchPolice = await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "search_queues",
          arguments: { query: "police clearance", lat: 14.5625, lng: 120.5988 },
        },
      },
      "127.0.0.1",
      "https://crowdq-ph.netlify.app",
    );
    const searchPayload = JSON.parse(
      (searchPolice.result as { content: { text: string }[] }).content[0].text,
    ) as {
      count: number;
      results: { slug: string; distance: string | null }[];
    };
    expect(searchPayload.count).toBeGreaterThanOrEqual(1);
    expect(searchPayload.results[0].slug).toBe("police-clearance-balanga");
    expect(searchPayload.results[0].distance).not.toBeNull();

    const invalidWrite = await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "report_queue_status",
          arguments: {
            placeId: "sss-balanga",
            status: "long",
            clientToken: "short",
          },
        },
      },
      "127.0.0.1",
      "https://crowdq-ph.netlify.app",
    );
    expect((invalidWrite.result as { isError?: boolean }).isError).toBe(true);
  });
});
