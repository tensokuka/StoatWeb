import { useQuery } from "@tanstack/solid-query";

import { useClient } from "..";

import { tunesApi, tunesKeys } from "./api";
import { myPrompts } from "./logic";

/** Until live updates arrive (phase 4), check now and then */
const POLL_MS = 60_000;

/**
 * How many of the user's jobs wait for their answer (the rail badge)
 */
export function useTunesPrompts(enabled: () => boolean) {
  const client = useClient();
  const query = useQuery(() => ({
    queryKey: tunesKeys.prompts,
    queryFn: () =>
      tunesApi(client()).jobs({ user: client().user!.id, open: true }),
    enabled: enabled() && !!client().user,
    refetchInterval: POLL_MS,
    retry: false,
  }));

  return () =>
    enabled() ? myPrompts(query.data?.jobs ?? [], client().user?.id) : 0;
}
