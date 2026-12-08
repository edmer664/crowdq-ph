import { useEffect, useState } from "react";
import { ArrowLeft, MapPin, RefreshCw, Share2 } from "lucide-react";
import { buildDirectionsUrl } from "@/domain/geo";
import {
  OPERATIONAL_BLOCKER_LABELS,
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  type BoardSnapshot,
  type PlaceSnapshot,
} from "@/domain/types";
import { InlineReportShelf } from "./InlineReportShelf";
import { formatRelativeTime } from "./client-utils";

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
    <div className="page-shell">
      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <header className="topbar">
        <a href="/board" className="btn btn-ghost">
          <ArrowLeft size={15} />
          All Locations
        </a>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label="Refresh location status"
          >
            <RefreshCw size={15} />
            <span className="num">{refreshing ? "..." : "Sync"}</span>
          </button>
          <button type="button" className="btn" onClick={handleShare}>
            <Share2 size={15} />
            Share
          </button>
        </div>
      </header>

      <main>
        <section className="detail-header-block">
          <h1 className="detail-title">{place.name}</h1>
          <div className="row-sub" style={{ marginBottom: 12 }}>
            <span>{place.municipality}</span>
            <span className="sep">·</span>
            <span>{PLACE_CATEGORY_LABELS[place.category]}</span>
            {placeSnapshot.isCommunityUnverified && (
              <>
                <span className="sep">·</span>
                <span>Community-added</span>
              </>
            )}
            {placeSnapshot.isDisputed && (
              <>
                <span className="sep">·</span>
                <span className="signal-disputed">Mixed reports</span>
              </>
            )}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span
              className={`signal-readout signal-${placeSnapshot.resolvedStatus}`}
            >
              <span className="signal-dot" />
              {meta.label}
            </span>
            <span className="signal-time num">
              {placeSnapshot.activeReportCount > 0
                ? `${placeSnapshot.activeReportCount} report${placeSnapshot.activeReportCount === 1 ? "" : "s"} · updated ${formatRelativeTime(placeSnapshot.lastReportedAtMs, nowMs)}`
                : "No updates in the last 90 minutes"}
            </span>
          </div>

          {placeSnapshot.activeBlockers.length > 0 && (
            <div className="row-advisories" style={{ marginTop: 10 }}>
              {placeSnapshot.activeBlockers.map((blocker) => (
                <span key={blocker} className="advisory-item">
                  {OPERATIONAL_BLOCKER_LABELS[blocker]}
                </span>
              ))}
            </div>
          )}

          <div
            style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}
          >
            <button
              type="button"
              className="btn btn-primary"
              aria-expanded={showComposer}
              onClick={() => setShowComposer((prev) => !prev)}
            >
              {showComposer ? "Close report form" : "Report queue status"}
            </button>
            <a
              href={buildDirectionsUrl(place)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
            >
              <MapPin size={15} />
              Directions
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

        <section className="detail-meta-grid" aria-label="Location details">
          <div>
            <div className="meta-label">Address / Landmark</div>
            <div className="meta-value">
              {place.address || `${place.municipality}, Bataan`}
            </div>
          </div>
          <div>
            <div className="meta-label">Typical Hours</div>
            <div className="meta-value">{place.typicalHours}</div>
          </div>
          <div>
            <div className="meta-label">Usual Peak Window</div>
            <div className="meta-value">{place.typicalPeak}</div>
          </div>
          {place.notes && (
            <div>
              <div className="meta-label">Helpful Reminder</div>
              <div className="meta-value">{place.notes}</div>
            </div>
          )}
        </section>

        <section className="ledger-section" aria-label="Recent reports">
          <div className="ledger-heading-row">
            <h2 className="ledger-heading">Recent Crowd Reports</h2>
            <span className="ledger-count num">Last 90 minutes</span>
          </div>

          {placeSnapshot.recentReports.length === 0 ? (
            <div className="empty-state">
              <p>
                No one has checked in here during the last 90 minutes. If you
                are here right now, post a quick status so others can plan their
                trip.
              </p>
            </div>
          ) : (
            <div className="ledger-list">
              {placeSnapshot.recentReports.map((report) => {
                const reportMeta = QUEUE_STATUS_META[report.status];
                return (
                  <div key={report.id} className="timeline-row">
                    <div className="timeline-row-top">
                      <span
                        className={`signal-readout signal-${report.status}`}
                      >
                        <span className="signal-dot" />
                        {reportMeta.shortLabel}
                      </span>
                      <span className="signal-time num">
                        {formatRelativeTime(report.createdAtMs, nowMs)}
                      </span>
                    </div>
                    {report.blockers.length > 0 && (
                      <div className="row-advisories">
                        {report.blockers.map((blocker) => (
                          <span key={blocker} className="advisory-item">
                            {OPERATIONAL_BLOCKER_LABELS[blocker]}
                          </span>
                        ))}
                      </div>
                    )}
                    {report.note && (
                      <p className="row-note-line">“{report.note}”</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
