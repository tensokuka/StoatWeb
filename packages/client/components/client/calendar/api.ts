import type { Client } from "stoat.js";

import { apiRequest } from "../request";

import type {
  CalendarEvent,
  CalendarEventData,
  CalendarEventsData,
  CalendarRsvp,
  CreateEventPayload,
  EditEventPayload,
  RsvpStatus,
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
    removeRsvp: (id: string) =>
      apiRequest<void>(client, "DELETE", `${event(id)}/rsvp`),
  };
}
