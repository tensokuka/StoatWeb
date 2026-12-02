import { Accessor, createSignal } from "solid-js";

/**
 * Feature flags known to this client; keep in step with `FeatureFlag` in
 * the backend's database crate
 */
export const FEATURE_FLAGS = ["calendar", "tunes", "tunes_requests"] as const;

export type FeatureFlagKey = (typeof FEATURE_FLAGS)[number];

/**
 * Flags on for the current user, and whether they may manage flags
 */
export interface FlagSnapshot {
  flags: string[];
  admin: boolean;
}

const EMPTY: FlagSnapshot = { flags: [], admin: false };

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

/**
 * Storage key for a user's last known flags
 */
export function cacheKey(userId: string) {
  return `stoat:flags:${userId}`;
}

/**
 * Read a flag snapshot from untrusted data (the API or storage)
 */
export function parseSnapshot(value: unknown): FlagSnapshot | undefined {
  if (typeof value !== "object" || value === null) return;
  const { flags, admin } = value as Record<string, unknown>;
  if (!Array.isArray(flags)) return;

  return {
    flags: flags.filter((flag): flag is string => typeof flag === "string"),
    admin: admin === true,
  };
}

/**
 * A user's last known flags, so gated UI doesn't flicker in on startup
 */
export function readCache(
  storage: ReadableStorage | undefined,
  userId: string,
): FlagSnapshot {
  try {
    const raw = storage?.getItem(cacheKey(userId));
    return (raw && parseSnapshot(JSON.parse(raw))) || EMPTY;
  } catch {
    return EMPTY;
  }
}

/**
 * Remember a user's flags
 */
export function writeCache(
  storage: WritableStorage | undefined,
  userId: string,
  snapshot: FlagSnapshot,
) {
  try {
    storage?.setItem(cacheKey(userId), JSON.stringify(snapshot));
  } catch {
    // Storage full or blocked; flags are fetched on every connect anyway
  }
}

/**
 * New flags from a `FeatureFlags` websocket event, if that's what it is
 */
export function flagsFromEvent(event: unknown): string[] | undefined {
  if (typeof event !== "object" || event === null) return;
  const { type, flags } = event as Record<string, unknown>;
  if (type !== "FeatureFlags" || !Array.isArray(flags)) return;
  return flags.filter((flag): flag is string => typeof flag === "string");
}

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

const [snapshot, setSnapshot] = createSignal<FlagSnapshot>(EMPTY);
const [known, setKnown] = createSignal(false);
let currentUser: string | undefined;

/**
 * Flag state for the signed in user, kept current by `FeatureFlagsSync`
 */
export const featureFlags = {
  /**
   * Switch to a user, starting from their cached flags
   */
  load(userId: string) {
    if (currentUser === userId) return;
    currentUser = userId;
    let cached = false;
    try {
      cached = !!storage()?.getItem(cacheKey(userId));
    } catch {
      // No storage
    }
    setSnapshot(readCache(storage(), userId));
    setKnown(cached);
  },

  /**
   * Replace the whole snapshot (from `/flags/@me`)
   */
  set(next: FlagSnapshot) {
    setSnapshot(next);
    setKnown(true);
    if (currentUser) writeCache(storage(), currentUser, next);
  },

  /**
   * Replace the flags only (from a websocket event)
   */
  setFlags(flags: string[]) {
    featureFlags.set({ ...snapshot(), flags });
  },

  /**
   * Current snapshot
   */
  snapshot,

  /**
   * Whether the flags have been read from the cache or the server yet;
   * until then every flag looks off
   */
  known,
};

/**
 * Whether a feature flag is on for the current user
 */
export function useFlag(flag: FeatureFlagKey): Accessor<boolean> {
  // An accessor for callers to track, not read here
  // eslint-disable-next-line solid/reactivity
  return () => snapshot().flags.includes(flag);
}

/**
 * Whether the current user may manage feature flags
 */
export function useIsFlagAdmin(): Accessor<boolean> {
  // eslint-disable-next-line solid/reactivity
  return () => snapshot().admin;
}
