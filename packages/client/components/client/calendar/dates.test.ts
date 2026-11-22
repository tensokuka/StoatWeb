import dayjs from "dayjs";
import { describe, expect, it } from "vitest";

import {
  allDayToLocal,
  dateToAllDay,
  editPayload,
  emptyForm,
  eventDays,
  eventToForm,
  formatWhen,
  monthGrid,
  readForm,
  splitAgenda,
  zoneNote,
} from "./dates";
import type { CalendarEvent } from "./types";

function event(extra: Partial<CalendarEvent>): CalendarEvent {
  return {
    _id: "e",
    server: "s",
    creator: "host",
    title: "Game night",
    timezone: "America/Chicago",
    all_day: false,
    status: "confirmed",
    allow_guests: false,
    sequence: 0,
    created_at: 0,
    updated_at: 0,
    ...extra,
  };
}

const local = (s: string) => dayjs(s).valueOf();

describe("all-day dates", () => {
  it("round-trip through midnight UTC without shifting", () => {
    const ms = dateToAllDay("2026-12-06");
    expect(ms).toBe(Date.UTC(2026, 11, 6));
    expect(allDayToLocal(ms).format("YYYY-MM-DD")).toBe("2026-12-06");
  });
});

describe("monthGrid", () => {
  it("covers six weeks starting on the week start", () => {
    const grid = monthGrid(dayjs("2026-12-15"));
    expect(grid).toHaveLength(42);
    expect(grid[0].format("YYYY-MM-DD")).toBe("2026-11-29"); // Sunday
    expect(grid[2].format("YYYY-MM-DD")).toBe("2026-12-01");

    const monday = monthGrid(dayjs("2026-12-15"), 1);
    expect(monday[0].format("YYYY-MM-DD")).toBe("2026-11-30");
  });
});

describe("eventDays", () => {
  it("lists each day a multi-day event covers", () => {
    expect(
      eventDays(
        event({
          all_day: true,
          start: dateToAllDay("2026-12-30"),
          end: dateToAllDay("2027-01-01"),
        }),
      ),
    ).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(eventDays(event({ start: local("2026-12-06T19:00") }))).toEqual([
      "2026-12-06",
    ]);
    expect(eventDays(event({}))).toEqual([]);
  });
});

describe("splitAgenda", () => {
  it("splits on the end time; all-day events last the whole day", () => {
    const now = local("2026-12-06T12:00");
    const morning = event({
      _id: "morning",
      start: local("2026-12-06T08:00"),
      end: local("2026-12-06T09:00"),
    });
    const today = event({
      _id: "today",
      all_day: true,
      start: dateToAllDay("2026-12-06"),
    });
    const later = event({ _id: "later", start: local("2026-12-07T08:00") });
    const proposal = event({ _id: "proposal", status: "proposed" });
    const { upcoming, past } = splitAgenda(
      [later, proposal, morning, today],
      now,
    );
    expect(upcoming.map((e) => e._id)).toEqual(["today", "later", "proposal"]);
    expect(past.map((e) => e._id)).toEqual(["morning"]);
  });
});

describe("formatWhen", () => {
  it("describes times and dates", () => {
    const year = dayjs().year();
    expect(
      formatWhen(
        event({
          start: local(`${year}-12-06T19:00`),
          end: local(`${year}-12-06T22:00`),
        }),
      ),
    ).toBe(
      "Sun, Dec 6 · 7:00 PM – 10:00 PM".replace(
        "Sun",
        dayjs(`${year}-12-06`).format("ddd"),
      ),
    );
    expect(
      formatWhen(event({ all_day: true, start: dateToAllDay("2030-01-02") })),
    ).toBe("Wed, Jan 2, 2030");
  });
});

describe("zoneNote", () => {
  it("only notes a different zone on timed events", () => {
    expect(zoneNote(event({}), "America/Chicago")).toBeUndefined();
    expect(zoneNote(event({}), "Europe/London")).toBe("America/Chicago");
    expect(zoneNote(event({ all_day: true }), "Europe/London")).toBeUndefined();
  });
});

describe("readForm", () => {
  const form = {
    ...emptyForm(dayjs("2026-12-06T10:30")),
    title: "  Game night ",
  };

  it("defaults to the next hour and reads a timed event", () => {
    expect(form.startTime).toBe("11:00");
    const result = readForm({
      ...form,
      endTime: "13:00",
      locationName: "Ana's",
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        title: "Game night",
        start: local("2026-12-06T11:00"),
        end: local("2026-12-06T13:00"),
        location: { name: "Ana's" },
        all_day: false,
      },
    });
  });

  it("reads all-day events as UTC dates", () => {
    const result = readForm({ ...form, allDay: true, endDate: "2026-12-07" });
    expect(result).toMatchObject({
      ok: true,
      value: { start: Date.UTC(2026, 11, 6), end: Date.UTC(2026, 11, 7) },
    });
  });

  it("reports problems", () => {
    expect(readForm({ ...form, title: " " })).toEqual({
      ok: false,
      problem: "title",
    });
    expect(readForm({ ...form, endTime: "09:00" })).toEqual({
      ok: false,
      problem: "end",
    });
    expect(readForm({ ...form, capacity: "0" })).toEqual({
      ok: false,
      problem: "capacity",
    });
    expect(readForm({ ...form, address: "1 Main St" })).toEqual({
      ok: false,
      problem: "location",
    });
  });
});

describe("editPayload", () => {
  const original = event({
    start: local("2026-12-06T19:00"),
    end: local("2026-12-06T22:00"),
    description: "Bring snacks",
    location: { name: "Ana's" },
    capacity: 8,
    timezone: "Europe/London",
  });

  it("is empty when nothing changed", () => {
    const value = readForm(eventToForm(original));
    if (!value.ok) throw new Error("form");
    // The viewer's own zone differs, but the time didn't move
    expect(editPayload(original, value.value)).toEqual({});
  });

  it("sends changes and clears removed fields", () => {
    const form = eventToForm(original);
    const value = readForm({
      ...form,
      startTime: "20:00",
      description: "",
      locationName: "",
      capacity: "",
      endTime: "",
    });
    if (!value.ok) throw new Error("form");
    const edit = editPayload(original, value.value);
    expect(edit.start).toBe(local("2026-12-06T20:00"));
    expect(edit.remove?.sort()).toEqual([
      "Capacity",
      "Description",
      "End",
      "Location",
    ]);
    expect(edit.timezone).toBeDefined();
  });
});
