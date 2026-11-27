import { createEffect, on, onCleanup } from "solid-js";

import { QueryClient, useQueryClient } from "@tanstack/solid-query";
import { ConnectionState } from "stoat.js";

import { useClient } from "..";

import { applyToDetail, applyToList, calendarKeys } from "./cache";
import {
  CalendarEventData,
  CalendarEventsData,
  CalendarWsEvent,
  asCalendarWsEvent,
} from "./types";

/**
 * Apply a websocket event to every cached calendar query
 */
export function applyCalendarEvent(
  queryClient: QueryClient,
  event: CalendarWsEvent,
) {
  const cache = queryClient.getQueryCache();

  for (const query of cache.findAll({ queryKey: calendarKeys.lists })) {
    const [, , server, from, to] = query.queryKey as [
      string,
      string,
      string,
      number,
      number,
    ];
    queryClient.setQueryData<CalendarEventsData>(query.queryKey, (data) =>
      applyToList(data, event, { server, from, to }),
    );
  }

  for (const query of cache.findAll({ queryKey: ["calendar", "event"] })) {
    const next = applyToDetail(
      query.state.data as CalendarEventData | undefined,
      event,
    );
    if (next === null) {
      // Deleted: refetch so the page shows it's gone
      queryClient.invalidateQueries({ queryKey: query.queryKey });
    } else if (next !== query.state.data) {
      queryClient.setQueryData(query.queryKey, next);
    }
  }
}

/**
 * Keeps cached calendar data current: live websocket updates, and a refetch
 * after reconnecting in case anything was missed
 */
export function CalendarSync() {
  const client = useClient();
  const queryClient = useQueryClient();

  createEffect(() => {
    const events = client().events;
    const onEvent = (payload: unknown) => {
      const event = asCalendarWsEvent(payload);
      if (!event) return;
      applyCalendarEvent(queryClient, event);

      // Proposals and votes change what needs the user's vote
      if (
        event.type !== "CalendarRsvp" &&
        event.type !== "CalendarRsvpDelete"
      ) {
        queryClient.invalidateQueries({ queryKey: calendarKeys.summary });
      }
    };

    events.on("event", onEvent as never);
    onCleanup(() => events.off("event", onEvent as never));
  });

  createEffect(
    on(
      () => client().events.state() === ConnectionState.Connected,
      (connected, wasConnected) => {
        if (connected && wasConnected === false) {
          queryClient.invalidateQueries({ queryKey: calendarKeys.all });
        }
      },
    ),
  );

  return null;
}
