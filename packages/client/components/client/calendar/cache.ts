import type {
  CalendarEvent,
  CalendarEventData,
  CalendarEventsData,
  CalendarRsvp,
  CalendarSlot,
  CalendarVote,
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
  summary: ["calendar", "summary"] as const,
  settings: (server: string) => ["calendar", "settings", server] as const,
  prefs: ["calendar", "prefs"] as const,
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

/** Replace a vote; one with no choices is removed */
export function upsertVote(votes: CalendarVote[] = [], vote: CalendarVote) {
  const others = votes.filter((v) => !sameKey(v._id, vote._id));
  return Object.keys(vote.choices).length ? [...others, vote] : others;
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
              votes: data.votes?.filter((v) => v._id.event !== updated._id),
            };
      }

      return { ...data, events: sortEvents([...others, updated]) };
    }
    case "CalendarEventDelete":
      return {
        events: data.events.filter((e) => e._id !== event.id),
        rsvps: data.rsvps.filter((r) => r._id.event !== event.id),
        votes: data.votes?.filter((v) => v._id.event !== event.id),
      };
    case "CalendarRsvp":
      if (!data.events.some((e) => e._id === event.rsvp._id.event)) return data;
      return { ...data, rsvps: upsertRsvp(data.rsvps, event.rsvp) };
    case "CalendarRsvpDelete":
      return {
        ...data,
        rsvps: data.rsvps.filter((r) => !sameKey(r._id, event.id)),
      };
    case "CalendarVote":
      if (!data.events.some((e) => e._id === event.vote._id.event)) return data;
      return { ...data, votes: upsertVote(data.votes, event.vote) };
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
    case "CalendarVote":
      return event.vote._id.event === id
        ? { ...data, votes: upsertVote(data.votes, event.vote) }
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

export interface SlotTally {
  slot: CalendarSlot;
  yes: string[];
  maybe: string[];
  no: string[];
  /** yes + ½ × if need be */
  score: number;
  /** Highest score (fewer No's break ties) */
  best: boolean;
}

/**
 * Count the votes on each of a proposal's dates and find the best one(s)
 */
export function tallySlots(
  event: CalendarEvent,
  votes: CalendarVote[] = [],
): SlotTally[] {
  const tallies = (event.slots ?? []).map((slot) => {
    const tally: SlotTally = {
      slot,
      yes: [],
      maybe: [],
      no: [],
      score: 0,
      best: false,
    };
    for (const vote of votes) {
      if (vote._id.event !== event._id) continue;
      const choice = vote.choices[slot.id];
      if (choice) tally[choice].push(vote._id.user);
    }
    tally.score = tally.yes.length + tally.maybe.length / 2;
    return tally;
  });

  const top = tallies.reduce<SlotTally | undefined>(
    (best, t) =>
      !best ||
      t.score > best.score ||
      (t.score === best.score && t.no.length < best.no.length)
        ? t
        : best,
    undefined,
  );

  if (top && top.score > 0) {
    for (const tally of tallies) {
      tally.best =
        tally.score === top.score && tally.no.length === top.no.length;
    }
  }

  return tallies;
}

/**
 * A user's vote on an event
 */
export function findVote(
  votes: CalendarVote[] | undefined,
  eventId: string,
  userId?: string,
) {
  return votes?.find((v) => v._id.event === eventId && v._id.user === userId);
}
