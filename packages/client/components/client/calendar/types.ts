/**
 * Calendar API shapes (mirrors revolt_models::v0::calendar)
 */

export type CalendarEventStatus = "proposed" | "confirmed" | "cancelled";

export interface CalendarLocation {
  name: string;
  address?: string;
  url?: string;
}

export interface CalendarSlot {
  id: string;
  start: number;
  end?: number;
  /** Member who suggested it, if not a host */
  suggested_by?: string;
}

/**
 * Times are Unix milliseconds. All-day events hold midnight UTC of their
 * dates and are shown in UTC so they never shift a day.
 */
export interface CalendarEvent {
  _id: string;
  server: string;
  creator: string;
  co_hosts?: string[];
  title: string;
  description?: string;
  location?: CalendarLocation;
  timezone: string;
  all_day: boolean;
  status: CalendarEventStatus;
  slots?: CalendarSlot[];
  allow_suggestions?: boolean;
  vote_deadline?: number;
  confirmed_slot?: string;
  announce?: boolean;
  start?: number;
  end?: number;
  capacity?: number;
  allow_guests: boolean;
  sequence: number;
  created_at: number;
  updated_at: number;
}

export type RsvpStatus = "going" | "maybe" | "declined";

export interface RsvpKey {
  event: string;
  user: string;
}

export interface CalendarRsvp {
  _id: RsvpKey;
  status: RsvpStatus;
  guests: number;
  note?: string;
  updated_at: number;
}

/** Yes / If need be / No */
export type VoteChoice = "yes" | "maybe" | "no";

export interface CalendarVote {
  _id: RsvpKey;
  /** Answer per slot id; empty means the vote was taken back */
  choices: Record<string, VoteChoice>;
  updated_at: number;
}

export interface CalendarEventsData {
  events: CalendarEvent[];
  rsvps: CalendarRsvp[];
  votes?: CalendarVote[];
}

export interface CalendarEventData {
  event: CalendarEvent;
  rsvps: CalendarRsvp[];
  votes?: CalendarVote[];
}

export interface CalendarSettings {
  _id: string;
  events_channel?: string;
}

export interface CalendarSummary {
  needs_vote: string[];
}

export type EventField =
  | "Description"
  | "Location"
  | "End"
  | "Capacity"
  | "VoteDeadline";

export interface SlotPayload {
  start: number;
  end?: number;
}

export interface CreateEventPayload {
  server: string;
  title: string;
  description: string;
  location?: CalendarLocation;
  timezone: string;
  all_day: boolean;
  /** A set date; leave out and give `slots` to let people vote */
  start?: number;
  end?: number;
  slots?: SlotPayload[];
  allow_suggestions?: boolean;
  vote_deadline?: number;
  capacity?: number;
  allow_guests: boolean;
  co_hosts: string[];
  announce?: boolean;
}

export type EditEventPayload = Partial<
  Omit<CreateEventPayload, "server" | "slots">
> & {
  remove?: EventField[];
};

/**
 * Calendar events sent over the websocket
 */
export type CalendarWsEvent =
  | { type: "CalendarEventCreate"; event: CalendarEvent }
  | { type: "CalendarEventUpdate"; event: CalendarEvent }
  | { type: "CalendarEventDelete"; id: string; server: string }
  | { type: "CalendarRsvp"; rsvp: CalendarRsvp }
  | { type: "CalendarRsvpDelete"; id: RsvpKey }
  | { type: "CalendarVote"; vote: CalendarVote };

const WS_TYPES = new Set<string>([
  "CalendarEventCreate",
  "CalendarEventUpdate",
  "CalendarEventDelete",
  "CalendarRsvp",
  "CalendarRsvpDelete",
  "CalendarVote",
]);

/**
 * Narrow an arbitrary websocket payload to a calendar event
 */
export function asCalendarWsEvent(value: unknown): CalendarWsEvent | undefined {
  if (
    typeof value === "object" &&
    value !== null &&
    WS_TYPES.has((value as { type?: string }).type ?? "")
  ) {
    return value as CalendarWsEvent;
  }
}
