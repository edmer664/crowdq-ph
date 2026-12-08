import { createHash } from "node:crypto";
import type { Place, QueueReport } from "./types";

export const REPORT_COOLDOWN_MS = 30 * 60 * 1000;
export const SUBNET_BURST_WINDOW_MS = 10 * 60 * 1000;
export const DAILY_PLACE_CREATION_LIMIT = 2;
export const DAILY_SUBNET_PLACE_CREATION_LIMIT = 5;
export const DAILY_OSM_PROMOTION_LIMIT = 5;
export const DAILY_SUBNET_OSM_PROMOTION_LIMIT = 15;
export const MIN_REPORT_WEIGHT = 0.25;
export const MAX_REPORT_WEIGHT = 1.0;
export const MAX_AGENT_REPORT_WEIGHT = 0.75;

function parseValidIpv4(ip: string): string[] | null {
  const octets = ip.split(".");
  if (octets.length !== 4) {
    return null;
  }
  for (const octet of octets) {
    if (!/^\d{1,3}$/.test(octet)) {
      return null;
    }
    const num = Number(octet);
    if (num < 0 || num > 255) {
      return null;
    }
  }
  return octets;
}

function expandIpv6Hextets(ip: string): string[] | null {
  const withoutZone = ip.split("%")[0].toLowerCase();
  const doubleColonParts = withoutZone.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  const left = doubleColonParts[0] ? doubleColonParts[0].split(":") : [];
  const right =
    doubleColonParts.length === 2 && doubleColonParts[1]
      ? doubleColonParts[1].split(":")
      : [];

  if (doubleColonParts.length === 1 && left.length !== 8) {
    return null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 0) {
    return null;
  }

  const full = [
    ...left,
    ...Array.from({ length: missing }, () => "0"),
    ...right,
  ];

  if (full.length !== 8) {
    return null;
  }

  for (const part of full) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) {
      return null;
    }
  }

  return full.map((part) => part.padStart(4, "0"));
}

export function extractSubnetPrefix(rawIp: string): string {
  const trimmed = rawIp.trim();
  if (!trimmed) {
    return "unknown";
  }

  let candidate = trimmed.split(",")[0].trim();
  if (candidate.startsWith("[") && candidate.includes("]")) {
    candidate = candidate.slice(1, candidate.indexOf("]"));
  }

  const lower = candidate.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    const mappedV4 = lower.slice(7);
    const octets = parseValidIpv4(mappedV4);
    if (octets) {
      return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
    }
  }

  const ipv4Octets = parseValidIpv4(candidate);
  if (ipv4Octets) {
    return `${ipv4Octets[0]}.${ipv4Octets[1]}.${ipv4Octets[2]}.0/24`;
  }

  if (candidate.includes(":")) {
    const hextets = expandIpv6Hextets(candidate);
    if (hextets) {
      return `${hextets[0]}:${hextets[1]}:${hextets[2]}::/48`;
    }
  }

  return "unknown";
}

export function getUtcDayKey(nowMs: number): string {
  const date = new Date(nowMs);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computeDailySaltedHash(
  value: string,
  dayKey: string,
  secretSalt: string,
): string {
  return createHash("sha256")
    .update(`${secretSalt}:${dayKey}:${value}`)
    .digest("hex")
    .slice(0, 32);
}

export function deriveIdentityHashes(
  rawIp: string,
  clientToken: string,
  nowMs: number,
  secretSalt: string,
): { deviceHash: string; subnetHash: string } {
  const dayKey = getUtcDayKey(nowMs);
  const subnetPrefix = extractSubnetPrefix(rawIp);
  const subnetHash = computeDailySaltedHash(
    `subnet:${subnetPrefix}`,
    dayKey,
    secretSalt,
  );
  const deviceHash = computeDailySaltedHash(
    `device:${subnetPrefix}:${clientToken.trim()}`,
    dayKey,
    secretSalt,
  );
  return { deviceHash, subnetHash };
}

export function checkReportCooldown(
  existingReports: readonly QueueReport[],
  placeId: string,
  deviceHash: string,
  nowMs: number,
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  let latestMatchingMs = -Infinity;
  for (const report of existingReports) {
    if (report.placeId === placeId && report.deviceHash === deviceHash) {
      if (report.createdAtMs > latestMatchingMs) {
        latestMatchingMs = report.createdAtMs;
      }
    }
  }

  if (latestMatchingMs === -Infinity) {
    return { allowed: true };
  }

  const elapsedMs = nowMs - latestMatchingMs;
  if (elapsedMs < REPORT_COOLDOWN_MS) {
    const remainingMs = REPORT_COOLDOWN_MS - Math.max(0, elapsedMs);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    };
  }

  return { allowed: true };
}

export function computeSubnetBurstWeight(
  existingReports: readonly QueueReport[],
  placeId: string,
  subnetHash: string,
  nowMs: number,
): number {
  let recentSameSubnetCount = 0;
  for (const report of existingReports) {
    const ageMs = nowMs - report.createdAtMs;
    if (
      report.placeId === placeId &&
      report.subnetHash === subnetHash &&
      ageMs >= 0 &&
      ageMs <= SUBNET_BURST_WINDOW_MS
    ) {
      recentSameSubnetCount += 1;
    }
  }

  if (recentSameSubnetCount < 3) {
    return MAX_REPORT_WEIGHT;
  }

  const decayed = 1 / (1 + (recentSameSubnetCount - 2) * 0.5);
  return Math.max(MIN_REPORT_WEIGHT, Math.min(MAX_REPORT_WEIGHT, decayed));
}

export function checkDailyPlaceCreationCap(
  existingPlaces: readonly Place[],
  deviceHash: string,
  nowMs: number,
  subnetHash?: string,
): { allowed: true } | { allowed: false; remainingToday: 0 } {
  const todayKey = getUtcDayKey(nowMs);
  let createdByDeviceToday = 0;
  let createdBySubnetToday = 0;

  for (const place of existingPlaces) {
    if (
      place.source !== "community" ||
      getUtcDayKey(place.createdAtMs) !== todayKey
    ) {
      continue;
    }
    if (place.createdByHash === deviceHash) {
      createdByDeviceToday += 1;
    }
    if (subnetHash && place.createdBySubnetHash === subnetHash) {
      createdBySubnetToday += 1;
    }
  }

  if (
    createdByDeviceToday >= DAILY_PLACE_CREATION_LIMIT ||
    createdBySubnetToday >= DAILY_SUBNET_PLACE_CREATION_LIMIT
  ) {
    return { allowed: false, remainingToday: 0 };
  }

  return { allowed: true };
}

export function checkDailyOsmPromotionCap(
  existingPlaces: readonly Place[],
  deviceHash: string,
  nowMs: number,
  subnetHash?: string,
): { allowed: true } | { allowed: false; remainingToday: 0 } {
  const todayKey = getUtcDayKey(nowMs);
  let promotedByDeviceToday = 0;
  let promotedBySubnetToday = 0;

  for (const place of existingPlaces) {
    if (
      place.source !== "osm" ||
      getUtcDayKey(place.createdAtMs) !== todayKey
    ) {
      continue;
    }
    if (place.createdByHash === deviceHash) {
      promotedByDeviceToday += 1;
    }
    if (subnetHash && place.createdBySubnetHash === subnetHash) {
      promotedBySubnetToday += 1;
    }
  }

  if (
    promotedByDeviceToday >= DAILY_OSM_PROMOTION_LIMIT ||
    promotedBySubnetToday >= DAILY_SUBNET_OSM_PROMOTION_LIMIT
  ) {
    return { allowed: false, remainingToday: 0 };
  }

  return { allowed: true };
}
