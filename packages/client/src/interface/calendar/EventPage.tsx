import {
  For,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  on,
  untrack,
} from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { calendarApi } from "@revolt/client/calendar/api";
import {
  calendarKeys,
  isHost,
  summariseRsvps,
} from "@revolt/client/calendar/cache";
import { applyCalendarEvent } from "@revolt/client/calendar/CalendarSync";
import { formatWhen, zoneNote } from "@revolt/client/calendar/dates";
import type {
  CalendarEventData,
  CalendarRsvp,
  RsvpStatus,
} from "@revolt/client/calendar/types";
import { Markdown } from "@revolt/markdown";
import { useModals } from "@revolt/modal";
import { useNavigate, useParams } from "@revolt/routing";
import {
  Avatar,
  Button,
  CircularProgress,
  Header,
  IconButton,
  TextField,
  main,
} from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { EmptyState, PageBody, SectionTitle } from "./common";
import { DateVotes } from "./DateVotes";
import { EventReminders, useClockSync } from "./Reminders";

/**
 * One event: details, who's coming, and your RSVP
 */
export function EventPage() {
  const { t } = useLingui();
  const params = useParams<{ id: string }>();
  const client = useClient();
  const navigate = useNavigate();

  const query = useQuery(() => ({
    queryKey: calendarKeys.event(params.id),
    queryFn: () => calendarApi(client()).fetch(params.id),
    staleTime: 5 * 60_000,
    retry: (count: number, error: { type?: string }) =>
      error?.type !== "NotFound" && count < 2,
  }));

  useClockSync();

  const back = () =>
    navigate(
      query.data ? `/calendar?server=${query.data.event.server}` : "/calendar",
    );

  return (
    <div class={main()} style={{ "padding-inline": 0, position: "relative" }}>
      <Header placement="primary">
        <IconButton aria-label={t`Back to calendar`} onPress={back}>
          <Symbol>arrow_back</Symbol>
        </IconButton>
        <HeaderTitle>{query.data?.event.title ?? t`Event`}</HeaderTitle>
      </Header>

      <Switch>
        <Match when={query.isPending}>
          <PageBody>
            <div class="inner" style={{ "align-items": "center" }}>
              <CircularProgress />
            </div>
          </PageBody>
        </Match>
        <Match when={query.isError || !query.data}>
          <EmptyState icon="event_busy">
            <Trans>This event doesn't exist or was deleted.</Trans>
          </EmptyState>
        </Match>
        <Match when={query.data}>
          <EventDetails data={query.data!} />
        </Match>
      </Switch>
    </div>
  );
}

function EventDetails(props: { data: CalendarEventData }) {
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const event = () => props.data.event;
  const me = () => client().user?.id;
  const server = () => client().servers.get(event().server);
  const canManage = () =>
    isHost(event(), me()) || !!server()?.havePermission("ManageServer");

  const summary = createMemo(() =>
    summariseRsvps(props.data.rsvps, event()._id, me()),
  );

  // Over, so there's nothing left to remind anyone of
  const past = () => {
    const end = event().end ?? event().start;
    return end !== undefined && end < Date.now();
  };

  // Make sure everyone who answered can be shown by name
  createEffect(
    on(
      () => props.data.rsvps.length + (props.data.votes?.length ?? 0),
      () => {
        const missing = [
          event().creator,
          ...(event().co_hosts ?? []),
          ...props.data.rsvps.map((rsvp) => rsvp._id.user),
          ...(props.data.votes ?? []).map((vote) => vote._id.user),
        ].some((id) => !client().users.get(id));
        if (missing)
          server()
            ?.syncMembers()
            .catch(() => {});
      },
    ),
  );

  const [confirmCancel, setConfirmCancel] = createSignal(false);
  const [confirmReopen, setConfirmReopen] = createSignal(false);
  const proposed = () => event().status === "proposed";

  async function reopen() {
    setBusy(true);
    try {
      const updated = await calendarApi(client()).reopen(event()._id);
      applyCalendarEvent(queryClient, {
        type: "CalendarEventUpdate",
        event: updated,
      });
      await queryClient.invalidateQueries({
        queryKey: calendarKeys.event(event()._id),
      });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      setConfirmReopen(false);
    }
  }
  const [busy, setBusy] = createSignal(false);

  async function cancel(hard: boolean) {
    setBusy(true);
    try {
      await calendarApi(client()).cancel(event()._id, hard);
      if (hard) {
        navigate(`/calendar?server=${event().server}`);
      } else {
        await queryClient.invalidateQueries({
          queryKey: calendarKeys.event(event()._id),
        });
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      setConfirmCancel(false);
    }
  }

  const going = () =>
    props.data.rsvps.filter((rsvp) => rsvp.status === "going");
  const maybe = () =>
    props.data.rsvps.filter((rsvp) => rsvp.status === "maybe");
  const declined = () =>
    props.data.rsvps.filter((rsvp) => rsvp.status === "declined");

  const mapsUrl = () => {
    const location = event().location;
    if (!location) return;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      location.address ?? location.name,
    )}`;
  };

  return (
    <>
      <PageBody>
        <div class="inner">
          <Show when={event().status === "cancelled"}>
            <Banner>
              <Symbol>event_busy</Symbol>
              <Trans>This event was cancelled.</Trans>
            </Banner>
          </Show>

          <Title>{event().title}</Title>

          <Facts>
            <Fact>
              <Symbol>schedule</Symbol>
              <div>
                <Show
                  when={!proposed()}
                  fallback={
                    <div>
                      <Trans>
                        Picking a date · {event().slots?.length ?? 0} options
                      </Trans>
                    </div>
                  }
                >
                  <div>{formatWhen(event())}</div>
                </Show>
                <Show when={!proposed() && zoneNote(event())}>
                  <div class="sub">
                    <Trans>Planned in {zoneNote(event())}</Trans>
                  </div>
                </Show>
              </div>
            </Fact>

            <Show when={event().location}>
              <Fact>
                <Symbol>location_on</Symbol>
                <div>
                  <a href={mapsUrl()} target="_blank" rel="noreferrer">
                    {event().location!.name}
                  </a>
                  <Show when={event().location!.address}>
                    <div class="sub">{event().location!.address}</div>
                  </Show>
                  <Show when={event().location!.url}>
                    <div class="sub">
                      <a
                        href={event().location!.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {event().location!.url}
                      </a>
                    </div>
                  </Show>
                </div>
              </Fact>
            </Show>

            <Fact>
              <Symbol>person</Symbol>
              <div>
                <Trans>
                  Hosted by{" "}
                  {[event().creator, ...(event().co_hosts ?? [])]
                    .map((id) => displayName(client(), id))
                    .join(", ")}
                </Trans>
              </div>
            </Fact>

            <Show when={event().capacity}>
              <Fact>
                <Symbol>group</Symbol>
                <div>
                  <Trans>
                    {summary().going} of {event().capacity} spots taken
                  </Trans>
                </div>
              </Fact>
            </Show>
          </Facts>

          <Show when={event().description}>
            <Description>
              <Markdown content={event().description} />
            </Description>
          </Show>

          <Show when={canManage() && event().status !== "cancelled"}>
            <Actions>
              <Button
                variant="tonal"
                onPress={() => navigate(`/calendar/event/${event()._id}/edit`)}
              >
                <Symbol size={18}>edit</Symbol> <Trans>Edit</Trans>
              </Button>
              <Show when={event().status === "confirmed" && !confirmCancel()}>
                <Show
                  when={confirmReopen()}
                  fallback={
                    <Button
                      variant="text"
                      onPress={() => setConfirmReopen(true)}
                    >
                      <Trans>Vote on a new date</Trans>
                    </Button>
                  }
                >
                  <Button isDisabled={busy()} onPress={reopen}>
                    <Trans>Yes, reopen voting</Trans>
                  </Button>
                  <Button
                    variant="text"
                    onPress={() => setConfirmReopen(false)}
                  >
                    <Trans>Keep the date</Trans>
                  </Button>
                </Show>
              </Show>
              <Show
                when={confirmCancel()}
                fallback={
                  <Show when={!confirmReopen()}>
                    <Button
                      variant="text"
                      onPress={() => setConfirmCancel(true)}
                    >
                      <Trans>Cancel event</Trans>
                    </Button>
                  </Show>
                }
              >
                <Button
                  variant="error"
                  isDisabled={busy()}
                  onPress={() => cancel(false)}
                >
                  <Trans>Yes, cancel it</Trans>
                </Button>
                <Button variant="text" onPress={() => setConfirmCancel(false)}>
                  <Trans>Keep it</Trans>
                </Button>
              </Show>
            </Actions>
          </Show>
          <Show
            when={
              event().status === "cancelled" &&
              server()?.havePermission("ManageServer")
            }
          >
            <Actions>
              <Button
                variant="text"
                isDisabled={busy()}
                onPress={() => cancel(true)}
              >
                <Trans>Delete for good</Trans>
              </Button>
            </Actions>
          </Show>

          <Show
            when={!proposed()}
            fallback={
              <>
                <SectionTitle>
                  <Trans>Dates</Trans>
                </SectionTitle>
                <DateVotes
                  data={props.data}
                  canManage={canManage()}
                  nameOf={(id) => displayName(client(), id)}
                />
              </>
            }
          >
            <Show
              when={
                summary().mine &&
                summary().mine!.status !== "declined" &&
                !past()
              }
            >
              <EventReminders event={event()} rsvp={summary().mine!} />
            </Show>
            <SectionTitle>
              <Trans>Who's coming</Trans>
            </SectionTitle>
            <Show
              when={props.data.rsvps.length}
              fallback={
                <Muted>
                  <Trans>No answers yet.</Trans>
                </Muted>
              }
            >
              <People title={t`Going`} rsvps={going()} />
              <People title={t`Maybe`} rsvps={maybe()} />
              <People title={t`Can't go`} rsvps={declined()} />
            </Show>
          </Show>
        </div>
      </PageBody>

      <Show when={event().status === "confirmed"}>
        <RsvpBar data={props.data} mine={summary().mine} />
      </Show>
    </>
  );
}

function displayName(
  client: ReturnType<ReturnType<typeof useClient>>,
  id: string,
) {
  const user = client.users.get(id);
  return user?.displayName ?? user?.username ?? "…";
}

function People(props: { title: string; rsvps: CalendarRsvp[] }) {
  const client = useClient();
  return (
    <Show when={props.rsvps.length}>
      <PeopleGroup>
        <span class="heading">
          {props.title} · {props.rsvps.length}
        </span>
        <For each={props.rsvps}>
          {(rsvp) => {
            const user = () => client().users.get(rsvp._id.user);
            return (
              <div class="person">
                <Avatar
                  size={32}
                  src={user()?.animatedAvatarURL}
                  fallback={user()?.displayName}
                />
                <div class="text">
                  <span class="name">
                    {displayName(client(), rsvp._id.user)}
                    <Show when={rsvp.guests}>
                      <span class="guests"> +{rsvp.guests}</span>
                    </Show>
                  </span>
                  <Show when={rsvp.note}>
                    <span class="note">{rsvp.note}</span>
                  </Show>
                </div>
              </div>
            );
          }}
        </For>
      </PeopleGroup>
    </Show>
  );
}

/**
 * Your answer, kept within thumb reach at the bottom
 */
function RsvpBar(props: { data: CalendarEventData; mine?: CalendarRsvp }) {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const { showError } = useModals();
  const [note, setNote] = createSignal(untrack(() => props.mine?.note ?? ""));
  const [saving, setSaving] = createSignal(false);

  createEffect(
    on(
      () => props.mine?.note,
      (saved) => setNote(saved ?? ""),
    ),
  );

  const event = () => props.data.event;

  async function answer(status: RsvpStatus, guests = props.mine?.guests ?? 0) {
    const userId = client().user!.id;
    const previous = queryClient.getQueryData<CalendarEventData>(
      calendarKeys.event(event()._id),
    );
    const optimistic: CalendarRsvp = {
      _id: { event: event()._id, user: userId },
      status,
      guests: status === "going" && event().allow_guests ? guests : 0,
      note: note().trim(),
      updated_at: Date.now(),
      reminders: props.mine?.reminders,
    };

    // Show it straight away; the server's answer (or a rollback) follows
    applyCalendarEvent(queryClient, { type: "CalendarRsvp", rsvp: optimistic });
    setSaving(true);
    try {
      const saved = await calendarApi(client()).rsvp(event()._id, {
        status,
        guests: optimistic.guests,
        note: optimistic.note,
      });
      applyCalendarEvent(queryClient, { type: "CalendarRsvp", rsvp: saved });
    } catch (error) {
      if (previous) {
        queryClient.setQueryData(calendarKeys.event(event()._id), previous);
      }
      queryClient.invalidateQueries({ queryKey: calendarKeys.lists });
      showError(error);
    } finally {
      setSaving(false);
    }
  }

  const status = () => props.mine?.status;
  const full = () => {
    const capacity = event().capacity;
    if (!capacity || status() === "going") return false;
    return summariseRsvps(props.data.rsvps, event()._id).going >= capacity;
  };

  return (
    <Bar>
      <div class="inner">
        <div class="buttons" role="radiogroup" aria-label={t`Are you going?`}>
          <Button
            group="connected-start"
            groupActive={status() === "going"}
            role="radio"
            aria-selected={status() === "going"}
            isDisabled={saving() || full()}
            onPress={() => answer("going")}
          >
            <Show when={full()} fallback={<Trans>Going</Trans>}>
              <Trans>Full</Trans>
            </Show>
          </Button>
          <Button
            group="connected"
            groupActive={status() === "maybe"}
            role="radio"
            aria-selected={status() === "maybe"}
            isDisabled={saving()}
            onPress={() => answer("maybe")}
          >
            <Trans>Maybe</Trans>
          </Button>
          <Button
            group="connected-end"
            groupActive={status() === "declined"}
            role="radio"
            aria-selected={status() === "declined"}
            isDisabled={saving()}
            onPress={() => answer("declined")}
          >
            <Trans>Can't go</Trans>
          </Button>
        </div>

        <Show when={props.mine}>
          <div class="extras">
            <Show when={event().allow_guests && status() === "going"}>
              <div class="guests">
                <IconButton
                  aria-label={t`Fewer guests`}
                  isDisabled={saving() || !props.mine!.guests}
                  onPress={() => answer("going", props.mine!.guests - 1)}
                >
                  <Symbol>remove</Symbol>
                </IconButton>
                <span>
                  <Trans>+{props.mine!.guests} guests</Trans>
                </span>
                <IconButton
                  aria-label={t`More guests`}
                  isDisabled={saving() || props.mine!.guests >= 10}
                  onPress={() => answer("going", props.mine!.guests + 1)}
                >
                  <Symbol>add</Symbol>
                </IconButton>
              </div>
            </Show>
            <form
              class="note"
              onSubmit={(e) => {
                e.preventDefault();
                answer(status()!);
              }}
            >
              <TextField
                variant="outlined"
                placeholder={t`Add a note (e.g. running late)`}
                maxlength={100}
                value={note()}
                onInput={(e) => setNote(e.currentTarget.value)}
                enterkeyhint="done"
              />
              <Show when={note().trim() !== (props.mine!.note ?? "")}>
                <Button type="submit" variant="tonal" isDisabled={saving()}>
                  <Trans>Save</Trans>
                </Button>
              </Show>
            </form>
          </div>
        </Show>
      </div>
    </Bar>
  );
}

const HeaderTitle = styled("span", {
  base: {
    flexGrow: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

const Title = styled("h1", {
  base: {
    margin: "0 var(--gap-md)",
    fontSize: "26px",
    lineHeight: 1.2,
    fontWeight: 700,
    color: "var(--md-sys-color-on-surface)",
    overflowWrap: "anywhere",
  },
});

const Banner = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-error-container)",
    color: "var(--md-sys-color-on-error-container)",
    fontWeight: 600,
  },
});

const Facts = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    color: "var(--md-sys-color-on-surface)",
    background: "var(--md-sys-color-surface-container-low)",
  },
});

const Fact = styled("div", {
  base: {
    display: "flex",
    gap: "var(--gap-md)",
    alignItems: "flex-start",
    minWidth: 0,
    overflowWrap: "anywhere",

    "& > svg, & > span:first-child": {
      color: "var(--md-sys-color-primary)",
      flexShrink: 0,
    },
    "& .sub": {
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& a": { color: "var(--md-sys-color-primary)" },
  },
});

const Description = styled("div", {
  base: {
    paddingInline: "var(--gap-md)",
    overflowWrap: "anywhere",
  },
});

const Actions = styled("div", {
  base: {
    display: "flex",
    flexWrap: "wrap",
    gap: "var(--gap-sm)",
    paddingInline: "var(--gap-md)",
  },
});

const Muted = styled("div", {
  base: {
    paddingInline: "var(--gap-md)",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});

const PeopleGroup = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-sm)",
    paddingInline: "var(--gap-md)",

    "& .heading": {
      fontSize: "13px",
      fontWeight: 600,
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .person": {
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-md)",
      minHeight: "40px",
    },
    "& .text": { display: "flex", flexDirection: "column", minWidth: 0 },
    "& .name": { fontWeight: 500 },
    "& .guests": { color: "var(--md-sys-color-primary)" },
    "& .note": {
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
      overflowWrap: "anywhere",
    },
  },
});

const Bar = styled("div", {
  base: {
    flexShrink: 0,
    borderTop: "1px solid var(--md-sys-color-outline-variant)",
    background: "var(--md-sys-color-surface-container)",
    padding: "var(--gap-md)",
    paddingBottom: "calc(var(--gap-md) + var(--inset-bottom, 0px))",

    "& > .inner": {
      maxWidth: "760px",
      marginInline: "auto",
      display: "flex",
      flexDirection: "column",
      gap: "var(--gap-md)",
    },
    "& .buttons": {
      display: "flex",
      gap: "2px",
    },
    "& .buttons > button": { flex: 1, minHeight: "44px" },
    "& .extras": {
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: "var(--gap-md)",
    },
    "& .guests": {
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-sm)",
    },
    "& .note": {
      flex: "1 1 220px",
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-sm)",
      minWidth: 0,
    },
    "& .note > mdui-text-field": { flexGrow: 1, minWidth: 0 },
  },
});
