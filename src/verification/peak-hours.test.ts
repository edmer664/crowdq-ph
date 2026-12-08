import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BATAAN_SEED_PLACES } from "@/domain/bataan-seed";
import { aggregatePlaceSnapshot } from "@/domain/consensus";
import {
  buildContiguousSegments,
  buildPeakHoursProfile,
  computeChartHourRange,
  formatHourLabel,
  getPhtTimeParts,
  HISTORY_WINDOW_MS,
  PHT_OFFSET_MS,
  resolveCurrentSlotInsight,
} from "@/domain/peak-hours";
import { QUEUE_STATUSES, type QueueReport } from "@/domain/types";

const statusArb = fc.constantFrom(...QUEUE_STATUSES);

function makeReport(
  id: string,
  status: QueueReport["status"],
  createdAtMs: number,
  weight = 1,
): QueueReport {
  return {
    id,
    placeId: "place-test",
    status,
    blockers: [],
    note: "",
    deviceHash: `dev-${id}`,
    subnetHash: `sub-${id}`,
    weight,
    createdAtMs,
  };
}

describe("Formal Verification: Peak Hours Derivation & Zero-Fabrication Invariants", () => {
  it("never fabricates or guesses data when no historical reports exist", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        (nowMs) => {
          const profile = buildPeakHoursProfile([], nowMs);
          expect(profile.totalSampleCount).toBe(0);
          expect(profile.allDays).toEqual([]);
          expect(profile.byDayOfWeek).toEqual({});
          expect(profile.busiestHour).toBeNull();
          expect(profile.currentSlotInsight.scope).toBe("none");
          expect(profile.currentSlotInsight.typicalStatus).toBeNull();
          expect(profile.currentSlotInsight.busynessScore).toBeNull();
          expect(profile.currentSlotInsight.sampleCount).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("conserves exact sample counts, bounds scores, and only outputs observed hours and statuses", () => {
    const nowMs = Date.UTC(2026, 6, 15, 6, 0, 0);

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            status: statusArb,
            ageMs: fc.integer({ min: 0, max: HISTORY_WINDOW_MS }),
            weight: fc.double({ min: 0.05, max: 1.0, noNaN: true }),
          }),
          { minLength: 1, maxLength: 60 },
        ),
        (entries) => {
          const reports = entries.map((entry, idx) =>
            makeReport(
              `r-${idx}`,
              entry.status,
              nowMs - entry.ageMs,
              entry.weight,
            ),
          );
          const profile = buildPeakHoursProfile(reports, nowMs);

          expect(profile.totalSampleCount).toBe(reports.length);

          const allDaysSum = profile.allDays.reduce(
            (sum, pt) => sum + pt.sampleCount,
            0,
          );
          expect(allDaysSum).toBe(reports.length);

          const byDaySum = Object.values(profile.byDayOfWeek)
            .flat()
            .reduce((sum, pt) => sum + pt.sampleCount, 0);
          expect(byDaySum).toBe(reports.length);

          const observedStatusesByHour = new Map<number, Set<string>>();
          for (const report of reports) {
            const { hour } = getPhtTimeParts(report.createdAtMs);
            const set = observedStatusesByHour.get(hour) ?? new Set<string>();
            set.add(report.status);
            observedStatusesByHour.set(hour, set);
          }

          expect(profile.allDays.length).toBe(observedStatusesByHour.size);

          for (let i = 0; i < profile.allDays.length; i += 1) {
            const pt = profile.allDays[i];
            expect(pt.hour).toBeGreaterThanOrEqual(0);
            expect(pt.hour).toBeLessThanOrEqual(23);
            expect(pt.busynessScore).toBeGreaterThanOrEqual(0);
            expect(pt.busynessScore).toBeLessThanOrEqual(100);
            expect(pt.sampleCount).toBeGreaterThanOrEqual(1);
            expect(
              observedStatusesByHour.get(pt.hour)?.has(pt.typicalStatus),
            ).toBe(true);
            if (i > 0) {
              expect(pt.hour).toBeGreaterThan(profile.allDays[i - 1].hour);
            }
          }

          expect(profile.busiestHour).not.toBeNull();
          for (const pt of profile.allDays) {
            expect(profile.busiestHour!.busynessScore).toBeGreaterThanOrEqual(
              pt.busynessScore,
            );
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("strictly excludes reports older than 30 days and future timestamps", () => {
    const nowMs = Date.UTC(2026, 6, 15, 6, 0, 0);
    const reports: QueueReport[] = [
      makeReport("too-old", "long", nowMs - HISTORY_WINDOW_MS - 1),
      makeReport("in-future", "cutoff", nowMs + 1000),
      makeReport("boundary-valid", "moderate", nowMs - HISTORY_WINDOW_MS),
      makeReport("recent-valid", "short", nowMs - 60_000),
    ];

    const profile = buildPeakHoursProfile(reports, nowMs);
    expect(profile.totalSampleCount).toBe(2);
  });

  it("buckets timestamps deterministically in Philippine Time (UTC+8)", () => {
    const utcTimestamp = Date.UTC(2026, 6, 14, 17, 30, 0);
    const parts = getPhtTimeParts(utcTimestamp);
    expect(parts.hour).toBe(1);
    expect(parts.dayOfWeek).toBe(3);

    const shiftedCheck = new Date(utcTimestamp + PHT_OFFSET_MS);
    expect(parts.hour).toBe(shiftedCheck.getUTCHours());
    expect(parts.dayOfWeek).toBe(shiftedCheck.getUTCDay());
    expect(formatHourLabel(0)).toBe("12 AM");
    expect(formatHourLabel(12)).toBe("12 PM");
    expect(formatHourLabel(15)).toBe("3 PM");
  });

  it("prefers exact day-of-week + hour insight, falls back to all-days hour, and reports none when unrecorded", () => {
    const nowMs = Date.UTC(2026, 6, 15, 2, 0, 0);
    const tuesday10Am = nowMs - 24 * 60 * 60 * 1000;
    const wednesday10AmLastWeek = nowMs - 7 * 24 * 60 * 60 * 1000;

    const exactProfile = buildPeakHoursProfile(
      [
        makeReport("tue", "short", tuesday10Am),
        makeReport("wed", "long", wednesday10AmLastWeek),
      ],
      nowMs,
    );
    expect(exactProfile.currentSlotInsight.scope).toBe("day_and_hour");
    expect(exactProfile.currentSlotInsight.typicalStatus).toBe("long");
    expect(exactProfile.currentSlotInsight.sampleCount).toBe(1);

    const allDaysFallback = buildPeakHoursProfile(
      [makeReport("tue", "short", tuesday10Am)],
      nowMs,
    );
    expect(allDaysFallback.currentSlotInsight.scope).toBe("all_days_hour");
    expect(allDaysFallback.currentSlotInsight.typicalStatus).toBe("short");

    const differentHourOnly = buildPeakHoursProfile(
      [makeReport("tue-8am", "moderate", tuesday10Am - 2 * 60 * 60 * 1000)],
      nowMs,
    );
    expect(differentHourOnly.currentSlotInsight.scope).toBe("none");
    expect(differentHourOnly.currentSlotInsight.typicalStatus).toBeNull();
    expect(resolveCurrentSlotInsight(differentHourOnly, nowMs).scope).toBe(
      "none",
    );
  });

  it("splits non-consecutive recorded hours into separate segments so missing hours are never bridged", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 23 }), {
          minLength: 0,
          maxLength: 24,
        }),
        (hours) => {
          const points = hours.map((hour) => ({
            hour,
            busynessScore: 55,
            typicalStatus: "moderate" as const,
            sampleCount: 1,
          }));

          const segments = buildContiguousSegments(points);
          const flattened = segments.flat();
          expect(flattened.length).toBe(hours.length);

          for (const segment of segments) {
            for (let i = 1; i < segment.length; i += 1) {
              expect(segment[i].hour).toBe(segment[i - 1].hour + 1);
            }
          }

          for (let s = 1; s < segments.length; s += 1) {
            const prevEnd = segments[s - 1][segments[s - 1].length - 1].hour;
            const nextStart = segments[s][0].hour;
            expect(nextStart).toBeGreaterThan(prevEnd + 1);
          }

          const range = computeChartHourRange(points);
          expect(range.startHour).toBeGreaterThanOrEqual(0);
          expect(range.endHour).toBeLessThanOrEqual(23);
          for (const pt of points) {
            expect(pt.hour).toBeGreaterThanOrEqual(range.startHour);
            expect(pt.hour).toBeLessThanOrEqual(range.endHour);
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("attaches peakHours to aggregatePlaceSnapshot even when live status is quiet (no_recent)", () => {
    const place = BATAAN_SEED_PLACES[0];
    const nowMs = Date.UTC(2026, 6, 15, 2, 0, 0);
    const oldReport = makeReport(
      "old-1",
      "long",
      nowMs - 7 * 24 * 60 * 60 * 1000,
    );
    oldReport.placeId = place.id;

    const snapshot = aggregatePlaceSnapshot(place, [oldReport], nowMs);
    expect(snapshot.resolvedStatus).toBe("no_recent");
    expect(snapshot.activeReportCount).toBe(0);
    expect(snapshot.peakHours?.totalSampleCount).toBe(1);
    expect(snapshot.peakHours?.currentSlotInsight.scope).toBe("day_and_hour");
    expect(snapshot.peakHours?.currentSlotInsight.typicalStatus).toBe("long");
  });

  it("enforces zero gradients, zero shadows, and zero // delimiters in PeakHoursChart", () => {
    const chartSrc = readFileSync(
      resolve(process.cwd(), "src/components/PeakHoursChart.tsx"),
      "utf8",
    );
    expect(chartSrc).not.toMatch(
      /linearGradient|radialGradient|linear-gradient|radial-gradient/i,
    );
    expect(chartSrc).not.toMatch(/box-shadow|backdrop-filter/i);
    expect(chartSrc).not.toContain("//");
  });
});
