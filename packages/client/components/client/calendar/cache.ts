import type {
  CalendarEvent,
  CalendarEventData,
  CalendarEventsData,
  CalendarRsvp,
  CalendarWsEvent,
  RsvpKey,
} from "./types";

/**
 * Query keys for calendar data
 */
export const calendarKeys = {
  all: ["calendar"] as const,
  lists: ["calendar", "events"] as const,
  list: (server: string, from: number, to: number) =>
    ["calendar", "events", server, from, to] as const,
  event: (id: string) => ["calendar", "event", id] as const,
};

/**
 * Whether an event belongs in `[from, to)`; events without a date
 * (proposals) always do. Mirrors the server's range filter.
 */
export function eventInRange(event: CalendarEvent, from: number, to: number) {
  if (event.start === undefined) return true;
  const end = event.end ?? event.start;
  return end >= from && event.start < to;
}

function sameKey(a: RsvpKey, b: RsvpKey) {
  return a.event === b.event && a.user === b.user;
}

function upsertRsvp(rsvps: CalendarRsvp[], rsvp: CalendarRsvp) {
  return [...rsvps.filter((r) => !sameKey(r._id, rsvp._id)), rsvp];
}

/**
 * Apply a websocket event to one cached range of a server's calendar
 */
export function applyToList(
  data: CalendarEventsData | undefined,
  event: CalendarWsEvent,
  range: { server: string; from: number; to: number },
): CalendarEventsData | undefined {
  if (!data) return data;

  switch (event.type) {
    case "CalendarEventCreate":
    case "CalendarEventUpdate": {
      const updated = event.event;
      if (updated.server !== range.server) return data;

      const others = data.events.filter((e) => e._id !== updated._id);
      if (!eventInRange(updated, range.from, range.to)) {
        return others.length === data.events.length
          ? data
          : {
              events: others,
              rsvps: data.rsvps.filter((r) => r._id.event !== updated._id),
            };
      }

      return { ...data, events: sortEvents([...others, updated]) };
    }
    case "CalendarEventDelete":
      return {
        events: data.events.filter((e) => e._id !== event.id),
        rsvps: data.rsvps.filter((r) => r._id.event !== event.id),
      };
    case "CalendarRsvp":
      if (!data.events.some((e) => e._id === event.rsvp._id.event)) return data;
      return { ...data, rsvps: upsertRsvp(data.rsvps, event.rsvp) };
    case "CalendarRsvpDelete":
      return {
        ...data,
        rsvps: data.rsvps.filter((r) => !sameKey(r._id, event.id)),
      };
  }
}

/**
 * Apply a websocket event to one cached event; `null` means it's gone
 */
export function applyToDetail(
  data: CalendarEventData | undefined,
  event: CalendarWsEvent,
): CalendarEventData | null | undefined {
  if (!data) return data;
  const id = data.event._id;

  switch (event.type) {
    case "CalendarEventCreate":
    case "CalendarEventUpdate":
      return event.event._id === id ? { ...data, event: event.event } : data;
    case "CalendarEventDelete":
      return event.id === id ? null : data;
    case "CalendarRsvp":
      return event.rsvp._id.event === id
        ? { ...data, rsvps: upsertRsvp(data.rsvps, event.rsvp) }
        : data;
    case "CalendarRsvpDelete":
      return event.id.event === id
        ? {
            ...data,
            rsvps: data.rsvps.filter((r) => !sameKey(r._id, event.id)),
          }
        : data;
  }
}

/**
 * Events by start time, undated ones last
 */
export function sortEvents(events: CalendarEvent[]) {
  return [...events].sort(
    (a, b) => (a.start ?? Infinity) - (b.start ?? Infinity),
  );
}

export interface RsvpSummary {
  /** People going, guests included */
  going: number;
  maybe: number;
  declined: number;
  mine?: CalendarRsvp;
}

/**
 * Count the answers to one event
 */
export function summariseRsvps(
  rsvps: CalendarRsvp[],
  eventId: string,
  userId?: string,
): RsvpSummary {
  const summary: RsvpSummary = { going: 0, maybe: 0, declined: 0 };
  for (const rsvp of rsvps) {
    if (rsvp._id.event !== eventId) continue;
    if (rsvp._id.user === userId) summary.mine = rsvp;
    if (rsvp.status === "going") summary.going += 1 + rsvp.guests;
    else if (rsvp.status === "maybe") summary.maybe += 1;
    else summary.declined += 1;
  }
  return summary;
}

/**
 * Whether a user may edit or cancel an event (without ManageServer)
 */
export function isHost(event: CalendarEvent, userId?: string) {
  return (
    !!userId &&
    (event.creator === userId || (event.co_hosts ?? []).includes(userId))
  );
}
