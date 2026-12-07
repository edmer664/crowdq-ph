import type { PublicPlace } from "./types";

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(
  latA: number,
  lngA: number,
  latB: number,
  lngB: number,
): number {
  const dLat = toRadians(latB - latA);
  const dLng = toRadians(lngB - lngA);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(toRadians(latA)) *
      Math.cos(toRadians(latB)) *
      sinHalfLng *
      sinHalfLng;
  const clampedA = Math.min(1, Math.max(0, a));
  return (
    2 *
    EARTH_RADIUS_KM *
    Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA))
  );
}

export function formatDistanceKm(km: number): string {
  if (km < 1) {
    return `${Math.max(100, Math.round((km * 1000) / 50) * 50)} m`;
  }
  return `${km.toFixed(1)} km`;
}

export function buildDirectionsUrl(
  place: Pick<PublicPlace, "name" | "municipality" | "lat" | "lng">,
): string {
  if (typeof place.lat === "number" && typeof place.lng === "number") {
    return `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`;
  }
  const query = encodeURIComponent(
    `${place.name}, ${place.municipality}, Bataan, Philippines`,
  );
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}
