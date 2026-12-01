import { For, Show, createEffect, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { calendarApi } from "@revolt/client/calendar/api";
import { calendarKeys } from "@revolt/client/calendar/cache";
import { applyCalendarEvent } from "@revolt/client/calendar/CalendarSync";
import {
  ALL_DAY_PRESETS,
  MAX_REMINDERS,
  REMINDER_PRESETS,
  deviceClock,
  effectiveReminders,
  prefsSyncPatch,
  toggleOffset,
  wholeDays,
} from "@revolt/client/calendar/reminders";
import type {
  CalendarEvent,
  CalendarPrefs,
  CalendarRsvp,
  EditPrefsPayload,
} from "@revolt/client/calendar/types";
import { useModals } from "@revolt/modal";
import { useNavigate } from "@revolt/routing";
import { useState } from "@revolt/state";
import {
  Button,
  Checkbox,
  CircularProgress,
  Header,
  IconButton,
  TextField,
  main,
} from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { PageBody, SectionTitle } from "./common";

/**
 * The user's reminder settings
 */
export function usePrefs() {
  const client = useClient();
  return useQuery(() => ({
    queryKey: calendarKeys.prefs,
    queryFn: () => calendarApi(client()).prefs(),
    staleTime: 10 * 60_000,
  }));
}

let clockSynced = false;

/**
 * Once per session, write times in notifications the way this device
 * shows them: its timezone (if none was set yet) and the app's clock style
 */
export function useClockSync() {
  const client = useClient();
  const queryClient = useQueryClient();
  const prefs = usePrefs();

  createEffect(() => {
    if (clockSynced || !prefs.data) return;
    clockSynced = true;

    const patch = prefsSyncPatch(prefs.data, deviceClock());
    if (patch) {
      calendarApi(client())
        .editPrefs(patch)
        .then((saved) => queryClient.setQueryData(calendarKeys.prefs, saved))
        .catch(() => {
          clockSynced = false;
        });
    }
  });
}

/**
 * "1 day", "2 hours", "At the start" etc.
 */
function useOffsetLabel() {
  const { t } = useLingui();

  return (minutes: number, allDay?: boolean) => {
    if (allDay) {
      const days = Math.floor(minutes / 1440);
      if (days === 0) return t`On the day`;
      if (days === 1) return t`Day before`;
      if (days === 7) return t`Week before`;
      return t`${days} days before`;
    }

    switch (minutes) {
      case 0:
        return t`At the start`;
      case 60:
        return t`1 hour`;
      case 1440:
        return t`1 day`;
      case 10080:
        return t`1 week`;
    }
    if (minutes % 1440 === 0) return t`${minutes / 1440} days`;
    if (minutes % 60 === 0) return t`${minutes / 60} hours`;
    return t`${minutes} min`;
  };
}

/**
 * Pick reminders from a row of chips, up to five
 */
export function ReminderChips(props: {
  value: number[];
  allDay?: boolean;
  disabled?: boolean;
  label: string;
  onChange: (offsets: number[]) => void;
}) {
  const label = useOffsetLabel();
  const [full, setFull] = createSignal(false);

  // Anything picked elsewhere that isn't a preset still shows
  const choices = () =>
    [
      ...new Set([
        ...(props.allDay ? ALL_DAY_PRESETS : REMINDER_PRESETS),
        ...props.value,
      ]),
    ].sort((a, b) => a - b);

  function toggle(offset: number) {
    const next = toggleOffset(props.value, offset);
    setFull(!next);
    if (next) props.onChange(next);
  }

  return (
    <div>
      <Chips role="group" aria-label={props.label}>
        <For each={choices()}>
          {(offset) => (
            <button
              type="button"
              class="chip"
              aria-pressed={props.value.includes(offset)}
              disabled={props.disabled}
              onClick={() => toggle(offset)}
            >
              <Show when={props.value.includes(offset)}>
                <Symbol size={18}>check</Symbol>
              </Show>
              {label(offset, props.allDay)}
            </button>
          )}
        </For>
      </Chips>
      <Show when={full()}>
        <Hint role="status">
          <Trans>Up to {MAX_REMINDERS} reminders.</Trans>
        </Hint>
      </Show>
    </div>
  );
}

/**
 * Reminders for one event, on its page: the user's defaults unless they
 * pick their own
 */
export function EventReminders(props: {
  event: CalendarEvent;
  rsvp: CalendarRsvp;
}) {
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useModals();
  const prefs = usePrefs();
  const [saving, setSaving] = createSignal(false);

  const value = () =>
    effectiveReminders(props.rsvp, prefs.data, props.event.all_day);
  const own = () => props.rsvp.reminders !== undefined;

  async function save(reminders: number[] | null) {
    setSaving(true);
    try {
      const rsvp = await calendarApi(client()).setReminders(
        props.event._id,
        reminders,
      );
      applyCalendarEvent(queryClient, { type: "CalendarRsvp", rsvp });
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Show when={prefs.data}>
      <SectionTitle>
        <Trans>Remind me</Trans>
      </SectionTitle>
      <ReminderChips
        label={t`Remind me before this event`}
        value={value()}
        allDay={props.event.all_day}
        disabled={saving()}
        onChange={(offsets) =>
          save(props.event.all_day ? wholeDays(offsets) : offsets)
        }
      />
      <Hint>
        <Show
          when={own()}
          fallback={
            <>
              <Show when={prefs.data!.morning_of}>
                <Trans>
                  Also on the morning of, at {prefs.data!.morning_of}.
                </Trans>{" "}
              </Show>
              <Trans>These are your defaults.</Trans>{" "}
              <LinkButton
                type="button"
                onClick={() => navigate("/calendar/reminders")}
              >
                <Trans>Change defaults</Trans>
              </LinkButton>
            </>
          }
        >
          <Trans>Just for this event.</Trans>{" "}
          <LinkButton
            type="button"
            disabled={saving()}
            onClick={() => save(null)}
          >
            <Trans>Use my defaults</Trans>
          </LinkButton>
        </Show>
      </Hint>
    </Show>
  );
}

/**
 * Settings → reminders and notifications for the calendar
 */
export function ReminderSettingsPage() {
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError, openModal } = useModals();
  const { settings } = useState();
  const prefs = usePrefs();
  const [saving, setSaving] = createSignal(false);

  const device = deviceClock();
  const pushOff = () => settings.pushNotificationsState !== "allowed";

  async function save(patch: EditPrefsPayload) {
    const previous = prefs.data;
    if (previous) {
      // Show it straight away, roll back if it fails
      const optimistic = { ...previous, ...patch } as CalendarPrefs;
      if (patch.remove?.includes("MorningOf")) delete optimistic.morning_of;
      delete (optimistic as EditPrefsPayload).remove;
      queryClient.setQueryData(calendarKeys.prefs, optimistic);
    }

    setSaving(true);
    try {
      const saved = await calendarApi(client()).editPrefs(patch);
      queryClient.setQueryData(calendarKeys.prefs, saved);
    } catch (error) {
      if (previous) queryClient.setQueryData(calendarKeys.prefs, previous);
      showError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class={main()} style={{ "padding-inline": 0, position: "relative" }}>
      <Header placement="primary">
        <IconButton
          aria-label={t`Back to calendar`}
          onPress={() => navigate("/calendar")}
        >
          <Symbol>arrow_back</Symbol>
        </IconButton>
        <HeaderTitle>
          <Trans>Reminders</Trans>
        </HeaderTitle>
      </Header>

      <PageBody>
        <div class="inner">
          <Show
            when={prefs.data}
            fallback={
              <div style={{ "align-self": "center" }}>
                <CircularProgress />
              </div>
            }
          >
            <Show when={pushOff()}>
              <Notice>
                <Symbol>notifications_off</Symbol>
                <div class="text">
                  <Trans>
                    Notifications are off on this device, so reminders won't
                    show up here.
                  </Trans>
                </div>
                <Button
                  variant="tonal"
                  size="sm"
                  onPress={() =>
                    openModal({
                      type: "settings",
                      config: "user",
                      context: { page: "notifications" },
                    })
                  }
                >
                  <Trans>Turn on</Trans>
                </Button>
              </Notice>
            </Show>

            <Group>
              <SectionTitle>
                <Trans>When I'm going</Trans>
              </SectionTitle>
              <ReminderChips
                label={t`Reminders for events I'm going to`}
                value={prefs.data!.going}
                disabled={saving()}
                onChange={(going) => save({ going })}
              />
            </Group>

            <Group>
              <SectionTitle>
                <Trans>When it's a maybe</Trans>
              </SectionTitle>
              <ReminderChips
                label={t`Reminders for events I might go to`}
                value={prefs.data!.maybe}
                disabled={saving()}
                onChange={(maybe) => save({ maybe })}
              />
            </Group>

            <Group>
              <SectionTitle>
                <Trans>On the day</Trans>
              </SectionTitle>
              <Checkbox
                checked={!!prefs.data!.morning_of}
                disabled={saving()}
                onChange={(e) =>
                  save(
                    e.currentTarget.checked
                      ? { morning_of: "09:00" }
                      : { remove: ["MorningOf"] },
                  )
                }
              >
                <Trans>Remind me on the morning of the event</Trans>
              </Checkbox>
              <Show when={prefs.data!.morning_of}>
                <TimeRow>
                  <TextField
                    variant="outlined"
                    type="time"
                    label={t`At`}
                    value={prefs.data!.morning_of}
                    onChange={(e) => {
                      const value = e.currentTarget.value;
                      if (/^\d\d:\d\d$/.test(value)) {
                        save({ morning_of: value });
                      }
                    }}
                  />
                </TimeRow>
              </Show>
              <Hint>
                <Trans>
                  All-day events are reminded in the morning, at this time or
                  9:00.
                </Trans>
              </Hint>
            </Group>

            <Group>
              <SectionTitle>
                <Trans>Notifications</Trans>
              </SectionTitle>
              <Checkbox
                checked={prefs.data!.changes}
                disabled={saving()}
                onChange={(e) => save({ changes: e.currentTarget.checked })}
              >
                <Trans>
                  When an event I answered is confirmed, moved or cancelled
                </Trans>
              </Checkbox>
              <Checkbox
                checked={prefs.data!.vote_nudge}
                disabled={saving()}
                onChange={(e) => save({ vote_nudge: e.currentTarget.checked })}
              >
                <Trans>A day before voting closes, if I haven't voted</Trans>
              </Checkbox>
              <Hint>
                <Trans>
                  These don't arrive while you're set to Busy. Reminders always
                  do.
                </Trans>
              </Hint>
            </Group>

            <Group>
              <SectionTitle>
                <Trans>Time zone</Trans>
              </SectionTitle>
              <Hint>
                <Trans>
                  Times in notifications are shown in{" "}
                  {prefs.data!.timezone ?? device.timezone ?? "UTC"}.
                </Trans>
              </Hint>
              <Show
                when={
                  device.timezone &&
                  prefs.data!.timezone &&
                  prefs.data!.timezone !== device.timezone
                }
              >
                <div>
                  <Button
                    variant="tonal"
                    isDisabled={saving()}
                    onPress={() => save({ timezone: device.timezone })}
                  >
                    <Trans>Use {device.timezone}</Trans>
                  </Button>
                </div>
              </Show>
            </Group>
          </Show>
        </div>
      </PageBody>
    </div>
  );
}

const HeaderTitle = styled("span", {
  base: {
    flexGrow: 1,
    minWidth: 0,
    fontWeight: 600,
    fontSize: "18px",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

const Group = styled("section", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-sm)",
  },
});

const TimeRow = styled("div", {
  base: { maxWidth: "200px" },
});

const Chips = styled("div", {
  base: {
    display: "flex",
    flexWrap: "wrap",
    gap: "var(--gap-sm)",

    "& .chip": {
      all: "unset",
      boxSizing: "border-box",
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
      minHeight: "40px",
      paddingInline: "14px",
      borderRadius: "var(--borderRadius-md)",
      border: "1px solid var(--md-sys-color-outline-variant)",
      fontSize: "14px",
      fontWeight: 500,
      color: "var(--md-sys-color-on-surface-variant)",
      cursor: "pointer",
    },
    "& .chip[aria-pressed=true]": {
      borderColor: "transparent",
      background: "var(--md-sys-color-secondary-container)",
      color: "var(--md-sys-color-on-secondary-container)",
    },
    "& .chip:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
    },
    "& .chip:disabled": { opacity: 0.6, cursor: "default" },
  },
});

const Hint = styled("div", {
  base: {
    marginTop: "var(--gap-sm)",
    fontSize: "13px",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});

const LinkButton = styled("button", {
  base: {
    all: "unset",
    cursor: "pointer",
    fontWeight: 600,
    color: "var(--md-sys-color-primary)",
    "&:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
    },
  },
});

const Notice = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-tertiary-container)",
    color: "var(--md-sys-color-on-tertiary-container)",

    "& .text": { flex: "1 1 200px", minWidth: 0 },
  },
});
