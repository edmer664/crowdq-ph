import { useState } from "react";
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
import { BLOCKER_ICON_MAP, STATUS_ICON_MAP } from "./visual-cues";

interface InlineReportShelfProps {
  place: PublicPlace;
  onCancel: () => void;
  onSuccess: (snapshot: BoardSnapshot, placeName: string) => void;
}

export function InlineReportShelf({
  place,
  onCancel,
  onSuccess,
}: InlineReportShelfProps) {
  const [status, setStatus] = useState<QueueStatus | null>(null);
  const [blockers, setBlockers] = useState<OperationalBlocker[]>([]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleBlocker(blocker: OperationalBlocker) {
    setBlockers((prev) =>
      prev.includes(blocker)
        ? prev.filter((item) => item !== blocker)
        : [...prev, blocker],
    );
  }

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!status) {
      setError("Pick a queue level first.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeId: place.id,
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
        setError(payload.message || "Could not post update. Please try again.");
        setSubmitting(false);
        return;
      }

      onSuccess(payload.snapshot, place.name);
    } catch {
      setError("Network error. Please check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <form className="inline-shelf" onSubmit={handleSubmit}>
      <div className="inline-shelf-head">
        <span className="inline-shelf-title">
          Update queue for {place.name}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-icon-only"
          onClick={onCancel}
          aria-label="Close report form"
        >
          <X size={16} />
        </button>
      </div>

      {error && (
        <div className="alert-inline" role="alert">
          {error}
        </div>
      )}

      <div className="status-row" role="group" aria-label="Select queue length">
        {QUEUE_STATUSES.map((option) => {
          const meta = QUEUE_STATUS_META[option];
          const Icon = STATUS_ICON_MAP[option];
          const selected = status === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              className={`status-choice ${selected ? `selected-${option}` : ""}`}
              onClick={() => {
                setStatus(option);
                setError(null);
              }}
            >
              <span className="status-choice-top">
                <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>{meta.shortLabel}</span>
              </span>
              <span className="status-choice-desc">{meta.description}</span>
            </button>
          );
        })}
      </div>

      <div
        className="blocker-row"
        role="group"
        aria-label="Optional advisories"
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

      <div className="inline-submit-row">
        <input
          type="text"
          className="text-input"
          maxLength={140}
          aria-label="Optional short tip"
          placeholder="Optional tip (e.g. sec out until 1 PM, vaccine available)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={submitting || !status}
        >
          {submitting
            ? "Posting..."
            : status
              ? `Post ${QUEUE_STATUS_META[status].shortLabel}`
              : "Pick status"}
        </button>
      </div>
    </form>
  );
}
