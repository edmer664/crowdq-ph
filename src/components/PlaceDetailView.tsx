import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  Flame,
  Info,
  LayoutGrid,
  MapPin,
  MessageSquarePlus,
  Navigation,
  RefreshCw,
  Share2,
} from "lucide-react";
import { buildDirectionsUrl } from "@/domain/geo";
import { evaluatePlaceSchedule } from "@/domain/schedule";
import {
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  type BoardSnapshot,
  type PlaceSnapshot,
} from "@/domain/types";
import { BottomDock } from "./BottomDock";
import { InlineReportShelf } from "./InlineReportShelf";
import { PeakHoursCard } from "./PeakHoursChart";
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

interface PlaceDetailViewProps {
  initialPlaceSnapshot: PlaceSnapshot;
  generatedAtMs: number;
}

export function PlaceDetailView({
  initialPlaceSnapshot,
  generatedAtMs,
}: PlaceDetailViewProps) {
  const [placeSnapshot, setPlaceSnapshot] =
    useState<PlaceSnapshot>(initialPlaceSnapshot);
  const [nowMs, setNowMs] = useState<number>(generatedAtMs);
  const [refreshing, setRefreshing] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const { isSaved, toggleSave } = useSavedPlaces();

  const meta = QUEUE_STATUS_META[placeSnapshot.resolvedStatus];
  const place = placeSnapshot.place;
  const saved = isSaved(place.id);
  const hasLiveSignal =
    placeSnapshot.activeReportCount > 0 &&
    placeSnapshot.resolvedStatus !== "no_recent";
  const schedule = hasLiveSignal ? null : evaluatePlaceSchedule(place, nowMs);

  useEffect(() => {
    setNowMs(Math.max(Date.now(), generatedAtMs));
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, [generatedAtMs]);

  function showToastMessage(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3200);
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const response = await fetch("/api/snapshot");
      if (!response.ok) {
        showToastMessage("Could not refresh right now.");
        return;
      }
      const board = (await response.json()) as BoardSnapshot;
      const updated = board.places.find((item) => item.place.id === place.id);
      if (updated) {
        setPlaceSnapshot(updated);
      }
      setNowMs(Date.now());
    } catch {
      showToastMessage("Network error while refreshing.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleShare() {
    const shareUrl = window.location.href;
    const shareText = `${place.name} (${place.municipality}): ${meta.label} on CrowdQ PH`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: place.name,
          text: shareText,
          url: shareUrl,
        });
        trackAnalyticsEvent("place_shared", {
          place_slug: place.slug,
          method: "web_share",
        });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      trackAnalyticsEvent("place_shared", {
        place_slug: place.slug,
        method: "clipboard",
      });
      showToastMessage("Link copied. Ready to paste in Messenger or Facebook.");
    } catch {
      showToastMessage("Copy the URL from your browser bar to share.");
    }
  }

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to content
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
              onClick={handleRefresh}
              disabled={refreshing}
              aria-label="Refresh location status"
            >
              <RefreshCw size={15} className={refreshing ? "spin" : ""} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={handleShare}
              aria-label="Share location"
            >
              <Share2 size={15} />
            </button>
          </div>
        </div>
      </header>

      <div className="app-shell">
        <main id="main-content">
          <section className="detail-hero-card" aria-label="Current status">
            <div className="detail-hero-top">
              <CategoryIconBadge category={place.category} size="lg" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <h1 className="detail-title">{place.name}</h1>
                <div className="row-sub">
                  <span>{place.municipality}</span>
                  <span className="sep">·</span>
                  <span>{PLACE_CATEGORY_LABELS[place.category]}</span>
                  {placeSnapshot.isCommunityUnverified && (
                    <span className="community-tag">Community</span>
                  )}
                </div>
              </div>
            </div>

            <div className="detail-status-strip">
              {hasLiveSignal ? (
                <StatusPill
                  status={placeSnapshot.resolvedStatus}
                  variant="full"
                  showMeter
                />
              ) : (
                schedule && <ScheduleStatusPill assessment={schedule} />
              )}
              {placeSnapshot.isDisputed && <DisputedChip />}
              <span className="signal-time num">
                {hasLiveSignal
                  ? `${placeSnapshot.activeReportCount} report${placeSnapshot.activeReportCount === 1 ? "" : "s"} · updated ${formatRelativeTime(placeSnapshot.lastReportedAtMs, nowMs)}`
                  : schedule
                    ? `Schedule estimate · ${schedule.detailText}`
                    : "No updates in the last 90 minutes"}
              </span>
            </div>

            {placeSnapshot.activeBlockers.length > 0 && (
              <div className="row-advisories" style={{ marginTop: 10 }}>
                {placeSnapshot.activeBlockers.map((blocker) => (
                  <BlockerChip key={blocker} blocker={blocker} />
                ))}
              </div>
            )}

            <div className="detail-cta-row">
              <button
                type="button"
                className="btn btn-lime"
                aria-expanded={showComposer}
                onClick={() => setShowComposer((prev) => !prev)}
              >
                <MessageSquarePlus size={15} />
                <span>
                  {showComposer ? "Close report form" : "Report queue status"}
                </span>
              </button>
              <a
                href={buildDirectionsUrl(place)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn"
              >
                <Navigation size={14} />
                <span>Directions</span>
              </a>
              <button
                type="button"
                className={`btn ${saved ? "btn-saved" : ""}`}
                aria-pressed={saved}
                onClick={() => {
                  const nowSaved = toggleSave(place);
                  trackAnalyticsEvent(
                    nowSaved ? "place_saved" : "place_unsaved",
                    {
                      place_slug: place.slug,
                      municipality: place.municipality,
                      category: place.category,
                    },
                  );
                  showToastMessage(
                    nowSaved
                      ? `Saved ${place.name} to your places.`
                      : `Removed ${place.name} from saved places.`,
                  );
                }}
              >
                <Bookmark size={14} fill={saved ? "currentColor" : "none"} />
                <span>{saved ? "Saved" : "Save"}</span>
              </button>
            </div>

            {showComposer && (
              <InlineReportShelf
                place={place}
                onCancel={() => setShowComposer(false)}
                onSuccess={(nextBoard: BoardSnapshot) => {
                  const refreshed = nextBoard.places.find(
                    (item) => item.place.id === place.id,
                  );
                  if (refreshed) {
                    setPlaceSnapshot(refreshed);
                  }
                  setNowMs(Date.now());
                  setShowComposer(false);
                  trackAnalyticsEvent("queue_report_submitted", {
                    place_slug: place.slug,
                    municipality: place.municipality,
                  });
                  showToastMessage("Live status updated. Salamat!");
                }}
              />
            )}
          </section>

          <PeakHoursCard
            peakHours={placeSnapshot.peakHours}
            resolvedStatus={placeSnapshot.resolvedStatus}
            nowMs={nowMs}
          />

          <section className="detail-info-card" aria-label="Location details">
            <div className="detail-info-cell">
              <MapPin size={15} className="info-cell-icon" aria-hidden="true" />
              <div>
                <div className="meta-label">Address / Landmark</div>
                <div className="meta-value">
                  {place.address || `${place.municipality}, Bataan`}
                </div>
              </div>
            </div>

            <div className="detail-info-cell">
              <Clock size={15} className="info-cell-icon" aria-hidden="true" />
              <div>
                <div className="meta-label">Typical Hours</div>
                <div className="meta-value">{place.typicalHours}</div>
              </div>
            </div>

            <div className="detail-info-cell">
              <Flame size={15} className="info-cell-icon" aria-hidden="true" />
              <div>
                <div className="meta-label">Usual Peak Window</div>
                <div className="meta-value">{place.typicalPeak}</div>
              </div>
            </div>

            {place.notes && (
              <div className="detail-info-cell">
                <Info size={15} className="info-cell-icon" aria-hidden="true" />
                <div>
                  <div className="meta-label">Helpful Reminder</div>
                  <div className="meta-value">{place.notes}</div>
                </div>
              </div>
            )}
          </section>

          <section className="ledger-section" aria-label="Recent reports">
            <div className="section-bar">
              <h2 className="section-heading">Recent Crowd Reports</h2>
              <span className="section-count num">Last 90 minutes</span>
            </div>

            {placeSnapshot.recentReports.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state-icon" aria-hidden="true">
                  <Clock size={18} />
                </span>
                <p>
                  No one has checked in here during the last 90 minutes. If you
                  are here right now, post a quick status so others can plan
                  their trip.
                </p>
              </div>
            ) : (
              <div className="timeline-card">
                {placeSnapshot.recentReports.map((report) => (
                  <div key={report.id} className="timeline-row">
                    <div className="timeline-rail" aria-hidden="true">
                      <span
                        className={`timeline-dot timeline-dot-${report.status}`}
                      />
                    </div>
                    <div>
                      <div className="timeline-row-top">
                        <StatusPill status={report.status} showMeter />
                        <span className="signal-time num">
                          {formatRelativeTime(report.createdAtMs, nowMs)}
                        </span>
                      </div>
                      {report.blockers.length > 0 && (
                        <div className="row-advisories">
                          {report.blockers.map((blocker) => (
                            <BlockerChip key={blocker} blocker={blocker} />
                          ))}
                        </div>
                      )}
                      {report.note && (
                        <p className="row-note-line">“{report.note}”</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      <BottomDock>
        <a href="/board" className="dock-item" aria-label="Live Board">
          <LayoutGrid size={19} />
        </a>
        <a href="/saved" className="dock-item" aria-label="Saved places">
          <Bookmark size={18} />
        </a>
        <button
          type="button"
          className="dock-item active"
          onClick={() => setShowComposer((prev) => !prev)}
          aria-label="Report queue status"
        >
          <MessageSquarePlus size={19} />
        </button>
        <a
          href={buildDirectionsUrl(place)}
          target="_blank"
          rel="noopener noreferrer"
          className="dock-item"
          aria-label="Open directions"
        >
          <Navigation size={18} />
        </a>
        <button
          type="button"
          className="dock-item"
          onClick={handleShare}
          aria-label="Share place"
        >
          <Share2 size={18} />
        </button>
      </BottomDock>
    </>
  );
}
