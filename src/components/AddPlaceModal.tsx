import { useEffect, useRef, useState } from "react";
import { MapPinPlus, X } from "lucide-react";
import {
  BATAAN_MUNICIPALITIES,
  OPERATIONAL_BLOCKER_LABELS,
  OPERATIONAL_BLOCKERS,
  PLACE_CATEGORIES,
  PLACE_CATEGORY_LABELS,
  QUEUE_STATUS_META,
  QUEUE_STATUSES,
  type BataanMunicipality,
  type BoardSnapshot,
  type OperationalBlocker,
  type PlaceCategory,
  type PublicPlace,
  type QueueStatus,
} from "@/domain/types";
import { getOrCreateClientToken } from "./client-utils";
import { BLOCKER_ICON_MAP, STATUS_ICON_MAP } from "./visual-cues";

interface AddPlaceModalProps {
  initialQuery?: string;
  initialMunicipality?: BataanMunicipality;
  initialCategory?: PlaceCategory;
  onClose: () => void;
  onSuccess: (snapshot: BoardSnapshot, place: PublicPlace) => void;
  onDuplicateSelect: (existingPlace: PublicPlace) => void;
}

export function AddPlaceModal({
  initialQuery = "",
  initialMunicipality = "Balanga City",
  initialCategory = "health",
  onClose,
  onSuccess,
  onDuplicateSelect,
}: AddPlaceModalProps) {
  const [name, setName] = useState(initialQuery);
  const [municipality, setMunicipality] =
    useState<BataanMunicipality>(initialMunicipality);
  const [category, setCategory] = useState<PlaceCategory>(initialCategory);
  const [address, setAddress] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [includeStatus, setIncludeStatus] = useState(true);
  const [status, setStatus] = useState<QueueStatus>("moderate");
  const [blockers, setBlockers] = useState<OperationalBlocker[]>([]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicatePlace, setDuplicatePlace] = useState<PublicPlace | null>(
    null,
  );
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previousActive = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousActive?.focus();
    };
  }, [onClose]);

  function toggleBlocker(blocker: OperationalBlocker) {
    setBlockers((prev) =>
      prev.includes(blocker)
        ? prev.filter((item) => item !== blocker)
        : [...prev, blocker],
    );
  }

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 3) {
      setError(
        "Enter the name of the clinic, barangay hall, agency, or pop-up event.",
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    setDuplicatePlace(null);

    const parsedTags = tagsText
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter((tag) => tag.length >= 2)
      .slice(0, 8);

    try {
      const response = await fetch("/api/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          municipality,
          category,
          address: address.trim(),
          tags: parsedTags,
          initialReport: includeStatus
            ? {
                status,
                blockers,
                note: note.trim(),
              }
            : undefined,
          clientToken: getOrCreateClientToken(),
        }),
      });

      const payload = (await response.json()) as {
        ok: boolean;
        place?: PublicPlace;
        snapshot?: BoardSnapshot;
        code?: string;
        message?: string;
        existingPlace?: PublicPlace;
      };

      if (!response.ok || !payload.ok || !payload.snapshot || !payload.place) {
        setError(
          payload.message || "Could not add this location. Please try again.",
        );
        if (payload.code === "DUPLICATE" && payload.existingPlace) {
          setDuplicatePlace(payload.existingPlace);
        }
        setSubmitting(false);
        return;
      }

      onSuccess(payload.snapshot, payload.place);
    } catch {
      setError("Network error. Please check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Add a location or pop-up event"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div className="modal-title-group">
            <span
              className="cat-badge cat-badge-sm cat-tone-neutral"
              aria-hidden="true"
            >
              <MapPinPlus size={14} strokeWidth={2} />
            </span>
            <h2 className="modal-title">Add Place or Pop-Up Release</h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-ghost btn-icon-only"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="alert-inline" role="alert">
            <div>{error}</div>
            {duplicatePlace && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 8 }}
                onClick={() => onDuplicateSelect(duplicatePlace)}
              >
                Update {duplicatePlace.name} instead
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="place-name">
              Location or Event Name
            </label>
            <input
              id="place-name"
              type="text"
              className="text-input"
              maxLength={90}
              placeholder="e.g., Brgy. Reformista Cash Release, ABC Animal Bite Clinic"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>

          <div className="two-col-row">
            <div className="field-group" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor="place-municipality">
                Town / City
              </label>
              <select
                id="place-municipality"
                className="select-input"
                value={municipality}
                onChange={(event) =>
                  setMunicipality(event.target.value as BataanMunicipality)
                }
              >
                {BATAAN_MUNICIPALITIES.map((town) => (
                  <option key={town} value={town}>
                    {town}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor="place-category">
                Category
              </label>
              <select
                id="place-category"
                className="select-input"
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value as PlaceCategory)
                }
              >
                {PLACE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {PLACE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="place-tags">
              Services / Keywords (Optional, comma-separated)
            </label>
            <input
              id="place-tags"
              type="text"
              className="text-input"
              maxLength={140}
              placeholder="e.g., ayuda, cash out, police clearance, anti-rabies"
              value={tagsText}
              onChange={(event) => setTagsText(event.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="place-address">
              Landmark or Address (Optional)
            </label>
            <input
              id="place-address"
              type="text"
              className="text-input"
              maxLength={140}
              placeholder="e.g., Covered court near public market"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={includeStatus}
                onChange={(event) => setIncludeStatus(event.target.checked)}
              />
              <span className="field-label">Post current queue status now</span>
            </label>
          </div>

          {includeStatus && (
            <>
              <div className="field-group">
                <div
                  className="status-row"
                  role="group"
                  aria-label="Initial queue level"
                >
                  {QUEUE_STATUSES.map((option) => {
                    const meta = QUEUE_STATUS_META[option];
                    const Icon = STATUS_ICON_MAP[option];
                    const isSelected = status === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={isSelected}
                        className={`status-choice ${isSelected ? `selected-${option}` : ""}`}
                        onClick={() => setStatus(option)}
                      >
                        <span className="status-choice-top">
                          <Icon
                            size={14}
                            strokeWidth={2.2}
                            aria-hidden="true"
                          />
                          <span>{meta.shortLabel}</span>
                        </span>
                        <span className="status-choice-desc">
                          {meta.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field-group">
                <span className="field-label">Advisories (Optional)</span>
                <div
                  className="blocker-row"
                  role="group"
                  aria-label="Operational advisories"
                >
                  {OPERATIONAL_BLOCKERS.map((blocker) => {
                    const Icon = BLOCKER_ICON_MAP[blocker];
                    const selected = blockers.includes(blocker);
                    return (
                      <button
                        key={blocker}
                        type="button"
                        aria-pressed={selected}
                        className={`blocker-btn ${selected ? "selected" : ""}`}
                        onClick={() => toggleBlocker(blocker)}
                      >
                        <Icon size={12} strokeWidth={2} aria-hidden="true" />
                        <span>{OPERATIONAL_BLOCKER_LABELS[blocker]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="place-initial-note">
                  Short field note (Optional)
                </label>
                <textarea
                  id="place-initial-note"
                  className="textarea-input"
                  rows={2}
                  maxLength={140}
                  placeholder="e.g., Walk-ins accepted, 15 people in line"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
                <span className="field-hint num">{note.length}/140</span>
              </div>
            </>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg"
            style={{ width: "100%" }}
            disabled={submitting}
          >
            {submitting ? "Saving..." : "Add & Publish"}
          </button>
        </form>
      </div>
    </div>
  );
}
