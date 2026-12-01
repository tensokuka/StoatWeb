import { JSX } from "solid-js";

import { Flagged } from "@revolt/client/FeatureFlags";
import { Navigate } from "@revolt/routing";

import { CalendarHome } from "./CalendarHome";
import { EditEventPage, NewEventPage } from "./EventEditor";
import { EventPage } from "./EventPage";
import { ReminderSettingsPage } from "./Reminders";

/**
 * Calendar pages exist only while the `calendar` flag is on
 */
function Gate(props: { children: JSX.Element }) {
  return (
    <Flagged flag="calendar" waitUntilKnown fallback={<Navigate href="/app" />}>
      {props.children}
    </Flagged>
  );
}

export const Calendar = {
  Home: () => (
    <Gate>
      <CalendarHome />
    </Gate>
  ),
  New: () => (
    <Gate>
      <NewEventPage />
    </Gate>
  ),
  Event: () => (
    <Gate>
      <EventPage />
    </Gate>
  ),
  Edit: () => (
    <Gate>
      <EditEventPage />
    </Gate>
  ),
  Reminders: () => (
    <Gate>
      <ReminderSettingsPage />
    </Gate>
  ),
};
