import { For, Match, Show, Switch, createMemo, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery } from "@tanstack/solid-query";
import dayjs, { Dayjs } from "dayjs";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { calendarApi } from "@revolt/client/calendar/api";
import { calendarKeys } from "@revolt/client/calendar/cache";
import {
  eventDays,
  monthGrid,
  monthRange,
  splitAgenda,
} from "@revolt/client/calendar/dates";
import type {
  CalendarEvent,
  CalendarEventsData,
} from "@revolt/client/calendar/types";
import { useNavigate } from "@revolt/routing";
import { Button, CircularProgress, Header, IconButton, main } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { HeaderIcon } from "../common/CommonHeader";

import {
  EmptyState,
  EventRow,
  PageBody,
  SectionTitle,
  readPreference,
  savePreference,
  useCalendarServer,
} from "./common";
import { useClockSync } from "./Reminders";

type View = "agenda" | "month";

const VIEW_KEY = "stoat:calendar:view";
const DAY = 86_400_000;

/**
 * The Calendar page: upcoming events as a list, or a month grid
 */
export function CalendarHome() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { servers, serverId, setServer } = useCalendarServer();

  const [view, setView] = createSignal<View>(
    (readPreference(VIEW_KEY) as View | null) ??
      (window.matchMedia?.("(min-width: 768px)").matches ? "month" : "agenda"),
  );

  function changeView(next: View) {
    setView(next);
    savePreference(VIEW_KEY, next);
  }

  const server = () => servers().find((server) => server.id === serverId());
  useClockSync();

  return (
    <div class={main()} style={{ "padding-inline": 0, position: "relative" }}>
      <Header placement="primary">
        <HeaderIcon>
          <Symbol>calendar_month</Symbol>
        </HeaderIcon>
        <Title>
          <Trans>Calendar</Trans>
          <Show when={servers().length > 1 && server()}>
            <ServerSelect
              aria-label={t`Server`}
              value={serverId()}
              onChange={(e) => setServer(e.currentTarget.value)}
            >
              <For each={servers()}>
                {(server) => <option value={server.id}>{server.name}</option>}
              </For>
            </ServerSelect>
          </Show>
        </Title>
        <ViewToggle role="tablist">
          <Button
            group="connected-start"
            groupActive={view() === "agenda"}
            size="sm"
            role="tab"
            aria-selected={view() === "agenda"}
            onPress={() => changeView("agenda")}
          >
            <Trans>List</Trans>
          </Button>
          <Button
            group="connected-end"
            groupActive={view() === "month"}
            size="sm"
            role="tab"
            aria-selected={view() === "month"}
            onPress={() => changeView("month")}
          >
            <Trans>Month</Trans>
          </Button>
        </ViewToggle>
        <IconButton
          aria-label={t`Reminders`}
          onPress={() => navigate("/calendar/reminders")}
        >
          <Symbol>notifications</Symbol>
        </IconButton>
      </Header>

      <Show
        when={serverId()}
        fallback={
          <EmptyState icon="calendar_month">
            <Trans>Join a server to see its calendar.</Trans>
          </EmptyState>
        }
      >
        <Switch>
          <Match when={view() === "agenda"}>
            <Agenda serverId={serverId()!} />
          </Match>
          <Match when={view() === "month"}>
            <Month serverId={serverId()!} />
          </Match>
        </Switch>

        <NewButton
          type="button"
          aria-label={t`New event`}
          onClick={() => navigate(`/calendar/new?server=${serverId()}`)}
        >
          <Symbol>add</Symbol>
          <span>
            <Trans>New event</Trans>
          </span>
        </NewButton>
      </Show>
    </div>
  );
}

/**
 * Fetch a range of a server's calendar
 */
function useRange(
  serverId: () => string,
  range: () => { from: number; to: number },
) {
  const client = useClient();
  return useQuery(() => ({
    queryKey: calendarKeys.list(serverId(), range().from, range().to),
    queryFn: () =>
      calendarApi(client()).list(serverId(), range().from, range().to),
    staleTime: 5 * 60_000,
  }));
}

/**
 * Upcoming events, then the last couple of months of past ones
 */
function Agenda(props: { serverId: string }) {
  const navigate = useNavigate();
  const [showPast, setShowPast] = createSignal(false);

  // Fixed for the page's lifetime so the query key is stable
  const today = dayjs().startOf("day").valueOf();
  const range = { from: today - 60 * DAY, to: today + 400 * DAY };
  const query = useRange(
    () => props.serverId,
    () => range,
  );

  const agenda = createMemo(() => {
    const events = query.data?.events ?? [];
    return {
      ...splitAgenda(
        events.filter((event) => event.status !== "proposed"),
        Date.now(),
      ),
      proposals: events.filter((event) => event.status === "proposed"),
    };
  });

  return (
    <PageBody>
      <div class="inner">
        <Switch>
          <Match when={query.isPending}>
            <Centered>
              <CircularProgress />
            </Centered>
          </Match>
          <Match when={query.isError}>
            <EmptyState icon="error">
              <Trans>Couldn't load the calendar.</Trans>{" "}
              <Button variant="text" onPress={() => query.refetch()}>
                <Trans>Try again</Trans>
              </Button>
            </EmptyState>
          </Match>
          <Match when={query.data}>
            <Proposals events={agenda().proposals} data={query.data!} />
            <SectionTitle>
              <Trans>Upcoming</Trans>
            </SectionTitle>
            <Show
              when={agenda().upcoming.length || agenda().proposals.length}
              fallback={
                <EmptyState icon="event_available">
                  <Trans>
                    Nothing planned yet. Tap “New event” to get something on the
                    calendar.
                  </Trans>
                </EmptyState>
              }
            >
              <List>
                <For each={agenda().upcoming}>
                  {(event) => (
                    <EventRow
                      event={event}
                      rsvps={query.data!.rsvps}
                      votes={query.data!.votes}
                      onOpen={() => navigate(`/calendar/event/${event._id}`)}
                    />
                  )}
                </For>
              </List>
            </Show>

            <Show when={agenda().past.length}>
              <Button
                variant="text"
                onPress={() => setShowPast((shown) => !shown)}
              >
                <Show
                  when={showPast()}
                  fallback={<Trans>Show past events</Trans>}
                >
                  <Trans>Hide past events</Trans>
                </Show>
              </Button>
              <Show when={showPast()}>
                <SectionTitle>
                  <Trans>Past</Trans>
                </SectionTitle>
                <List>
                  <For each={agenda().past}>
                    {(event) => (
                      <EventRow
                        event={event}
                        rsvps={query.data!.rsvps}
                        onOpen={() => navigate(`/calendar/event/${event._id}`)}
                      />
                    )}
                  </For>
                </List>
              </Show>
            </Show>
          </Match>
        </Switch>
      </div>
    </PageBody>
  );
}

/**
 * Proposals still being voted on; ones you haven't voted on first
 */
function Proposals(props: {
  events: CalendarEvent[];
  data: CalendarEventsData;
}) {
  const client = useClient();
  const navigate = useNavigate();
  const sorted = createMemo(() => {
    const me = client().user?.id;
    const voted = new Set(
      (props.data.votes ?? [])
        .filter((vote) => vote._id.user === me)
        .map((vote) => vote._id.event),
    );
    return [...props.events].sort(
      (a, b) =>
        Number(voted.has(a._id)) - Number(voted.has(b._id)) ||
        b.created_at - a.created_at,
    );
  });

  return (
    <Show when={props.events.length}>
      <SectionTitle>
        <Trans>Picking a date</Trans>
      </SectionTitle>
      <List>
        <For each={sorted()}>
          {(event) => (
            <EventRow
              event={event}
              rsvps={props.data.rsvps}
              votes={props.data.votes}
              onOpen={() => navigate(`/calendar/event/${event._id}`)}
            />
          )}
        </For>
      </List>
    </Show>
  );
}

/**
 * Month grid; picking a day lists its events underneath
 */
function Month(props: { serverId: string }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const [month, setMonth] = createSignal(dayjs().startOf("month"));
  const [selected, setSelected] = createSignal(dayjs().format("YYYY-MM-DD"));

  const range = createMemo(() => monthRange(month()));
  // `range` is a memo, passed on as an accessor
  // eslint-disable-next-line solid/reactivity
  const query = useRange(() => props.serverId, range);
  const grid = createMemo(() => monthGrid(month()));

  /** Events on each day, by "YYYY-MM-DD" */
  const byDay = createMemo(() => {
    const days = new Map<string, CalendarEvent[]>();
    for (const event of query.data?.events ?? []) {
      for (const day of eventDays(event)) {
        days.set(day, [...(days.get(day) ?? []), event]);
      }
    }
    return days;
  });

  const selectedEvents = () => byDay().get(selected()) ?? [];

  function go(next: Dayjs) {
    setMonth(next.startOf("month"));
    setSelected(
      (next.isSame(dayjs(), "month") ? dayjs() : next.startOf("month")).format(
        "YYYY-MM-DD",
      ),
    );
  }

  return (
    <PageBody>
      <div class="inner">
        <MonthBar>
          <IconButton
            aria-label={t`Previous month`}
            onPress={() => go(month().subtract(1, "month"))}
          >
            <Symbol>chevron_left</Symbol>
          </IconButton>
          <span class="name">{month().format("MMMM YYYY")}</span>
          <IconButton
            aria-label={t`Next month`}
            onPress={() => go(month().add(1, "month"))}
          >
            <Symbol>chevron_right</Symbol>
          </IconButton>
          <Show when={!month().isSame(dayjs(), "month")}>
            <Button variant="text" size="sm" onPress={() => go(dayjs())}>
              <Trans>Today</Trans>
            </Button>
          </Show>
          <Show when={query.isFetching}>
            <CircularProgress />
          </Show>
        </MonthBar>

        <Grid>
          <For each={grid().slice(0, 7)}>
            {(day) => <span class="weekday">{day.format("dd")}</span>}
          </For>
          <For each={grid()}>
            {(day) => {
              const key = day.format("YYYY-MM-DD");
              const events = () => byDay().get(key) ?? [];
              return (
                <DayCell
                  type="button"
                  outside={!day.isSame(month(), "month")}
                  today={day.isSame(dayjs(), "day")}
                  selected={selected() === key}
                  aria-label={day.format("LL")}
                  aria-pressed={selected() === key}
                  onClick={() => setSelected(key)}
                >
                  <span class="number">{day.date()}</span>
                  <span class="titles">
                    <For each={events().slice(0, 2)}>
                      {(event) => (
                        <span
                          class="title"
                          data-cancelled={event.status === "cancelled"}
                        >
                          {event.title}
                        </span>
                      )}
                    </For>
                    <Show when={events().length > 2}>
                      <span class="more">+{events().length - 2}</span>
                    </Show>
                  </span>
                  <span class="dots">
                    <For each={events().slice(0, 3)}>
                      {() => <span class="dot" />}
                    </For>
                  </span>
                </DayCell>
              );
            }}
          </For>
        </Grid>

        <SectionTitle>{dayjs(selected()).format("dddd, LL")}</SectionTitle>
        <Show
          when={selectedEvents().length}
          fallback={
            <DayEmpty>
              <Trans>Nothing on this day.</Trans>
            </DayEmpty>
          }
        >
          <List>
            <For each={selectedEvents()}>
              {(event) => (
                <EventRow
                  event={event}
                  rsvps={query.data?.rsvps ?? []}
                  onOpen={() => navigate(`/calendar/event/${event._id}`)}
                />
              )}
            </For>
          </List>
        </Show>

        <Show when={query.data}>
          <Proposals
            events={query.data!.events.filter(
              (event) => event.status === "proposed",
            )}
            data={query.data!}
          />
        </Show>
      </div>
    </PageBody>
  );
}

const Title = styled("div", {
  base: {
    flexGrow: 1,
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
  },
});

const ServerSelect = styled("select", {
  base: {
    minWidth: 0,
    maxWidth: "40vw",
    padding: "4px 8px",
    borderRadius: "var(--borderRadius-md)",
    border: "1px solid var(--md-sys-color-outline-variant)",
    background: "var(--md-sys-color-surface-container)",
    color: "var(--md-sys-color-on-surface)",
    font: "inherit",
    fontWeight: 400,
  },
});

const ViewToggle = styled("div", {
  base: {
    display: "flex",
    gap: "2px",
    flexShrink: 0,
    marginInlineEnd: "var(--gap-md)",
  },
});

const List = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
  },
});

const Centered = styled("div", {
  base: {
    display: "flex",
    justifyContent: "center",
    padding: "48px",
  },
});

const MonthBar = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-sm)",

    "& .name": {
      fontSize: "18px",
      fontWeight: 600,
      minWidth: "9em",
      textAlign: "center",
    },
  },
});

const Grid = styled("div", {
  base: {
    display: "grid",
    gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
    gap: "2px",

    "& .weekday": {
      textAlign: "center",
      fontSize: "12px",
      fontWeight: 600,
      color: "var(--md-sys-color-on-surface-variant)",
      paddingBlock: "4px",
    },
  },
});

const DayCell = styled("button", {
  base: {
    all: "unset",
    boxSizing: "border-box",
    minWidth: 0,
    minHeight: "88px",
    padding: "4px",
    borderRadius: "var(--borderRadius-md)",
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    cursor: "pointer",
    background: "var(--md-sys-color-surface-container-low)",
    color: "var(--md-sys-color-on-surface)",

    "&:hover": { background: "var(--md-sys-color-surface-container)" },
    "&:focus-visible": { outline: "2px solid var(--md-sys-color-primary)" },

    "& .number": {
      fontSize: "13px",
      fontWeight: 600,
      width: "24px",
      height: "24px",
      lineHeight: "24px",
      textAlign: "center",
      borderRadius: "50%",
    },
    "& .titles": {
      display: "flex",
      flexDirection: "column",
      gap: "2px",
      minWidth: 0,
    },
    "& .title": {
      fontSize: "11px",
      padding: "1px 4px",
      borderRadius: "4px",
      background: "var(--md-sys-color-primary-container)",
      color: "var(--md-sys-color-on-primary-container)",
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    "& .title[data-cancelled=true]": {
      textDecoration: "line-through",
      opacity: 0.6,
    },
    "& .more": {
      fontSize: "11px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .dots": { display: "none", gap: "3px", justifyContent: "center" },
    "& .dot": {
      width: "6px",
      height: "6px",
      borderRadius: "50%",
      background: "var(--md-sys-color-primary)",
    },

    // Phones: just the number and dots
    _phone: {
      minHeight: "48px",
      alignItems: "center",
      "& .titles": { display: "none" },
      "& .dots": { display: "flex" },
    },
  },
  variants: {
    outside: { true: { opacity: 0.45 } },
    today: {
      true: {
        "& .number": {
          background: "var(--md-sys-color-primary)",
          color: "var(--md-sys-color-on-primary)",
        },
      },
    },
    selected: {
      true: {
        outline: "2px solid var(--md-sys-color-primary)",
        outlineOffset: "-2px",
      },
    },
  },
});

const DayEmpty = styled("div", {
  base: {
    padding: "var(--gap-md)",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});

const NewButton = styled("button", {
  base: {
    all: "unset",
    position: "absolute",
    right: "24px",
    bottom: "calc(24px + var(--inset-bottom, 0px))",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    height: "56px",
    paddingInline: "16px 20px",
    borderRadius: "16px",
    cursor: "pointer",
    fontWeight: 600,
    background: "var(--md-sys-color-primary-container)",
    color: "var(--md-sys-color-on-primary-container)",
    boxShadow: "0 3px 8px rgb(0 0 0 / 0.25)",

    "&:focus-visible": { outline: "2px solid var(--md-sys-color-primary)" },
  },
});
