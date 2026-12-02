/**
 * Who a feature flag is turned on for
 */
export type FlagRollout = "off" | "testers" | "everyone";

/**
 * One edit made to a feature flag
 */
export interface FlagChange {
  by: string;
  at: number;
  state?: FlagRollout;
  added?: string[];
  removed?: string[];
}

/**
 * A feature flag as flag admins see it
 */
export interface AdminFeatureFlag {
  key: string;
  name: string;
  description: string;
  /** Meant to stay at testers for good: a per-user permission */
  permanent?: boolean;
  state: FlagRollout;
  testers: string[];
  history: FlagChange[];
}

/**
 * Minimal user shape needed to pick testers
 */
export interface CandidateUser {
  id: string;
  username: string;
  displayName: string;
  bot?: unknown;
}

/**
 * Most people listed in the tester picker at once
 */
export const MAX_CANDIDATES = 8;

/**
 * People who can be added as testers: not bots, not testers already,
 * matching the search by display name or username
 */
export function filterCandidates<T extends CandidateUser>(
  users: T[],
  testers: string[],
  search: string,
): T[] {
  const query = search.trim().toLowerCase();
  const seen = new Set(testers);

  return users
    .filter((user) => {
      if (user.bot || seen.has(user.id)) return false;
      seen.add(user.id);
      return (
        !query ||
        user.displayName.toLowerCase().includes(query) ||
        user.username.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .slice(0, MAX_CANDIDATES);
}

/**
 * Changes that affect everyone ask for confirmation first
 */
export function needsConfirmation(from: FlagRollout, to: FlagRollout) {
  return from !== to && (to === "everyone" || from === "everyone");
}
