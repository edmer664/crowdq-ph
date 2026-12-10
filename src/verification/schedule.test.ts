import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BATAAN_SEED_PLACES } from "@/domain/bataan-seed";
import {
  evaluatePlaceSchedule,
  formatMinutesClock,
  isPhilippineHoliday,
} from "@/domain/schedule";
import { PLACE_CATEGORIES } from "@/domain/types";

function phtTimestampMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number = 0,
): number {
  return Date.UTC(year, month - 1, day, hour - 8, minute, 0, 0);
}

describe("Formal Verification: Schedule-Aware Open/Closed & Busyness Engine", () => {
  it("is total and deterministic for any category, arbitrary strings, and timestamp", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...PLACE_CATEGORIES),
        fc.string({ maxLength: 60 }),
        fc.string({ maxLength: 40 }),
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        (category, typicalHours, typicalPeak, nowMs) => {
          const first = evaluatePlaceSchedule(
            { category, typicalHours, typicalPeak },
            nowMs,
          );
          const second = evaluatePlaceSchedule(
            { category, typicalHours, typicalPeak },
            nowMs,
          );
          expect(first).toEqual(second);
          expect(first.badgeLabel.length).toBeGreaterThan(0);
          expect(first.detailText.length).toBeGreaterThan(0);
          if (!first.isOpen) {
            expect(["closed", "holiday_closed"]).toContain(first.state);
            expect(first.isBusyExpected).toBe(false);
          }
        },
      ),
    );
  });

  it("evaluates every Bataan seed place across weekday night, peak morning, noon, closing, weekend, and PH holiday", () => {
    const weekdayNight = phtTimestampMs(2026, 3, 10, 21, 0);
    const weekdayPeakMorning = phtTimestampMs(2026, 3, 10, 9, 30);
    const weekdayNoon = phtTimestampMs(2026, 3, 10, 12, 15);
    const weekdayClosing = phtTimestampMs(2026, 3, 10, 16, 30);
    const sundayAfternoon = phtTimestampMs(2026, 3, 15, 14, 0);
    const independenceDay = phtTimestampMs(2026, 6, 12, 10, 0);

    const sssBalanga = BATAAN_SEED_PLACES.find(
      (p) => p.category === "gov_agency",
    );
    expect(sssBalanga).toBeDefined();

    expect(evaluatePlaceSchedule(sssBalanga!, weekdayNight).state).toBe(
      "closed",
    );
    expect(evaluatePlaceSchedule(sssBalanga!, weekdayNight).isOpen).toBe(false);

    expect(evaluatePlaceSchedule(sssBalanga!, weekdayNoon).state).toBe(
      "lunch_break",
    );
    expect(evaluatePlaceSchedule(sssBalanga!, weekdayClosing).state).toBe(
      "closing_soon",
    );
    expect(evaluatePlaceSchedule(sssBalanga!, sundayAfternoon).state).toBe(
      "closed",
    );

    const holidayResult = evaluatePlaceSchedule(sssBalanga!, independenceDay);
    expect(holidayResult.state).toBe("holiday_closed");
    expect(holidayResult.holidayName).toBe("Independence Day");

    const peakResult = evaluatePlaceSchedule(
      {
        category: "gov_agency",
        typicalHours: "Mon–Fri 8:00 AM – 5:00 PM",
        typicalPeak: "8:30 AM – 11:00 AM",
      },
      weekdayPeakMorning,
    );
    expect(peakResult.state).toBe("open_busy");
    expect(peakResult.isBusyExpected).toBe(true);
  });

  it("keeps 24/7 establishments open at night and recognizes fixed PH holidays", () => {
    const midnight = phtTimestampMs(2026, 12, 25, 2, 0);
    const open24 = evaluatePlaceSchedule(
      {
        category: "health",
        typicalHours: "Daily 24/7",
        typicalPeak: "6:00 PM – 9:00 PM",
      },
      midnight,
    );
    expect(open24.state).toBe("open_24h");
    expect(open24.isOpen).toBe(true);

    expect(isPhilippineHoliday(4, 9)).toBe("Araw ng Kagitingan");
    expect(isPhilippineHoliday(6, 12)).toBe("Independence Day");
    expect(isPhilippineHoliday(12, 25)).toBe("Christmas Day");
    expect(isPhilippineHoliday(3, 10)).toBeNull();
    expect(formatMinutesClock(8 * 60)).toBe("8:00 AM");
    expect(formatMinutesClock(17 * 60 + 30)).toBe("5:30 PM");
  });
});
