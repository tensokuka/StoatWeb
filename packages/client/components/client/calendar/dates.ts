import dayjs, { Dayjs } from "dayjs";
import localizedFormat from "dayjs/plugin/localizedFormat";

import type {
  CalendarEvent,
  CalendarSlot,
  CreateEventPayload,
  EditEventPayload,
  EventField,
  SlotPayload,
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
 * A candidate date, described like an event's "when"
 */
export function formatSlot(event: CalendarEvent, slot: CalendarSlot) {
  return formatWhen({ ...event, start: slot.start, end: slot.end });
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
  /** Pick a date, or let people vote on several */
  mode: "date" | "vote";
  /** Candidate dates when voting; `time` is ignored for all-day events */
  slots: { date: string; time: string }[];
  /** Voting deadline, both may be empty */
  deadlineDate: string;
  deadlineTime: string;
  allowSuggestions: boolean;
  /** Post it in the events channel */
  announce: boolean;
  coHosts: string[];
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
    mode: "date",
    slots: [
      { date: start.format("YYYY-MM-DD"), time: start.format("HH:mm") },
      {
        date: start.add(1, "day").format("YYYY-MM-DD"),
        time: start.format("HH:mm"),
      },
    ],
    deadlineDate: "",
    deadlineTime: "",
    allowSuggestions: true,
    announce: true,
    coHosts: [],
  };
}

/**
 * Fill the editor from an existing event
 */
export function eventToForm(event: CalendarEvent): EventForm {
  const start = eventStart(event) ?? dayjs();
  const end = event.end !== undefined ? eventEnd(event) : undefined;
  const deadline =
    event.vote_deadline !== undefined ? dayjs(event.vote_deadline) : undefined;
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
    mode: event.status === "proposed" ? "vote" : "date",
    // A proposal's dates are managed on its page, not in the editor
    slots: [],
    deadlineDate: deadline?.format("YYYY-MM-DD") ?? "",
    deadlineTime: deadline?.format("HH:mm") ?? "",
    allowSuggestions: event.allow_suggestions ?? false,
    announce: event.announce ?? false,
    coHosts: event.co_hosts ?? [],
  };
}

export type FormProblem =
  | "title"
  | "date"
  | "end"
  | "capacity"
  | "location"
  | "slots"
  | "deadline";

export type FormValue = Omit<CreateEventPayload, "server">;

/**
 * A form's candidate dates as slots, sorted and without repeats
 */
function readSlots(form: EventForm): SlotPayload[] | undefined {
  const starts = new Set<number>();
  for (const slot of form.slots) {
    if (!slot.date) continue;
    if (!form.allDay && !slot.time) return;
    const start = form.allDay
      ? dateToAllDay(slot.date)
      : dayjs(`${slot.date}T${slot.time}`).valueOf();
    if (Number.isNaN(start)) return;
    starts.add(start);
  }
  return [...starts].sort((a, b) => a - b).map((start) => ({ start }));
}

/**
 * Turn the editor's fields into event fields, or the first problem found
 */
export function readForm(
  form: EventForm,
  /** Editing a proposal: its dates aren't in the form */
  existingProposal = false,
): { ok: true; value: FormValue } | { ok: false; problem: FormProblem } {
  const title = form.title.trim();
  if (!title) return { ok: false, problem: "title" };

  let start: number | undefined;
  let end: number | undefined;
  let slots: SlotPayload[] | undefined;
  let deadline: number | undefined;

  if (form.mode === "vote") {
    if (!existingProposal) {
      slots = readSlots(form);
      if (!slots?.length) return { ok: false, problem: "slots" };
      if (slots.length > 20) return { ok: false, problem: "slots" };
    }
    if (form.deadlineDate) {
      deadline = dayjs(
        `${form.deadlineDate}T${form.deadlineTime || "23:59"}`,
      ).valueOf();
      if (Number.isNaN(deadline)) return { ok: false, problem: "deadline" };
    }
  } else if (!form.date) {
    return { ok: false, problem: "date" };
  } else if (form.allDay) {
    start = dateToAllDay(form.date);
    if (form.endDate) end = dateToAllDay(form.endDate);
  } else {
    if (!form.startTime) return { ok: false, problem: "date" };
    start = dayjs(`${form.date}T${form.startTime}`).valueOf();
    if (form.endTime) {
      end = dayjs(`${form.endDate || form.date}T${form.endTime}`).valueOf();
    }
  }

  if (start !== undefined && Number.isNaN(start)) {
    return { ok: false, problem: "date" };
  }
  if (
    end !== undefined &&
    (Number.isNaN(end) || start === undefined || end < start)
  ) {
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
      ...(slots ? { slots } : {}),
      ...(form.mode === "vote"
        ? { allow_suggestions: form.allowSuggestions, vote_deadline: deadline }
        : {}),
      capacity,
      allow_guests: form.allowGuests,
      co_hosts: form.coHosts,
      announce: form.announce,
    },
  };
}

/**
 * The edit that turns `event` into the form's values; empty if nothing changed
 */
export function editPayload(
  event: CalendarEvent,
  value: FormValue,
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
  if (
    value.allow_suggestions !== undefined &&
    value.allow_suggestions !== (event.allow_suggestions ?? false)
  ) {
    edit.allow_suggestions = value.allow_suggestions;
  }
  if (
    event.status === "proposed" &&
    value.vote_deadline !== event.vote_deadline
  ) {
    if (value.vote_deadline !== undefined) {
      edit.vote_deadline = value.vote_deadline;
    } else remove.push("VoteDeadline");
  }
  if (
    value.announce !== undefined &&
    value.announce !== (event.announce ?? false)
  ) {
    edit.announce = value.announce;
  }
  const sorted = (ids: string[] = []) => [...ids].sort().join();
  if (sorted(value.co_hosts) !== sorted(event.co_hosts)) {
    edit.co_hosts = value.co_hosts;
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
