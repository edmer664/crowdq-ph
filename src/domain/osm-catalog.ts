import rawOsmPois from "./bataan-osm-pois.json";
import type {
  BataanMunicipality,
  Place,
  PlaceCategory,
  PublicPlace,
} from "./types";

interface RawOsmPoi {
  id: string;
  slug: string;
  name: string;
  municipality: BataanMunicipality;
  category: PlaceCategory;
  address: string;
  typicalHours: string;
  tags: string[];
  lat: number;
  lng: number;
}

const OSM_CATALOG_TIMESTAMP_MS = Date.UTC(2026, 0, 1);

function toOsmPlace(raw: RawOsmPoi): Place {
  return {
    id: raw.id,
    slug: raw.slug,
    name: raw.name,
    municipality: raw.municipality,
    category: raw.category,
    address: raw.address,
    typicalHours: raw.typicalHours,
    typicalPeak: "Varies by day",
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    lat: raw.lat,
    lng: raw.lng,
    source: "osm",
    isVerified: true,
    createdAtMs: OSM_CATALOG_TIMESTAMP_MS,
  };
}

export const BATAAN_OSM_CATALOG: readonly Place[] = (
  rawOsmPois as RawOsmPoi[]
).map(toOsmPlace);

const OSM_BY_ID_OR_SLUG = new Map<string, Place>();
for (const place of BATAAN_OSM_CATALOG) {
  OSM_BY_ID_OR_SLUG.set(place.id, place);
  OSM_BY_ID_OR_SLUG.set(place.slug, place);
}

export function findOsmCatalogPlaceByIdOrSlug(idOrSlug: string): Place | null {
  return OSM_BY_ID_OR_SLUG.get(idOrSlug) ?? null;
}

export function getPublicOsmCatalog(): PublicPlace[] {
  return BATAAN_OSM_CATALOG.map((place) => ({
    id: place.id,
    slug: place.slug,
    name: place.name,
    municipality: place.municipality,
    category: place.category,
    address: place.address,
    typicalHours: place.typicalHours,
    typicalPeak: place.typicalPeak,
    tags: place.tags,
    lat: place.lat,
    lng: place.lng,
    source: place.source,
    isVerified: true,
    createdAtMs: place.createdAtMs,
  }));
}
