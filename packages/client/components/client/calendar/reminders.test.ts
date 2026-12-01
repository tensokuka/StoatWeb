import { describe, expect, it } from "vitest";

import {
  effectiveReminders,
  prefsSyncPatch,
  sortOffsets,
  toggleOffset,
  wholeDays,
} from "./reminders";
import type { CalendarPrefs, CalendarRsvp } from "./types";

const prefs: CalendarPrefs = {
  _id: "me",
  hour12: false,
  going: [1440, 120],
  maybe: [1440],
  changes: true,
  vote_nudge: true,
};

const rsvp = (
  status: CalendarRsvp["status"],
  reminders?: number[],
): CalendarRsvp => ({
  _id: { event: "e", user: "me" },
  status,
  guests: 0,
  updated_at: 0,
  reminders,
});

describe("reminder offsets", () => {
  it("sorts earliest first without repeats", () => {
    expect(sortOffsets([60, 1440, 60, 0])).toEqual([1440, 60, 0]);
  });

  it("toggles, up to five", () => {
    expect(toggleOffset([1440], 60)).toEqual([1440, 60]);
    expect(toggleOffset([1440, 60], 1440)).toEqual([60]);
    expect(toggleOffset([1, 2, 3, 4, 5], 6)).toBeUndefined();
    expect(toggleOffset([1, 2, 3, 4, 5], 5)).toEqual([4, 3, 2, 1]);
  });

  it("rounds all-day reminders down to whole days", () => {
    expect(wholeDays([1440, 120, 2000])).toEqual([1440, 0]);
  });
});

describe("effectiveReminders", () => {
  it("uses the defaults for the answer", () => {
    expect(effectiveReminders(rsvp("going"), prefs)).toEqual([1440, 120]);
    expect(effectiveReminders(rsvp("maybe"), prefs)).toEqual([1440]);
    expect(effectiveReminders(rsvp("declined"), prefs)).toEqual([]);
    expect(effectiveReminders(undefined, prefs)).toEqual([]);
  });

  it("prefers the event's own, even when off", () => {
    expect(effectiveReminders(rsvp("going", [30]), prefs)).toEqual([30]);
    expect(effectiveReminders(rsvp("going", []), prefs)).toEqual([]);
  });

  it("shows whole days for all-day events", () => {
    expect(effectiveReminders(rsvp("going"), prefs, true)).toEqual([1440, 0]);
  });
});

describe("prefsSyncPatch", () => {
  it("sets the timezone only when there is none", () => {
    expect(
      prefsSyncPatch(prefs, { timezone: "Europe/Berlin", hour12: false }),
    ).toEqual({ timezone: "Europe/Berlin" });
    expect(
      prefsSyncPatch(
        { ...prefs, timezone: "America/Chicago" },
        { timezone: "Europe/Berlin", hour12: false },
      ),
    ).toBeUndefined();
  });

  it("follows the app's clock style", () => {
    expect(
      prefsSyncPatch(
        { ...prefs, timezone: "America/Chicago" },
        { timezone: "America/Chicago", hour12: true },
      ),
    ).toEqual({ hour12: true });
  });
});
