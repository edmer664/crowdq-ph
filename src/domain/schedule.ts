import { PHT_OFFSET_MS } from "./peak-hours";
import type { PlaceCategory, PublicPlace } from "./types";

export type ScheduleState =
  | "open_24h"
  | "open_light"
  | "open_busy"
  | "lunch_break"
  | "closing_soon"
  | "closed"
  | "holiday_closed";

export interface ScheduleAssessment {
  state: ScheduleState;
  isOpen: boolean;
  isBusyExpected: boolean;
  badgeLabel: string;
  detailText: string;
  holidayName: string | null;
}

interface ParsedSchedule {
  is24Hours: boolean;
  daysOpen: Set<number>;
  openMinute: number;
  closeMinute: number;
  hasLunchBreak: boolean;
  observesPhHolidays: boolean;
}

const DAY_NAMES_SHORT = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

const DAY_TOKEN_INDEX: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const FIXED_PH_HOLIDAYS: Record<string, string> = {
  "1-1": "New Year's Day",
  "4-9": "Araw ng Kagitingan",
  "5-1": "Labor Day",
  "6-12": "Independence Day",
  "8-21": "Ninoy Aquino Day",
  "11-1": "All Saints' Day",
  "11-30": "Bonifacio Day",
  "12-8": "Feast of the Immaculate Conception",
  "12-24": "Christmas Eve",
  "12-25": "Christmas Day",
  "12-30": "Rizal Day",
  "12-31": "New Year's Eve",
};

const HOLIDAY_OBSERVING_CATEGORIES = new Set<PlaceCategory>([
  "gov_agency",
  "city_municipal",
  "barangay",
  "bank",
]);

const LUNCH_BREAK_CATEGORIES = new Set<PlaceCategory>([
  "gov_agency",
  "city_municipal",
  "barangay",
]);

function categoryDefaultSchedule(category: PlaceCategory): ParsedSchedule {
  switch (category) {
    case "gov_agency":
    case "city_municipal":
    case "barangay":
      return {
        is24Hours: false,
        daysOpen: new Set([1, 2, 3, 4, 5]),
        openMinute: 8 * 60,
        closeMinute: 17 * 60,
        hasLunchBreak: true,
        observesPhHolidays: true,
      };
    case "bank":
      return {
        is24Hours: false,
        daysOpen: new Set([1, 2, 3, 4, 5]),
        openMinute: 9 * 60,
        closeMinute: 15 * 60,
        hasLunchBreak: false,
        observesPhHolidays: true,
      };
    case "health":
      return {
        is24Hours: false,
        daysOpen: new Set([1, 2, 3, 4, 5, 6]),
        openMinute: 8 * 60,
        closeMinute: 17 * 60,
        hasLunchBreak: false,
        observesPhHolidays: false,
      };
    case "retail_food":
      return {
        is24Hours: false,
        daysOpen: new Set([0, 1, 2, 3, 4, 5, 6]),
        openMinute: 8 * 60,
        closeMinute: 21 * 60,
        hasLunchBreak: false,
        observesPhHolidays: false,
      };
    case "transport":
      return {
        is24Hours: false,
        daysOpen: new Set([0, 1, 2, 3, 4, 5, 6]),
        openMinute: 5 * 60,
        closeMinute: 22 * 60,
        hasLunchBreak: false,
        observesPhHolidays: false,
      };
    case "popup":
      return {
        is24Hours: false,
        daysOpen: new Set([1, 2, 3, 4, 5]),
        openMinute: 8 * 60,
        closeMinute: 16 * 60,
        hasLunchBreak: false,
        observesPhHolidays: false,
      };
  }
}

function parseClockToMinutes(
  hourStr: string,
  minuteStr: string | undefined,
  meridiemStr: string | undefined,
): number | null {
  const rawHour = Number(hourStr);
  const rawMinute = minuteStr ? Number(minuteStr) : 0;
  if (
    !Number.isFinite(rawHour) ||
    !Number.isFinite(rawMinute) ||
    rawHour < 0 ||
    rawHour > 24 ||
    rawMinute < 0 ||
    rawMinute > 59
  ) {
    return null;
  }
  if (!meridiemStr) {
    if (rawHour === 24 && rawMinute === 0) {
      return 24 * 60;
    }
    return rawHour * 60 + rawMinute;
  }
  const upper = meridiemStr.toUpperCase();
  if (rawHour < 1 || rawHour > 12) {
    return null;
  }
  let hour24 = rawHour % 12;
  if (upper === "PM") {
    hour24 += 12;
  }
  return hour24 * 60 + rawMinute;
}

function parseTimeRange(text: string): [number, number] | null {
  const match = text.match(
    /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*(?:[-–—]|to)\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i,
  );
  if (!match) {
    return null;
  }
  const startMeridiem = match[3] || match[6];
  const endMeridiem = match[6] || match[3];
  const start = parseClockToMinutes(match[1], match[2], startMeridiem);
  const end = parseClockToMinutes(match[4], match[5], endMeridiem);
  if (start === null || end === null || end <= start) {
    return null;
  }
  return [start, end];
}

function parseDaysOpen(text: string, fallback: Set<number>): Set<number> {
  const lower = text.toLowerCase();
  if (
    lower.includes("daily") ||
    lower.includes("24/7") ||
    lower.includes("every day")
  ) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }
  const rangeMatch = lower.match(
    /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s*(?:[-–—]|to)\s*(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/,
  );
  if (rangeMatch) {
    const start = DAY_TOKEN_INDEX[rangeMatch[1]];
    const end = DAY_TOKEN_INDEX[rangeMatch[2]];
    const days = new Set<number>();
    let cursor = start;
    for (let step = 0; step < 7; step += 1) {
      days.add(cursor);
      if (cursor === end) {
        break;
      }
      cursor = (cursor + 1) % 7;
    }
    return days;
  }
  return new Set(fallback);
}

export function isPhilippineHoliday(month: number, day: number): string | null {
  return FIXED_PH_HOLIDAYS[`${month}-${day}`] ?? null;
}

export function formatMinutesClock(totalMinutes: number): string {
  const normalized = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(normalized / 60);
  const minute = normalized % 60;
  const meridiem = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return minute === 0
    ? `${hour12}:00 ${meridiem}`
    : `${hour12}:${String(minute).padStart(2, "0")} ${meridiem}`;
}

function parsePlaceSchedule(
  typicalHours: string,
  category: PlaceCategory,
): ParsedSchedule {
  const defaults = categoryDefaultSchedule(category);
  const normalized = typicalHours.trim();
  if (normalized.length === 0) {
    return defaults;
  }
  if (
    /24\s*\/\s*7|24\s*hours/i.test(normalized) &&
    !/opd|morning cutoff/i.test(normalized)
  ) {
    return {
      is24Hours: true,
      daysOpen: new Set([0, 1, 2, 3, 4, 5, 6]),
      openMinute: 0,
      closeMinute: 24 * 60,
      hasLunchBreak: false,
      observesPhHolidays: false,
    };
  }
  const range = parseTimeRange(normalized);
  const daysOpen = parseDaysOpen(normalized, defaults.daysOpen);
  return {
    is24Hours: false,
    daysOpen,
    openMinute: range ? range[0] : defaults.openMinute,
    closeMinute: range ? range[1] : defaults.closeMinute,
    hasLunchBreak: LUNCH_BREAK_CATEGORIES.has(category),
    observesPhHolidays: HOLIDAY_OBSERVING_CATEGORIES.has(category),
  };
}

function findNextOpenLabel(
  schedule: ParsedSchedule,
  currentDay: number,
  currentMinute: number,
): string {
  if (
    schedule.daysOpen.has(currentDay) &&
    currentMinute < schedule.openMinute
  ) {
    return `Opens today ${formatMinutesClock(schedule.openMinute)}`;
  }
  for (let offset = 1; offset <= 7; offset += 1) {
    const nextDay = (currentDay + offset) % 7;
    if (schedule.daysOpen.has(nextDay)) {
      const dayLabel = offset === 1 ? "tomorrow" : DAY_NAMES_SHORT[nextDay];
      return `Opens ${dayLabel} ${formatMinutesClock(schedule.openMinute)}`;
    }
  }
  return `Opens ${formatMinutesClock(schedule.openMinute)}`;
}

export function getPhtCalendarParts(timestampMs: number): {
  month: number;
  day: number;
  dayOfWeek: number;
  minuteOfDay: number;
} {
  const shifted = new Date(timestampMs + PHT_OFFSET_MS);
  return {
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
    minuteOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

export function evaluatePlaceSchedule(
  place: Pick<PublicPlace, "category" | "typicalHours" | "typicalPeak">,
  nowMs: number,
): ScheduleAssessment {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : 0;
  const schedule = parsePlaceSchedule(place.typicalHours, place.category);
  const { month, day, dayOfWeek, minuteOfDay } = getPhtCalendarParts(safeNowMs);

  if (schedule.is24Hours) {
    const peakRange = parseTimeRange(place.typicalPeak);
    const isBusyExpected =
      peakRange !== null &&
      minuteOfDay >= peakRange[0] &&
      minuteOfDay < peakRange[1];
    return {
      state: isBusyExpected ? "open_busy" : "open_24h",
      isOpen: true,
      isBusyExpected,
      badgeLabel: isBusyExpected ? "Usually Busy" : "Open 24/7",
      detailText: isBusyExpected
        ? `Open 24/7 · Usual rush ${formatMinutesClock(peakRange[0])}–${formatMinutesClock(peakRange[1])}`
        : "Typically open 24/7 · Tap Report to confirm live",
      holidayName: null,
    };
  }

  const holidayName = schedule.observesPhHolidays
    ? isPhilippineHoliday(month, day)
    : null;
  if (holidayName) {
    return {
      state: "holiday_closed",
      isOpen: false,
      isBusyExpected: false,
      badgeLabel: "Holiday Closed",
      detailText: `${holidayName} · Offices and banks are typically closed`,
      holidayName,
    };
  }

  const isOpenToday = schedule.daysOpen.has(dayOfWeek);
  const withinHours =
    isOpenToday &&
    minuteOfDay >= schedule.openMinute &&
    minuteOfDay < schedule.closeMinute;

  if (!withinHours) {
    const nextOpen = findNextOpenLabel(schedule, dayOfWeek, minuteOfDay);
    return {
      state: "closed",
      isOpen: false,
      isBusyExpected: false,
      badgeLabel: "Likely Closed",
      detailText: `Typically closed · ${nextOpen}`,
      holidayName: null,
    };
  }

  if (schedule.closeMinute - minuteOfDay <= 45) {
    return {
      state: "closing_soon",
      isOpen: true,
      isBusyExpected: false,
      badgeLabel: "Closing Soon",
      detailText: `Closes around ${formatMinutesClock(schedule.closeMinute)} · Confirm live before heading out`,
      holidayName: null,
    };
  }

  if (
    schedule.hasLunchBreak &&
    minuteOfDay >= 12 * 60 &&
    minuteOfDay < 13 * 60
  ) {
    return {
      state: "lunch_break",
      isOpen: true,
      isBusyExpected: false,
      badgeLabel: "Noon Break",
      detailText: "Skeletal force or lunch break (12:00–1:00 PM)",
      holidayName: null,
    };
  }

  const peakRange = parseTimeRange(place.typicalPeak);
  const isBusyExpected =
    peakRange !== null &&
    minuteOfDay >= peakRange[0] &&
    minuteOfDay < peakRange[1];

  if (isBusyExpected) {
    return {
      state: "open_busy",
      isOpen: true,
      isBusyExpected: true,
      badgeLabel: "Usually Busy",
      detailText: `Usual peak ${formatMinutesClock(peakRange[0])}–${formatMinutesClock(peakRange[1])} · Tap Report to confirm`,
      holidayName: null,
    };
  }

  return {
    state: "open_light",
    isOpen: true,
    isBusyExpected: false,
    badgeLabel: "Typically Open",
    detailText: `Usually open until ${formatMinutesClock(schedule.closeMinute)} · Tap Report to confirm`,
    holidayName: null,
  };
}
