"use client";

import { useCallback, useSyncExternalStore } from "react";
import { RECENT_LOCATIONS_KEY, readActiveLocation, readRecentLocations, writeActiveLocation } from "@/lib/location";

const CHANGE_EVENT = "assetvision:location";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange); // other tabs
  window.addEventListener(CHANGE_EVENT, onChange); // this tab
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

// Recents are cached by raw string so useSyncExternalStore gets a stable snapshot.
let recentCache: { raw: string | null; value: string[] } = { raw: null, value: [] };
function recentSnapshot() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(RECENT_LOCATIONS_KEY);
  } catch {
    // storage blocked: no recents
  }
  if (raw !== recentCache.raw) recentCache = { raw, value: readRecentLocations(localStorage) };
  return recentCache.value;
}
const EMPTY: string[] = [];

/** The worker's current room, persisted in localStorage and shared by every /m screen. */
export function useActiveLocation() {
  const location = useSyncExternalStore(subscribe, () => readActiveLocation(localStorage), () => null);
  const recent = useSyncExternalStore(subscribe, recentSnapshot, () => EMPTY);
  const setLocation = useCallback((value: string | null) => {
    writeActiveLocation(localStorage, value);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return { location, recent, setLocation };
}
