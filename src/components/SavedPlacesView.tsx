import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  Check,
  LayoutGrid,
  MessageSquarePlus,
  Navigation,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  buildDirectionsUrl,
  formatDistanceKm,
  haversineKm,
} from "@/domain/geo";
import { resolveSavedPlaceSnapshots } from "@/domain/saved-places";
import { evaluatePlaceSchedule } from "@/domain/schedule";
import {
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  QUEUE_STATUSES,
  type BoardSnapshot,
  type PlaceSnapshot,
  type QueueStatus,
} from "@/domain/types";
import { BottomDock } from "./BottomDock";
import { InlineReportShelf } from "./InlineReportShelf";
import { PeakHoursSparkline } from "./PeakHoursChart";
import { trackAnalyticsEvent } from "./analytics";
import { formatRelativeTime } from "./client-utils";
import { useSavedPlaces } from "./useSavedPlaces";
import {
  BlockerChip,
  CategoryIconBadge,
  DisputedChip,
  ScheduleStatusPill,
  StatusPill,
} from "./visual-cues";

interface SavedPlacesViewProps {
  initialSnapshot: BoardSnapshot;
}

export function SavedPlacesView({ initialSnapshot }: SavedPlacesViewProps) {
  const [snapshot, setSnapshot] = useState<BoardSnapshot>(initialSnapshot);
  const [clockNowMs, setClockNowMs] = useState<number>(
    initialSnapshot.generatedAtMs,
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | QueueStatus>("all");
  const [expandedPlaceId, setExpandedPlaceId] = useState<string | null>(null);
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const { savedEntries, hydrated, removeSave } = useSavedPlaces();

  useEffect(() => {
    setClockNowMs(Date.now());
    let cancelled = false;
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (!cancelled) {
            setUserCoords({
              lat: position.coords.latitude,
              lng: position.coords.longitude,
            });
          }
        },
        () => {
          void 0;
        },
        { enableHighAccuracy: false, timeout: 7000, maximumAge: 120_000 },
      );
    }
    const intervalId = window.setInterval(() => {
      setClockNowMs(Date.now());
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  const nowMs = Math.max(clockNowMs, snapshot.generatedAtMs);

  function showToastMessage(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3200);
  }

  async function refreshSnapshot() {
    setRefreshing(true);
    try {
      const response = await fetch("/api/snapshot");
      if (!response.ok) {
        showToastMessage("Could not refresh right now.");
        return;
      }
      const next = (await response.json()) as BoardSnapshot;
      setSnapshot(next);
      setClockNowMs(Date.now());
    } catch {
      showToastMessage("Network error while refreshing.");
    } finally {
      setRefreshing(false);
    }
  }

  const savedSnapshots = useMemo(
    () => resolveSavedPlaceSnapshots(savedEntries, snapshot.places),
    [savedEntries, snapshot.places],
  );

  const savedStats = useMemo(() => {
    const counts: Record<QueueStatus, number> = {
      short: 0,
      moderate: 0,
      long: 0,
      cutoff: 0,
      closed: 0,
    };
    let total = 0;
    for (const item of savedSnapshots) {
      if (item.activeReportCount > 0 && item.resolvedStatus !== "no_recent") {
        counts[item.resolvedStatus] += 1;
        total += 1;
      }
    }
    return { counts, total };
  }, [savedSnapshots]);

  const filteredSaved = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const enriched = savedSnapshots
      .map((item) => {
        const distanceKm =
          userCoords &&
          typeof item.place.lat === "number" &&
          typeof item.place.lng === "number"
            ? haversineKm(
                userCoords.lat,
                userCoords.lng,
                item.place.lat,
                item.place.lng,
              )
            : null;
        return { item, distanceKm };
      })
      .filter(({ item }) => {
        if (statusFilter !== "all" && item.resolvedStatus !== statusFilter) {
          return false;
        }
        if (terms.length === 0) {
          return true;
        }
        const haystack = [
          item.place.name,
          item.place.municipality,
          item.place.address,
          PLACE_CATEGORY_LABELS[item.place.category],
          ...(item.place.tags ?? []),
          item.latestNote ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return terms.every((term) => haystack.includes(term));
      });

    if (userCoords) {
      enriched.sort((a, b) => {
        const aDist = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const bDist = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (Math.abs(aDist - bDist) > 0.05) {
          return aDist - bDist;
        }
        return b.item.activeReportCount - a.item.activeReportCount;
      });
    }

    return enriched;
  }, [savedSnapshots, query, statusFilter, userCoords]);

  function renderSavedCard(entry: {
    item: PlaceSnapshot;
    distanceKm: number | null;
  }) {
    const { item, distanceKm } = entry;
    const isExpanded = expandedPlaceId === item.place.id;
    const hasLiveSignal =
      item.activeReportCount > 0 && item.resolvedStatus !== "no_recent";
    const schedule = hasLiveSignal
      ? null
      : evaluatePlaceSchedule(item.place, nowMs);

    return (
      <article key={item.place.id} className="place-card">
        <div className="place-card-grid">
          <CategoryIconBadge category={item.place.category} size="md" />

          <div className="row-identity">
            <div className="row-title-line">
              <a href={`/place/${item.place.slug}`} className="row-name">
                {item.place.name}
              </a>
              {item.isCommunityUnverified && (
                <span className="community-tag">Community</span>
              )}
              <button
                type="button"
                className="save-pin-btn active"
                aria-pressed={true}
                aria-label={`Remove ${item.place.name} from saved places`}
                title="Remove from saved places"
                onClick={() => {
                  removeSave(item.place.id);
                  trackAnalyticsEvent("place_unsaved", {
                    place_slug: item.place.slug,
                    municipality: item.place.municipality,
                    category: item.place.category,
                  });
                  showToastMessage(
                    `Removed ${item.place.name} from saved places.`,
                  );
                }}
              >
                <Bookmark size={14} fill="currentColor" />
              </button>
            </div>

            <div className="row-sub">
              <span>{item.place.municipality}</span>
              {distanceKm !== null && (
                <>
                  <span className="sep">·</span>
                  <span className="num">{formatDistanceKm(distanceKm)}</span>
                </>
              )}
              <span className="sep">·</span>
              <span>{PLACE_CATEGORY_LABELS[item.place.category]}</span>
            </div>

            {item.activeBlockers.length > 0 && (
              <div className="row-advisories">
                {item.activeBlockers.map((blocker) => (
                  <BlockerChip key={blocker} blocker={blocker} />
                ))}
              </div>
            )}

            {item.latestNote && (
              <p className="row-note-line">“{item.latestNote}”</p>
            )}
          </div>

          <div className="place-card-right">
            {hasLiveSignal ? (
              <StatusPill status={item.resolvedStatus} showMeter />
            ) : (
              schedule && (
                <>
                  <ScheduleStatusPill assessment={schedule} />
                  <span className="schedule-source-tag">Schedule</span>
                </>
              )
            )}
            {item.isDisputed && <DisputedChip />}
          </div>
        </div>

        {item.activeReportCount === 0 &&
          item.peakHours &&
          item.peakHours.totalSampleCount > 0 && (
            <PeakHoursSparkline peakHours={item.peakHours} nowMs={nowMs} />
          )}

        <div className="place-card-foot">
          <span className="signal-time num">
            {hasLiveSignal
              ? `Updated ${formatRelativeTime(item.lastReportedAtMs, nowMs)} · ${item.activeReportCount} report${item.activeReportCount === 1 ? "" : "s"}`
              : schedule
                ? schedule.detailText
                : "Tap Report to post live status"}
          </span>

          <div className="place-card-actions">
            <a
              href={buildDirectionsUrl(item.place)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm btn-ghost"
            >
              <Navigation size={12} />
              <span>Map</span>
            </a>
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={isExpanded}
              onClick={() =>
                setExpandedPlaceId((current) =>
                  current === item.place.id ? null : item.place.id,
                )
              }
            >
              <MessageSquarePlus size={12} />
              <span>{isExpanded ? "Close" : "Report"}</span>
            </button>
          </div>
        </div>

        {isExpanded && (
          <InlineReportShelf
            place={item.place}
            onCancel={() => setExpandedPlaceId(null)}
            onSuccess={(nextSnapshot, placeName) => {
              setSnapshot(nextSnapshot);
              setClockNowMs(Date.now());
              setExpandedPlaceId(null);
              trackAnalyticsEvent("queue_report_submitted", {
                place_slug: item.place.slug,
                municipality: item.place.municipality,
              });
              showToastMessage(`Updated ${placeName}. Salamat!`);
            }}
          />
        )}
      </article>
    );
  }

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to saved places
      </a>

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          <Check size={14} aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      <header className="app-topbar">
        <div className="app-topbar-inner">
          <a href="/board" className="btn btn-sm">
            <ArrowLeft size={14} />
            <span>Live Board</span>
          </a>
          <div className="topbar-actions">
            <button
              type="button"
              className="icon-circle-btn"
              onClick={refreshSnapshot}
              disabled={refreshing}
              aria-label="Refresh saved places"
            >
              <RefreshCw size={15} className={refreshing ? "spin" : ""} />
            </button>
          </div>
        </div>
      </header>

      <div className="app-shell">
        <main id="main-content">
          <div className="app-hero-row">
            <div>
              <h1 className="app-hero-title">Saved Places</h1>
              <p className="app-hero-sub num">
                {!hydrated
                  ? "Loading saved places on this device..."
                  : savedSnapshots.length === 0
                    ? "Pin offices, clinics, and branches you visit often"
                    : savedStats.total > 0
                      ? `${savedSnapshots.length} saved · ${savedStats.total} active now`
                      : `${savedSnapshots.length} saved on this device`}
              </p>
            </div>
            <a href="/board" className="btn btn-sm">
              <LayoutGrid size={13} />
              <span>Browse board</span>
            </a>
          </div>

          {hydrated && savedSnapshots.length > 0 && (
            <section className="monitor-card" aria-label="Saved queue summary">
              <div className="monitor-head">
                <span className="monitor-label">Live Queue Status</span>
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setStatusFilter("all")}
                  >
                    Show all
                  </button>
                )}
              </div>

              <div className="monitor-stat">
                <span className="monitor-big-num num">{savedStats.total}</span>
                <span className="monitor-stat-desc">
                  active saved location{savedStats.total === 1 ? "" : "s"} in
                  the last 90m
                </span>
              </div>

              <div className="status-bars-stack">
                {QUEUE_STATUSES.map((st) => {
                  const count = savedStats.counts[st];
                  const pct =
                    savedStats.total > 0
                      ? Math.round((count / savedStats.total) * 100)
                      : 0;
                  const active = statusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={active}
                      className={`status-bar-btn ${active ? "active" : ""}`}
                      onClick={() =>
                        setStatusFilter((prev) => (prev === st ? "all" : st))
                      }
                    >
                      <span className="status-bar-left">
                        <span className="status-bar-name">
                          {QUEUE_STATUS_META[st].shortLabel}
                        </span>
                        <span className="status-bar-track" aria-hidden="true">
                          <span
                            className={`status-bar-fill fill-${st}`}
                            style={{
                              width: `${Math.max(pct, count > 0 ? 10 : 0)}%`,
                            }}
                          />
                        </span>
                      </span>
                      <span className={`status-bar-pill pill-${st} num`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {hydrated && savedSnapshots.length > 3 && (
            <div className="search-box">
              <Search size={16} className="search-icon" aria-hidden="true" />
              <input
                type="search"
                aria-label="Filter your saved places"
                className="search-input"
                placeholder="Filter saved places by name, town, or service..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query.length > 0 && (
                <button
                  type="button"
                  className="search-clear-btn"
                  aria-label="Clear filter"
                  onClick={() => setQuery("")}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          )}

          {hydrated && savedSnapshots.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-icon" aria-hidden="true">
                <Bookmark size={18} />
              </span>
              <p>
                No saved places yet. Tap Save on any BIR office, clinic,
                barangay hall, or branch on the Live Board to pin it here and at
                the top of your board. Saved places stay on your device with no
                account required.
              </p>
              <div className="empty-state-actions">
                <a href="/board" className="btn btn-primary">
                  <LayoutGrid size={14} />
                  <span>Browse Live Board</span>
                </a>
              </div>
            </div>
          ) : hydrated && filteredSaved.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-icon" aria-hidden="true">
                <Search size={18} />
              </span>
              <p>
                {query.trim().length > 0
                  ? `No saved place matched “${query.trim()}”.`
                  : "No saved place has that queue status right now."}
              </p>
              <div className="empty-state-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setQuery("");
                    setStatusFilter("all");
                  }}
                >
                  Clear filter
                </button>
              </div>
            </div>
          ) : (
            <section className="ledger-section" aria-label="Your saved places">
              <div className="place-cards-stack">
                {filteredSaved.map(renderSavedCard)}
              </div>
            </section>
          )}
        </main>

        <footer className="site-footer">
          <div>
            Saved places are stored locally in your browser on this device. No
            account required.
          </div>
          <div className="footer-links">
            <a href="/">Home</a>
            <a href="/board">Live Board</a>
            <a href="/llms.txt">AI Index (llms.txt)</a>
          </div>
        </footer>
      </div>

      <BottomDock>
        <a href="/board" className="dock-item" aria-label="Live Board">
          <LayoutGrid size={19} />
        </a>
        <a
          href="/saved"
          className="dock-item active"
          aria-label="Saved places"
          aria-current="page"
        >
          <Bookmark size={18} />
        </a>
        <button
          type="button"
          className="dock-item"
          onClick={refreshSnapshot}
          disabled={refreshing}
          aria-label="Sync saved places"
        >
          <RefreshCw size={18} className={refreshing ? "spin" : ""} />
        </button>
      </BottomDock>
    </>
  );
}
