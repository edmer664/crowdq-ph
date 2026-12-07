import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Search } from "lucide-react";
import {
  BATAAN_MUNICIPALITIES,
  OPERATIONAL_BLOCKER_LABELS,
  PLACE_CATEGORIES,
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  type BataanMunicipality,
  type BoardSnapshot,
  type PlaceCategory,
  type PlaceSnapshot,
  type PublicPlace,
} from "@/domain/types";
import { AddPlaceModal } from "./AddPlaceModal";
import { ReportModal } from "./ReportModal";
import { formatRelativeTime } from "./client-utils";

interface CrowdQBoardProps {
  initialSnapshot: BoardSnapshot;
}

export function CrowdQBoard({ initialSnapshot }: CrowdQBoardProps) {
  const [snapshot, setSnapshot] = useState<BoardSnapshot>(initialSnapshot);
  const [clockNowMs, setClockNowMs] = useState<number>(
    initialSnapshot.generatedAtMs,
  );
  const [query, setQuery] = useState("");
  const [municipality, setMunicipality] = useState<"all" | BataanMunicipality>(
    "all",
  );
  const [category, setCategory] = useState<"all" | PlaceCategory>("all");
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [extraReportPlaces, setExtraReportPlaces] = useState<PublicPlace[]>([]);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showAddPlaceModal, setShowAddPlaceModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setClockNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setClockNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const nowMs = Math.max(clockNowMs, snapshot.generatedAtMs);

  const allPlaces = useMemo(() => {
    const byId = new Map<string, PublicPlace>();
    for (const item of snapshot.places) {
      byId.set(item.place.id, item.place);
    }
    for (const extra of extraReportPlaces) {
      if (!byId.has(extra.id)) {
        byId.set(extra.id, extra);
      }
    }
    return [...byId.values()];
  }, [snapshot.places, extraReportPlaces]);

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return snapshot.places.filter((item) => {
      if (municipality !== "all" && item.place.municipality !== municipality) {
        return false;
      }
      if (category !== "all" && item.place.category !== category) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      const haystack = [
        item.place.name,
        item.place.municipality,
        item.place.address,
        PLACE_CATEGORY_LABELS[item.place.category],
        item.latestNote ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [snapshot.places, query, municipality, category]);

  const livePlaces = useMemo(
    () => filtered.filter((item) => item.activeReportCount > 0),
    [filtered],
  );

  const quietPlaces = useMemo(
    () => filtered.filter((item) => item.activeReportCount === 0),
    [filtered],
  );

  const hasActiveFilters =
    query.trim().length > 0 || municipality !== "all" || category !== "all";

  function showToastMessage(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3600);
  }

  async function refreshSnapshot() {
    setRefreshing(true);
    try {
      const response = await fetch("/api/snapshot");
      if (!response.ok) {
        showToastMessage(
          "Could not refresh right now. Showing last loaded board.",
        );
        return;
      }
      const next = (await response.json()) as BoardSnapshot;
      setSnapshot(next);
      setClockNowMs(Date.now());
    } catch {
      showToastMessage("Network error. Showing last loaded board.");
    } finally {
      setRefreshing(false);
    }
  }

  function clearFilters() {
    setQuery("");
    setMunicipality("all");
    setCategory("all");
  }

  function openReportFor(placeId: string | null) {
    setReportTargetId(placeId);
    setShowReportModal(true);
  }

  function renderPlaceRow(item: PlaceSnapshot) {
    const meta = QUEUE_STATUS_META[item.resolvedStatus];
    return (
      <article key={item.place.id} className="board-row">
        <div className="row-main">
          <a href={`/place/${item.place.slug}`} className="row-title-link">
            {item.place.name}
          </a>
          <div className="row-meta">
            <span>{item.place.municipality}</span>
            <span className="meta-dot">•</span>
            <span>{PLACE_CATEGORY_LABELS[item.place.category]}</span>
            {item.isCommunityUnverified && (
              <span className="badge-community">Community-added</span>
            )}
            {item.isDisputed && (
              <span className="badge-disputed">Mixed reports</span>
            )}
          </div>

          {item.activeBlockers.length > 0 && (
            <div className="blocker-list">
              {item.activeBlockers.map((blocker) => (
                <span key={blocker} className="blocker-tag">
                  {OPERATIONAL_BLOCKER_LABELS[blocker]}
                </span>
              ))}
            </div>
          )}

          {item.latestNote && <p className="row-note">“{item.latestNote}”</p>}
        </div>

        <div className="row-right">
          <span className={`status-pill status-${item.resolvedStatus}`}>
            <span className="status-dot" />
            {meta.shortLabel}
          </span>
          <span className="time-label mono">
            {item.activeReportCount > 0
              ? `${formatRelativeTime(item.lastReportedAtMs, nowMs)} · ${item.activeReportCount}`
              : "—"}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openReportFor(item.place.id)}
          >
            Update
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="page-shell">
      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <header className="site-header">
        <a href="/" className="brand-lockup">
          <img src="/icon.svg" alt="CrowdQ PH" className="brand-mark" />
          <div>
            <h1 className="brand-title">CrowdQ PH</h1>
            <p className="brand-subtitle">Bataan Live Queue & Service Board</p>
          </div>
        </a>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={refreshSnapshot}
            disabled={refreshing}
            aria-label="Refresh live board"
          >
            <RefreshCw size={14} />
            <span className="mono">{refreshing ? "..." : "Sync"}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowAddPlaceModal(true)}
          >
            <Plus size={14} />
            Add Place
          </button>
        </div>
      </header>

      <main>
        <section className="controls-panel" aria-label="Filter locations">
          <div className="search-row">
            <div className="input-wrap">
              <Search size={16} className="input-icon" />
              <input
                type="search"
                aria-label="Search Bataan locations"
                className="text-input with-icon"
                placeholder="Search clinic, anti-rabies, SSS, barangay hall..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <select
              className="select-input"
              aria-label="Filter by municipality"
              value={municipality}
              onChange={(event) =>
                setMunicipality(
                  event.target.value as "all" | BataanMunicipality,
                )
              }
            >
              <option value="all">All Bataan</option>
              {BATAAN_MUNICIPALITIES.map((town) => (
                <option key={town} value={town}>
                  {town}
                </option>
              ))}
            </select>
          </div>

          <div className="chip-strip" role="group" aria-label="Category filter">
            <button
              type="button"
              aria-pressed={category === "all"}
              className={`filter-chip ${category === "all" ? "active" : ""}`}
              onClick={() => setCategory("all")}
            >
              All <span className="mono">({snapshot.places.length})</span>
            </button>
            {PLACE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={category === cat}
                className={`filter-chip ${category === cat ? "active" : ""}`}
                onClick={() => setCategory(cat)}
              >
                {PLACE_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </section>

        {livePlaces.length > 0 && (
          <section aria-label="Live now">
            <div className="section-header">
              <h2 className="section-title">Live Now</h2>
              <span className="section-count mono">
                {livePlaces.length} active · last 90m
              </span>
            </div>
            <div className="board-list">{livePlaces.map(renderPlaceRow)}</div>
          </section>
        )}

        {(filtered.length === 0 || quietPlaces.length > 0) && (
          <section aria-label="All Bataan locations">
            <div className="section-header">
              <h2 className="section-title">
                {livePlaces.length > 0
                  ? "Other Bataan Locations"
                  : "All Bataan Locations"}
              </h2>
              <span className="section-count mono">
                {quietPlaces.length} listed
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="empty-card">
                <p>
                  {query.trim().length > 0
                    ? `No location matched “${query.trim()}”. Add it to the board and post the first queue update.`
                    : "No locations match your current town and category filters yet."}
                </p>
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    justifyContent: "center",
                    flexWrap: "wrap",
                  }}
                >
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="btn"
                      onClick={clearFilters}
                    >
                      Clear filters
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowAddPlaceModal(true)}
                  >
                    <Plus size={16} />
                    {query.trim().length > 0
                      ? `Add “${query.trim()}”`
                      : "Add a Location"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="board-list">
                {quietPlaces.map(renderPlaceRow)}
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="site-footer">
        <div>
          Community-powered queue updates across Bataan. Reports expire
          automatically after 90 minutes.
        </div>
        <div>
          No accounts required and no personal data collected. Independent civic
          project.
        </div>
      </footer>

      <div className="sticky-cta-bar">
        <div className="sticky-cta-inner">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              openReportFor(filtered[0]?.place.id ?? allPlaces[0]?.id ?? null)
            }
          >
            <Plus size={18} />
            Report Queue Status
          </button>
        </div>
      </div>

      {showReportModal && (
        <ReportModal
          places={allPlaces}
          initialPlaceId={reportTargetId}
          onClose={() => setShowReportModal(false)}
          onSuccess={(nextSnapshot, placeName) => {
            setSnapshot(nextSnapshot);
            setClockNowMs(Date.now());
            setShowReportModal(false);
            showToastMessage(`Updated ${placeName}. Salamat!`);
          }}
        />
      )}

      {showAddPlaceModal && (
        <AddPlaceModal
          initialQuery={query.trim()}
          initialMunicipality={
            municipality === "all" ? "Balanga City" : municipality
          }
          initialCategory={category === "all" ? "health" : category}
          onClose={() => setShowAddPlaceModal(false)}
          onSuccess={(nextSnapshot, addedPlace: PublicPlace) => {
            setSnapshot(nextSnapshot);
            setClockNowMs(Date.now());
            setShowAddPlaceModal(false);
            setQuery("");
            if (
              municipality !== "all" &&
              municipality !== addedPlace.municipality
            ) {
              setMunicipality(addedPlace.municipality);
            }
            if (category !== "all" && category !== addedPlace.category) {
              setCategory(addedPlace.category);
            }
            showToastMessage(`Added ${addedPlace.name} to CrowdQ PH.`);
          }}
          onDuplicateSelect={(existingPlace) => {
            setExtraReportPlaces((prev) =>
              prev.some((p) => p.id === existingPlace.id)
                ? prev
                : [existingPlace, ...prev],
            );
            setShowAddPlaceModal(false);
            openReportFor(existingPlace.id);
          }}
        />
      )}
    </div>
  );
}
