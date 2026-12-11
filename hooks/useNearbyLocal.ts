"use client";
import { useEffect, useState } from "react";
import { nearestCity } from "../lib/cities";

// "Near you" LoCAL suggestion for first-time and nearly-first-time visitors.
//
// Two sources:
//   1. /api/nearby: an instant guess from the approximate, IP-based location. No
//      prompt, but it can be a city or more off, especially on phone networks.
//   2. locate(): an opt-in check with the device's own location. The browser asks
//      for permission first. The coordinates are compared against the city list
//      right here in the browser and are never sent anywhere.
//
// The suggestion shows when the visitor has no LoCAL selected, or during their first
// few visits when the nearby LoCAL is not already on their list. A LoCAL they
// dismissed is not suggested again unless they ask for a location check themselves.
export type NearbyLocal = {
  slug: string;
  name: string;
  kind: "covered" | "own-city";
  miles?: number;
  source?: "ip" | "device";
};

const VISITS_KEY = "blocal_visits";
const SESSION_KEY = "blocal_visit_counted";
const DISMISSED_KEY = "blocal_nearby_dismissed";
const NEW_VISITOR_VISITS = 3;
const NEARBY_MILES = 75;

const slugify = (text: string) =>
  text.toLowerCase().trim().replace(/[\s_]+/g, "-").replace(/[^\w-+]+/g, "").replace(/--+/g, "-").replace(/^-+|-+$/g, "");

export function useNearbyLocal(activeTowns: string[]) {
  const [nearby, setNearby] = useState<NearbyLocal | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [isNewVisitor, setIsNewVisitor] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locateMessage, setLocateMessage] = useState("");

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
        // A device check that finished first wins over the IP guess.
        if (!cancelled && data?.suggestion?.slug) {
          setNearby((current) => (current?.source === "device" ? current : { ...data.suggestion, source: "ip" }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const saveDismissed = (next: string[]) => {
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {}
  };

  const dismiss = () => {
    if (nearby) saveDismissed(Array.from(new Set([...dismissed, nearby.slug])));
  };

  // Opt-in check with the device's location. Resolves to the nearest covered LoCAL,
  // or null (with a message set) when there is none, or the check was refused.
  const locate = (): Promise<NearbyLocal | null> =>
    new Promise((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setLocateMessage("This browser can't share a location.");
        resolve(null);
        return;
      }
      setLocating(true);
      setLocateMessage("");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocating(false);
          const near = nearestCity(pos.coords.latitude, pos.coords.longitude, NEARBY_MILES);
          if (!near) {
            setLocateMessage(`No LoCAL within ${NEARBY_MILES} miles of you yet.`);
            resolve(null);
            return;
          }
          const found: NearbyLocal = {
            slug: slugify(near.city.name),
            name: near.city.name,
            kind: "covered",
            miles: Math.round(near.miles),
            source: "device",
          };
          // They asked for this check, so show the result even if it was dismissed before.
          if (dismissed.includes(found.slug)) saveDismissed(dismissed.filter((s) => s !== found.slug));
          setNearby(found);
          resolve(found);
        },
        (err) => {
          setLocating(false);
          setLocateMessage(
            err.code === err.PERMISSION_DENIED
              ? "Location is blocked for this site in your browser."
              : "Couldn't read your location. Try again."
          );
          resolve(null);
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 }
      );
    });

  const hidden =
    !nearby ||
    dismissed.includes(nearby.slug) ||
    activeTowns.includes(nearby.slug) ||
    (activeTowns.length > 0 && !isNewVisitor);
  const visibleNearby = hidden ? null : nearby;

  return {
    nearby: visibleNearby,
    dismissNearby: dismiss,
    locateNearby: locate,
    locating,
    locateMessage,
    // Offer the location check beside a suggestion, and on its own while no LoCAL is selected.
    showLocate: !!visibleNearby || activeTowns.length === 0,
  };
}
