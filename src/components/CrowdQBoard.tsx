import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bookmark,
  Building2,
  Check,
  ChevronDown,
  LayoutGrid,
  LocateFixed,
  MapPin,
  MessageSquarePlus,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { normalizePlaceKey } from "@/domain/consensus";
import {
  buildDirectionsUrl,
  formatDistanceKm,
  haversineKm,
} from "@/domain/geo";
import { resolveSavedPlaceSnapshots } from "@/domain/saved-places";
import { evaluatePlaceSchedule } from "@/domain/schedule";
import {
  BATAAN_MUNICIPALITIES,
  PLACE_CATEGORIES,
  PLACE_CATEGORY_LABELS,
  type BataanMunicipality,
  type BoardSnapshot,
  type PlaceCategory,
  type PlaceSnapshot,
  type PublicPlace,
} from "@/domain/types";
import { AddPlaceModal } from "./AddPlaceModal";
import { BottomDock } from "./BottomDock";
import { InlineReportShelf } from "./InlineReportShelf";
import { PeakHoursSparkline } from "./PeakHoursChart";
import { trackAnalyticsEvent } from "./analytics";
import { formatRelativeTime } from "./client-utils";
import { useSavedPlaces } from "./useSavedPlaces";
import {
  BlockerChip,
  CATEGORY_ICON_MAP,
  CategoryIconBadge,
  DisputedChip,
  ScheduleStatusPill,
  StatusPill,
} from "./visual-cues";

interface CrowdQBoardProps {
  initialSnapshot: BoardSnapshot;
}

const TOWN_STORAGE_KEY = "crowdq_ph_my_town_v1";
const DIRECTORY_PAGE_SIZE = 40;
const COMMERCIAL_CATEGORIES = new Set<PlaceCategory>([
  "bank",
  "retail_food",
  "transport",
]);

function toQuietOsmSnapshot(place: PublicPlace): PlaceSnapshot {
  return {
    place,
    resolvedStatus: "no_recent",
    activeReportCount: 0,
    isDisputed: false,
    isCommunityUnverified: false,
    activeBlockers: [],
    latestNote: null,
    lastReportedAtMs: null,
    recentReports: [],
  };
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
  const [category, setCategory] = useState<"all" | "live" | PlaceCategory>(
    "all",
  );
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [includeNearby, setIncludeNearby] = useState(false);
  const [osmCatalog, setOsmCatalog] = useState<PublicPlace[] | null>(null);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(DIRECTORY_PAGE_SIZE);
  const [expandedPlaceId, setExpandedPlaceId] = useState<string | null>(null);
  const [showAddPlaceModal, setShowAddPlaceModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { savedEntries, savedIds, isSaved, toggleSave } = useSavedPlaces();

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
        void 0;
      }
    }
    let cancelled = false;
    const hasExplicitTown = Boolean(
      paramTown &&
      (BATAAN_MUNICIPALITIES as readonly string[]).includes(paramTown),
    );
    if (
      !hasExplicitTown &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (cancelled) {
            return;
          }
          setUserCoords({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
          setMunicipality("all");
          setLocating(false);
          setVisibleLimit(DIRECTORY_PAGE_SIZE);
          void ensureNearbyCatalogLoaded().then((loaded) => {
            if (!cancelled && loaded) {
              setIncludeNearby(true);
            }
          });
        },
        () => {
          if (!cancelled) {
            setLocating(false);
          }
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
      void 0;
    }
  }

  async function ensureNearbyCatalogLoaded(): Promise<boolean> {
    if (osmCatalog !== null) {
      return true;
    }
    setLoadingNearby(true);
    try {
      const response = await fetch("/api/nearby");
      if (!response.ok) {
        showToastMessage("Could not load nearby places right now.");
        return false;
      }
      const payload = (await response.json()) as { places?: PublicPlace[] };
      setOsmCatalog(Array.isArray(payload.places) ? payload.places : []);
      return true;
    } catch {
      showToastMessage("Network error while loading nearby places.");
      return false;
    } finally {
      setLoadingNearby(false);
    }
  }

  async function handleToggleNearbyCatalog() {
    if (includeNearby) {
      setIncludeNearby(false);
      setVisibleLimit(DIRECTORY_PAGE_SIZE);
      return;
    }
    const loaded = await ensureNearbyCatalogLoaded();
    if (loaded) {
      setIncludeNearby(true);
      setVisibleLimit(DIRECTORY_PAGE_SIZE);
    }
  }

  async function handleCategoryChange(next: "all" | "live" | PlaceCategory) {
    setCategory(next);
    setVisibleLimit(DIRECTORY_PAGE_SIZE);
    if (
      next !== "all" &&
      next !== "live" &&
      COMMERCIAL_CATEGORIES.has(next) &&
      !includeNearby
    ) {
      const loaded = await ensureNearbyCatalogLoaded();
      if (loaded) {
        setIncludeNearby(true);
      }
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
        setVisibleLimit(DIRECTORY_PAGE_SIZE);
        void ensureNearbyCatalogLoaded().then((loaded) => {
          if (loaded) {
            setIncludeNearby(true);
          }
        });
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

  const combinedPlaces = useMemo(() => {
    if (!includeNearby || !osmCatalog || osmCatalog.length === 0) {
      return snapshot.places;
    }
    const activeIds = new Set(snapshot.places.map((item) => item.place.id));
    const activeByKey = new Map<string, PublicPlace[]>();
    for (const item of snapshot.places) {
      const key = normalizePlaceKey(item.place.name, item.place.municipality);
      const list = activeByKey.get(key);
      if (list) {
        list.push(item.place);
      } else {
        activeByKey.set(key, [item.place]);
      }
    }
    const extraSnapshots: PlaceSnapshot[] = [];
    for (const osmPlace of osmCatalog) {
      if (activeIds.has(osmPlace.id)) {
        continue;
      }
      const key = normalizePlaceKey(osmPlace.name, osmPlace.municipality);
      const keyMatches = activeByKey.get(key);
      const duplicateNearby =
        keyMatches?.some((existing) => {
          if (
            typeof existing.lat === "number" &&
            typeof existing.lng === "number" &&
            typeof osmPlace.lat === "number" &&
            typeof osmPlace.lng === "number"
          ) {
            return (
              haversineKm(
                existing.lat,
                existing.lng,
                osmPlace.lat,
                osmPlace.lng,
              ) <= 0.15
            );
          }
          return true;
        }) ?? false;
      if (!duplicateNearby) {
        extraSnapshots.push(toQuietOsmSnapshot(osmPlace));
      }
    }
    return [...snapshot.places, ...extraSnapshots];
  }, [snapshot.places, includeNearby, osmCatalog]);

  const indexedPlaces = useMemo(() => {
    return combinedPlaces.map((item) => ({
      item,
      haystack: [
        item.place.name,
        item.place.municipality,
        item.place.address,
        PLACE_CATEGORY_LABELS[item.place.category],
        ...(item.place.tags ?? []),
        item.latestNote ?? "",
      ]
        .join(" ")
        .toLowerCase(),
    }));
  }, [combinedPlaces]);

  const enrichedPlaces = useMemo(() => {
    return indexedPlaces.map(({ item, haystack }) => {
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
      return { item, haystack, distanceKm };
    });
  }, [indexedPlaces, userCoords]);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const matched = enrichedPlaces.filter(({ item, haystack }) => {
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

  const liveStats = useMemo(() => {
    let total = 0;
    for (const item of snapshot.places) {
      if (item.activeReportCount > 0 && item.resolvedStatus !== "no_recent") {
        total += 1;
      }
    }
    return { total };
  }, [snapshot.places]);

  const savedFilteredEntries = useMemo(() => {
    if (savedEntries.length === 0) {
      return [];
    }
    const resolved = resolveSavedPlaceSnapshots(savedEntries, combinedPlaces);
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const matched = resolved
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
        return { item, haystack, distanceKm };
      })
      .filter(({ item, haystack }) => {
        if (
          municipality !== "all" &&
          item.place.municipality !== municipality
        ) {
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
  }, [savedEntries, combinedPlaces, query, municipality, category, userCoords]);

  const liveEntries = useMemo(
    () =>
      userCoords
        ? []
        : filtered.filter(
            ({ item }) =>
              item.activeReportCount > 0 && !savedIds.has(item.place.id),
          ),
    [filtered, userCoords, savedIds],
  );

  const directoryEntries = useMemo(
    () =>
      userCoords
        ? filtered.filter(({ item }) => !savedIds.has(item.place.id))
        : filtered.filter(
            ({ item }) =>
              item.activeReportCount === 0 && !savedIds.has(item.place.id),
          ),
    [filtered, userCoords, savedIds],
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    municipality !== "all" ||
    category !== "all" ||
    userCoords !== null ||
    includeNearby;

  function clearFilters() {
    setQuery("");
    handleTownChange("all");
    setCategory("all");
    setUserCoords(null);
    setIncludeNearby(false);
    setVisibleLimit(DIRECTORY_PAGE_SIZE);
  }

  const visibleDirectoryEntries = useMemo(
    () => directoryEntries.slice(0, visibleLimit),
    [directoryEntries, visibleLimit],
  );
  const remainingDirectoryCount =
    directoryEntries.length - visibleDirectoryEntries.length;

  function renderPlaceCard(entry: {
    item: PlaceSnapshot;
    distanceKm: number | null;
  }) {
    const { item, distanceKm } = entry;
    const isExpanded = expandedPlaceId === item.place.id;
    const saved = isSaved(item.place.id);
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
                className={`save-pin-btn ${saved ? "active" : ""}`}
                aria-pressed={saved}
                aria-label={
                  saved
                    ? `Remove ${item.place.name} from saved places`
                    : `Save ${item.place.name}`
                }
                title={saved ? "Saved" : "Save place"}
                onClick={() => {
                  const nowSaved = toggleSave(item.place);
                  trackAnalyticsEvent(
                    nowSaved ? "place_saved" : "place_unsaved",
                    {
                      place_slug: item.place.slug,
                      municipality: item.place.municipality,
                      category: item.place.category,
                    },
                  );
                  showToastMessage(
                    nowSaved
                      ? `Saved ${item.place.name} to your places.`
                      : `Removed ${item.place.name} from saved places.`,
                  );
                }}
              >
                <Bookmark size={14} fill={saved ? "currentColor" : "none"} />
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
        Skip to live queue board
      </a>

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          <Check size={14} aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}

      <header className="app-topbar">
        <div className="app-topbar-inner">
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
              className="icon-circle-btn"
              onClick={() => searchInputRef.current?.focus()}
              aria-label="Focus search"
            >
              <Search size={16} />
            </button>
            <button
              type="button"
              className="icon-circle-btn"
              onClick={refreshSnapshot}
              disabled={refreshing}
              aria-label="Refresh live board"
            >
              <RefreshCw size={16} className={refreshing ? "spin" : ""} />
            </button>
            <button
              type="button"
              className="icon-circle-btn active"
              onClick={() => setShowAddPlaceModal(true)}
              aria-label="Add place or pop-up"
            >
              <Plus size={17} />
            </button>
          </div>
        </div>
      </header>

      <div className="app-shell">
        <main id="main-content">
          <div className="app-hero-row">
            <div>
              <h1 className="app-hero-title">Queue Monitor</h1>
              <p className="app-hero-sub num">
                {liveStats.total > 0
                  ? `${liveStats.total} active now across ${combinedPlaces.length} Bataan places`
                  : `${combinedPlaces.length} Bataan places monitored`}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowAddPlaceModal(true)}
            >
              <Plus size={13} />
              <span>Add place</span>
            </button>
          </div>

          <div
            className="pill-tabs"
            role="group"
            aria-label="Filter by category"
          >
            <button
              type="button"
              aria-pressed={category === "all"}
              className={`pill-tab ${category === "all" ? "active" : ""}`}
              onClick={() => void handleCategoryChange("all")}
            >
              <span>All Places</span>
              <span className="tab-count num">{combinedPlaces.length}</span>
            </button>

            {liveStats.total > 0 && (
              <button
                type="button"
                aria-pressed={category === "live"}
                className={`pill-tab ${category === "live" ? "active" : ""}`}
                onClick={() => void handleCategoryChange("live")}
              >
                <Activity size={13} aria-hidden="true" />
                <span>Live Now</span>
                <span className="tab-count num">{liveStats.total}</span>
              </button>
            )}

            {PLACE_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICON_MAP[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  className={`pill-tab ${category === cat ? "active" : ""}`}
                  onClick={() => void handleCategoryChange(cat)}
                >
                  <Icon size={13} aria-hidden="true" />
                  <span>{PLACE_CATEGORY_LABELS[cat]}</span>
                </button>
              );
            })}
          </div>

          <div className="search-box">
            <Search size={16} className="search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              aria-label="Search by service, clinic, agency, or pop-up"
              className="search-input"
              placeholder="Search rabies, NBI, BPI, Mercury Drug, SSS, barangay..."
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisibleLimit(DIRECTORY_PAGE_SIZE);
              }}
            />
            {query.length > 0 && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="context-bar">
            <button
              type="button"
              className={`filter-pill-btn ${userCoords ? "active" : ""}`}
              onClick={handleToggleNearMe}
              disabled={locating}
              aria-pressed={Boolean(userCoords)}
            >
              <LocateFixed size={14} />
              <span>
                {locating
                  ? "Locating..."
                  : userCoords
                    ? "Nearest to you"
                    : "Near me"}
              </span>
            </button>

            <span className="select-wrap">
              <MapPin
                size={13}
                className="select-leading-icon"
                aria-hidden="true"
              />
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
              <ChevronDown
                size={14}
                className="select-trailing-icon"
                aria-hidden="true"
              />
            </span>

            <button
              type="button"
              className={`filter-pill-btn ${includeNearby ? "active" : ""}`}
              onClick={() => void handleToggleNearbyCatalog()}
              disabled={loadingNearby}
              aria-pressed={includeNearby}
            >
              <Building2 size={14} />
              <span>
                {loadingNearby
                  ? "Loading..."
                  : includeNearby
                    ? "All Bataan places"
                    : "More nearby"}
              </span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={clearFilters}
              >
                Reset
              </button>
            )}
          </div>

          {savedFilteredEntries.length > 0 && (
            <section className="ledger-section" aria-label="Saved places">
              <div className="section-bar">
                <span className="section-bar-left">
                  <Bookmark size={14} aria-hidden="true" />
                  <h2 className="section-heading">Saved Places</h2>
                </span>
                <div className="section-bar-right">
                  <span className="section-count num">
                    {savedFilteredEntries.length} saved
                  </span>
                  <a href="/saved" className="btn btn-ghost btn-sm">
                    View all
                  </a>
                </div>
              </div>
              <div className="place-cards-stack">
                {savedFilteredEntries.map(renderPlaceCard)}
              </div>
            </section>
          )}

          {liveEntries.length > 0 && (
            <section className="ledger-section" aria-label="Live now">
              <div className="section-bar">
                <span className="section-bar-left">
                  <span className="pulse-dot" aria-hidden="true" />
                  <h2 className="section-heading">Live Now</h2>
                </span>
                <span className="section-count num">
                  {liveEntries.length} active
                </span>
              </div>
              <div className="place-cards-stack">
                {liveEntries.map(renderPlaceCard)}
              </div>
            </section>
          )}

          {(filtered.length === 0 || directoryEntries.length > 0) && (
            <section className="ledger-section" aria-label="Bataan locations">
              <div className="section-bar">
                <h2 className="section-heading">
                  {userCoords
                    ? "Nearest Locations"
                    : liveEntries.length > 0
                      ? "Other Bataan Locations"
                      : "Bataan Locations"}
                </h2>
                <span className="section-count num">
                  {directoryEntries.length} listed
                </span>
              </div>

              {filtered.length === 0 && savedFilteredEntries.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-state-icon" aria-hidden="true">
                    <Search size={18} />
                  </span>
                  <p>
                    {query.trim().length > 0
                      ? `No listing matched “${query.trim()}”. Add this office, clinic, or pop-up release so others in Bataan can see its live queue.`
                      : "No locations match your current town, category, or status filters."}
                  </p>
                  <div className="empty-state-actions">
                    {!includeNearby && query.trim().length > 0 && (
                      <button
                        type="button"
                        className="btn"
                        disabled={loadingNearby}
                        onClick={() => void handleToggleNearbyCatalog()}
                      >
                        <Building2 size={14} />
                        <span>
                          {loadingNearby
                            ? "Loading..."
                            : "Search all Bataan places"}
                        </span>
                      </button>
                    )}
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
                      <Plus size={14} />
                      <span>
                        {query.trim().length > 0
                          ? `Add “${query.trim()}”`
                          : "Add place or pop-up"}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="place-cards-stack">
                    {visibleDirectoryEntries.map(renderPlaceCard)}
                  </div>
                  {remainingDirectoryCount > 0 && (
                    <div className="load-more-row">
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          setVisibleLimit(
                            (current) => current + DIRECTORY_PAGE_SIZE,
                          )
                        }
                      >
                        Show more ({remainingDirectoryCount} more)
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </main>

        <footer className="site-footer">
          <div>
            Community-reported queue board for Bataan. Updates expire
            automatically after 90 minutes. No accounts required; location stays
            on your device. Map data © OpenStreetMap contributors.
          </div>
          <div className="footer-links">
            <a href="/">Home</a>
            <a href="/saved">Saved Places</a>
            <a href="/llms.txt">AI Index (llms.txt)</a>
            <a href="/.well-known/mcp.json">MCP Endpoint</a>
          </div>
        </footer>
      </div>

      <BottomDock>
        <button
          type="button"
          className={`dock-item ${!userCoords ? "active" : ""}`}
          onClick={() => {
            setUserCoords(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          aria-label="Live Board"
        >
          <LayoutGrid size={19} />
        </button>
        <a href="/saved" className="dock-item" aria-label="Saved places">
          <Bookmark size={18} />
        </a>
        <button
          type="button"
          className={`dock-item ${userCoords ? "active" : ""}`}
          onClick={handleToggleNearMe}
          aria-label="Sort by nearest places"
        >
          <LocateFixed size={19} />
        </button>
        <button
          type="button"
          className="dock-item"
          onClick={() => setShowAddPlaceModal(true)}
          aria-label="Add place"
        >
          <Plus size={20} />
        </button>
        <button
          type="button"
          className="dock-item"
          onClick={refreshSnapshot}
          disabled={refreshing}
          aria-label="Sync live board"
        >
          <RefreshCw size={18} className={refreshing ? "spin" : ""} />
        </button>
      </BottomDock>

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
            setQuery(addedPlace.name);
            setCategory("all");
            trackAnalyticsEvent("place_added", {
              place_slug: addedPlace.slug,
              municipality: addedPlace.municipality,
              category: addedPlace.category,
            });
            showToastMessage(`Added ${addedPlace.name}. Salamat!`);
          }}
          onDuplicateSelect={(existingPlace) => {
            setShowAddPlaceModal(false);
            setQuery(existingPlace.name);
            setCategory("all");
            setExpandedPlaceId(existingPlace.id);
          }}
        />
      )}
    </>
  );
}
