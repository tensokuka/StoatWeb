import dayjs from "dayjs";

import type { CalendarPrefs, CalendarRsvp, EditPrefsPayload } from "./types";

/** Reminder choices, in minutes before the start */
export const REMINDER_PRESETS = [0, 15, 30, 60, 120, 1440, 2880, 10080];

/** Choices for all-day events, which are reminded in the morning */
export const ALL_DAY_PRESETS = [0, 1440, 2880, 10080];

/** Most reminders per event (the server's limit) */
export const MAX_REMINDERS = 5;

const DAY = 1440;

/**
 * Sort like the server does: earliest reminder first, no repeats
 */
export function sortOffsets(offsets: number[]) {
  return [...new Set(offsets)].sort((a, b) => b - a);
}

/**
 * All-day events are reminded in whole days (hours mean the day itself)
 */
export function wholeDays(offsets: number[]) {
  return sortOffsets(offsets.map((offset) => Math.floor(offset / DAY) * DAY));
}

/**
 * Add or remove a reminder; undefined when there's no room for another
 */
export function toggleOffset(offsets: number[], offset: number) {
  if (offsets.includes(offset)) {
    return sortOffsets(offsets.filter((other) => other !== offset));
  }
  if (offsets.length >= MAX_REMINDERS) return undefined;
  return sortOffsets([...offsets, offset]);
}

/**
 * The reminders that apply to someone's answer: their own for the event,
 * else their defaults for going / maybe
 */
export function effectiveReminders(
  rsvp: CalendarRsvp | undefined,
  prefs: CalendarPrefs | undefined,
  allDay = false,
) {
  if (!rsvp || rsvp.status === "declined") return [];
  const offsets =
    rsvp.reminders ??
    (rsvp.status === "going" ? prefs?.going : prefs?.maybe) ??
    [];
  return allDay ? wholeDays(offsets) : sortOffsets(offsets);
}

/**
 * This device's timezone and whether the app shows a 12-hour clock
 */
export function deviceClock() {
  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timezone = undefined;
  }

  // The app's own time format (Settings → Language) decides, not the OS
  const hour12 = !dayjs("2000-01-01T13:00:00").format("LT").includes("13");
  return { timezone, hour12 };
}

/**
 * What to change so notifications read like the app: the timezone only
 * if none was ever set (someone travelling keeps theirs until they change
 * it), and the clock style whenever it differs
 */
export function prefsSyncPatch(
  prefs: CalendarPrefs,
  device: { timezone?: string; hour12: boolean },
): EditPrefsPayload | undefined {
  const patch: EditPrefsPayload = {};
  if (!prefs.timezone && device.timezone) patch.timezone = device.timezone;
  if (prefs.hour12 !== device.hour12) patch.hour12 = device.hour12;
  return Object.keys(patch).length ? patch : undefined;
}
