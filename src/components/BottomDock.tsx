import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  LayoutGrid,
  LocateFixed,
  Plus,
  RefreshCw,
} from "lucide-react";

export type AppDockPage = "board" | "saved" | "place" | "status";

interface BottomDockProps {
  activePage: AppDockPage;
  nearMeActive?: boolean;
  onBoardClick?: () => void;
  onNearMeClick?: () => void;
  onAddPlaceClick?: () => void;
  onRefreshClick?: () => void;
  refreshing?: boolean;
}

export function BottomDock({
  activePage,
  nearMeActive = false,
  onBoardClick,
  onNearMeClick,
  onAddPlaceClick,
  onRefreshClick,
  refreshing = false,
}: BottomDockProps) {
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMountNode(document.body);
  }, []);

  const isBoardActive = activePage === "board" && !nearMeActive;
  const isSavedActive = activePage === "saved";

  const dock = (
    <nav className="bottom-dock-wrap" aria-label="Quick navigation">
      <div className="bottom-dock">
        {onBoardClick ? (
          <button
            type="button"
            className={`dock-item ${isBoardActive ? "active" : ""}`}
            onClick={onBoardClick}
            aria-label="Live Board"
            aria-current={isBoardActive ? "page" : undefined}
          >
            <LayoutGrid size={19} />
          </button>
        ) : (
          <a
            href="/board"
            className={`dock-item ${isBoardActive ? "active" : ""}`}
            aria-label="Live Board"
            aria-current={isBoardActive ? "page" : undefined}
          >
            <LayoutGrid size={19} />
          </a>
        )}

        <a
          href="/saved"
          className={`dock-item ${isSavedActive ? "active" : ""}`}
          aria-label="Saved places"
          aria-current={isSavedActive ? "page" : undefined}
        >
          <Bookmark size={18} />
        </a>

        {onNearMeClick ? (
          <button
            type="button"
            className={`dock-item ${nearMeActive ? "active" : ""}`}
            onClick={onNearMeClick}
            aria-label="Sort by nearest places"
            aria-pressed={nearMeActive}
          >
            <LocateFixed size={19} />
          </button>
        ) : (
          <a
            href="/board"
            className="dock-item"
            aria-label="Nearest places on Live Board"
          >
            <LocateFixed size={19} />
          </a>
        )}

        {onAddPlaceClick ? (
          <button
            type="button"
            className="dock-item"
            onClick={onAddPlaceClick}
            aria-label="Add place"
          >
            <Plus size={20} />
          </button>
        ) : (
          <a href="/board?add=1" className="dock-item" aria-label="Add place">
            <Plus size={20} />
          </a>
        )}

        <button
          type="button"
          className="dock-item"
          onClick={() => {
            if (onRefreshClick) {
              onRefreshClick();
            } else {
              window.location.reload();
            }
          }}
          disabled={refreshing}
          aria-label="Sync live board"
        >
          <RefreshCw size={18} className={refreshing ? "spin" : ""} />
        </button>
      </div>
    </nav>
  );

  if (mountNode) {
    return createPortal(dock, mountNode);
  }

  return dock;
}
