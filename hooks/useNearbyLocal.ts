"use client";
import { useEffect, useState } from "react";

// "Near you" LoCAL suggestion for first-time and nearly-first-time visitors.
//
// Shown when the visitor has no LoCAL selected, or during their first few visits when
// the nearby LoCAL is not already on their list. It is never shown again for a LoCAL
// they dismissed. The suggestion comes from /api/nearby (approximate, IP-based).
export type NearbyLocal = { slug: string; name: string; kind: "covered" | "own-city"; miles?: number };

const VISITS_KEY = "blocal_visits";
const SESSION_KEY = "blocal_visit_counted";
const DISMISSED_KEY = "blocal_nearby_dismissed";
const NEW_VISITOR_VISITS = 3;

export function useNearbyLocal(activeTowns: string[]) {
  const [nearby, setNearby] = useState<NearbyLocal | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [isNewVisitor, setIsNewVisitor] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let visits = 1;
    try {
      // Count one visit per browser session.
      visits = parseInt(localStorage.getItem(VISITS_KEY) || "0", 10) || 0;
      if (!sessionStorage.getItem(SESSION_KEY)) {
        visits += 1;
        localStorage.setItem(VISITS_KEY, String(visits));
        sessionStorage.setItem(SESSION_KEY, "1");
      }
      setDismissed(JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]"));
    } catch {
      // Storage unavailable (private mode): treat as a new visitor, nothing remembered.
    }
    setIsNewVisitor(visits <= NEW_VISITOR_VISITS);

    // In development the route accepts ?lat=&lon=&city=&country= for testing.
    const query = process.env.NODE_ENV !== "production" ? window.location.search : "";
    fetch(`/api/nearby${query}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.suggestion?.slug) setNearby(data.suggestion);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const dismiss = () => {
    if (!nearby) return;
    const next = Array.from(new Set([...dismissed, nearby.slug]));
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {}
  };

  const hidden =
    !nearby ||
    dismissed.includes(nearby.slug) ||
    activeTowns.includes(nearby.slug) ||
    (activeTowns.length > 0 && !isNewVisitor);

  return { nearby: hidden ? null : nearby, dismissNearby: dismiss };
}
