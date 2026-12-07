import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  OPERATIONAL_BLOCKER_LABELS,
  OPERATIONAL_BLOCKERS,
  QUEUE_STATUS_META,
  QUEUE_STATUSES,
  type BoardSnapshot,
  type OperationalBlocker,
  type PublicPlace,
  type QueueStatus,
} from "@/domain/types";
import { getOrCreateClientToken } from "./client-utils";

interface ReportModalProps {
  places: PublicPlace[];
  initialPlaceId: string | null;
  onClose: () => void;
  onSuccess: (snapshot: BoardSnapshot, placeName: string) => void;
}

export function ReportModal({
  places,
  initialPlaceId,
  onClose,
  onSuccess,
}: ReportModalProps) {
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(
    initialPlaceId || places[0]?.id || "",
  );
  const [status, setStatus] = useState<QueueStatus>("moderate");
  const [blockers, setBlockers] = useState<OperationalBlocker[]>([]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    if (!selectedPlaceId) {
      setError("Please select a location.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeId: selectedPlaceId,
          status,
          blockers,
          note: note.trim(),
          clientToken: getOrCreateClientToken(),
        }),
      });

      const payload = (await response.json()) as {
        ok: boolean;
        snapshot?: BoardSnapshot;
        message?: string;
      };

      if (!response.ok || !payload.ok || !payload.snapshot) {
        setError(
          payload.message || "Could not submit your update. Please try again.",
        );
        setSubmitting(false);
        return;
      }

      const matchedPlace = places.find((item) => item.id === selectedPlaceId);
      onSuccess(payload.snapshot, matchedPlace?.name || "Location");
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
      aria-label="Report queue status"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 className="modal-title">Report Queue Status</h2>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="alert-banner" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label className="field-label" htmlFor="report-place-select">
              Location
            </label>
            <select
              id="report-place-select"
              className="select-input"
              value={selectedPlaceId}
              onChange={(event) => setSelectedPlaceId(event.target.value)}
            >
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name} ({place.municipality})
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <span className="field-label">How is the queue right now?</span>
            <div className="status-grid" role="group" aria-label="Queue level">
              {QUEUE_STATUSES.map((option) => {
                const meta = QUEUE_STATUS_META[option];
                const isSelected = status === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={isSelected}
                    className={`status-option ${isSelected ? `selected-${option}` : ""}`}
                    onClick={() => setStatus(option)}
                  >
                    <strong>{meta.shortLabel}</strong>
                    <span>{meta.description}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">
              Any delays or advisories? (Optional)
            </span>
            <div
              className="blocker-grid"
              role="group"
              aria-label="Operational advisories"
            >
              {OPERATIONAL_BLOCKERS.map((blocker) => {
                const selected = blockers.includes(blocker);
                return (
                  <button
                    key={blocker}
                    type="button"
                    aria-pressed={selected}
                    className={`blocker-toggle ${selected ? "selected" : ""}`}
                    onClick={() => toggleBlocker(blocker)}
                  >
                    {OPERATIONAL_BLOCKER_LABELS[blocker]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="report-note">
              Short tip for others (Optional)
            </label>
            <textarea
              id="report-note"
              className="textarea-input"
              rows={2}
              maxLength={140}
              placeholder="e.g., Sec out until 1 PM, or anti-rabies vax available, ~20 people ahead"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <span className="field-hint mono">{note.length}/140</span>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%" }}
            disabled={submitting}
          >
            {submitting ? "Posting update..." : "Post Live Update"}
          </button>
        </form>
      </div>
    </div>
  );
}
