import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clock,
  Flame,
  Info,
  MapPin,
  MessageSquarePlus,
  Navigation,
  RefreshCw,
  Share2,
} from "lucide-react";
import { buildDirectionsUrl } from "@/domain/geo";
import {
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  type BoardSnapshot,
  type PlaceSnapshot,
} from "@/domain/types";
import { InlineReportShelf } from "./InlineReportShelf";
import { formatRelativeTime } from "./client-utils";
import {
  BlockerChip,
  CategoryIconBadge,
  DisputedChip,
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

  const meta = QUEUE_STATUS_META[placeSnapshot.resolvedStatus];
  const place = placeSnapshot.place;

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
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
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

      <header className="sticky-header">
        <div className="header-inner">
          <a href="/board" className="btn btn-ghost">
            <ArrowLeft size={15} />
            <span>Live Board</span>
          </a>
          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleRefresh}
              disabled={refreshing}
              aria-label="Refresh location status"
            >
              <RefreshCw size={14} className={refreshing ? "spin" : ""} />
              <span>{refreshing ? "Syncing" : "Sync"}</span>
            </button>
            <button type="button" className="btn" onClick={handleShare}>
              <Share2 size={14} />
              <span>Share</span>
            </button>
          </div>
        </div>
      </header>

      <div className="page-shell">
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
                    <span className="community-tag">Community-added</span>
                  )}
                </div>
              </div>
            </div>

            <div className="detail-status-strip">
              <StatusPill
                status={placeSnapshot.resolvedStatus}
                variant="full"
                showMeter
              />
              {placeSnapshot.isDisputed && <DisputedChip />}
              <span className="signal-time num">
                {placeSnapshot.activeReportCount > 0
                  ? `${placeSnapshot.activeReportCount} report${placeSnapshot.activeReportCount === 1 ? "" : "s"} · updated ${formatRelativeTime(placeSnapshot.lastReportedAtMs, nowMs)}`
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
                className="btn btn-primary"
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
                  showToastMessage("Live status updated. Salamat!");
                }}
              />
            )}
          </section>

          <section className="detail-info-grid" aria-label="Location details">
            <div className="info-tile">
              <span className="info-tile-icon" aria-hidden="true">
                <MapPin size={15} />
              </span>
              <div>
                <div className="meta-label">Address / Landmark</div>
                <div className="meta-value">
                  {place.address || `${place.municipality}, Bataan`}
                </div>
              </div>
            </div>

            <div className="info-tile">
              <span className="info-tile-icon" aria-hidden="true">
                <Clock size={15} />
              </span>
              <div>
                <div className="meta-label">Typical Hours</div>
                <div className="meta-value">{place.typicalHours}</div>
              </div>
            </div>

            <div className="info-tile">
              <span className="info-tile-icon" aria-hidden="true">
                <Flame size={15} />
              </span>
              <div>
                <div className="meta-label">Usual Peak Window</div>
                <div className="meta-value">{place.typicalPeak}</div>
              </div>
            </div>

            {place.notes && (
              <div className="info-tile">
                <span className="info-tile-icon" aria-hidden="true">
                  <Info size={15} />
                </span>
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

            <div className="list-card">
              {placeSnapshot.recentReports.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-state-icon" aria-hidden="true">
                    <Clock size={18} />
                  </span>
                  <p>
                    No one has checked in here during the last 90 minutes. If
                    you are here right now, post a quick status so others can
                    plan their trip.
                  </p>
                </div>
              ) : (
                <div className="timeline-list">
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
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
