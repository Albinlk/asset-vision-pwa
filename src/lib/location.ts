// Active Field Location persistence. Pure: takes a Storage-like object so tests can pass a fake.

export const ACTIVE_LOCATION_KEY = "assetvision.activeLocation";
export const RECENT_LOCATIONS_KEY = "assetvision.recentLocations";
export const LOCATION_PRESETS = ["HQ Floor 1", "HQ Floor 2", "HQ Floor 3", "Warehouse A", "Warehouse B", "Server Room"] as const;
const MAX_RECENT = 5;
const MAX_LENGTH = 120;

type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Collapse whitespace and cap length; empty becomes null. */
export function normalizeLocation(value: string | null | undefined): string | null {
  const cleaned = (value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LENGTH);
  return cleaned || null;
}

export function readActiveLocation(store: KeyValueStore): string | null {
  try {
    return normalizeLocation(store.getItem(ACTIVE_LOCATION_KEY));
  } catch {
    return null; // storage blocked (private mode, quota)
  }
}

export function readRecentLocations(store: KeyValueStore): string[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(RECENT_LOCATIONS_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.map((item) => (typeof item === "string" ? normalizeLocation(item) : null)).filter((item): item is string => item !== null).slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

/** Saves the active location; custom (non-preset) values go to the front of the recent list, deduplicated. */
export function writeActiveLocation(store: KeyValueStore, value: string | null | undefined): string | null {
  const location = normalizeLocation(value);
  try {
    if (!location) {
      store.removeItem(ACTIVE_LOCATION_KEY);
      return null;
    }
    store.setItem(ACTIVE_LOCATION_KEY, location);
    const isPreset = LOCATION_PRESETS.some((preset) => preset.toLowerCase() === location.toLowerCase());
    if (!isPreset) {
      const recent = [location, ...readRecentLocations(store).filter((item) => item.toLowerCase() !== location.toLowerCase())];
      store.setItem(RECENT_LOCATIONS_KEY, JSON.stringify(recent.slice(0, MAX_RECENT)));
    }
  } catch {
    // Storage blocked: the value still applies for this page view.
  }
  return location;
}
