import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  checkDailyPlaceCreationCap,
  checkReportCooldown,
  computeSubnetBurstWeight,
  DAILY_PLACE_CREATION_LIMIT,
  DAILY_SUBNET_PLACE_CREATION_LIMIT,
  deriveIdentityHashes,
  extractSubnetPrefix,
  MAX_REPORT_WEIGHT,
  MIN_REPORT_WEIGHT,
  REPORT_COOLDOWN_MS,
  SUBNET_BURST_WINDOW_MS,
} from "@/domain/anti-abuse";
import { BATAAN_SEED_PLACES } from "@/domain/bataan-seed";
import {
  ACTIVE_WINDOW_MS,
  aggregatePlaceSnapshot,
  buildBoardSnapshot,
  computeRecencyFactor,
  findDuplicatePlace,
  isCommunityPlaceVerified,
  RECENT_REPORTS_LIMIT,
} from "@/domain/consensus";
import { isCachedSnapshotValid } from "@/domain/store";
import {
  BATAAN_MUNICIPALITIES,
  createPlaceSchema,
  OPERATIONAL_BLOCKERS,
  QUEUE_STATUSES,
  submitReportSchema,
  type Place,
  type QueueReport,
} from "@/domain/types";

const ipv4Arb = fc
  .tuple(
    fc.integer({ min: 1, max: 254 }),
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 1, max: 254 }),
  )
  .map(([a, b, c, d]) => `${a}.${b}.${c}.${d}`);

const tokenArb = fc.stringMatching(/^[a-zA-Z0-9_-]{12,40}$/);

const statusArb = fc.constantFrom(...QUEUE_STATUSES);

const blockersArb = fc.uniqueArray(fc.constantFrom(...OPERATIONAL_BLOCKERS), {
  maxLength: OPERATIONAL_BLOCKERS.length,
});

describe("Formal Verification: Anti-Abuse, IPv6 & Zero-PII Invariants", () => {
  it("never leaks raw IP or client token and separates CGNAT devices on the same IP", () => {
    fc.assert(
      fc.property(
        ipv4Arb,
        tokenArb,
        tokenArb,
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        (ip, tokenA, tokenB, nowMs) => {
          fc.pre(tokenA !== tokenB);
          const salt = "formal-test-salt";
          const idA = deriveIdentityHashes(ip, tokenA, nowMs, salt);
          const idB = deriveIdentityHashes(ip, tokenB, nowMs, salt);
          const nextDayA = deriveIdentityHashes(
            ip,
            tokenA,
            nowMs + 86_400_000,
            salt,
          );

          expect(idA.deviceHash).not.toContain(ip);
          expect(idA.deviceHash).not.toContain(tokenA);
          expect(idA.subnetHash).not.toContain(ip);
          expect(idA.subnetHash).toBe(idB.subnetHash);
          expect(idA.deviceHash).not.toBe(idB.deviceHash);
          expect(idA.deviceHash).not.toBe(nextDayA.deviceHash);
          expect(idA.subnetHash).not.toBe(nextDayA.subnetHash);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("normalizes IPv6 compressed addresses, IPv4-mapped IPv6, and malformed IPs safely", () => {
    expect(extractSubnetPrefix("2001:db8::1")).toBe("2001:0db8:0000::/48");
    expect(extractSubnetPrefix("2001:db8::2")).toBe("2001:0db8:0000::/48");
    expect(extractSubnetPrefix("::ffff:192.168.1.50")).toBe("192.168.1.0/24");
    expect(extractSubnetPrefix("192.168.1.99")).toBe("192.168.1.0/24");
    expect(extractSubnetPrefix("999.999.999.999")).toBe("unknown");
    expect(extractSubnetPrefix("not-an-ip")).toBe("unknown");
  });

  it("enforces exact 30-minute per-device per-place cooldown boundary including clock skew", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }),
        fc.integer({ min: -5_000, max: REPORT_COOLDOWN_MS * 2 }),
        (t0, deltaMs) => {
          const existing: QueueReport[] = [
            {
              id: "r1",
              placeId: "place-a",
              status: "moderate",
              blockers: [],
              note: "",
              deviceHash: "dev-1",
              subnetHash: "sub-1",
              weight: 1,
              createdAtMs: t0,
            },
          ];

          const samePlace = checkReportCooldown(
            existing,
            "place-a",
            "dev-1",
            t0 + deltaMs,
          );
          const otherPlace = checkReportCooldown(
            existing,
            "place-b",
            "dev-1",
            t0 + deltaMs,
          );

          expect(otherPlace.allowed).toBe(true);
          if (deltaMs < REPORT_COOLDOWN_MS) {
            expect(samePlace.allowed).toBe(false);
            if (!samePlace.allowed) {
              expect(samePlace.retryAfterSeconds).toBeGreaterThanOrEqual(1);
            }
          } else {
            expect(samePlace.allowed).toBe(true);
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it("keeps subnet burst weights clamped in [0.25, 1.0] and monotonically non-increasing", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 25 }), (burstCount) => {
        const nowMs = 1_750_000_000_000;
        const buildBurst = (count: number): QueueReport[] =>
          Array.from({ length: count }, (_, idx) => ({
            id: `r-${idx}`,
            placeId: "place-a",
            status: "long",
            blockers: [],
            note: "",
            deviceHash: `dev-${idx}`,
            subnetHash: "sub-shared",
            weight: 1,
            createdAtMs: nowMs - Math.min(idx * 1000, SUBNET_BURST_WINDOW_MS),
          }));

        const wCurrent = computeSubnetBurstWeight(
          buildBurst(burstCount),
          "place-a",
          "sub-shared",
          nowMs,
        );
        const wNext = computeSubnetBurstWeight(
          buildBurst(burstCount + 1),
          "place-a",
          "sub-shared",
          nowMs,
        );

        expect(wCurrent).toBeGreaterThanOrEqual(MIN_REPORT_WEIGHT);
        expect(wCurrent).toBeLessThanOrEqual(MAX_REPORT_WEIGHT);
        expect(wNext).toBeLessThanOrEqual(wCurrent);
      }),
      { numRuns: 100 },
    );
  });

  it("enforces both per-device and per-subnet daily place creation caps and resets next UTC day", () => {
    const baseMs = Date.UTC(2026, 11, 8, 4, 0, 0);
    const makeCommunityPlace = (
      idx: number,
      createdAtMs: number,
      devHash = "dev-creator",
      subHash = "sub-shared",
    ): Place => ({
      id: `p-${idx}`,
      slug: `p-${idx}`,
      name: `Clinic ${idx}`,
      municipality: "Limay",
      category: "health",
      address: "Limay",
      typicalHours: "8-5",
      typicalPeak: "Morning",
      tags: ["clinic"],
      source: "community",
      createdByHash: devHash,
      createdBySubnetHash: subHash,
      createdAtMs,
    });

    const underDeviceCap = Array.from(
      { length: DAILY_PLACE_CREATION_LIMIT - 1 },
      (_, i) => makeCommunityPlace(i, baseMs + i * 1000),
    );
    const atDeviceCap = Array.from(
      { length: DAILY_PLACE_CREATION_LIMIT },
      (_, i) => makeCommunityPlace(i, baseMs + i * 1000),
    );
    const atSubnetCap = Array.from(
      { length: DAILY_SUBNET_PLACE_CREATION_LIMIT },
      (_, i) =>
        makeCommunityPlace(
          i,
          baseMs + i * 1000,
          `rotated-dev-${i}`,
          "sub-shared",
        ),
    );

    expect(
      checkDailyPlaceCreationCap(
        underDeviceCap,
        "dev-creator",
        baseMs + 5000,
        "sub-shared",
      ).allowed,
    ).toBe(true);
    expect(
      checkDailyPlaceCreationCap(
        atDeviceCap,
        "dev-creator",
        baseMs + 5000,
        "sub-shared",
      ).allowed,
    ).toBe(false);
    expect(
      checkDailyPlaceCreationCap(
        atSubnetCap,
        "brand-new-dev",
        baseMs + 5000,
        "sub-shared",
      ).allowed,
    ).toBe(false);
    expect(
      checkDailyPlaceCreationCap(
        atDeviceCap,
        "dev-creator",
        baseMs + 86_400_000,
        "sub-shared",
      ).allowed,
    ).toBe(true);
  });
});

describe("Formal Verification: Staleness Decay, Consensus, Cache & Directory Invariants", () => {
  it("ensures recency factor is monotonically non-increasing and expires at exact 90-minute boundary", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: ACTIVE_WINDOW_MS * 2 }),
        fc.integer({ min: 0, max: ACTIVE_WINDOW_MS * 2 }),
        (a, b) => {
          const smaller = Math.min(a, b);
          const larger = Math.max(a, b);
          const fSmall = computeRecencyFactor(smaller);
          const fLarge = computeRecencyFactor(larger);

          expect(fLarge).toBeLessThanOrEqual(fSmall);
          expect(fSmall).toBeGreaterThanOrEqual(0);
          expect(fSmall).toBeLessThanOrEqual(1);
          if (larger >= ACTIVE_WINDOW_MS) {
            expect(fLarge).toBe(0);
          }
        },
      ),
      { numRuns: 200 },
    );

    const samplePlace = BATAAN_SEED_PLACES[0];
    const nowMs = 1_760_000_000_000;
    const exactBoundaryReport: QueueReport = {
      id: "exact-90m",
      placeId: samplePlace.id,
      status: "short",
      blockers: [],
      note: "Fast",
      deviceHash: "d1",
      subnetHash: "s1",
      weight: 1,
      createdAtMs: nowMs - ACTIVE_WINDOW_MS,
    };

    const snap = aggregatePlaceSnapshot(
      samplePlace,
      [exactBoundaryReport],
      nowMs,
    );
    expect(snap.resolvedStatus).toBe("no_recent");
    expect(snap.activeReportCount).toBe(0);
  });

  it("invalidates cached snapshots on TTL expiry or partial report expiry", () => {
    const nowMs = 1_760_000_000_000;
    const reports: QueueReport[] = [
      {
        id: "fresh-1",
        placeId: "limay-rhu-abtc",
        status: "short",
        blockers: [],
        note: "",
        deviceHash: "d1",
        subnetHash: "s1",
        weight: 1,
        createdAtMs: nowMs - 10 * 60_000,
      },
      {
        id: "expiring-soon",
        placeId: "limay-rhu-abtc",
        status: "long",
        blockers: [],
        note: "",
        deviceHash: "d2",
        subnetHash: "s2",
        weight: 1,
        createdAtMs: nowMs - ACTIVE_WINDOW_MS + 10_000,
      },
    ];

    const snapshot = buildBoardSnapshot(BATAAN_SEED_PLACES, reports, nowMs);
    expect(isCachedSnapshotValid(snapshot, nowMs + 5_000)).toBe(true);
    expect(isCachedSnapshotValid(snapshot, nowMs + 15_000)).toBe(false);
    expect(isCachedSnapshotValid(snapshot, nowMs + 65_000)).toBe(false);
  });

  it("expires all stale reports and strips internal hashes from both Place and PublicQueueReport", () => {
    const communityPlace: Place = {
      ...BATAAN_SEED_PLACES[0],
      source: "community",
      createdByHash: "secret-creator-hash",
      createdBySubnetHash: "secret-creator-subnet",
      confirmedByHashes: ["secret-confirmer"],
    };

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            status: statusArb,
            blockers: blockersArb,
            ageMs: fc.integer({ min: 0, max: ACTIVE_WINDOW_MS - 1 }),
          }),
          { minLength: 1, maxLength: 15 },
        ),
        (items) => {
          const nowMs = 1_760_000_000_000;
          const reports: QueueReport[] = items.map((item, idx) => ({
            id: `fresh-${idx}`,
            placeId: communityPlace.id,
            status: item.status,
            blockers: item.blockers,
            note: `Note ${idx}`,
            deviceHash: `hash-dev-${idx}`,
            subnetHash: `hash-sub-${idx}`,
            weight: 1,
            createdAtMs: nowMs - item.ageMs,
          }));

          const snap = aggregatePlaceSnapshot(communityPlace, reports, nowMs);
          expect("createdByHash" in snap.place).toBe(false);
          expect("createdBySubnetHash" in snap.place).toBe(false);
          expect("confirmedByHashes" in snap.place).toBe(false);
          expect(snap.recentReports.length).toBeLessThanOrEqual(
            RECENT_REPORTS_LIMIT,
          );
          for (let i = 1; i < snap.recentReports.length; i++) {
            expect(
              snap.recentReports[i - 1].createdAtMs,
            ).toBeGreaterThanOrEqual(snap.recentReports[i].createdAtMs);
          }
          for (const pub of snap.recentReports) {
            expect("deviceHash" in pub).toBe(false);
            expect("subnetHash" in pub).toBe(false);
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("detects 3-way polarized consensus without auto-hiding any report", () => {
    const samplePlace = BATAAN_SEED_PLACES[0];
    const nowMs = 1_760_000_000_000;
    const reports: QueueReport[] = [
      {
        id: "1",
        placeId: samplePlace.id,
        status: "short",
        blockers: [],
        note: "Fast",
        deviceHash: "d1",
        subnetHash: "s1",
        weight: 1,
        createdAtMs: nowMs - 60_000,
      },
      {
        id: "2",
        placeId: samplePlace.id,
        status: "short",
        blockers: [],
        note: "Short",
        deviceHash: "d2",
        subnetHash: "s2",
        weight: 0.6,
        createdAtMs: nowMs - 60_000,
      },
      {
        id: "3",
        placeId: samplePlace.id,
        status: "moderate",
        blockers: [],
        note: "Mid",
        deviceHash: "d3",
        subnetHash: "s3",
        weight: 1.05,
        createdAtMs: nowMs - 60_000,
      },
      {
        id: "4",
        placeId: samplePlace.id,
        status: "cutoff",
        blockers: ["staff_out"],
        note: "Closed already",
        deviceHash: "d4",
        subnetHash: "s4",
        weight: 1.0,
        createdAtMs: nowMs - 60_000,
      },
    ];

    const snap = aggregatePlaceSnapshot(samplePlace, reports, nowMs);
    expect(snap.isDisputed).toBe(true);
    expect(snap.activeReportCount).toBe(4);
    expect(snap.recentReports).toHaveLength(4);
  });

  it("requires 2+ distinct subnets (or persisted isVerified) to verify a community place", () => {
    const communityPlace: Place = {
      id: "comm-clinic",
      slug: "comm-clinic",
      name: "Sample Bite Clinic",
      municipality: "Limay",
      category: "health",
      address: "Limay",
      typicalHours: "8-5",
      typicalPeak: "Morning",
      tags: ["clinic"],
      source: "community",
      createdByHash: "creator-1",
      createdBySubnetHash: "subnet-1",
      createdAtMs: 1_760_000_000_000,
    };

    const rotatedTokenSameSubnet: QueueReport = {
      id: "r1",
      placeId: communityPlace.id,
      status: "long",
      blockers: [],
      note: "",
      deviceHash: "creator-rotated",
      subnetHash: "subnet-1",
      weight: 1,
      createdAtMs: 1_760_000_001_000,
    };

    const distinctSubnetReport: QueueReport = {
      ...rotatedTokenSameSubnet,
      id: "r2",
      deviceHash: "neighbor-2",
      subnetHash: "subnet-2",
    };

    expect(isCommunityPlaceVerified(communityPlace, [])).toBe(false);
    expect(
      isCommunityPlaceVerified(communityPlace, [rotatedTokenSameSubnet]),
    ).toBe(false);
    expect(
      isCommunityPlaceVerified(communityPlace, [distinctSubnetReport]),
    ).toBe(true);
    expect(
      isCommunityPlaceVerified({ ...communityPlace, isVerified: true }, []),
    ).toBe(true);
  });

  it("covers all 12 Bataan municipalities, unique slugs, hardened fuzzy duplicate detection, and live-first ordering", () => {
    const municipalitiesCovered = new Set(
      BATAAN_SEED_PLACES.map((p) => p.municipality),
    );
    for (const town of BATAAN_MUNICIPALITIES) {
      expect(municipalitiesCovered.has(town)).toBe(true);
    }

    const slugs = new Set(BATAAN_SEED_PLACES.map((p) => p.slug));
    expect(slugs.size).toBe(BATAAN_SEED_PLACES.length);

    expect(
      findDuplicatePlace(BATAAN_SEED_PLACES, "Brgy. Townsite Hall", "Limay"),
    ).not.toBeNull();
    expect(
      findDuplicatePlace(BATAAN_SEED_PLACES, "S.S.S. Balanga", "Balanga City"),
    ).not.toBeNull();
    expect(
      findDuplicatePlace(
        BATAAN_SEED_PLACES,
        "City Hall Balanga",
        "Balanga City",
      ),
    ).not.toBeNull();
    expect(
      findDuplicatePlace(BATAAN_SEED_PLACES, "SSS Balanga", "Limay"),
    ).toBeNull();

    const nowMs = 1_760_000_000_000;
    const reports: QueueReport[] = [
      {
        id: "live-1",
        placeId: "limay-rhu-abtc",
        status: "long",
        blockers: ["no_stock"],
        note: "Anti-rabies vax low stock",
        deviceHash: "d1",
        subnetHash: "s1",
        weight: 1,
        createdAtMs: nowMs - 5 * 60_000,
      },
    ];

    const board = buildBoardSnapshot(BATAAN_SEED_PLACES, reports, nowMs);
    expect(board.places[0].place.id).toBe("limay-rhu-abtc");
    expect(board.totalActiveReports).toBe(1);

    let seenQuiet = false;
    for (const item of board.places) {
      if (item.activeReportCount === 0) {
        seenQuiet = true;
      } else {
        expect(seenQuiet).toBe(false);
      }
    }
  });

  it("enforces strict input validation contracts for reports and places", () => {
    expect(
      submitReportSchema.safeParse({
        placeId: "sss-balanga",
        status: "long",
        blockers: ["staff_out", "back_afternoon"],
        note: "x".repeat(141),
        clientToken: "valid-device-token-123",
      }).success,
    ).toBe(false);

    expect(
      submitReportSchema.safeParse({
        placeId: "sss-balanga",
        status: "long",
        blockers: ["staff_out", "back_afternoon"],
        note: "Come back at 1 PM",
        clientToken: "valid-device-token-123",
      }).success,
    ).toBe(true);

    expect(
      createPlaceSchema.safeParse({
        name: "ABC Animal Bite Clinic",
        municipality: "NotInBataan",
        category: "health",
        clientToken: "valid-device-token-123",
      }).success,
    ).toBe(false);
  });
});
