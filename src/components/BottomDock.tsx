import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface BottomDockProps {
  children: ReactNode;
}

export function BottomDock({ children }: BottomDockProps) {
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMountNode(document.body);
  }, []);

  const dock = (
    <nav className="bottom-dock-wrap" aria-label="Quick navigation">
      <div className="bottom-dock">{children}</div>
    </nav>
  );

  if (mountNode) {
    return createPortal(dock, mountNode);
  }

  return dock;
}
