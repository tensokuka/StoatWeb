import { JSX, Show, createMemo } from "solid-js";

import { Trans } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { findVote, summariseRsvps } from "@revolt/client/calendar/cache";
import { eventStart, formatWhen } from "@revolt/client/calendar/dates";
import type {
  CalendarEvent,
  CalendarRsvp,
  CalendarVote,
} from "@revolt/client/calendar/types";
import { useLocation, useNavigate } from "@revolt/routing";
import { useState } from "@revolt/state";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

const SERVER_KEY = "stoat:calendar:server";

function readSaved() {
  try {
    return localStorage.getItem(SERVER_KEY);
  } catch {
    return null;
  }
}

/**
 * Remember a calendar preference for this browser
 */
export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode etc.; the choice just isn't remembered
  }
}

/**
 * Read a remembered calendar preference
 */
export function readPreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Which server's calendar to show: `?server=`, else the last one viewed,
 * else the first server in the user's list
 */
export function useCalendarServer() {
  const client = useClient();
  const state = useState();
  const location = useLocation();
  const navigate = useNavigate();

  const servers = createMemo(() => state.ordering.orderedServers(client()));

  const serverId = createMemo(() => {
    const ids = servers().map((server) => server.id);
    const fromUrl = new URLSearchParams(location.search).get("server");
    if (fromUrl && ids.includes(fromUrl)) return fromUrl;
    const saved = readSaved();
    if (saved && ids.includes(saved)) return saved;
    return ids[0] as string | undefined;
  });

  return {
    servers,
    serverId,
    setServer(id: string) {
      savePreference(SERVER_KEY, id);
      navigate(`/calendar?server=${id}`);
    },
  };
}

/**
 * Small date badge, e.g. "DEC / 6"
 */
export function DateBadge(props: { event: CalendarEvent }) {
  const start = () => eventStart(props.event);
  return (
    <Badge cancelled={props.event.status === "cancelled"}>
      <Show when={start()} fallback={<Symbol>how_to_vote</Symbol>}>
        <span class="month">{start()!.format("MMM")}</span>
        <span class="day">{start()!.format("D")}</span>
      </Show>
    </Badge>
  );
}

const Badge = styled("div", {
  base: {
    flexShrink: 0,
    width: "48px",
    height: "52px",
    borderRadius: "var(--borderRadius-md)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    background: "var(--md-sys-color-primary-container)",
    color: "var(--md-sys-color-on-primary-container)",
    lineHeight: 1.1,

    "& .month": {
      fontSize: "11px",
      fontWeight: 600,
      textTransform: "uppercase",
      letterSpacing: "0.05em",
    },
    "& .day": { fontSize: "20px", fontWeight: 700 },
  },
  variants: {
    cancelled: {
      true: {
        background: "var(--md-sys-color-surface-container-highest)",
        color: "var(--md-sys-color-outline)",
      },
    },
  },
});

/**
 * One event in a list: date, title, when, where, who's coming
 */
export function EventRow(props: {
  event: CalendarEvent;
  rsvps: CalendarRsvp[];
  votes?: CalendarVote[];
  onOpen: () => void;
}) {
  const client = useClient();
  const summary = () =>
    summariseRsvps(props.rsvps, props.event._id, client().user?.id);
  const proposed = () => props.event.status === "proposed";
  const voted = () => {
    const vote = findVote(props.votes, props.event._id, client().user?.id);
    return (props.event.slots ?? []).some((slot) => vote?.choices[slot.id]);
  };
  const voters = () =>
    (props.votes ?? []).filter((vote) => vote._id.event === props.event._id)
      .length;
  const closed = () =>
    props.event.vote_deadline !== undefined &&
    Date.now() >= props.event.vote_deadline;

  return (
    <RowButton type="button" onClick={() => props.onOpen()}>
      <DateBadge event={props.event} />
      <div class="text">
        <span class="title">
          <Show when={props.event.status === "cancelled"}>
            <Chip tone="error">
              <Trans>Cancelled</Trans>
            </Chip>{" "}
          </Show>
          {props.event.title}
        </span>
        <Show
          when={!proposed()}
          fallback={
            <span class="detail">
              <Show when={!closed()} fallback={<Trans>Voting closed</Trans>}>
                <Trans>
                  Picking a date · {props.event.slots?.length ?? 0} options
                </Trans>
              </Show>
            </span>
          }
        >
          <span class="detail">{formatWhen(props.event)}</span>
        </Show>
        <Show when={props.event.location}>
          <span class="detail">
            <Symbol size={14}>location_on</Symbol>
            {props.event.location!.name}
          </span>
        </Show>
        <span class="detail">
          <Show when={proposed() && voters()}>
            <Trans>{voters()} voted</Trans>
          </Show>
          <Show when={summary().going}>
            <Trans>{summary().going} going</Trans>
          </Show>
          <Show when={summary().going && summary().maybe}> · </Show>
          <Show when={summary().maybe}>
            <Trans>{summary().maybe} maybe</Trans>
          </Show>
        </span>
      </div>
      <Show when={!proposed() && summary().mine}>
        <MyAnswer status={summary().mine!.status} />
      </Show>
      <Show when={proposed() && !closed()}>
        <Show
          when={voted()}
          fallback={
            <Chip tone="primary">
              <Trans>Vote</Trans>
            </Chip>
          }
        >
          <Chip>
            <Trans>Voted</Trans>
          </Chip>
        </Show>
      </Show>
    </RowButton>
  );
}

/**
 * The viewer's own RSVP, as a chip
 */
export function MyAnswer(props: { status: CalendarRsvp["status"] }) {
  return (
    <Chip tone={props.status === "going" ? "primary" : "neutral"}>
      {props.status === "going" ? (
        <Trans>Going</Trans>
      ) : props.status === "maybe" ? (
        <Trans>Maybe</Trans>
      ) : (
        <Trans>Can't go</Trans>
      )}
    </Chip>
  );
}

export const Chip = styled("span", {
  base: {
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    paddingInline: "8px",
    height: "22px",
    borderRadius: "11px",
    fontSize: "12px",
    fontWeight: 600,
    verticalAlign: "middle",
  },
  variants: {
    tone: {
      primary: {
        background: "var(--md-sys-color-primary)",
        color: "var(--md-sys-color-on-primary)",
      },
      neutral: {
        background: "var(--md-sys-color-secondary-container)",
        color: "var(--md-sys-color-on-secondary-container)",
      },
      error: {
        background: "var(--md-sys-color-error-container)",
        color: "var(--md-sys-color-on-error-container)",
      },
    },
  },
  defaultVariants: { tone: "neutral" },
});

const RowButton = styled("button", {
  base: {
    all: "unset",
    boxSizing: "border-box",
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    minHeight: "64px",
    borderRadius: "var(--borderRadius-lg)",
    cursor: "pointer",
    color: "var(--md-sys-color-on-surface)",

    "&:hover": { background: "var(--md-sys-color-surface-container)" },
    "&:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
    },

    "& .text": {
      flexGrow: 1,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      gap: "2px",
    },
    "& .title": {
      fontWeight: 600,
      fontSize: "15px",
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    "& .detail": {
      display: "flex",
      alignItems: "center",
      gap: "2px",
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    "& .detail:empty": { display: "none" },
  },
});

/**
 * Scrolling page body with a readable width
 */
export const PageBody = styled("div", {
  base: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: "auto",
    paddingBlock: "var(--gap-md) 96px",
    paddingInline: "var(--gap-md)",

    "& > .inner": {
      maxWidth: "760px",
      marginInline: "auto",
      display: "flex",
      flexDirection: "column",
      gap: "var(--gap-md)",
    },
  },
});

export const SectionTitle = styled("h2", {
  base: {
    margin: "var(--gap-md) var(--gap-md) 0",
    fontSize: "13px",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--md-sys-color-primary)",
  },
});

/**
 * Centered message for empty or failed states
 */
export function EmptyState(props: { icon: string; children: JSX.Element }) {
  return (
    <Empty>
      <Symbol size={40}>{props.icon}</Symbol>
      <span>{props.children}</span>
    </Empty>
  );
}

const Empty = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "var(--gap-md)",
    padding: "48px var(--gap-lg)",
    textAlign: "center",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});

/**
 * A native select, styled to sit with the app's fields; native so phones
 * show their own picker
 */
export const NativeSelect = styled("select", {
  base: {
    minWidth: 0,
    minHeight: "44px",
    padding: "4px 8px",
    borderRadius: "var(--borderRadius-md)",
    border: "1px solid var(--md-sys-color-outline)",
    background: "var(--md-sys-color-surface-container)",
    color: "var(--md-sys-color-on-surface)",
    font: "inherit",
  },
});
