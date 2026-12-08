import { z } from "zod";
import {
  BATAAN_MUNICIPALITIES,
  PLACE_CATEGORIES,
  type PlaceSnapshot,
  type PublicPlace,
} from "./types";

export const SAVED_PLACES_STORAGE_KEY = "crowdq_ph_saved_places_v1";
export const MAX_SAVED_PLACES = 50;

const publicPlaceSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  municipality: z.enum(BATAAN_MUNICIPALITIES),
  category: z.enum(PLACE_CATEGORIES),
  address: z.string(),
  typicalHours: z.string(),
  typicalPeak: z.string(),
  notes: z.string().optional(),
  tags: z.array(z.string()),
  lat: z.number().finite().optional(),
  lng: z.number().finite().optional(),
  source: z.enum(["seeded", "community", "osm"]),
  isVerified: z.boolean().optional(),
  createdAtMs: z.number().finite(),
});

const savedPlaceEntrySchema = z.object({
  place: publicPlaceSchema,
  savedAtMs: z.number().finite(),
});

export type SavedPlaceEntry = z.infer<typeof savedPlaceEntrySchema>;

export function parseSavedPlaces(raw: string | null): SavedPlaceEntry[] {
  if (!raw || raw.trim().length === 0) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seenIds = new Set<string>();
    const results: SavedPlaceEntry[] = [];
    for (const item of parsed) {
      const checked = savedPlaceEntrySchema.safeParse(item);
      if (!checked.success) {
        continue;
      }
      if (seenIds.has(checked.data.place.id)) {
        continue;
      }
      seenIds.add(checked.data.place.id);
      results.push(checked.data);
      if (results.length >= MAX_SAVED_PLACES) {
        break;
      }
    }
    return results;
  } catch {
    return [];
  }
}

export function serializeSavedPlaces(entries: SavedPlaceEntry[]): string {
  return JSON.stringify(entries.slice(0, MAX_SAVED_PLACES));
}

export function isPlaceSaved(
  entries: SavedPlaceEntry[],
  placeId: string,
): boolean {
  return entries.some((entry) => entry.place.id === placeId);
}

export function toggleSavedPlace(
  entries: SavedPlaceEntry[],
  place: PublicPlace,
  nowMs: number = Date.now(),
): { entries: SavedPlaceEntry[]; saved: boolean } {
  const exists = isPlaceSaved(entries, place.id);
  if (exists) {
    return {
      entries: entries.filter((entry) => entry.place.id !== place.id),
      saved: false,
    };
  }
  const nextEntry: SavedPlaceEntry = {
    place,
    savedAtMs: Number.isFinite(nowMs) ? nowMs : Date.now(),
  };
  const deduped = entries.filter((entry) => entry.place.id !== place.id);
  return {
    entries: [nextEntry, ...deduped].slice(0, MAX_SAVED_PLACES),
    saved: true,
  };
}

export function removeSavedPlace(
  entries: SavedPlaceEntry[],
  placeId: string,
): SavedPlaceEntry[] {
  return entries.filter((entry) => entry.place.id !== placeId);
}

export function toQuietSavedSnapshot(place: PublicPlace): PlaceSnapshot {
  return {
    place,
    resolvedStatus: "no_recent",
    activeReportCount: 0,
    isDisputed: false,
    isCommunityUnverified: place.source === "community" && !place.isVerified,
    activeBlockers: [],
    latestNote: null,
    lastReportedAtMs: null,
    recentReports: [],
  };
}

export function resolveSavedPlaceSnapshots(
  entries: SavedPlaceEntry[],
  livePlaces: PlaceSnapshot[],
): PlaceSnapshot[] {
  const byId = new Map<string, PlaceSnapshot>();
  const bySlug = new Map<string, PlaceSnapshot>();
  for (const snapshot of livePlaces) {
    byId.set(snapshot.place.id, snapshot);
    bySlug.set(snapshot.place.slug, snapshot);
  }
  return entries.map((entry) => {
    const matched = byId.get(entry.place.id) ?? bySlug.get(entry.place.slug);
    return matched ?? toQuietSavedSnapshot(entry.place);
  });
}
