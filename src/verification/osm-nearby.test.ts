import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  checkDailyOsmPromotionCap,
  DAILY_OSM_PROMOTION_LIMIT,
  DAILY_SUBNET_OSM_PROMOTION_LIMIT,
} from "@/domain/anti-abuse";
import { BATAAN_SEED_PLACES } from "@/domain/bataan-seed";
import {
  isCommunityPlaceVerified,
  normalizePlaceKey,
} from "@/domain/consensus";
import { handleMcpRequest } from "@/domain/mcp-handler";
import {
  BATAAN_OSM_CATALOG,
  findOsmCatalogPlaceByIdOrSlug,
} from "@/domain/osm-catalog";
import {
  getBoardSnapshot,
  getPlaceSnapshotBySlug,
  submitQueueReport,
} from "@/domain/store";
import {
  BATAAN_MUNICIPALITIES,
  PLACE_CATEGORIES,
  type Place,
} from "@/domain/types";

const LOCAL_STORE_PATH = join(process.cwd(), ".crowdq-local-store.json");

function cleanupLocalStore() {
  if (existsSync(LOCAL_STORE_PATH)) {
    unlinkSync(LOCAL_STORE_PATH);
  }
}

describe("Formal Verification: OpenStreetMap Bataan Catalog & Dynamic Promotion", () => {
  beforeEach(() => {
    cleanupLocalStore();
  });

  afterAll(() => {
    cleanupLocalStore();
  });

  it("enforces strict integrity invariants on every Bataan OSM catalog entry", () => {
    expect(BATAAN_OSM_CATALOG.length).toBeGreaterThan(100);

    const validTowns = new Set<string>(BATAAN_MUNICIPALITIES);
    const validCategories = new Set<string>(PLACE_CATEGORIES);
    const seenIds = new Set<string>();
    const seenSlugs = new Set<string>();
    const seedKeys = new Set(
      BATAAN_SEED_PLACES.map((p) => normalizePlaceKey(p.name, p.municipality)),
    );

    for (const place of BATAAN_OSM_CATALOG) {
      expect(place.id.startsWith("osm-")).toBe(true);
      expect(place.slug.length).toBeLessThanOrEqual(120);
      expect(place.name.length).toBeGreaterThanOrEqual(3);
      expect(validTowns.has(place.municipality)).toBe(true);
      expect(validCategories.has(place.category)).toBe(true);
      expect(place.source).toBe("osm");
      expect(place.isVerified).toBe(true);
      expect(typeof place.lat).toBe("number");
      expect(typeof place.lng).toBe("number");
      expect(place.lat!).toBeGreaterThanOrEqual(14.37);
      expect(place.lat!).toBeLessThanOrEqual(14.94);
      expect(place.lng!).toBeGreaterThanOrEqual(120.23);
      expect(place.lng!).toBeLessThanOrEqual(120.64);
      expect(seenIds.has(place.id)).toBe(false);
      expect(seenSlugs.has(place.slug)).toBe(false);
      expect(
        seedKeys.has(normalizePlaceKey(place.name, place.municipality)),
      ).toBe(false);
      expect(place.name.toLowerCase()).not.toContain("subic");
      expect(place.name.toLowerCase()).not.toContain("olongapo");

      seenIds.add(place.id);
      seenSlugs.add(place.slug);
    }
  });

  it("always treats OSM-sourced places as verified without community corroboration", () => {
    for (const place of BATAAN_OSM_CATALOG.slice(0, 25)) {
      expect(isCommunityPlaceVerified(place, [])).toBe(true);
    }
  });

  it("enforces daily per-device and per-subnet OSM promotion caps across arbitrary histories", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 0, max: 20 }),
        (devicePromotionsToday, otherSubnetPromotionsToday) => {
          const nowMs = Date.UTC(2026, 5, 10, 8, 0, 0);
          const basePlace = BATAAN_OSM_CATALOG[0];
          const existing: Place[] = [];

          for (let i = 0; i < devicePromotionsToday; i += 1) {
            existing.push({
              ...basePlace,
              id: `osm-n-dev-${i}`,
              slug: `osm-n-dev-${i}`,
              source: "osm",
              createdByHash: "device-a",
              createdBySubnetHash: "subnet-1",
              createdAtMs: nowMs - i * 1000,
            });
          }

          for (let i = 0; i < otherSubnetPromotionsToday; i += 1) {
            existing.push({
              ...basePlace,
              id: `osm-n-sub-${i}`,
              slug: `osm-n-sub-${i}`,
              source: "osm",
              createdByHash: `other-device-${i}`,
              createdBySubnetHash: "subnet-1",
              createdAtMs: nowMs - i * 1000,
            });
          }

          const result = checkDailyOsmPromotionCap(
            existing,
            "device-a",
            nowMs,
            "subnet-1",
          );
          const expectedAllowed =
            devicePromotionsToday < DAILY_OSM_PROMOTION_LIMIT &&
            devicePromotionsToday + otherSubnetPromotionsToday <
              DAILY_SUBNET_OSM_PROMOTION_LIMIT;
          expect(result.allowed).toBe(expectedAllowed);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("resolves unpromoted OSM slugs via getPlaceSnapshotBySlug and promotes idempotently on report", async () => {
    const sample = BATAAN_OSM_CATALOG[0];
    expect(findOsmCatalogPlaceByIdOrSlug(sample.id)?.id).toBe(sample.id);

    const before = await getPlaceSnapshotBySlug(sample.slug, Date.now());
    expect(before).not.toBeNull();
    expect(before?.place.id).toBe(sample.id);
    expect(before?.resolvedStatus).toBe("no_recent");
    expect(before?.activeReportCount).toBe(0);

    const nowMs = Date.now();
    const first = await submitQueueReport(
      {
        placeId: sample.id,
        status: "moderate",
        blockers: [],
        note: "10 people ahead",
        clientToken: "device-token-alpha-001",
      },
      "203.177.12.10",
      nowMs,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }

    const promotedMatches = first.snapshot.places.filter(
      (item) => item.place.id === sample.id,
    );
    expect(promotedMatches.length).toBe(1);
    expect(promotedMatches[0].place.source).toBe("osm");
    expect(promotedMatches[0].place.lat).toBe(sample.lat);
    expect(promotedMatches[0].place.lng).toBe(sample.lng);
    expect(promotedMatches[0].resolvedStatus).toBe("moderate");

    const second = await submitQueueReport(
      {
        placeId: sample.id,
        status: "long",
        blockers: [],
        note: "Line grew",
        clientToken: "device-token-beta-002",
      },
      "112.198.45.22",
      nowMs + 5000,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }

    const afterSecond = second.snapshot.places.filter(
      (item) => item.place.id === sample.id,
    );
    expect(afterSecond.length).toBe(1);
    expect(afterSecond[0].activeReportCount).toBe(2);

    const spoofed = await submitQueueReport(
      {
        placeId: "osm-n-999999999999",
        status: "short",
        blockers: [],
        note: "",
        clientToken: "device-token-gamma-003",
      },
      "112.198.45.25",
      nowMs + 6000,
    );
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok) {
      expect(spoofed.code).toBe("NOT_FOUND");
    }

    const board = await getBoardSnapshot(nowMs + 7000);
    expect(board.places.some((item) => item.place.id === sample.id)).toBe(true);
  });

  it("exposes OSM nearby establishments in MCP search_queues when includeNearby is true", async () => {
    const bankPlace = BATAAN_OSM_CATALOG.find((p) => p.category === "bank");
    expect(bankPlace).toBeDefined();
    if (!bankPlace) {
      return;
    }

    const res = await handleMcpRequest(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "search_queues",
          arguments: {
            category: "bank",
            includeNearby: true,
            limit: 5,
          },
        },
      },
      "https://crowdq.ph",
      "127.0.0.1",
    );

    expect(res.error).toBeUndefined();
    const content = (
      res.result as { content: Array<{ type: string; text: string }> }
    ).content[0].text;
    const parsed = JSON.parse(content) as {
      count: number;
      results: Array<{ slug: string }>;
    };
    expect(parsed.count).toBeGreaterThan(0);
    expect(parsed.results.some((r) => r.slug.startsWith("osm-"))).toBe(true);
  });
});
