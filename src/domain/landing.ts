import {
  BATAAN_MUNICIPALITIES,
  PLACE_CATEGORIES,
  PLACE_CATEGORY_LABELS,
  type BataanMunicipality,
  type BoardSnapshot,
  type PlaceCategory,
  type PlaceSnapshot,
} from "./types";

const PREFERRED_FEATURED_IDS = [
  "bghmc-opd-abtc",
  "the-bunker-bataeno-pass",
  "nbi-bataan",
  "sss-balanga",
] as const;

export interface CategoryCoverageRow {
  category: PlaceCategory;
  label: string;
  count: number;
  liveCount: number;
  examples: string[];
}

export interface MunicipalityCoverageRow {
  municipality: BataanMunicipality;
  count: number;
  liveCount: number;
}

export interface CoverageStats {
  totalPlaces: number;
  totalLivePlaces: number;
  totalActiveReports: number;
  coveredMunicipalities: number;
  categories: CategoryCoverageRow[];
  municipalities: MunicipalityCoverageRow[];
}

export function selectFeaturedPlaces(
  snapshot: BoardSnapshot,
  limit = 4,
): PlaceSnapshot[] {
  const safeLimit = Math.max(0, Math.floor(limit));
  if (safeLimit === 0 || snapshot.places.length === 0) {
    return [];
  }

  const chosen: PlaceSnapshot[] = [];
  const seen = new Set<string>();

  const liveSorted = snapshot.places
    .filter((item) => item.activeReportCount > 0)
    .sort((a, b) => {
      if (b.activeReportCount !== a.activeReportCount) {
        return b.activeReportCount - a.activeReportCount;
      }
      return (b.lastReportedAtMs ?? 0) - (a.lastReportedAtMs ?? 0);
    });

  for (const item of liveSorted) {
    if (chosen.length >= safeLimit) break;
    if (!seen.has(item.place.id)) {
      chosen.push(item);
      seen.add(item.place.id);
    }
  }

  for (const preferredId of PREFERRED_FEATURED_IDS) {
    if (chosen.length >= safeLimit) break;
    const match = snapshot.places.find((item) => item.place.id === preferredId);
    if (match && !seen.has(match.place.id)) {
      chosen.push(match);
      seen.add(match.place.id);
    }
  }

  for (const item of snapshot.places) {
    if (chosen.length >= safeLimit) break;
    if (!seen.has(item.place.id)) {
      chosen.push(item);
      seen.add(item.place.id);
    }
  }

  return chosen;
}

export function computeCoverageStats(snapshot: BoardSnapshot): CoverageStats {
  const categoryMap = new Map<PlaceCategory, PlaceSnapshot[]>();
  for (const category of PLACE_CATEGORIES) {
    categoryMap.set(category, []);
  }

  const municipalityMap = new Map<BataanMunicipality, PlaceSnapshot[]>();
  for (const municipality of BATAAN_MUNICIPALITIES) {
    municipalityMap.set(municipality, []);
  }

  let totalLivePlaces = 0;

  for (const item of snapshot.places) {
    if (item.activeReportCount > 0) {
      totalLivePlaces += 1;
    }
    const catList = categoryMap.get(item.place.category);
    if (catList) {
      catList.push(item);
    }
    const muniList = municipalityMap.get(item.place.municipality);
    if (muniList) {
      muniList.push(item);
    }
  }

  const categories: CategoryCoverageRow[] = PLACE_CATEGORIES.map((category) => {
    const entries = categoryMap.get(category) ?? [];
    return {
      category,
      label: PLACE_CATEGORY_LABELS[category],
      count: entries.length,
      liveCount: entries.filter((item) => item.activeReportCount > 0).length,
      examples: entries.slice(0, 2).map((item) => item.place.name),
    };
  });

  const municipalities: MunicipalityCoverageRow[] = BATAAN_MUNICIPALITIES.map(
    (municipality) => {
      const entries = municipalityMap.get(municipality) ?? [];
      return {
        municipality,
        count: entries.length,
        liveCount: entries.filter((item) => item.activeReportCount > 0).length,
      };
    },
  );

  const coveredMunicipalities = municipalities.filter(
    (row) => row.count > 0,
  ).length;

  return {
    totalPlaces: snapshot.places.length,
    totalLivePlaces,
    totalActiveReports: snapshot.totalActiveReports,
    coveredMunicipalities,
    categories,
    municipalities,
  };
}

export function buildLandingBoardHref(params?: {
  town?: BataanMunicipality;
  category?: PlaceCategory;
  query?: string;
}): string {
  if (!params) {
    return "/board";
  }
  const search = new URLSearchParams();
  if (params.town) {
    search.set("town", params.town);
  }
  if (params.category) {
    search.set("category", params.category);
  }
  if (params.query && params.query.trim().length > 0) {
    search.set("q", params.query.trim());
  }
  const qs = search.toString();
  return qs ? `/board?${qs}` : "/board";
}
