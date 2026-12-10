import { buildPeakHoursProfile } from "./peak-hours";
import {
  QUEUE_STATUSES,
  type BoardSnapshot,
  type OperationalBlocker,
  type Place,
  type PlaceSnapshot,
  type PublicPlace,
  type PublicQueueReport,
  type QueueReport,
  type QueueStatus,
  type ResolvedQueueStatus,
} from "./types";

export const ACTIVE_WINDOW_MS = 90 * 60 * 1000;
export const RECENT_REPORTS_LIMIT = 5;
export const DISPUTED_MIN_REPORTS = 3;
export const DISPUTED_RUNNER_UP_RATIO = 0.6;
export const COMMUNITY_VERIFY_DISTINCT_SUBNETS = 2;

const STATUS_SEVERITY_RANK: Record<QueueStatus, number> = {
  short: 0,
  moderate: 1,
  long: 2,
  cutoff: 3,
  closed: 4,
};

const STOP_WORDS = new Set([
  "brgy",
  "barangay",
  "hall",
  "halls",
  "clinic",
  "clinics",
  "center",
  "centers",
  "office",
  "offices",
  "branch",
  "branches",
  "bataan",
  "city",
  "municipality",
  "municipal",
  "the",
  "of",
  "and",
]);

export function toPublicPlace(place: Place): PublicPlace {
  return {
    id: place.id,
    slug: place.slug,
    name: place.name,
    municipality: place.municipality,
    category: place.category,
    address: place.address,
    typicalHours: place.typicalHours,
    typicalPeak: place.typicalPeak,
    notes: place.notes,
    tags: Array.isArray(place.tags) ? place.tags : [],
    lat: place.lat,
    lng: place.lng,
    source: place.source,
    isVerified: place.isVerified,
    createdAtMs: place.createdAtMs,
  };
}

export function normalizePlaceKey(name: string, municipality: string): string {
  const muniTokens = new Set(
    municipality
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter((token) => token.length > 0 && token !== "city"),
  );

  const collapsedAcronyms = name
    .toLowerCase()
    .replace(/\b(?:[a-z]\.){2,}[a-z]?\.?/g, (match) =>
      match.replace(/\./g, ""),
    );

  const rawTokens = collapsedAcronyms
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const filteredTokens = rawTokens.filter(
    (token) => !STOP_WORDS.has(token) && !muniTokens.has(token),
  );

  const effectiveTokens = (
    filteredTokens.length > 0 ? filteredTokens : rawTokens
  ).sort();

  const cleanMuni = municipality
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${cleanMuni}::${effectiveTokens.join("-")}`;
}

export function slugifyPlace(name: string, municipality: string): string {
  const base = `${name}-${municipality}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return base || "bataan-place";
}

export function findDuplicatePlace(
  existingPlaces: readonly Place[],
  candidateName: string,
  municipality: Place["municipality"],
): Place | null {
  const candidateKey = normalizePlaceKey(candidateName, municipality);
  for (const place of existingPlaces) {
    if (normalizePlaceKey(place.name, place.municipality) === candidateKey) {
      return place;
    }
  }
  return null;
}

export function computeRecencyFactor(ageMs: number): number {
  if (ageMs <= 0) {
    return 1.0;
  }
  if (ageMs >= ACTIVE_WINDOW_MS) {
    return 0.0;
  }
  return Math.max(0.2, 1.0 - (ageMs / ACTIVE_WINDOW_MS) * 0.8);
}

export function isCommunityPlaceVerified(
  place: Place,
  allPlaceReports: readonly QueueReport[],
): boolean {
  if (
    place.source === "seeded" ||
    place.source === "osm" ||
    place.isVerified === true
  ) {
    return true;
  }
  const distinctSubnets = new Set<string>();
  const distinctDevices = new Set<string>();

  if (place.createdBySubnetHash) {
    distinctSubnets.add(place.createdBySubnetHash);
  }
  if (place.createdByHash) {
    distinctDevices.add(place.createdByHash);
  }
  if (place.confirmedByHashes) {
    for (const hash of place.confirmedByHashes) {
      distinctDevices.add(hash);
      distinctSubnets.add(hash);
    }
  }
  for (const report of allPlaceReports) {
    distinctDevices.add(report.deviceHash);
    distinctSubnets.add(report.subnetHash);
  }

  return (
    distinctDevices.size >= COMMUNITY_VERIFY_DISTINCT_SUBNETS &&
    distinctSubnets.size >= COMMUNITY_VERIFY_DISTINCT_SUBNETS
  );
}

export function aggregatePlaceSnapshot(
  place: Place,
  allReportsForPlace: readonly QueueReport[],
  nowMs: number,
): PlaceSnapshot {
  const sortedAll = [...allReportsForPlace].sort(
    (a, b) => b.createdAtMs - a.createdAtMs,
  );
  const activeReports = sortedAll.filter((report) => {
    const ageMs = nowMs - report.createdAtMs;
    return ageMs >= 0 && ageMs < ACTIVE_WINDOW_MS;
  });

  const recentReports: PublicQueueReport[] = activeReports
    .slice(0, RECENT_REPORTS_LIMIT)
    .map((report) => ({
      id: report.id,
      status: report.status,
      blockers: report.blockers,
      note: report.note,
      createdAtMs: report.createdAtMs,
    }));

  const publicPlace = toPublicPlace(place);
  const isCommunityUnverified = !isCommunityPlaceVerified(place, sortedAll);
  const peakHours = buildPeakHoursProfile(sortedAll, nowMs);

  if (activeReports.length === 0) {
    return {
      place: publicPlace,
      resolvedStatus: "no_recent",
      activeReportCount: 0,
      isDisputed: false,
      isCommunityUnverified,
      activeBlockers: [],
      latestNote: null,
      lastReportedAtMs: sortedAll[0]?.createdAtMs ?? null,
      recentReports: [],
      peakHours,
    };
  }

  const scores: Record<QueueStatus, number> = {
    short: 0,
    moderate: 0,
    long: 0,
    cutoff: 0,
    closed: 0,
  };

  const blockerWeights = new Map<OperationalBlocker, number>();

  for (const report of activeReports) {
    const ageMs = nowMs - report.createdAtMs;
    const effectiveWeight =
      Math.max(0.05, report.weight) * computeRecencyFactor(ageMs);
    scores[report.status] += effectiveWeight;

    for (const blocker of report.blockers) {
      blockerWeights.set(
        blocker,
        (blockerWeights.get(blocker) ?? 0) + effectiveWeight,
      );
    }
  }

  const ranked = [...QUEUE_STATUSES].sort((a, b) => {
    const diff = scores[b] - scores[a];
    if (Math.abs(diff) > 1e-9) {
      return diff;
    }
    return STATUS_SEVERITY_RANK[b] - STATUS_SEVERITY_RANK[a];
  });

  const winner = ranked[0];
  const winnerScore = scores[winner];

  const hasPolarizedOpponent = QUEUE_STATUSES.some(
    (status) =>
      status !== winner &&
      Math.abs(STATUS_SEVERITY_RANK[winner] - STATUS_SEVERITY_RANK[status]) >=
        2 &&
      winnerScore > 0 &&
      scores[status] / winnerScore >= DISPUTED_RUNNER_UP_RATIO,
  );

  const isDisputed =
    activeReports.length >= DISPUTED_MIN_REPORTS && hasPolarizedOpponent;

  const activeBlockers = [...blockerWeights.entries()]
    .filter(([, weight]) => weight >= 0.2)
    .sort((a, b) => {
      const diff = b[1] - a[1];
      if (Math.abs(diff) > 1e-9) {
        return diff;
      }
      return a[0].localeCompare(b[0]);
    })
    .map(([blocker]) => blocker);

  const latestWithNote = activeReports.find((report) => report.note.length > 0);

  return {
    place: publicPlace,
    resolvedStatus: winner as ResolvedQueueStatus,
    activeReportCount: activeReports.length,
    isDisputed,
    isCommunityUnverified,
    activeBlockers,
    latestNote: latestWithNote?.note ?? null,
    lastReportedAtMs: activeReports[0].createdAtMs,
    recentReports,
    peakHours,
  };
}

export function buildBoardSnapshot(
  places: readonly Place[],
  reports: readonly QueueReport[],
  nowMs: number,
): BoardSnapshot {
  const reportsByPlace = new Map<string, QueueReport[]>();
  for (const report of reports) {
    const list = reportsByPlace.get(report.placeId);
    if (list) {
      list.push(report);
    } else {
      reportsByPlace.set(report.placeId, [report]);
    }
  }

  const snapshots = places.map((place) =>
    aggregatePlaceSnapshot(place, reportsByPlace.get(place.id) ?? [], nowMs),
  );

  snapshots.sort((a, b) => {
    const aLive = a.activeReportCount > 0 ? 1 : 0;
    const bLive = b.activeReportCount > 0 ? 1 : 0;
    if (aLive !== bLive) {
      return bLive - aLive;
    }
    if (aLive === 1 && bLive === 1) {
      const aTime = a.lastReportedAtMs ?? 0;
      const bTime = b.lastReportedAtMs ?? 0;
      if (aTime !== bTime) {
        return bTime - aTime;
      }
    }
    return a.place.name.localeCompare(b.place.name);
  });

  const totalActiveReports = snapshots.reduce(
    (sum, item) => sum + item.activeReportCount,
    0,
  );

  return {
    generatedAtMs: nowMs,
    places: snapshots,
    totalActiveReports,
  };
}
