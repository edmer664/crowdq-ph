import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BLOCKER_ICON_MAP,
  CATEGORY_ICON_MAP,
  CATEGORY_TONE_CLASS,
  STATUS_ICON_MAP,
  STATUS_METER_LEVEL,
} from "@/components/visual-cues";
import { BATAAN_SEED_PLACES } from "@/domain/bataan-seed";
import { buildBoardSnapshot } from "@/domain/consensus";
import {
  buildLandingBoardHref,
  computeCoverageStats,
  selectFeaturedPlaces,
} from "@/domain/landing";
import {
  BATAAN_MUNICIPALITIES,
  OPERATIONAL_BLOCKERS,
  PLACE_CATEGORIES,
  QUEUE_STATUSES,
  type BoardSnapshot,
  type PlaceSnapshot,
  type ResolvedQueueStatus,
} from "@/domain/types";

const ROOT = resolve(process.cwd());
const FORBIDDEN_LOGO_COLORS = [
  "#166534",
  "#86EFAC",
  "#DCFCE7",
  "#B45309",
  "#F59E0B",
  "#FCD34D",
  "#FEF3C7",
  "#B91C1C",
  "#FCA5A5",
  "#FEE2E2",
];

const placeSnapshotArb: fc.Arbitrary<PlaceSnapshot> = fc
  .record({
    id: fc.stringMatching(/^[a-z0-9-]{4,24}$/),
    name: fc.string({ minLength: 3, maxLength: 48 }),
    municipality: fc.constantFrom(...BATAAN_MUNICIPALITIES),
    category: fc.constantFrom(...PLACE_CATEGORIES),
    activeReportCount: fc.integer({ min: 0, max: 25 }),
    status: fc.constantFrom(...QUEUE_STATUSES),
    lastReportedAtMs: fc.integer({
      min: 1_700_000_000_000,
      max: 1_800_000_000_000,
    }),
  })
  .map((rec) => ({
    place: {
      id: rec.id,
      slug: rec.id,
      name: rec.name,
      municipality: rec.municipality,
      category: rec.category,
      address: `${rec.municipality}, Bataan`,
      typicalHours: "Mon–Fri 8:00 AM – 5:00 PM",
      typicalPeak: "8:00 AM – 11:00 AM",
      tags: [rec.category],
      source: "seeded",
      createdAtMs: 1_700_000_000_000,
    },
    resolvedStatus: rec.activeReportCount > 0 ? rec.status : "no_recent",
    activeReportCount: rec.activeReportCount,
    isDisputed: false,
    isCommunityUnverified: false,
    activeBlockers: [],
    latestNote: null,
    lastReportedAtMs: rec.activeReportCount > 0 ? rec.lastReportedAtMs : null,
    recentReports: [],
  }));

describe("Formal Verification: Brand Logo & Design Guardrails", () => {
  const iconSvg = readFileSync(resolve(ROOT, "public/icon.svg"), "utf8");
  const logoMarkSvg = readFileSync(
    resolve(ROOT, "public/logo-mark.svg"),
    "utf8",
  );
  const indexAstro = readFileSync(
    resolve(ROOT, "src/pages/index.astro"),
    "utf8",
  );
  const globalCss = readFileSync(
    resolve(ROOT, "src/styles/global.css"),
    "utf8",
  );

  it("enforces zero semantic queue colors and zero circular seals or dots in brand SVGs", () => {
    for (const svg of [iconSvg, logoMarkSvg]) {
      expect(svg).toContain('viewBox="0 0 128 128"');
      expect(svg).not.toMatch(/<circle\b/i);
      for (const forbidden of FORBIDDEN_LOGO_COLORS) {
        expect(svg.toUpperCase()).not.toContain(forbidden);
      }
    }

    expect(iconSvg).toContain('fill="#0F766E"');
    expect(iconSvg).toContain('rx="28"');
    expect(iconSvg).toContain('stroke="#FFFFFF"');
    expect(logoMarkSvg).toContain('stroke="#111315"');
  });

  it("satisfies 16px pixel-budget floor and non-protruding optical safe box", () => {
    for (const svg of [iconSvg, logoMarkSvg]) {
      const strokeMatch = svg.match(/stroke-width="(\d+(?:\.\d+)?)"/);
      expect(strokeMatch).not.toBeNull();
      const strokeWidth = Number(strokeMatch![1]);
      expect(strokeWidth).toBeGreaterThanOrEqual(16);

      const pathMatch = svg.match(/M 64 93 A (\d+) (\d+) 0 1 1 93 64/);
      expect(pathMatch).not.toBeNull();
      const radius = Number(pathMatch![1]);
      const outerRight = 64 + radius + strokeWidth / 2;
      const outerBottom = 64 + radius + strokeWidth / 2;
      const outerLeft = 64 - radius - strokeWidth / 2;
      const outerTop = 64 - radius - strokeWidth / 2;

      expect(outerLeft).toBeGreaterThanOrEqual(24);
      expect(outerTop).toBeGreaterThanOrEqual(24);
      expect(outerRight).toBeLessThanOrEqual(104);
      expect(outerBottom).toBeLessThanOrEqual(104);

      const stubMatch = svg.match(
        /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="\d+" fill="(?:#FFFFFF|#111315)"/,
      );
      expect(stubMatch).not.toBeNull();
      const stubX = Number(stubMatch![1]);
      const stubY = Number(stubMatch![2]);
      const stubW = Number(stubMatch![3]);
      const stubH = Number(stubMatch![4]);

      expect(stubX + stubW).toBeLessThanOrEqual(104);
      expect(stubY + stubH).toBeLessThanOrEqual(104);
      expect(stubX + stubW).toBe(outerRight);
      expect(stubY + stubH).toBe(outerBottom);
      expect(stubX - 64).toBeGreaterThanOrEqual(12);
      expect(stubY - 64).toBeGreaterThanOrEqual(12);
    }
  });

  it("enforces tracking floor, flat minimalist CSS rules, and forbids // delimiters in landing page copy", () => {
    const trackingMatches = [
      ...globalCss.matchAll(/letter-spacing:\s*(-?\d+(?:\.\d+)?)em/g),
    ];
    for (const match of trackingMatches) {
      expect(Number(match[1])).toBeGreaterThanOrEqual(-0.025);
    }

    expect(globalCss).not.toMatch(/(?:linear|radial|conic)-gradient\s*\(/i);
    expect(globalCss).not.toMatch(/backdrop-filter\s*:/i);
    expect(globalCss).not.toMatch(/box-shadow\s*:/i);

    const strippedUrls = indexAstro.replace(/https?:\/\/[^\s'"]+/g, "");
    expect(strippedUrls).not.toContain("//");
  });

  it("prevents mobile button overflow in place card footers", () => {
    const footRule = globalCss.match(/\.place-card-foot\s*\{[^}]*\}/);
    expect(footRule).not.toBeNull();
    expect(footRule![0]).toContain("flex-wrap: wrap");

    const signalTimeRule = globalCss.match(/\.signal-time\s*\{[^}]*\}/);
    expect(signalTimeRule).not.toBeNull();
    expect(signalTimeRule![0]).not.toContain("white-space: nowrap");
    expect(signalTimeRule![0]).toContain("min-width: 0");

    expect(globalCss).toMatch(
      /@media\s*\(max-width:\s*540px\)\s*\{[\s\S]*?\.place-card-foot\s*\{[^}]*flex-direction:\s*column[\s\S]*?\.place-card-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
    );
  });

  it("ensures the mobile town dropdown picker meets touch-target sizing and full-width layout", () => {
    const townSelectRule = globalCss.match(/\.town-select\s*\{[^}]*\}/);
    expect(townSelectRule).not.toBeNull();
    expect(townSelectRule![0]).toContain("appearance: none");

    expect(globalCss).toMatch(
      /@media\s*\(max-width:\s*540px\)\s*\{[\s\S]*?\.context-bar\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)[\s\S]*?\.select-wrap\s*\{[^}]*grid-column:\s*1\s*\/\s*-1[\s\S]*?\.town-select\s*\{[^}]*width:\s*100%[\s\S]*?min-height:\s*44px/,
    );
  });

  it("provides total visual cue coverage for every category, status, and operational blocker", () => {
    for (const category of PLACE_CATEGORIES) {
      expect(CATEGORY_ICON_MAP[category]).toBeDefined();
      expect(CATEGORY_TONE_CLASS[category]).toMatch(/^cat-tone-/);
    }

    const allStatuses: ResolvedQueueStatus[] = [...QUEUE_STATUSES, "no_recent"];
    for (const status of allStatuses) {
      expect(STATUS_ICON_MAP[status]).toBeDefined();
      expect(STATUS_METER_LEVEL[status]).toBeGreaterThanOrEqual(0);
      expect(STATUS_METER_LEVEL[status]).toBeLessThanOrEqual(3);
    }
    expect(STATUS_METER_LEVEL.short).toBe(1);
    expect(STATUS_METER_LEVEL.moderate).toBe(2);
    expect(STATUS_METER_LEVEL.long).toBe(3);

    for (const blocker of OPERATIONAL_BLOCKERS) {
      expect(BLOCKER_ICON_MAP[blocker]).toBeDefined();
    }
  });

  it("embeds the 30-second web-optimized explainer video with poster and controls on the landing page", () => {
    const videoPath = resolve(process.cwd(), "public/explainer.mp4");
    const posterPath = resolve(process.cwd(), "public/explainer-poster.jpg");
    expect(readFileSync(videoPath).byteLength).toBeGreaterThan(100_000);
    expect(readFileSync(posterPath).byteLength).toBeGreaterThan(5_000);
    expect(indexAstro).toContain('src="/explainer.mp4"');
    expect(indexAstro).toContain('poster="/explainer-poster.jpg"');
    expect(indexAstro).toContain("controls");
    expect(indexAstro).toContain("playsinline");
    expect(indexAstro).toContain('preload="metadata"');
  });
});

describe("Formal Verification: Landing Page Data & Routing Invariants", () => {
  it("selectFeaturedPlaces returns bounded unique items with live places prioritized first", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(placeSnapshotArb, {
          selector: (item) => item.place.id,
          maxLength: 30,
        }),
        fc.integer({ min: 0, max: 10 }),
        (places, limit) => {
          const snapshot: BoardSnapshot = {
            generatedAtMs: 1_750_000_000_000,
            places,
            totalActiveReports: places.reduce(
              (acc, p) => acc + p.activeReportCount,
              0,
            ),
          };
          const selected = selectFeaturedPlaces(snapshot, limit);
          const expectedLen = Math.min(limit, places.length);

          expect(selected).toHaveLength(expectedLen);
          expect(new Set(selected.map((item) => item.place.id)).size).toBe(
            expectedLen,
          );

          let sawQuiet = false;
          for (const item of selected) {
            if (item.activeReportCount === 0) {
              sawQuiet = true;
            } else {
              expect(sawQuiet).toBe(false);
            }
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("computeCoverageStats satisfies exact conservation laws across categories and towns", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(placeSnapshotArb, {
          selector: (item) => item.place.id,
          maxLength: 40,
        }),
        (places) => {
          const snapshot: BoardSnapshot = {
            generatedAtMs: 1_750_000_000_000,
            places,
            totalActiveReports: places.reduce(
              (acc, p) => acc + p.activeReportCount,
              0,
            ),
          };
          const stats = computeCoverageStats(snapshot);

          const sumCategoryCount = stats.categories.reduce(
            (acc, row) => acc + row.count,
            0,
          );
          const sumCategoryLive = stats.categories.reduce(
            (acc, row) => acc + row.liveCount,
            0,
          );
          const sumTownCount = stats.municipalities.reduce(
            (acc, row) => acc + row.count,
            0,
          );
          const sumTownLive = stats.municipalities.reduce(
            (acc, row) => acc + row.liveCount,
            0,
          );

          expect(stats.totalPlaces).toBe(places.length);
          expect(sumCategoryCount).toBe(places.length);
          expect(sumTownCount).toBe(places.length);
          expect(sumCategoryLive).toBe(stats.totalLivePlaces);
          expect(sumTownLive).toBe(stats.totalLivePlaces);
          expect(stats.municipalities).toHaveLength(
            BATAAN_MUNICIPALITIES.length,
          );
          expect(stats.categories).toHaveLength(PLACE_CATEGORIES.length);
          expect(stats.coveredMunicipalities).toBe(
            stats.municipalities.filter((row) => row.count > 0).length,
          );
        },
      ),
      { numRuns: 150 },
    );
  });

  it("covers all 12 Bataan municipalities with the real seeded directory", () => {
    const seededSnapshot = buildBoardSnapshot(
      BATAAN_SEED_PLACES,
      [],
      Date.UTC(2026, 5, 1),
    );
    const stats = computeCoverageStats(seededSnapshot);

    expect(stats.totalPlaces).toBe(BATAAN_SEED_PLACES.length);
    expect(stats.coveredMunicipalities).toBe(12);
    expect(selectFeaturedPlaces(seededSnapshot, 4)).toHaveLength(4);
  });

  it("buildLandingBoardHref safely encodes and round-trips filter parameters", () => {
    fc.assert(
      fc.property(
        fc.option(fc.constantFrom(...BATAAN_MUNICIPALITIES), {
          nil: undefined,
        }),
        fc.option(fc.constantFrom(...PLACE_CATEGORIES), { nil: undefined }),
        fc.option(fc.string({ maxLength: 40 }), { nil: undefined }),
        (town, category, query) => {
          const href = buildLandingBoardHref({ town, category, query });
          expect(href.startsWith("/board")).toBe(true);

          const parsed = new URL(href, "https://crowdq.ph");
          expect(parsed.pathname).toBe("/board");
          expect(parsed.searchParams.get("town")).toBe(town ?? null);
          expect(parsed.searchParams.get("category")).toBe(category ?? null);
          const trimmed = query?.trim() ?? "";
          expect(parsed.searchParams.get("q")).toBe(
            trimmed.length > 0 ? trimmed : null,
          );
        },
      ),
      { numRuns: 150 },
    );
  });
});
