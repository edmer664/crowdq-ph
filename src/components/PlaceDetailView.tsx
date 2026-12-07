import { useEffect, useState } from "react";
import { ArrowLeft, Plus, RefreshCw, Share2 } from "lucide-react";
import {
  OPERATIONAL_BLOCKER_LABELS,
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  type BoardSnapshot,
  type PlaceSnapshot,
} from "@/domain/types";
import { ReportModal } from "./ReportModal";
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
  const [showReportModal, setShowReportModal] = useState(false);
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

      <header className="site-header">
        <a href="/" className="btn btn-sm">
          <ArrowLeft size={14} />
          All Locations
        </a>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label="Refresh location status"
          >
            <RefreshCw size={14} />
            <span className="mono">{refreshing ? "..." : "Sync"}</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleShare}>
            <Share2 size={14} />
            Share Link
          </button>
        </div>
      </header>

      <main>
        <section className="detail-card">
          <h1 className="detail-title">{place.name}</h1>
          <div className="row-meta" style={{ marginBottom: 12 }}>
            <span>{place.municipality}</span>
            <span className="meta-dot">•</span>
            <span>{PLACE_CATEGORY_LABELS[place.category]}</span>
            {placeSnapshot.isCommunityUnverified && (
              <span className="badge-community">Community-added</span>
            )}
            {placeSnapshot.isDisputed && (
              <span className="badge-disputed">Mixed reports</span>
            )}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <span
              className={`status-pill status-${placeSnapshot.resolvedStatus}`}
            >
              <span className="status-dot" />
              {meta.label}
            </span>
            <span className="time-label mono">
              {placeSnapshot.activeReportCount > 0
                ? `${placeSnapshot.activeReportCount} active report${placeSnapshot.activeReportCount === 1 ? "" : "s"} · updated ${formatRelativeTime(placeSnapshot.lastReportedAtMs, nowMs)}`
                : "No reports in the last 90 minutes"}
            </span>
          </div>

          {placeSnapshot.activeBlockers.length > 0 && (
            <div className="blocker-list" style={{ marginTop: 10 }}>
              {placeSnapshot.activeBlockers.map((blocker) => (
                <span key={blocker} className="blocker-tag">
                  {OPERATIONAL_BLOCKER_LABELS[blocker]}
                </span>
              ))}
            </div>
          )}

          <div className="info-grid">
            <div>
              <div className="info-item-label">Address / Landmark</div>
              <div className="info-item-value">
                {place.address || `${place.municipality}, Bataan`}
              </div>
            </div>
            <div>
              <div className="info-item-label">Typical Hours</div>
              <div className="info-item-value">{place.typicalHours}</div>
            </div>
            <div>
              <div className="info-item-label">Usual Peak Window</div>
              <div className="info-item-value">{place.typicalPeak}</div>
            </div>
            {place.notes && (
              <div>
                <div className="info-item-label">Helpful Reminder</div>
                <div className="info-item-value">{place.notes}</div>
              </div>
            )}
          </div>
        </section>

        <section className="detail-card">
          <div className="section-header" style={{ marginTop: 0 }}>
            <h2 className="section-title">Recent Crowd Reports</h2>
            <span className="section-count mono">Last 90 minutes</span>
          </div>

          {placeSnapshot.recentReports.length === 0 ? (
            <p
              style={{
                margin: 0,
                color: "var(--ink-secondary)",
                fontSize: "0.9rem",
              }}
            >
              No one has checked in here during the last 90 minutes. If you are
              here right now, post a quick status so others can plan their trip.
            </p>
          ) : (
            <div className="timeline-list">
              {placeSnapshot.recentReports.map((report) => {
                const reportMeta = QUEUE_STATUS_META[report.status];
                return (
                  <div key={report.id} className="timeline-item">
                    <div className="timeline-top">
                      <span className={`status-pill status-${report.status}`}>
                        <span className="status-dot" />
                        {reportMeta.shortLabel}
                      </span>
                      <span className="time-label mono">
                        {formatRelativeTime(report.createdAtMs, nowMs)}
                      </span>
                    </div>
                    {report.blockers.length > 0 && (
                      <div className="blocker-list">
                        {report.blockers.map((blocker) => (
                          <span key={blocker} className="blocker-tag">
                            {OPERATIONAL_BLOCKER_LABELS[blocker]}
                          </span>
                        ))}
                      </div>
                    )}
                    {report.note && <p className="row-note">“{report.note}”</p>}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <div className="sticky-cta-bar">
        <div className="sticky-cta-inner">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowReportModal(true)}
          >
            <Plus size={18} />
            Report Queue Status
          </button>
        </div>
      </div>

      {showReportModal && (
        <ReportModal
          places={[place]}
          initialPlaceId={place.id}
          onClose={() => setShowReportModal(false)}
          onSuccess={(nextBoard: BoardSnapshot) => {
            const refreshed = nextBoard.places.find(
              (item) => item.place.id === place.id,
            );
            if (refreshed) {
              setPlaceSnapshot(refreshed);
            }
            setNowMs(Date.now());
            setShowReportModal(false);
            showToastMessage("Live status updated. Salamat!");
          }}
        />
      )}
    </div>
  );
}
