import { useCallback, useEffect, useMemo, useState } from "react";
import {
  parseSavedPlaces,
  removeSavedPlace,
  SAVED_PLACES_STORAGE_KEY,
  serializeSavedPlaces,
  toggleSavedPlace,
  type SavedPlaceEntry,
} from "@/domain/saved-places";
import type { PublicPlace } from "@/domain/types";

const SAVED_PLACES_EVENT = "crowdq:saved-places-changed";

function readStoredSavedPlaces(): SavedPlaceEntry[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    return parseSavedPlaces(
      window.localStorage.getItem(SAVED_PLACES_STORAGE_KEY),
    );
  } catch {
    return [];
  }
}

function writeStoredSavedPlaces(entries: SavedPlaceEntry[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      SAVED_PLACES_STORAGE_KEY,
      serializeSavedPlaces(entries),
    );
    window.dispatchEvent(new CustomEvent(SAVED_PLACES_EVENT));
  } catch {
    void 0;
  }
}

export function useSavedPlaces() {
  const [savedEntries, setSavedEntries] = useState<SavedPlaceEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSavedEntries(readStoredSavedPlaces());
    setHydrated(true);

    function syncFromStorage() {
      setSavedEntries(readStoredSavedPlaces());
    }

    function handleStorage(event: StorageEvent) {
      if (event.key === null || event.key === SAVED_PLACES_STORAGE_KEY) {
        syncFromStorage();
      }
    }

    window.addEventListener("storage", handleStorage);
    window.addEventListener(SAVED_PLACES_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(SAVED_PLACES_EVENT, syncFromStorage);
    };
  }, []);

  const savedIds = useMemo(
    () => new Set(savedEntries.map((entry) => entry.place.id)),
    [savedEntries],
  );

  const isSaved = useCallback(
    (placeId: string) => savedIds.has(placeId),
    [savedIds],
  );

  const toggleSave = useCallback((place: PublicPlace): boolean => {
    const current = readStoredSavedPlaces();
    const result = toggleSavedPlace(current, place, Date.now());
    setSavedEntries(result.entries);
    writeStoredSavedPlaces(result.entries);
    return result.saved;
  }, []);

  const removeSave = useCallback((placeId: string) => {
    const current = readStoredSavedPlaces();
    const next = removeSavedPlace(current, placeId);
    setSavedEntries(next);
    writeStoredSavedPlaces(next);
  }, []);

  return {
    savedEntries,
    savedIds,
    hydrated,
    isSaved,
    toggleSave,
    removeSave,
  };
}
