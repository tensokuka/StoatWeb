import type { Client } from "stoat.js";

import { apiRequest } from "../request";

import type {
  CalendarEvent,
  CalendarEventData,
  CalendarEventsData,
  CalendarPrefs,
  CalendarRsvp,
  CalendarSettings,
  CalendarSummary,
  CalendarVote,
  CreateEventPayload,
  EditEventPayload,
  EditPrefsPayload,
  RsvpStatus,
  SlotPayload,
  VoteChoice,
} from "./types";

/**
 * Calendar API calls. These are fork-only routes, so they go through
 * `apiRequest` rather than stoat-api (which would drop their bodies).
 */
export function calendarApi(client: Client) {
  const event = (id: string) => `/calendar/events/${encodeURIComponent(id)}`;

  return {
    list: (server: string, from: number, to: number) =>
      apiRequest<CalendarEventsData>(
        client,
        "GET",
        `/calendar/events?server=${encodeURIComponent(server)}&from=${from}&to=${to}`,
      ),
    fetch: (id: string) =>
      apiRequest<CalendarEventData>(client, "GET", event(id)),
    create: (payload: CreateEventPayload) =>
      apiRequest<CalendarEvent>(client, "POST", "/calendar/events", payload),
    edit: (id: string, payload: EditEventPayload) =>
      apiRequest<CalendarEvent>(client, "PATCH", event(id), payload),
    cancel: (id: string, hard = false) =>
      apiRequest<void>(
        client,
        "DELETE",
        hard ? `${event(id)}?hard=true` : event(id),
      ),
    rsvp: (
      id: string,
      answer: { status: RsvpStatus; guests?: number; note?: string },
    ) => apiRequest<CalendarRsvp>(client, "PUT", `${event(id)}/rsvp`, answer),
    /** Own reminders for an event; null goes back to the defaults */
    setReminders: (id: string, reminders: number[] | null) =>
      apiRequest<CalendarRsvp>(client, "PUT", `${event(id)}/reminders`, {
        reminders,
      }),
    prefs: () => apiRequest<CalendarPrefs>(client, "GET", "/calendar/prefs"),
    editPrefs: (payload: EditPrefsPayload) =>
      apiRequest<CalendarPrefs>(client, "PATCH", "/calendar/prefs", payload),
    removeRsvp: (id: string) =>
      apiRequest<void>(client, "DELETE", `${event(id)}/rsvp`),
    vote: (id: string, choices: Record<string, VoteChoice>) =>
      apiRequest<CalendarVote>(client, "PUT", `${event(id)}/vote`, {
        choices,
      }),
    addSlot: (id: string, slot: SlotPayload) =>
      apiRequest<CalendarEvent>(client, "POST", `${event(id)}/slots`, slot),
    removeSlot: (id: string, slot: string) =>
      apiRequest<CalendarEvent>(
        client,
        "DELETE",
        `${event(id)}/slots/${encodeURIComponent(slot)}`,
      ),
    confirm: (
      id: string,
      date: { slot: string } | { start: number; end?: number },
    ) =>
      apiRequest<CalendarEventData>(
        client,
        "POST",
        `${event(id)}/confirm`,
        date,
      ),
    reopen: (id: string) =>
      apiRequest<CalendarEvent>(client, "POST", `${event(id)}/reopen`),
    summary: () =>
      apiRequest<CalendarSummary>(client, "GET", "/calendar/summary"),
    settings: (server: string) =>
      apiRequest<CalendarSettings>(
        client,
        "GET",
        `/calendar/servers/${encodeURIComponent(server)}/settings`,
      ),
    editSettings: (server: string, events_channel?: string) =>
      apiRequest<CalendarSettings>(
        client,
        "PATCH",
        `/calendar/servers/${encodeURIComponent(server)}/settings`,
        { events_channel },
      ),
  };
}
