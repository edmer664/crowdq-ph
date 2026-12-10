import {
  QUEUE_STATUSES,
  type PeakHourPoint,
  type PeakHoursInsight,
  type PeakHoursProfile,
  type QueueReport,
  type QueueStatus,
} from "./types";

export const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
export const HISTORY_WINDOW_DAYS = 30;
export const HISTORY_WINDOW_MS = HISTORY_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export const DAY_OF_WEEK_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export const DAY_OF_WEEK_FULL_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const STATUS_BUSYNESS_SCORE: Record<QueueStatus, number> = {
  short: 25,
  moderate: 55,
  long: 85,
  cutoff: 100,
  closed: 0,
};

const STATUS_SEVERITY_RANK: Record<QueueStatus, number> = {
  short: 0,
  moderate: 1,
  long: 2,
  cutoff: 3,
  closed: 4,
};

interface BucketAccumulator {
  weightedBusynessSum: number;
  totalWeight: number;
  sampleCount: number;
  statusWeights: Record<QueueStatus, number>;
}

function createEmptyAccumulator(): BucketAccumulator {
  return {
    weightedBusynessSum: 0,
    totalWeight: 0,
    sampleCount: 0,
    statusWeights: {
      short: 0,
      moderate: 0,
      long: 0,
      cutoff: 0,
      closed: 0,
    },
  };
}

export function getPhtTimeParts(timestampMs: number): {
  dayOfWeek: number;
  hour: number;
} {
  const shifted = new Date(timestampMs + PHT_OFFSET_MS);
  return {
    dayOfWeek: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
  };
}

export function formatHourLabel(hour: number): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized === 0) {
    return "12 AM";
  }
  if (normalized < 12) {
    return `${normalized} AM`;
  }
  if (normalized === 12) {
    return "12 PM";
  }
  return `${normalized - 12} PM`;
}

export function formatHourRangeLabel(hour: number): string {
  return `${formatHourLabel(hour)} – ${formatHourLabel((hour + 1) % 24)}`;
}

function finalizeBucket(hour: number, acc: BucketAccumulator): PeakHourPoint {
  const busynessScore = Math.max(
    0,
    Math.min(100, Math.round(acc.weightedBusynessSum / acc.totalWeight)),
  );

  const ranked = [...QUEUE_STATUSES].sort((a, b) => {
    const diff = acc.statusWeights[b] - acc.statusWeights[a];
    if (Math.abs(diff) > 1e-9) {
      return diff;
    }
    return STATUS_SEVERITY_RANK[b] - STATUS_SEVERITY_RANK[a];
  });

  return {
    hour,
    busynessScore,
    typicalStatus: ranked[0],
    sampleCount: acc.sampleCount,
  };
}

function finalizeHourMap(
  hourMap: Map<number, BucketAccumulator>,
): PeakHourPoint[] {
  return [...hourMap.entries()]
    .filter(([, acc]) => acc.sampleCount > 0 && acc.totalWeight > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([hour, acc]) => finalizeBucket(hour, acc));
}

export function selectBusiestHour(
  points: readonly PeakHourPoint[],
): PeakHourPoint | null {
  if (points.length === 0) {
    return null;
  }
  let best = points[0];
  for (let i = 1; i < points.length; i += 1) {
    const candidate = points[i];
    if (
      candidate.busynessScore > best.busynessScore ||
      (candidate.busynessScore === best.busynessScore &&
        candidate.sampleCount > best.sampleCount) ||
      (candidate.busynessScore === best.busynessScore &&
        candidate.sampleCount === best.sampleCount &&
        candidate.hour < best.hour)
    ) {
      best = candidate;
    }
  }
  return best;
}

export function resolveCurrentSlotInsight(
  profile: Pick<PeakHoursProfile, "allDays" | "byDayOfWeek">,
  nowMs: number,
): PeakHoursInsight {
  const { dayOfWeek, hour } = getPhtTimeParts(nowMs);
  const dayPoints = profile.byDayOfWeek[String(dayOfWeek)] ?? [];
  const exactDayPoint = dayPoints.find((point) => point.hour === hour);

  if (exactDayPoint) {
    return {
      scope: "day_and_hour",
      dayOfWeek,
      hour,
      typicalStatus: exactDayPoint.typicalStatus,
      busynessScore: exactDayPoint.busynessScore,
      sampleCount: exactDayPoint.sampleCount,
    };
  }

  const allDaysPoint = profile.allDays.find((point) => point.hour === hour);
  if (allDaysPoint) {
    return {
      scope: "all_days_hour",
      dayOfWeek,
      hour,
      typicalStatus: allDaysPoint.typicalStatus,
      busynessScore: allDaysPoint.busynessScore,
      sampleCount: allDaysPoint.sampleCount,
    };
  }

  return {
    scope: "none",
    dayOfWeek,
    hour,
    typicalStatus: null,
    busynessScore: null,
    sampleCount: 0,
  };
}

export function buildPeakHoursProfile(
  reports: readonly QueueReport[],
  nowMs: number,
): PeakHoursProfile {
  const allDaysMap = new Map<number, BucketAccumulator>();
  const dayMaps = new Map<number, Map<number, BucketAccumulator>>();
  let totalSampleCount = 0;

  for (const report of reports) {
    const ageMs = nowMs - report.createdAtMs;
    if (ageMs < 0 || ageMs > HISTORY_WINDOW_MS) {
      continue;
    }

    const { dayOfWeek, hour } = getPhtTimeParts(report.createdAtMs);
    const weight = Math.max(
      0.05,
      Number.isFinite(report.weight) ? report.weight : 1,
    );
    const score = STATUS_BUSYNESS_SCORE[report.status];

    let allAcc = allDaysMap.get(hour);
    if (!allAcc) {
      allAcc = createEmptyAccumulator();
      allDaysMap.set(hour, allAcc);
    }
    allAcc.weightedBusynessSum += score * weight;
    allAcc.totalWeight += weight;
    allAcc.sampleCount += 1;
    allAcc.statusWeights[report.status] += weight;

    let perDayMap = dayMaps.get(dayOfWeek);
    if (!perDayMap) {
      perDayMap = new Map<number, BucketAccumulator>();
      dayMaps.set(dayOfWeek, perDayMap);
    }
    let dayAcc = perDayMap.get(hour);
    if (!dayAcc) {
      dayAcc = createEmptyAccumulator();
      perDayMap.set(hour, dayAcc);
    }
    dayAcc.weightedBusynessSum += score * weight;
    dayAcc.totalWeight += weight;
    dayAcc.sampleCount += 1;
    dayAcc.statusWeights[report.status] += weight;

    totalSampleCount += 1;
  }

  const allDays = finalizeHourMap(allDaysMap);
  const byDayOfWeek: Record<string, PeakHourPoint[]> = {};
  for (let day = 0; day < 7; day += 1) {
    const perDayMap = dayMaps.get(day);
    if (perDayMap) {
      const points = finalizeHourMap(perDayMap);
      if (points.length > 0) {
        byDayOfWeek[String(day)] = points;
      }
    }
  }

  const busiestHour = selectBusiestHour(allDays);
  const currentSlotInsight = resolveCurrentSlotInsight(
    { allDays, byDayOfWeek },
    nowMs,
  );

  return {
    totalSampleCount,
    windowDays: HISTORY_WINDOW_DAYS,
    allDays,
    byDayOfWeek,
    busiestHour,
    currentSlotInsight,
  };
}

export function buildContiguousSegments(
  points: readonly PeakHourPoint[],
): PeakHourPoint[][] {
  if (points.length === 0) {
    return [];
  }
  const sorted = [...points].sort((a, b) => a.hour - b.hour);
  const segments: PeakHourPoint[][] = [];
  let current: PeakHourPoint[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const next = sorted[i];
    if (next.hour === prev.hour + 1) {
      current.push(next);
    } else if (next.hour > prev.hour + 1) {
      segments.push(current);
      current = [next];
    }
  }
  segments.push(current);
  return segments;
}

export function computeChartHourRange(
  points: readonly PeakHourPoint[],
  highlightHour?: number,
): { startHour: number; endHour: number } {
  let startHour = 6;
  let endHour = 20;

  for (const point of points) {
    if (point.hour < startHour) {
      startHour = point.hour;
    }
    if (point.hour > endHour) {
      endHour = point.hour;
    }
  }

  if (
    typeof highlightHour === "number" &&
    highlightHour >= 0 &&
    highlightHour <= 23
  ) {
    if (highlightHour < startHour) {
      startHour = highlightHour;
    }
    if (highlightHour > endHour) {
      endHour = highlightHour;
    }
  }

  return {
    startHour: Math.max(0, startHour),
    endHour: Math.min(23, endHour),
  };
}
