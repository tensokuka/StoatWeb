import { useQuery } from "@tanstack/solid-query";

import { useClient } from "..";

import { calendarApi } from "./api";
import { calendarKeys } from "./cache";

/**
 * How many proposals across the user's servers still need their vote.
 * `CalendarSync` refreshes it when proposals or votes change.
 */
export function useNeedsVote(enabled: () => boolean) {
  const client = useClient();
  const query = useQuery(() => ({
    queryKey: calendarKeys.summary,
    queryFn: () => calendarApi(client()).summary(),
    enabled: enabled(),
    staleTime: Infinity,
  }));

  return () => (enabled() ? (query.data?.needs_vote.length ?? 0) : 0);
}
