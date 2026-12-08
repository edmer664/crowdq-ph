import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { getStore } from "@netlify/blobs";
import {
  checkDailyOsmPromotionCap,
  checkDailyPlaceCreationCap,
  checkReportCooldown,
  computeSubnetBurstWeight,
  deriveIdentityHashes,
  MAX_AGENT_REPORT_WEIGHT,
} from "./anti-abuse";
import { BATAAN_SEED_PLACES } from "./bataan-seed";
import {
  ACTIVE_WINDOW_MS,
  aggregatePlaceSnapshot,
  buildBoardSnapshot,
  findDuplicatePlace,
  isCommunityPlaceVerified,
  normalizePlaceKey,
  slugifyPlace,
  toPublicPlace,
} from "./consensus";
import { haversineKm } from "./geo";
import { findOsmCatalogPlaceByIdOrSlug } from "./osm-catalog";
import { HISTORY_WINDOW_MS } from "./peak-hours";
import type {
  BoardSnapshot,
  CreatePlaceInput,
  OperationalBlocker,
  Place,
  PlaceSnapshot,
  PublicPlace,
  QueueReport,
  QueueStatus,
  ReportSourceChannel,
  SubmitReportInput,
} from "./types";

interface PersistedState {
  communityPlaces: Place[];
  reports: QueueReport[];
}

const BLOB_STORE_NAME = "crowdq-ph-snapshots";
const BLOB_BOARD_KEY = "board-snapshot-v3";
const BLOB_STATE_KEY = "state-fallback-v1";
const SNAPSHOT_TTL_MS = 60_000;
const FALLBACK_HISTORY_REPORT_CAP = 5000;

let schemaPromise: Promise<void> | null = null;
let memoryFallbackState: PersistedState = { communityPlaces: [], reports: [] };

function isServerlessRuntime(): boolean {
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

function getLocalStorePath(): string {
  return isServerlessRuntime()
    ? join(tmpdir(), "crowdq-ph-state.json")
    : join(process.cwd(), ".crowdq-local-store.json");
}

function getSecretSalt(): string {
  return process.env.CROWDQ_HASH_SALT || "crowdq-ph-default-dev-salt";
}

function getDatabaseUrl(): string | null {
  return process.env.NETLIFY_DATABASE_URL || process.env.DATABASE_URL || null;
}

function canUseNetlifyBlobs(): boolean {
  return Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT);
}

function readLocalFileState(): PersistedState {
  const path = getLocalStorePath();
  try {
    if (!existsSync(path)) {
      return memoryFallbackState;
    }
    const parsed = JSON.parse(readFileSync(path, "utf8")) as PersistedState;
    return {
      communityPlaces: Array.isArray(parsed.communityPlaces)
        ? parsed.communityPlaces
        : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    };
  } catch {
    return memoryFallbackState;
  }
}

function writeLocalFileState(state: PersistedState): void {
  memoryFallbackState = state;
  const path = getLocalStorePath();
  try {
    const dir = dirname(path);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(path, JSON.stringify(state), "utf8");
  } catch {
    return;
  }
}

async function readBlobPersistedState(): Promise<PersistedState | null> {
  if (!canUseNetlifyBlobs()) {
    return null;
  }
  try {
    const store = getStore(BLOB_STORE_NAME);
    const data = (await store.get(BLOB_STATE_KEY, {
      type: "json",
    })) as PersistedState | null;
    if (!data) {
      return { communityPlaces: [], reports: [] };
    }
    return {
      communityPlaces: Array.isArray(data.communityPlaces)
        ? data.communityPlaces
        : [],
      reports: Array.isArray(data.reports) ? data.reports : [],
    };
  } catch {
    return null;
  }
}

async function writeBlobPersistedState(
  state: PersistedState,
): Promise<boolean> {
  if (!canUseNetlifyBlobs()) {
    return false;
  }
  try {
    const store = getStore(BLOB_STORE_NAME);
    await store.setJSON(BLOB_STATE_KEY, state);
    return true;
  } catch {
    return false;
  }
}

async function ensureNeonSchema(
  sql: NeonQueryFunction<false, false>,
): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS places (
          id TEXT PRIMARY KEY,
          slug TEXT UNIQUE NOT NULL,
          normalized_key TEXT UNIQUE,
          name TEXT NOT NULL,
          municipality TEXT NOT NULL,
          category TEXT NOT NULL,
          address TEXT NOT NULL DEFAULT '',
          typical_hours TEXT NOT NULL DEFAULT '',
          typical_peak TEXT NOT NULL DEFAULT '',
          notes TEXT,
          tags JSONB NOT NULL DEFAULT '[]'::jsonb,
          lat DOUBLE PRECISION,
          lng DOUBLE PRECISION,
          source TEXT NOT NULL DEFAULT 'community',
          is_verified BOOLEAN NOT NULL DEFAULT FALSE,
          created_by_hash TEXT,
          created_by_subnet_hash TEXT,
          created_at_ms BIGINT NOT NULL
        )
      `;
      await sql`ALTER TABLE places ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE places ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION`;
      await sql`ALTER TABLE places ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION`;
      await sql`
        CREATE TABLE IF NOT EXISTS reports (
          id TEXT PRIMARY KEY,
          place_id TEXT NOT NULL,
          status TEXT NOT NULL,
          blockers JSONB NOT NULL DEFAULT '[]'::jsonb,
          note TEXT NOT NULL DEFAULT '',
          device_hash TEXT NOT NULL,
          subnet_hash TEXT NOT NULL,
          weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
          created_at_ms BIGINT NOT NULL
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_reports_place_created
        ON reports (place_id, created_at_ms DESC)
      `;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
}

function mergeSeededAndCommunityPlaces(communityPlaces: Place[]): Place[] {
  const byId = new Map<string, Place>();
  for (const place of BATAAN_SEED_PLACES) {
    byId.set(place.id, place);
  }
  for (const place of communityPlaces) {
    if (!byId.has(place.id)) {
      byId.set(place.id, place);
    }
  }
  return [...byId.values()];
}

async function loadAllPlacesAndReports(nowMs: number): Promise<{
  places: Place[];
  reports: QueueReport[];
  rawState: PersistedState;
}> {
  const dbUrl = getDatabaseUrl();
  const historyCutoffMs = nowMs - HISTORY_WINDOW_MS;

  if (dbUrl) {
    const sql = neon(dbUrl);
    await ensureNeonSchema(sql);

    const placeRows = (await sql`
      SELECT id, slug, name, municipality, category, address, typical_hours, typical_peak, notes, tags, lat, lng, source, is_verified, created_by_hash, created_by_subnet_hash, created_at_ms
      FROM places
      ORDER BY created_at_ms DESC
    `) as Record<string, unknown>[];

    const reportRows = (await sql`
      SELECT id, place_id, status, blockers, note, device_hash, subnet_hash, weight, created_at_ms
      FROM reports
      WHERE created_at_ms >= ${historyCutoffMs}
      ORDER BY created_at_ms DESC
      LIMIT 5000
    `) as Record<string, unknown>[];

    const communityPlaces: Place[] = placeRows.map((row) => ({
      id: String(row.id),
      slug: String(row.slug),
      name: String(row.name),
      municipality: String(row.municipality) as Place["municipality"],
      category: String(row.category) as Place["category"],
      address: String(row.address ?? ""),
      typicalHours: String(row.typical_hours ?? "Mon–Fri 8:00 AM – 5:00 PM"),
      typicalPeak: String(row.typical_peak ?? "Morning hours"),
      notes: row.notes ? String(row.notes) : undefined,
      tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
      lat:
        row.lat !== null && row.lat !== undefined ? Number(row.lat) : undefined,
      lng:
        row.lng !== null && row.lng !== undefined ? Number(row.lng) : undefined,
      source:
        row.source === "seeded"
          ? "seeded"
          : row.source === "osm"
            ? "osm"
            : "community",
      isVerified: Boolean(row.is_verified),
      createdByHash: row.created_by_hash
        ? String(row.created_by_hash)
        : undefined,
      createdBySubnetHash: row.created_by_subnet_hash
        ? String(row.created_by_subnet_hash)
        : undefined,
      createdAtMs: Number(row.created_at_ms),
    }));

    const reports: QueueReport[] = reportRows.map((row) => ({
      id: String(row.id),
      placeId: String(row.place_id),
      status: String(row.status) as QueueStatus,
      blockers: Array.isArray(row.blockers)
        ? (row.blockers as OperationalBlocker[])
        : [],
      note: String(row.note ?? ""),
      deviceHash: String(row.device_hash),
      subnetHash: String(row.subnet_hash),
      weight: Number(row.weight ?? 1.0),
      createdAtMs: Number(row.created_at_ms),
    }));

    return {
      places: mergeSeededAndCommunityPlaces(communityPlaces),
      reports,
      rawState: { communityPlaces, reports },
    };
  }

  const blobState = await readBlobPersistedState();
  const state = blobState ?? readLocalFileState();
  const historicalReports = state.reports.filter(
    (report) => report.createdAtMs >= historyCutoffMs,
  );
  return {
    places: mergeSeededAndCommunityPlaces(state.communityPlaces),
    reports: historicalReports,
    rawState: {
      communityPlaces: state.communityPlaces,
      reports: historicalReports,
    },
  };
}

async function writeBlobSnapshot(snapshot: BoardSnapshot): Promise<void> {
  if (!canUseNetlifyBlobs()) {
    return;
  }
  try {
    const store = getStore(BLOB_STORE_NAME);
    await store.setJSON(BLOB_BOARD_KEY, snapshot);
  } catch {
    return;
  }
}

async function readBlobSnapshot(): Promise<BoardSnapshot | null> {
  if (!canUseNetlifyBlobs()) {
    return null;
  }
  try {
    const store = getStore(BLOB_STORE_NAME);
    const data = (await store.get(BLOB_BOARD_KEY, {
      type: "json",
    })) as BoardSnapshot | null;
    return data && Array.isArray(data.places) ? data : null;
  } catch {
    return null;
  }
}

export function isCachedSnapshotValid(
  snapshot: BoardSnapshot,
  nowMs: number,
): boolean {
  if (
    nowMs - snapshot.generatedAtMs > SNAPSHOT_TTL_MS ||
    nowMs < snapshot.generatedAtMs - 5000
  ) {
    return false;
  }

  for (const item of snapshot.places) {
    if (item.activeReportCount === 0) {
      continue;
    }
    const freshCount = item.recentReports.filter((report) => {
      const ageMs = nowMs - report.createdAtMs;
      return ageMs >= 0 && ageMs < ACTIVE_WINDOW_MS;
    }).length;
    if (freshCount !== item.recentReports.length) {
      return false;
    }
  }

  return true;
}

export async function getBoardSnapshot(
  nowMs = Date.now(),
): Promise<BoardSnapshot> {
  const cached = await readBlobSnapshot();
  if (cached && isCachedSnapshotValid(cached, nowMs)) {
    return cached;
  }

  const { places, reports } = await loadAllPlacesAndReports(nowMs);
  const snapshot = buildBoardSnapshot(places, reports, nowMs);
  await writeBlobSnapshot(snapshot);
  return snapshot;
}

export async function getPlaceSnapshotBySlug(
  slug: string,
  nowMs = Date.now(),
): Promise<PlaceSnapshot | null> {
  const board = await getBoardSnapshot(nowMs);
  const existing = board.places.find(
    (item) => item.place.slug === slug || item.place.id === slug,
  );
  if (existing) {
    return existing;
  }
  const osmPlace = findOsmCatalogPlaceByIdOrSlug(slug);
  if (osmPlace) {
    return aggregatePlaceSnapshot(osmPlace, [], nowMs);
  }
  return null;
}

export type SubmitReportResult =
  | { ok: true; snapshot: BoardSnapshot; reportId: string }
  | {
      ok: false;
      code: "NOT_FOUND" | "COOLDOWN" | "DAILY_LIMIT";
      message: string;
      retryAfterSeconds?: number;
    };

function findNearbyMatchingPlace(
  existingPlaces: readonly Place[],
  candidate: Place,
): Place | null {
  const candidateKey = normalizePlaceKey(
    candidate.name,
    candidate.municipality,
  );
  for (const existing of existingPlaces) {
    if (
      normalizePlaceKey(existing.name, existing.municipality) !== candidateKey
    ) {
      continue;
    }
    if (
      typeof existing.lat === "number" &&
      typeof existing.lng === "number" &&
      typeof candidate.lat === "number" &&
      typeof candidate.lng === "number"
    ) {
      if (
        haversineKm(existing.lat, existing.lng, candidate.lat, candidate.lng) <=
        0.15
      ) {
        return existing;
      }
      continue;
    }
    return existing;
  }
  return null;
}

export async function submitQueueReport(
  input: SubmitReportInput,
  rawIp: string,
  nowMs = Date.now(),
  sourceChannel: ReportSourceChannel = "web",
): Promise<SubmitReportResult> {
  const { places, reports, rawState } = await loadAllPlacesAndReports(nowMs);
  const { deviceHash, subnetHash } = deriveIdentityHashes(
    rawIp,
    input.clientToken,
    nowMs,
    getSecretSalt(),
  );

  let place = places.find(
    (item) => item.id === input.placeId || item.slug === input.placeId,
  );
  let promotedPlace: Place | null = null;

  if (!place) {
    const osmPlace = findOsmCatalogPlaceByIdOrSlug(input.placeId);
    if (!osmPlace) {
      return { ok: false, code: "NOT_FOUND", message: "Location not found." };
    }
    const existingMatch = findNearbyMatchingPlace(places, osmPlace);
    if (existingMatch) {
      place = existingMatch;
    } else {
      const promoCap = checkDailyOsmPromotionCap(
        places,
        deviceHash,
        nowMs,
        subnetHash,
      );
      if (!promoCap.allowed) {
        return {
          ok: false,
          code: "DAILY_LIMIT",
          message:
            "Daily limit reached: you can activate up to 5 new nearby places per day.",
        };
      }
      promotedPlace = {
        ...osmPlace,
        source: "osm",
        isVerified: true,
        createdByHash: deviceHash,
        createdBySubnetHash: subnetHash,
        createdAtMs: nowMs,
      };
      place = promotedPlace;
    }
  }

  const cooldown = checkReportCooldown(reports, place.id, deviceHash, nowMs);
  if (!cooldown.allowed) {
    const mins = Math.ceil(cooldown.retryAfterSeconds / 60);
    return {
      ok: false,
      code: "COOLDOWN",
      message: `You already updated this location recently. Please wait ${mins} min${mins === 1 ? "" : "s"} before reporting again.`,
      retryAfterSeconds: cooldown.retryAfterSeconds,
    };
  }

  const baseWeight = computeSubnetBurstWeight(
    reports,
    place.id,
    subnetHash,
    nowMs,
  );
  const weight =
    sourceChannel === "mcp"
      ? Math.min(baseWeight, MAX_AGENT_REPORT_WEIGHT)
      : baseWeight;
  const newReport: QueueReport = {
    id: randomUUID(),
    placeId: place.id,
    status: input.status,
    blockers: [...new Set(input.blockers)],
    note: input.note,
    deviceHash,
    subnetHash,
    weight,
    sourceChannel,
    createdAtMs: nowMs,
  };

  const placeReportsAfter = [
    newReport,
    ...reports.filter((r) => r.placeId === place.id),
  ];
  const becomesVerified =
    place.source === "community" &&
    !place.isVerified &&
    isCommunityPlaceVerified(place, placeReportsAfter);

  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    const sql = neon(dbUrl);
    await ensureNeonSchema(sql);
    if (promotedPlace) {
      await sql`
        INSERT INTO places (id, slug, normalized_key, name, municipality, category, address, typical_hours, typical_peak, tags, lat, lng, source, is_verified, created_by_hash, created_by_subnet_hash, created_at_ms)
        VALUES (
          ${promotedPlace.id},
          ${promotedPlace.slug},
          ${`osm:${promotedPlace.id}`},
          ${promotedPlace.name},
          ${promotedPlace.municipality},
          ${promotedPlace.category},
          ${promotedPlace.address},
          ${promotedPlace.typicalHours},
          ${promotedPlace.typicalPeak},
          ${JSON.stringify(promotedPlace.tags)}::jsonb,
          ${promotedPlace.lat ?? null},
          ${promotedPlace.lng ?? null},
          ${promotedPlace.source},
          TRUE,
          ${promotedPlace.createdByHash ?? null},
          ${promotedPlace.createdBySubnetHash ?? null},
          ${promotedPlace.createdAtMs}
        )
        ON CONFLICT DO NOTHING
      `;
    }
    await sql`
      INSERT INTO reports (id, place_id, status, blockers, note, device_hash, subnet_hash, weight, created_at_ms)
      VALUES (
        ${newReport.id},
        ${newReport.placeId},
        ${newReport.status},
        ${JSON.stringify(newReport.blockers)}::jsonb,
        ${newReport.note},
        ${newReport.deviceHash},
        ${newReport.subnetHash},
        ${newReport.weight},
        ${newReport.createdAtMs}
      )
    `;
    if (becomesVerified) {
      await sql`UPDATE places SET is_verified = TRUE WHERE id = ${place.id}`;
    }
    const fresh = await loadAllPlacesAndReports(nowMs);
    const snapshot = buildBoardSnapshot(fresh.places, fresh.reports, nowMs);
    await writeBlobSnapshot(snapshot);
    return { ok: true, snapshot, reportId: newReport.id };
  }

  const baseCommunityPlaces = rawState.communityPlaces.map((item) =>
    item.id === place.id && becomesVerified
      ? { ...item, isVerified: true }
      : item,
  );
  const nextCommunityPlaces =
    promotedPlace &&
    !baseCommunityPlaces.some((item) => item.id === promotedPlace.id)
      ? [promotedPlace, ...baseCommunityPlaces]
      : baseCommunityPlaces;
  const nextState: PersistedState = {
    communityPlaces: nextCommunityPlaces,
    reports: [newReport, ...rawState.reports].slice(
      0,
      FALLBACK_HISTORY_REPORT_CAP,
    ),
  };

  const wroteBlob = await writeBlobPersistedState(nextState);
  if (!wroteBlob) {
    writeLocalFileState(nextState);
  }

  const snapshot = buildBoardSnapshot(
    mergeSeededAndCommunityPlaces(nextState.communityPlaces),
    nextState.reports,
    nowMs,
  );
  await writeBlobSnapshot(snapshot);

  return { ok: true, snapshot, reportId: newReport.id };
}

export type CreatePlaceResult =
  | { ok: true; place: PublicPlace; snapshot: BoardSnapshot }
  | {
      ok: false;
      code: "DUPLICATE" | "DAILY_LIMIT";
      message: string;
      existingPlace?: PublicPlace;
    };

export async function createCommunityPlace(
  input: CreatePlaceInput,
  rawIp: string,
  nowMs = Date.now(),
): Promise<CreatePlaceResult> {
  const { places, reports, rawState } = await loadAllPlacesAndReports(nowMs);
  const duplicate = findDuplicatePlace(places, input.name, input.municipality);
  if (duplicate) {
    return {
      ok: false,
      code: "DUPLICATE",
      message: `"${duplicate.name}" is already on the board. You can update its status directly.`,
      existingPlace: toPublicPlace(duplicate),
    };
  }

  const { deviceHash, subnetHash } = deriveIdentityHashes(
    rawIp,
    input.clientToken,
    nowMs,
    getSecretSalt(),
  );

  const capCheck = checkDailyPlaceCreationCap(
    places,
    deviceHash,
    nowMs,
    subnetHash,
  );
  if (!capCheck.allowed) {
    return {
      ok: false,
      code: "DAILY_LIMIT",
      message:
        "Daily limit reached: you can add up to 2 new locations per day.",
    };
  }

  const baseSlug = slugifyPlace(input.name, input.municipality);
  const slugExists = places.some(
    (item) => item.slug === baseSlug || item.id === baseSlug,
  );
  const uniqueSlug = slugExists
    ? `${baseSlug}-${randomUUID().slice(0, 4)}`
    : baseSlug;
  const normalizedKey = normalizePlaceKey(input.name, input.municipality);

  const newPlace: Place = {
    id: uniqueSlug,
    slug: uniqueSlug,
    name: input.name,
    municipality: input.municipality,
    category: input.category,
    address: input.address || `${input.municipality}, Bataan`,
    typicalHours: input.typicalHours || "Mon–Fri 8:00 AM – 5:00 PM",
    typicalPeak: "Varies by day",
    tags: input.tags ?? [],
    source: "community",
    isVerified: false,
    createdByHash: deviceHash,
    createdBySubnetHash: subnetHash,
    createdAtMs: nowMs,
  };

  let newReport: QueueReport | null = null;
  if (input.initialReport) {
    const weight = computeSubnetBurstWeight(
      reports,
      newPlace.id,
      subnetHash,
      nowMs,
    );
    newReport = {
      id: randomUUID(),
      placeId: newPlace.id,
      status: input.initialReport.status,
      blockers: [...new Set(input.initialReport.blockers)],
      note: input.initialReport.note,
      deviceHash,
      subnetHash,
      weight,
      createdAtMs: nowMs,
    };
  }

  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    const sql = neon(dbUrl);
    await ensureNeonSchema(sql);
    try {
      await sql`
        INSERT INTO places (id, slug, normalized_key, name, municipality, category, address, typical_hours, typical_peak, tags, source, is_verified, created_by_hash, created_by_subnet_hash, created_at_ms)
        VALUES (
          ${newPlace.id},
          ${newPlace.slug},
          ${normalizedKey},
          ${newPlace.name},
          ${newPlace.municipality},
          ${newPlace.category},
          ${newPlace.address},
          ${newPlace.typicalHours},
          ${newPlace.typicalPeak},
          ${JSON.stringify(newPlace.tags)}::jsonb,
          ${newPlace.source},
          FALSE,
          ${newPlace.createdByHash},
          ${newPlace.createdBySubnetHash},
          ${newPlace.createdAtMs}
        )
      `;
    } catch (err) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === "23505") {
        return {
          ok: false,
          code: "DUPLICATE",
          message:
            "This location was just added by another user. Refresh to update its status.",
        };
      }
      throw err;
    }

    if (newReport) {
      await sql`
        INSERT INTO reports (id, place_id, status, blockers, note, device_hash, subnet_hash, weight, created_at_ms)
        VALUES (
          ${newReport.id},
          ${newReport.placeId},
          ${newReport.status},
          ${JSON.stringify(newReport.blockers)}::jsonb,
          ${newReport.note},
          ${newReport.deviceHash},
          ${newReport.subnetHash},
          ${newReport.weight},
          ${newReport.createdAtMs}
        )
      `;
    }

    const fresh = await loadAllPlacesAndReports(nowMs);
    const snapshot = buildBoardSnapshot(fresh.places, fresh.reports, nowMs);
    await writeBlobSnapshot(snapshot);
    return { ok: true, place: toPublicPlace(newPlace), snapshot };
  }

  const nextState: PersistedState = {
    communityPlaces: [newPlace, ...rawState.communityPlaces],
    reports: newReport
      ? [newReport, ...rawState.reports].slice(0, FALLBACK_HISTORY_REPORT_CAP)
      : rawState.reports,
  };

  const wroteBlob = await writeBlobPersistedState(nextState);
  if (!wroteBlob) {
    writeLocalFileState(nextState);
  }

  const snapshot = buildBoardSnapshot(
    mergeSeededAndCommunityPlaces(nextState.communityPlaces),
    nextState.reports,
    nowMs,
  );
  await writeBlobSnapshot(snapshot);

  return { ok: true, place: toPublicPlace(newPlace), snapshot };
}
