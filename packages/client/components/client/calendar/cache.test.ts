import { describe, expect, it } from "vitest";

import {
  applyToDetail,
  applyToList,
  eventInRange,
  isHost,
  summariseRsvps,
} from "./cache";
import type { CalendarEvent, CalendarRsvp } from "./types";

function event(id: string, start?: number, extra: Partial<CalendarEvent> = {}) {
  return {
    _id: id,
    server: "s",
    creator: "host",
    title: id,
    timezone: "UTC",
    all_day: false,
    status: "confirmed",
    start,
    end: start === undefined ? undefined : start + 10,
    allow_guests: true,
    sequence: 0,
    created_at: 0,
    updated_at: 0,
    ...extra,
  } as CalendarEvent;
}

function rsvp(
  eventId: string,
  user: string,
  status: CalendarRsvp["status"],
  guests = 0,
) {
  return { _id: { event: eventId, user }, status, guests, updated_at: 0 };
}

const range = { server: "s", from: 100, to: 200 };

describe("eventInRange", () => {
  it("matches the server's overlap rule", () => {
    expect(eventInRange(event("a", 95), 100, 200)).toBe(true); // ends at 105
    expect(eventInRange(event("a", 80), 100, 200)).toBe(false);
    expect(eventInRange(event("a", 200), 100, 200)).toBe(false);
    expect(eventInRange(event("a"), 100, 200)).toBe(true);
  });
});

describe("applyToList", () => {
  const data = {
    events: [event("a", 150)],
    rsvps: [rsvp("a", "u", "going")],
  };

  it("adds created events in range, sorted", () => {
    const next = applyToList(
      data,
      { type: "CalendarEventCreate", event: event("b", 120) },
      range,
    );
    expect(next!.events.map((e) => e._id)).toEqual(["b", "a"]);
  });

  it("ignores other servers and other ranges", () => {
    expect(
      applyToList(
        data,
        {
          type: "CalendarEventCreate",
          event: event("b", 120, { server: "x" }),
        },
        range,
      ),
    ).toBe(data);
    expect(
      applyToList(
        data,
        { type: "CalendarEventCreate", event: event("b", 500) },
        range,
      )!.events,
    ).toHaveLength(1);
  });

  it("drops an event moved out of range, with its rsvps", () => {
    const next = applyToList(
      data,
      { type: "CalendarEventUpdate", event: event("a", 500) },
      range,
    );
    expect(next).toEqual({ events: [], rsvps: [] });
  });

  it("replaces updated events", () => {
    const next = applyToList(
      data,
      { type: "CalendarEventUpdate", event: event("a", 150, { title: "new" }) },
      range,
    );
    expect(next!.events[0].title).toBe("new");
  });

  it("deletes events and their rsvps", () => {
    expect(
      applyToList(
        data,
        { type: "CalendarEventDelete", id: "a", server: "s" },
        range,
      ),
    ).toEqual({
      events: [],
      rsvps: [],
    });
  });

  it("upserts and removes rsvps", () => {
    let next = applyToList(
      data,
      { type: "CalendarRsvp", rsvp: rsvp("a", "u", "maybe") },
      range,
    );
    expect(next!.rsvps).toEqual([rsvp("a", "u", "maybe")]);
    next = applyToList(
      next,
      { type: "CalendarRsvp", rsvp: rsvp("zzz", "u", "maybe") },
      range,
    );
    expect(next!.rsvps).toHaveLength(1);
    next = applyToList(
      next,
      { type: "CalendarRsvpDelete", id: { event: "a", user: "u" } },
      range,
    );
    expect(next!.rsvps).toEqual([]);
  });
});

describe("applyToDetail", () => {
  const data = { event: event("a", 150), rsvps: [] };

  it("follows its own event only", () => {
    expect(
      applyToDetail(data, {
        type: "CalendarEventUpdate",
        event: event("b", 1),
      }),
    ).toBe(data);
    expect(
      applyToDetail(data, {
        type: "CalendarEventUpdate",
        event: event("a", 1),
      })!.event.start,
    ).toBe(1);
    expect(
      applyToDetail(data, {
        type: "CalendarEventDelete",
        id: "a",
        server: "s",
      }),
    ).toBeNull();
    expect(
      applyToDetail(data, {
        type: "CalendarRsvp",
        rsvp: rsvp("a", "u", "going"),
      })!.rsvps,
    ).toHaveLength(1);
  });
});

describe("summariseRsvps", () => {
  it("counts guests as going and finds mine", () => {
    const summary = summariseRsvps(
      [
        rsvp("a", "u", "going", 2),
        rsvp("a", "v", "maybe"),
        rsvp("a", "w", "declined"),
        rsvp("b", "u", "going"),
      ],
      "a",
      "v",
    );
    expect(summary.going).toBe(3);
    expect(summary.maybe).toBe(1);
    expect(summary.declined).toBe(1);
    expect(summary.mine?.status).toBe("maybe");
  });
});

describe("isHost", () => {
  it("is the creator or a co-host", () => {
    const e = event("a", 1, { co_hosts: ["co"] });
    expect(isHost(e, "host")).toBe(true);
    expect(isHost(e, "co")).toBe(true);
    expect(isHost(e, "other")).toBe(false);
    expect(isHost(e, undefined)).toBe(false);
  });
});
