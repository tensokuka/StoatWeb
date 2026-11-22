import dayjs, { Dayjs } from "dayjs";
import localizedFormat from "dayjs/plugin/localizedFormat";

import type {
  CalendarEvent,
  CreateEventPayload,
  EditEventPayload,
  EventField,
} from "./types";

const DAY = 86_400_000;

// Also extended by @revolt/i18n; repeated so this module stands alone
dayjs.extend(localizedFormat);

/**
 * The viewer's IANA timezone
 */
export function localTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/**
 * An all-day value (midnight UTC) as the same calendar date, locally
 */
export function allDayToLocal(ms: number): Dayjs {
  const date = new Date(ms);
  return dayjs(
    new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/**
 * A "YYYY-MM-DD" date as an all-day value (midnight UTC)
 */
export function dateToAllDay(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * When an event starts, as a local date-time
 */
export function eventStart(event: CalendarEvent): Dayjs | undefined {
  if (event.start === undefined) return;
  return event.all_day ? allDayToLocal(event.start) : dayjs(event.start);
}

/**
 * When an event ends (its start if it has no end)
 */
export function eventEnd(event: CalendarEvent): Dayjs | undefined {
  const end = event.end ?? event.start;
  if (end === undefined) return;
  return event.all_day ? allDayToLocal(end) : dayjs(end);
}

/**
 * Local day keys ("YYYY-MM-DD") an event covers
 */
export function eventDays(event: CalendarEvent): string[] {
  const start = eventStart(event);
  const end = eventEnd(event);
  if (!start || !end) return [];

  const days: string[] = [];
  for (
    let day = start.startOf("day");
    !day.isAfter(end, "day") && days.length < 62;
    day = day.add(1, "day")
  ) {
    days.push(day.format("YYYY-MM-DD"));
  }
  return days;
}

/**
 * The 6 weeks shown for a month, starting on `weekStart` (0 = Sunday)
 */
export function monthGrid(month: Dayjs, weekStart = 0): Dayjs[] {
  const first = month.startOf("month");
  const offset = (first.day() - weekStart + 7) % 7;
  const start = first.subtract(offset, "day");
  return Array.from({ length: 42 }, (_, i) => start.add(i, "day"));
}

/**
 * The time range to fetch for a month's grid, widened a day each side so
 * all-day events (stored in UTC) are never cut off
 */
export function monthRange(month: Dayjs, weekStart = 0) {
  const grid = monthGrid(month, weekStart);
  return {
    from: grid[0].valueOf() - DAY,
    to: grid[41].add(1, "day").valueOf() + DAY,
  };
}

/**
 * Upcoming (soonest first) and past (latest first) events
 */
export function splitAgenda(events: CalendarEvent[], now: number) {
  const upcoming: CalendarEvent[] = [];
  const past: CalendarEvent[] = [];

  for (const event of events) {
    const end = eventEnd(event);
    if (end && end.endOf(event.all_day ? "day" : "minute").valueOf() < now) {
      past.push(event);
    } else {
      upcoming.push(event);
    }
  }

  const start = (event: CalendarEvent) =>
    eventStart(event)?.valueOf() ?? Infinity;
  upcoming.sort((a, b) => start(a) - start(b));
  past.sort((a, b) => start(b) - start(a));
  return { upcoming, past };
}

/**
 * Human-readable "when", e.g. "Sat, Dec 6 · 7:00 PM – 10:00 PM"
 */
export function formatWhen(event: CalendarEvent): string {
  const start = eventStart(event);
  if (!start) return "";
  const end = event.end !== undefined ? eventEnd(event) : undefined;
  const sameYear = start.year() === dayjs().year();
  const date = (d: Dayjs) =>
    d.format(sameYear ? "ddd, MMM D" : "ddd, MMM D, YYYY");

  if (event.all_day) {
    if (!end || end.isSame(start, "day")) return date(start);
    return `${date(start)} – ${date(end)}`;
  }

  if (!end) return `${date(start)} · ${start.format("LT")}`;
  if (end.isSame(start, "day")) {
    return `${date(start)} · ${start.format("LT")} – ${end.format("LT")}`;
  }
  return `${date(start)} ${start.format("LT")} – ${date(end)} ${end.format("LT")}`;
}

/**
 * The event's own timezone, when it differs from the viewer's
 */
export function zoneNote(event: CalendarEvent, viewer = localTimezone()) {
  if (event.all_day || event.timezone === viewer) return;
  return event.timezone;
}

/**
 * What the event editor holds
 */
export interface EventForm {
  title: string;
  description: string;
  allDay: boolean;
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:mm" */
  startTime: string;
  /** "YYYY-MM-DD", may be empty */
  endDate: string;
  /** "HH:mm", may be empty */
  endTime: string;
  locationName: string;
  address: string;
  url: string;
  /** Empty for unlimited */
  capacity: string;
  allowGuests: boolean;
}

/**
 * A blank form for a new event, defaulting to the next whole hour
 */
export function emptyForm(now = dayjs()): EventForm {
  const start = now.add(1, "hour").startOf("hour");
  return {
    title: "",
    description: "",
    allDay: false,
    date: start.format("YYYY-MM-DD"),
    startTime: start.format("HH:mm"),
    endDate: "",
    endTime: "",
    locationName: "",
    address: "",
    url: "",
    capacity: "",
    allowGuests: false,
  };
}

/**
 * Fill the editor from an existing event
 */
export function eventToForm(event: CalendarEvent): EventForm {
  const start = eventStart(event) ?? dayjs();
  const end = event.end !== undefined ? eventEnd(event) : undefined;
  return {
    title: event.title,
    description: event.description ?? "",
    allDay: event.all_day,
    date: start.format("YYYY-MM-DD"),
    startTime: event.all_day ? "" : start.format("HH:mm"),
    endDate: end ? end.format("YYYY-MM-DD") : "",
    endTime: end && !event.all_day ? end.format("HH:mm") : "",
    locationName: event.location?.name ?? "",
    address: event.location?.address ?? "",
    url: event.location?.url ?? "",
    capacity: event.capacity?.toString() ?? "",
    allowGuests: event.allow_guests,
  };
}

export type FormProblem = "title" | "date" | "end" | "capacity" | "location";

/**
 * Turn the editor's fields into event fields, or the first problem found
 */
export function readForm(
  form: EventForm,
):
  | { ok: true; value: Omit<CreateEventPayload, "server" | "co_hosts"> }
  | { ok: false; problem: FormProblem } {
  const title = form.title.trim();
  if (!title) return { ok: false, problem: "title" };
  if (!form.date) return { ok: false, problem: "date" };

  let start: number;
  let end: number | undefined;

  if (form.allDay) {
    start = dateToAllDay(form.date);
    if (form.endDate) end = dateToAllDay(form.endDate);
  } else {
    if (!form.startTime) return { ok: false, problem: "date" };
    start = dayjs(`${form.date}T${form.startTime}`).valueOf();
    if (form.endTime) {
      end = dayjs(`${form.endDate || form.date}T${form.endTime}`).valueOf();
    }
  }

  if (Number.isNaN(start)) return { ok: false, problem: "date" };
  if (end !== undefined && (Number.isNaN(end) || end < start)) {
    return { ok: false, problem: "end" };
  }
  if (end === start && form.allDay) end = undefined;

  let capacity: number | undefined;
  if (form.capacity.trim()) {
    capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 65535) {
      return { ok: false, problem: "capacity" };
    }
  }

  const name = form.locationName.trim();
  const address = form.address.trim();
  const url = form.url.trim();
  if (!name && (address || url)) return { ok: false, problem: "location" };

  return {
    ok: true,
    value: {
      title,
      description: form.description.trim(),
      location: name
        ? {
            name,
            ...(address ? { address } : {}),
            ...(url ? { url } : {}),
          }
        : undefined,
      timezone: localTimezone(),
      all_day: form.allDay,
      start,
      end,
      capacity,
      allow_guests: form.allowGuests,
    },
  };
}

/**
 * The edit that turns `event` into the form's values; empty if nothing changed
 */
export function editPayload(
  event: CalendarEvent,
  value: Omit<CreateEventPayload, "server" | "co_hosts">,
): EditEventPayload {
  const edit: EditEventPayload = {};
  const remove: EventField[] = [];

  if (value.title !== event.title) edit.title = value.title;
  if (value.description !== (event.description ?? "")) {
    if (value.description) edit.description = value.description;
    else remove.push("Description");
  }
  if (JSON.stringify(value.location) !== JSON.stringify(event.location)) {
    if (value.location) edit.location = value.location;
    else remove.push("Location");
  }
  if (value.all_day !== event.all_day) edit.all_day = value.all_day;
  if (value.start !== event.start) edit.start = value.start;
  if (value.end !== event.end) {
    if (value.end !== undefined) edit.end = value.end;
    else remove.push("End");
  }
  if (value.capacity !== event.capacity) {
    if (value.capacity !== undefined) edit.capacity = value.capacity;
    else remove.push("Capacity");
  }
  if (value.allow_guests !== event.allow_guests) {
    edit.allow_guests = value.allow_guests;
  }
  // Keep the planner's zone unless the time moved
  if (
    (edit.start !== undefined || edit.end !== undefined) &&
    value.timezone !== event.timezone
  ) {
    edit.timezone = value.timezone;
  }

  if (remove.length) edit.remove = remove;
  return edit;
}
