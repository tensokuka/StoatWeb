import { JSX, Match, Show, Switch } from "solid-js";

import { Trans } from "@lingui/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { calendarApi } from "@revolt/client/calendar/api";
import {
  calendarKeys,
  findVote,
  summariseRsvps,
} from "@revolt/client/calendar/cache";
import { applyCalendarEvent } from "@revolt/client/calendar/CalendarSync";
import { eventStart, formatWhen } from "@revolt/client/calendar/dates";
import { useFlag } from "@revolt/client/flags";
import { useModals } from "@revolt/modal";
import { useNavigate } from "@revolt/routing";
import { Button } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

/**
 * A calendar event link in a message, shown as a live card. Anyone who
 * can't see the event (flag off, not a member) gets the plain link.
 */
export function EventCard(props: { id: string; fallback: JSX.Element }) {
  const calendarOn = useFlag("calendar");

  return (
    <Show when={calendarOn()} fallback={props.fallback}>
      <Card id={props.id} fallback={props.fallback} />
    </Show>
  );
}

function Card(props: { id: string; fallback: JSX.Element }) {
  const client = useClient();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const query = useQuery(() => ({
    queryKey: calendarKeys.event(props.id),
    queryFn: () => calendarApi(client()).fetch(props.id),
    staleTime: 5 * 60_000,
    retry: false,
  }));

  const event = () => query.data!.event;
  const me = () => client().user?.id;
  const summary = () => summariseRsvps(query.data!.rsvps, props.id, me());
  const voted = () => !!findVote(query.data!.votes, props.id, me());
  const open = () => navigate(`/calendar/event/${props.id}`);

  async function going() {
    try {
      const rsvp = await calendarApi(client()).rsvp(props.id, {
        status: "going",
      });
      applyCalendarEvent(queryClient, { type: "CalendarRsvp", rsvp });
    } catch (error) {
      showError(error);
    }
  }

  const full = () => !!event().capacity && summary().going >= event().capacity!;

  return (
    <Switch fallback={props.fallback}>
      <Match when={query.isPending}>
        <Base aria-busy="true">
          <div class="badge" />
          <div class="text">
            <span class="title">…</span>
          </div>
        </Base>
      </Match>
      <Match when={query.data}>
        <Base>
          <button type="button" class="open" onClick={open}>
            <div class="badge" data-cancelled={event().status === "cancelled"}>
              <Show
                when={eventStart(event())}
                fallback={<Symbol>how_to_vote</Symbol>}
              >
                <span class="month">{eventStart(event())!.format("MMM")}</span>
                <span class="day">{eventStart(event())!.format("D")}</span>
              </Show>
            </div>
            <div class="text">
              <span class="title">{event().title}</span>
              <span class="detail">
                <Switch fallback={formatWhen(event())}>
                  <Match when={event().status === "cancelled"}>
                    <Trans>Cancelled</Trans>
                  </Match>
                  <Match when={event().status === "proposed"}>
                    <Trans>
                      Picking a date · {event().slots?.length ?? 0} options
                    </Trans>
                  </Match>
                </Switch>
              </span>
              <Show when={event().status === "confirmed" && summary().going}>
                <span class="detail">
                  <Trans>{summary().going} going</Trans>
                </span>
              </Show>
            </div>
          </button>
          <div class="action">
            <Switch>
              <Match when={event().status === "proposed"}>
                <Button
                  variant={voted() ? "tonal" : "filled"}
                  size="sm"
                  onPress={open}
                >
                  <Show when={voted()} fallback={<Trans>Vote</Trans>}>
                    <Trans>Voted</Trans>
                  </Show>
                </Button>
              </Match>
              <Match when={event().status === "confirmed" && summary().mine}>
                <span class="answer">
                  <Switch>
                    <Match when={summary().mine!.status === "going"}>
                      <Trans>You're going</Trans>
                    </Match>
                    <Match when={summary().mine!.status === "maybe"}>
                      <Trans>Maybe</Trans>
                    </Match>
                    <Match when={summary().mine!.status === "declined"}>
                      <Trans>Can't go</Trans>
                    </Match>
                  </Switch>
                </span>
              </Match>
              <Match when={event().status === "confirmed" && !full()}>
                <Button size="sm" onPress={going}>
                  <Trans>Going</Trans>
                </Button>
              </Match>
            </Switch>
          </div>
        </Base>
      </Match>
    </Switch>
  );
}

const Base = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    width: "100%",
    maxWidth: "420px",
    marginBlock: "var(--gap-sm)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-surface-container-high)",
    color: "var(--md-sys-color-on-surface)",
    boxSizing: "border-box",

    "& .open": {
      all: "unset",
      flex: "1 1 auto",
      minWidth: 0,
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-md)",
      cursor: "pointer",
      borderRadius: "var(--borderRadius-md)",
    },
    "& .open:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
    },
    "& .badge": {
      flexShrink: 0,
      width: "44px",
      height: "48px",
      borderRadius: "var(--borderRadius-md)",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      lineHeight: 1.1,
      background: "var(--md-sys-color-primary-container)",
      color: "var(--md-sys-color-on-primary-container)",
    },
    "& .badge[data-cancelled=true]": {
      background: "var(--md-sys-color-surface-container-highest)",
      color: "var(--md-sys-color-outline)",
    },
    "& .month": {
      fontSize: "10px",
      fontWeight: 600,
      textTransform: "uppercase",
    },
    "& .day": { fontSize: "18px", fontWeight: 700 },
    "& .text": {
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      gap: "2px",
    },
    "& .title, & .detail": {
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    "& .title": { fontWeight: 600 },
    "& .detail": {
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .action": { flexShrink: 0 },
    "& .answer": {
      fontSize: "13px",
      fontWeight: 600,
      color: "var(--md-sys-color-primary)",
    },
  },
});
