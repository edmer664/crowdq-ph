declare global {
  interface Window {
    gtag?: (
      command: "config" | "event" | "js",
      targetOrEvent: string | Date,
      params?: Record<string, string | number | boolean>,
    ) => void;
  }
}

export function trackAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>,
): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") {
    return;
  }
  try {
    window.gtag("event", eventName, params);
  } catch {
    void 0;
  }
}
