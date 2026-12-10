import { z } from "zod";

export const BATAAN_MUNICIPALITIES = [
  "Balanga City",
  "Limay",
  "Mariveles",
  "Orani",
  "Dinalupihan",
  "Orion",
  "Pilar",
  "Abucay",
  "Samal",
  "Hermosa",
  "Bagac",
  "Morong",
] as const;

export type BataanMunicipality = (typeof BATAAN_MUNICIPALITIES)[number];

export const PLACE_CATEGORIES = [
  "health",
  "gov_agency",
  "city_municipal",
  "barangay",
  "popup",
  "bank",
  "retail_food",
  "transport",
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export const PLACE_CATEGORY_LABELS: Record<PlaceCategory, string> = {
  health: "Health & Pharmacies",
  gov_agency: "Gov Agencies",
  city_municipal: "City & Municipal",
  barangay: "Barangay Halls",
  popup: "Pop-Up & Releases",
  bank: "Banks & ATMs",
  retail_food: "Groceries & Food",
  transport: "Transport Hubs",
};

export const QUEUE_STATUSES = [
  "short",
  "moderate",
  "long",
  "cutoff",
  "closed",
] as const;

export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export type ResolvedQueueStatus = QueueStatus | "no_recent";

export const QUEUE_STATUS_META: Record<
  ResolvedQueueStatus,
  { label: string; shortLabel: string; description: string }
> = {
  short: {
    label: "Short Queue",
    shortLabel: "Short",
    description: "Under 20m wait",
  },
  moderate: {
    label: "Moderate Queue",
    shortLabel: "Moderate",
    description: "20–60m wait",
  },
  long: {
    label: "Long Queue",
    shortLabel: "Long",
    description: "Over 1h wait",
  },
  cutoff: {
    label: "Cut-off / Full",
    shortLabel: "Cut-off",
    description: "Reached daily limit",
  },
  closed: {
    label: "Closed",
    shortLabel: "Closed",
    description: "Office or branch closed",
  },
  no_recent: {
    label: "No Recent Reports",
    shortLabel: "Quiet",
    description: "No updates in 90m",
  },
};

export const OPERATIONAL_BLOCKERS = [
  "staff_out",
  "back_afternoon",
  "system_offline",
  "no_stock",
  "lunch_break",
] as const;

export type OperationalBlocker = (typeof OPERATIONAL_BLOCKERS)[number];

export const OPERATIONAL_BLOCKER_LABELS: Record<OperationalBlocker, string> = {
  staff_out: "Staff out / No signatory",
  back_afternoon: "Come back afternoon",
  system_offline: "System offline",
  no_stock: "No stock / vaccine",
  lunch_break: "Lunch break",
};

export type ReportSourceChannel = "web" | "mcp";

export interface PublicPlace {
  id: string;
  slug: string;
  name: string;
  municipality: BataanMunicipality;
  category: PlaceCategory;
  address: string;
  typicalHours: string;
  typicalPeak: string;
  notes?: string;
  tags: string[];
  lat?: number;
  lng?: number;
  source: "seeded" | "community" | "osm";
  isVerified?: boolean;
  createdAtMs: number;
}

export interface Place extends PublicPlace {
  createdByHash?: string;
  createdBySubnetHash?: string;
  confirmedByHashes?: string[];
}

export interface QueueReport {
  id: string;
  placeId: string;
  status: QueueStatus;
  blockers: OperationalBlocker[];
  note: string;
  deviceHash: string;
  subnetHash: string;
  weight: number;
  sourceChannel?: ReportSourceChannel;
  createdAtMs: number;
}

export interface PublicQueueReport {
  id: string;
  status: QueueStatus;
  blockers: OperationalBlocker[];
  note: string;
  createdAtMs: number;
}

export interface PeakHourPoint {
  hour: number;
  busynessScore: number;
  typicalStatus: QueueStatus;
  sampleCount: number;
}

export interface PeakHoursInsight {
  scope: "day_and_hour" | "all_days_hour" | "none";
  dayOfWeek: number;
  hour: number;
  typicalStatus: QueueStatus | null;
  busynessScore: number | null;
  sampleCount: number;
}

export interface PeakHoursProfile {
  totalSampleCount: number;
  windowDays: number;
  allDays: PeakHourPoint[];
  byDayOfWeek: Record<string, PeakHourPoint[]>;
  busiestHour: PeakHourPoint | null;
  currentSlotInsight: PeakHoursInsight;
}

export interface PlaceSnapshot {
  place: PublicPlace;
  resolvedStatus: ResolvedQueueStatus;
  activeReportCount: number;
  isDisputed: boolean;
  isCommunityUnverified: boolean;
  activeBlockers: OperationalBlocker[];
  latestNote: string | null;
  lastReportedAtMs: number | null;
  recentReports: PublicQueueReport[];
  peakHours?: PeakHoursProfile;
}

export interface BoardSnapshot {
  generatedAtMs: number;
  places: PlaceSnapshot[];
  totalActiveReports: number;
}

export const submitReportSchema = z.object({
  placeId: z.string().trim().min(2).max(120),
  status: z.enum(QUEUE_STATUSES),
  blockers: z.array(z.enum(OPERATIONAL_BLOCKERS)).max(5).default([]),
  note: z
    .string()
    .trim()
    .max(140)
    .optional()
    .default("")
    .transform((value) => value.replace(/\s+/g, " ")),
  clientToken: z.string().trim().min(8).max(128),
});

export const createPlaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3)
    .max(90)
    .transform((value) => value.replace(/\s+/g, " ")),
  municipality: z.enum(BATAAN_MUNICIPALITIES),
  category: z.enum(PLACE_CATEGORIES),
  address: z
    .string()
    .trim()
    .max(140)
    .optional()
    .default("")
    .transform((value) => value.replace(/\s+/g, " ")),
  typicalHours: z
    .string()
    .trim()
    .max(80)
    .optional()
    .default("Mon–Fri 8:00 AM – 5:00 PM"),
  tags: z.array(z.string().trim().min(2).max(32)).max(8).optional().default([]),
  initialReport: z
    .object({
      status: z.enum(QUEUE_STATUSES),
      blockers: z.array(z.enum(OPERATIONAL_BLOCKERS)).max(5).default([]),
      note: z
        .string()
        .trim()
        .max(140)
        .optional()
        .default("")
        .transform((value) => value.replace(/\s+/g, " ")),
    })
    .optional(),
  clientToken: z.string().trim().min(8).max(128),
});

export type SubmitReportInput = z.infer<typeof submitReportSchema>;
export type CreatePlaceInput = z.infer<typeof createPlaceSchema>;
