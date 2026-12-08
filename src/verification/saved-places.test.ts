import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  isPlaceSaved,
  MAX_SAVED_PLACES,
  parseSavedPlaces,
  removeSavedPlace,
  resolveSavedPlaceSnapshots,
  serializeSavedPlaces,
  toggleSavedPlace,
  toQuietSavedSnapshot,
} from "@/domain/saved-places";
import {
  BATAAN_MUNICIPALITIES,
  PLACE_CATEGORIES,
  type PlaceSnapshot,
  type PublicPlace,
} from "@/domain/types";

const placeArb: fc.Arbitrary<PublicPlace> = fc.record({
  id: fc.stringMatching(/^[a-z0-9-]{3,20}$/),
  slug: fc.stringMatching(/^[a-z0-9-]{3,24}$/),
  name: fc.string({ minLength: 1, maxLength: 40 }),
  municipality: fc.constantFrom(...BATAAN_MUNICIPALITIES),
  category: fc.constantFrom(...PLACE_CATEGORIES),
  address: fc.string({ minLength: 0, maxLength: 60 }),
  typicalHours: fc.constant("8:00 AM - 5:00 PM"),
  typicalPeak: fc.constant("9:00 AM - 11:00 AM"),
  tags: fc.array(fc.string({ minLength: 1, maxLength: 12 }), { maxLength: 5 }),
  source: fc.constantFrom("seeded", "community", "osm"),
  createdAtMs: fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 }),
});

describe("Formal Verification: Saved Places Local Persistence & Resolution", () => {
  it("preserves unique IDs and respects MAX_SAVED_PLACES across serialize/parse round-trips", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            place: placeArb,
            savedAtMs: fc.integer({
              min: 1_700_000_000_000,
              max: 1_900_000_000_000,
            }),
          }),
          { maxLength: 65 },
        ),
        (entries) => {
          const parsed = parseSavedPlaces(serializeSavedPlaces(entries));
          expect(parsed.length).toBeLessThanOrEqual(MAX_SAVED_PLACES);
          const ids = parsed.map((entry) => entry.place.id);
          expect(new Set(ids).size).toBe(ids.length);

          const reparsed = parseSavedPlaces(serializeSavedPlaces(parsed));
          expect(reparsed).toEqual(parsed);
        },
      ),
    );
  });

  it("satisfies toggle involution, uniqueness, and cap invariants", () => {
    fc.assert(
      fc.property(
        fc.array(placeArb, { maxLength: 60 }),
        placeArb,
        fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
        (initialPlaces, targetPlace, nowMs) => {
          let entries = parseSavedPlaces(null);
          for (const p of initialPlaces) {
            entries = toggleSavedPlace(entries, p, nowMs).entries;
          }

          const wasSaved = isPlaceSaved(entries, targetPlace.id);
          const first = toggleSavedPlace(entries, targetPlace, nowMs);
          expect(first.saved).toBe(!wasSaved);
          expect(isPlaceSaved(first.entries, targetPlace.id)).toBe(!wasSaved);
          expect(first.entries.length).toBeLessThanOrEqual(MAX_SAVED_PLACES);

          const idsAfterFirst = first.entries.map((entry) => entry.place.id);
          expect(new Set(idsAfterFirst).size).toBe(idsAfterFirst.length);

          if (entries.length < MAX_SAVED_PLACES || wasSaved) {
            const second = toggleSavedPlace(
              first.entries,
              targetPlace,
              nowMs + 1,
            );
            expect(second.saved).toBe(wasSaved);
            expect(isPlaceSaved(second.entries, targetPlace.id)).toBe(wasSaved);
          }
        },
      ),
    );
  });

  it("removes only the target place without disturbing other entries", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(placeArb, {
          selector: (p) => p.id,
          minLength: 1,
          maxLength: 25,
        }),
        fc.nat(),
        (uniquePlaces, indexSeed) => {
          const entries = uniquePlaces.map((place, idx) => ({
            place,
            savedAtMs: 1_700_000_000_000 + idx,
          }));
          const target = entries[indexSeed % entries.length];
          const remaining = removeSavedPlace(entries, target.place.id);

          expect(isPlaceSaved(remaining, target.place.id)).toBe(false);
          expect(remaining.length).toBe(entries.length - 1);
          expect(remaining.map((e) => e.place.id)).toEqual(
            entries
              .filter((e) => e.place.id !== target.place.id)
              .map((e) => e.place.id),
          );
        },
      ),
    );
  });

  it("recovers safely from arbitrary corrupt localStorage payloads", () => {
    fc.assert(
      fc.property(fc.string(), (corruptRaw) => {
        const parsed = parseSavedPlaces(corruptRaw);
        expect(Array.isArray(parsed)).toBe(true);
        expect(parsed.length).toBeLessThanOrEqual(MAX_SAVED_PLACES);
      }),
    );

    expect(parseSavedPlaces(null)).toEqual([]);
    expect(parseSavedPlaces("")).toEqual([]);
    expect(parseSavedPlaces('{"not":"an-array"}')).toEqual([]);
  });

  it("resolves live snapshots when available and falls back to quiet snapshots otherwise", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(placeArb, {
          selector: (p) => p.id,
          minLength: 1,
          maxLength: 15,
        }),
        (places) => {
          const entries = places.map((place, idx) => ({
            place,
            savedAtMs: 1_700_000_000_000 + idx,
          }));
          const liveCandidate = places[0];
          const liveSnapshot: PlaceSnapshot = {
            ...toQuietSavedSnapshot(liveCandidate),
            resolvedStatus: "moderate",
            activeReportCount: 3,
            latestNote: "Line moving steadily",
          };

          const resolved = resolveSavedPlaceSnapshots(entries, [liveSnapshot]);
          expect(resolved.length).toBe(entries.length);
          expect(resolved[0].resolvedStatus).toBe("moderate");
          expect(resolved[0].activeReportCount).toBe(3);

          for (let i = 1; i < resolved.length; i += 1) {
            if (resolved[i].place.slug !== liveCandidate.slug) {
              expect(resolved[i].resolvedStatus).toBe("no_recent");
              expect(resolved[i].activeReportCount).toBe(0);
              expect(resolved[i].place.id).toBe(entries[i].place.id);
            }
          }
        },
      ),
    );
  });
});
