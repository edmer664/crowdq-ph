import { useEffect, useMemo, useState } from "react";
import { LocateFixed, MapPin, Plus, RefreshCw, Search } from "lucide-react";
import {
  buildDirectionsUrl,
  formatDistanceKm,
  haversineKm,
} from "@/domain/geo";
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
import { InlineReportShelf } from "./InlineReportShelf";
import { formatRelativeTime } from "./client-utils";

interface CrowdQBoardProps {
  initialSnapshot: BoardSnapshot;
}

const TOWN_STORAGE_KEY = "crowdq_ph_my_town_v1";

export function CrowdQBoard({ initialSnapshot }: CrowdQBoardProps) {
  const [snapshot, setSnapshot] = useState<BoardSnapshot>(initialSnapshot);
  const [clockNowMs, setClockNowMs] = useState<number>(
    initialSnapshot.generatedAtMs,
  );
  const [query, setQuery] = useState("");
  const [municipality, setMunicipality] = useState<"all" | BataanMunicipality>(
    "all",
  );
  const [category, setCategory] = useState<"all" | "live" | PlaceCategory>(
    "all",
  );
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [expandedPlaceId, setExpandedPlaceId] = useState<string | null>(null);
  const [showAddPlaceModal, setShowAddPlaceModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setClockNowMs(Date.now());
    const params = new URLSearchParams(window.location.search);
    const paramQuery = params.get("q");
    const paramTown = params.get("town");
    const paramCategory = params.get("category");

    if (paramQuery && paramQuery.trim().length > 0) {
      setQuery(paramQuery.trim());
    }
    if (
      paramCategory &&
      (paramCategory === "all" ||
        paramCategory === "live" ||
        (PLACE_CATEGORIES as readonly string[]).includes(paramCategory))
    ) {
      setCategory(paramCategory as "all" | "live" | PlaceCategory);
    }
    if (
      paramTown &&
      (BATAAN_MUNICIPALITIES as readonly string[]).includes(paramTown)
    ) {
      setMunicipality(paramTown as BataanMunicipality);
    } else {
      try {
        const savedTown = window.localStorage.getItem(TOWN_STORAGE_KEY);
        if (
          savedTown &&
          (BATAAN_MUNICIPALITIES as readonly string[]).includes(savedTown)
        ) {
          setMunicipality(savedTown as BataanMunicipality);
        }
      } catch {
        // ignore storage access issues
      }
    }
    const intervalId = window.setInterval(() => {
      setClockNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const nowMs = Math.max(clockNowMs, snapshot.generatedAtMs);

  function showToastMessage(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3600);
  }

  function handleTownChange(nextTown: "all" | BataanMunicipality) {
    setMunicipality(nextTown);
    try {
      if (nextTown === "all") {
        window.localStorage.removeItem(TOWN_STORAGE_KEY);
      } else {
        window.localStorage.setItem(TOWN_STORAGE_KEY, nextTown);
      }
    } catch {
      return;
    }
  }

  function handleToggleNearMe() {
    if (userCoords) {
      setUserCoords(null);
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      showToastMessage(
        "Location is unavailable on this browser. Pick your town instead.",
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setMunicipality("all");
        setLocating(false);
        showToastMessage("Sorted by nearest places to you.");
      },
      () => {
        setLocating(false);
        showToastMessage(
          "Location permission declined. Pick your town from the dropdown.",
        );
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 120_000 },
    );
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

  const enrichedPlaces = useMemo(() => {
    return snapshot.places.map((item) => {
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
    });
  }, [snapshot.places, userCoords]);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const matched = enrichedPlaces.filter(({ item }) => {
      if (municipality !== "all" && item.place.municipality !== municipality) {
        return false;
      }
      if (category === "live" && item.activeReportCount === 0) {
        return false;
      }
      if (
        category !== "all" &&
        category !== "live" &&
        item.place.category !== category
      ) {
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
      matched.sort((a, b) => {
        const aDist = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const bDist = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (Math.abs(aDist - bDist) > 0.05) {
          return aDist - bDist;
        }
        return b.item.activeReportCount - a.item.activeReportCount;
      });
    }

    return matched;
  }, [enrichedPlaces, query, municipality, category, userCoords]);

  const totalLiveCount = useMemo(
    () => snapshot.places.filter((item) => item.activeReportCount > 0).length,
    [snapshot.places],
  );

  const liveEntries = useMemo(
    () =>
      userCoords
        ? []
        : filtered.filter(({ item }) => item.activeReportCount > 0),
    [filtered, userCoords],
  );

  const directoryEntries = useMemo(
    () =>
      userCoords
        ? filtered
        : filtered.filter(({ item }) => item.activeReportCount === 0),
    [filtered, userCoords],
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    municipality !== "all" ||
    category !== "all" ||
    userCoords !== null;

  function clearFilters() {
    setQuery("");
    handleTownChange("all");
    setCategory("all");
    setUserCoords(null);
  }

  function renderLedgerRow(entry: {
    item: PlaceSnapshot;
    distanceKm: number | null;
  }) {
    const { item, distanceKm } = entry;
    const meta = QUEUE_STATUS_META[item.resolvedStatus];
    const isExpanded = expandedPlaceId === item.place.id;

    return (
      <article key={item.place.id} className="ledger-row">
        <div className="ledger-row-grid">
          <div className="row-identity">
            <a href={`/place/${item.place.slug}`} className="row-name">
              {item.place.name}
            </a>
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
              {item.isCommunityUnverified && (
                <>
                  <span className="sep">·</span>
                  <span>Community-added</span>
                </>
              )}
            </div>

            {item.activeBlockers.length > 0 && (
              <div className="row-advisories">
                {item.activeBlockers.map((blocker) => (
                  <span key={blocker} className="advisory-item">
                    {OPERATIONAL_BLOCKER_LABELS[blocker]}
                  </span>
                ))}
              </div>
            )}

            {item.latestNote && (
              <p className="row-note-line">“{item.latestNote}”</p>
            )}

            <div className="row-actions-inline">
              <button
                type="button"
                className="text-action"
                aria-expanded={isExpanded}
                onClick={() =>
                  setExpandedPlaceId((current) =>
                    current === item.place.id ? null : item.place.id,
                  )
                }
              >
                {isExpanded ? "Cancel report" : "Report queue"}
              </button>
              <a
                href={buildDirectionsUrl(item.place)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-action text-action-muted"
              >
                <MapPin size={13} />
                Directions
              </a>
            </div>
          </div>

          <div className="row-signal-col">
            <span className={`signal-readout signal-${item.resolvedStatus}`}>
              <span className="signal-dot" />
              {meta.shortLabel}
            </span>
            <span className="signal-time num">
              {item.activeReportCount > 0
                ? `${formatRelativeTime(item.lastReportedAtMs, nowMs)} · ${item.activeReportCount}`
                : "Quiet"}
            </span>
            {item.isDisputed && (
              <span className="signal-disputed">Mixed reports</span>
            )}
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
              showToastMessage(`Updated ${placeName}. Salamat!`);
            }}
          />
        )}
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

      <header className="topbar">
        <a href="/" className="brand-link" aria-label="CrowdQ PH home">
          <img src="/icon.svg" alt="" className="brand-mark" />
          <span className="brand-wordmark">
            <span className="brand-name">CrowdQ</span>
            <span className="brand-region">PH</span>
          </span>
        </a>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={refreshSnapshot}
            disabled={refreshing}
            aria-label="Refresh live board"
          >
            <RefreshCw size={15} />
            <span className="num">{refreshing ? "..." : "Sync"}</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setShowAddPlaceModal(true)}
          >
            <Plus size={15} />
            Add place
          </button>
        </div>
      </header>

      <main>
        <section className="hero-search" aria-label="Search queues in Bataan">
          <h1 className="hero-heading">Where are you going in Bataan?</h1>
          <div className="search-box">
            <Search size={17} className="search-icon" />
            <input
              type="search"
              aria-label="Search by service, clinic, agency, or pop-up"
              className="search-input"
              placeholder="Try rabies, NBI, police clearance, SSS, ayuda, barangay..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="context-bar">
            <button
              type="button"
              className={`loc-btn ${userCoords ? "active" : ""}`}
              onClick={handleToggleNearMe}
              disabled={locating}
              aria-pressed={Boolean(userCoords)}
            >
              <LocateFixed size={14} />
              {locating
                ? "Locating..."
                : userCoords
                  ? "Nearest to you"
                  : "Near me"}
            </button>

            <select
              className="town-select"
              aria-label="Select your town"
              value={municipality}
              onChange={(event) =>
                handleTownChange(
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

            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={clearFilters}
              >
                Reset
              </button>
            )}
          </div>

          <div className="scope-tabs" role="group" aria-label="Filter by type">
            <button
              type="button"
              aria-pressed={category === "all"}
              className={`scope-tab ${category === "all" ? "active" : ""}`}
              onClick={() => setCategory("all")}
            >
              All <span className="num">({snapshot.places.length})</span>
            </button>
            {totalLiveCount > 0 && (
              <button
                type="button"
                aria-pressed={category === "live"}
                className={`scope-tab ${category === "live" ? "active" : ""}`}
                onClick={() => setCategory("live")}
              >
                Live now <span className="num">({totalLiveCount})</span>
              </button>
            )}
            {PLACE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={category === cat}
                className={`scope-tab ${category === cat ? "active" : ""}`}
                onClick={() => setCategory(cat)}
              >
                {PLACE_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </section>

        {liveEntries.length > 0 && (
          <section className="ledger-section" aria-label="Live now">
            <div className="ledger-heading-row">
              <h2 className="ledger-heading">Live Now</h2>
              <span className="ledger-count num">
                {liveEntries.length} active · last 90m
              </span>
            </div>
            <div className="ledger-list">
              {liveEntries.map(renderLedgerRow)}
            </div>
          </section>
        )}

        {(filtered.length === 0 || directoryEntries.length > 0) && (
          <section className="ledger-section" aria-label="Bataan locations">
            <div className="ledger-heading-row">
              <h2 className="ledger-heading">
                {userCoords
                  ? "Nearest Locations"
                  : liveEntries.length > 0
                    ? "Other Bataan Locations"
                    : "Bataan Locations"}
              </h2>
              <span className="ledger-count num">
                {directoryEntries.length} listed
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="empty-state">
                <p>
                  {query.trim().length > 0
                    ? `No listing matched “${query.trim()}”. Add this office, clinic, or pop-up release so others in Bataan can see its live queue.`
                    : "No locations match your current town and category filters."}
                </p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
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
                    <Plus size={15} />
                    {query.trim().length > 0
                      ? `Add “${query.trim()}”`
                      : "Add place or pop-up"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="ledger-list">
                {directoryEntries.map(renderLedgerRow)}
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="site-footer">
        <div>
          Community-reported queue board for Bataan. Updates expire
          automatically after 90 minutes. No accounts required; location stays
          on your device.
        </div>
        <div className="footer-links">
          <a href="/">About CrowdQ PH</a>
          <a href="/llms.txt">AI / AEO Index (llms.txt)</a>
          <a href="/.well-known/mcp.json">MCP Endpoint</a>
        </div>
      </footer>

      {showAddPlaceModal && (
        <AddPlaceModal
          initialQuery={query.trim()}
          initialMunicipality={
            municipality === "all" ? "Balanga City" : municipality
          }
          initialCategory={
            category === "all" || category === "live" ? "health" : category
          }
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
              handleTownChange(addedPlace.municipality);
            }
            if (
              category !== "all" &&
              category !== "live" &&
              category !== addedPlace.category
            ) {
              setCategory(addedPlace.category);
            }
            showToastMessage(`Added ${addedPlace.name} to CrowdQ PH.`);
          }}
          onDuplicateSelect={(existingPlace) => {
            setShowAddPlaceModal(false);
            setExpandedPlaceId(existingPlace.id);
          }}
        />
      )}
    </div>
  );
}
