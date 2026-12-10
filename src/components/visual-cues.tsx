import {
  AlertCircle,
  Ban,
  Building2,
  Bus,
  CalendarOff,
  CheckCircle2,
  Clock,
  CreditCard,
  DoorClosed,
  Flame,
  HeartPulse,
  Hourglass,
  Landmark,
  Megaphone,
  MinusCircle,
  PackageX,
  ShoppingBag,
  UserX,
  Users,
  UtensilsCrossed,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import type { ScheduleAssessment, ScheduleState } from "@/domain/schedule";
import {
  OPERATIONAL_BLOCKER_LABELS,
  QUEUE_STATUS_META,
  type OperationalBlocker,
  type PlaceCategory,
  type ResolvedQueueStatus,
} from "@/domain/types";

export const CATEGORY_ICON_MAP: Record<PlaceCategory, LucideIcon> = {
  health: HeartPulse,
  gov_agency: Landmark,
  city_municipal: Building2,
  barangay: Users,
  popup: Megaphone,
  bank: CreditCard,
  retail_food: ShoppingBag,
  transport: Bus,
};

export const CATEGORY_TONE_CLASS: Record<PlaceCategory, string> = {
  health: "cat-tone-neutral",
  gov_agency: "cat-tone-neutral",
  city_municipal: "cat-tone-neutral",
  barangay: "cat-tone-neutral",
  popup: "cat-tone-neutral",
  bank: "cat-tone-neutral",
  retail_food: "cat-tone-neutral",
  transport: "cat-tone-neutral",
};

export const STATUS_ICON_MAP: Record<ResolvedQueueStatus, LucideIcon> = {
  short: CheckCircle2,
  moderate: Clock,
  long: Hourglass,
  cutoff: Ban,
  closed: DoorClosed,
  no_recent: MinusCircle,
};

export const STATUS_METER_LEVEL: Record<ResolvedQueueStatus, number> = {
  no_recent: 0,
  short: 1,
  moderate: 2,
  long: 3,
  cutoff: 0,
  closed: 0,
};

export const SCHEDULE_ICON_MAP: Record<ScheduleState, LucideIcon> = {
  open_24h: CheckCircle2,
  open_light: CheckCircle2,
  open_busy: Flame,
  lunch_break: UtensilsCrossed,
  closing_soon: Clock,
  closed: DoorClosed,
  holiday_closed: CalendarOff,
};

export const BLOCKER_ICON_MAP: Record<OperationalBlocker, LucideIcon> = {
  staff_out: UserX,
  back_afternoon: Clock,
  system_offline: WifiOff,
  no_stock: PackageX,
  lunch_break: UtensilsCrossed,
};

export function CategoryIconBadge({
  category,
  size = "md",
}: {
  category: PlaceCategory;
  size?: "sm" | "md" | "lg";
}) {
  const Icon = CATEGORY_ICON_MAP[category];
  const iconPx = size === "sm" ? 13 : size === "lg" ? 18 : 15;
  return (
    <span
      className={`cat-badge cat-badge-${size} ${CATEGORY_TONE_CLASS[category]}`}
      aria-hidden="true"
    >
      <Icon size={iconPx} strokeWidth={1.9} />
    </span>
  );
}

export function StatusPill({
  status,
  variant = "short",
  showMeter = false,
}: {
  status: ResolvedQueueStatus;
  variant?: "short" | "full";
  showMeter?: boolean;
}) {
  const Icon = STATUS_ICON_MAP[status];
  const meta = QUEUE_STATUS_META[status];
  const level = STATUS_METER_LEVEL[status];

  return (
    <span className={`status-pill signal-pill-${status}`}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      <span>{variant === "full" ? meta.label : meta.shortLabel}</span>
      {showMeter && level > 0 && (
        <span className="signal-meter" aria-hidden="true">
          <span className={`meter-bar ${level >= 1 ? "filled" : ""}`} />
          <span className={`meter-bar ${level >= 2 ? "filled" : ""}`} />
          <span className={`meter-bar ${level >= 3 ? "filled" : ""}`} />
        </span>
      )}
    </span>
  );
}

export function ScheduleStatusPill({
  assessment,
}: {
  assessment: ScheduleAssessment;
}) {
  const Icon = SCHEDULE_ICON_MAP[assessment.state];
  return (
    <span className={`status-pill schedule-pill-${assessment.state}`}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      <span>{assessment.badgeLabel}</span>
    </span>
  );
}

export function BlockerChip({ blocker }: { blocker: OperationalBlocker }) {
  const Icon = BLOCKER_ICON_MAP[blocker];
  return (
    <span className="advisory-chip">
      <Icon size={12} strokeWidth={2} aria-hidden="true" />
      <span>{OPERATIONAL_BLOCKER_LABELS[blocker]}</span>
    </span>
  );
}

export function DisputedChip() {
  return (
    <span className="disputed-chip">
      <AlertCircle size={12} strokeWidth={2} aria-hidden="true" />
      <span>Mixed reports</span>
    </span>
  );
}
