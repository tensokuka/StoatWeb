import {
  For,
  Index,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  on,
  onMount,
  untrack,
} from "solid-js";
import { createStore } from "solid-js/store";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import dayjs from "dayjs";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { calendarApi } from "@revolt/client/calendar/api";
import { calendarKeys } from "@revolt/client/calendar/cache";
import { applyCalendarEvent } from "@revolt/client/calendar/CalendarSync";
import {
  EventForm,
  FormProblem,
  editPayload,
  emptyForm,
  eventToForm,
  readForm,
} from "@revolt/client/calendar/dates";
import type { CalendarEvent } from "@revolt/client/calendar/types";
import { useModals } from "@revolt/modal";
import { useNavigate, useParams } from "@revolt/routing";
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

import {
  Chip,
  EmptyState,
  NativeSelect,
  PageBody,
  SectionTitle,
  readPreference,
  savePreference,
  useCalendarServer,
} from "./common";

const draftKey = (server: string) => `stoat:calendar:draft:${server}`;

/**
 * New event
 */
export function NewEventPage() {
  const { serverId } = useCalendarServer();

  return (
    <Show
      when={serverId()}
      fallback={
        <EmptyState icon="calendar_month">
          <Trans>Join a server to see its calendar.</Trans>
        </EmptyState>
      }
    >
      <Editor serverId={serverId()!} />
    </Show>
  );
}

/**
 * Edit an existing event
 */
export function EditEventPage() {
  const params = useParams<{ id: string }>();
  const client = useClient();

  const query = useQuery(() => ({
    queryKey: calendarKeys.event(params.id),
    queryFn: () => calendarApi(client()).fetch(params.id),
    staleTime: 5 * 60_000,
  }));

  return (
    <Switch>
      <Match when={query.isPending}>
        <div class={main()}>
          <CircularProgress />
        </div>
      </Match>
      <Match when={query.data}>
        <Editor serverId={query.data!.event.server} event={query.data!.event} />
      </Match>
      <Match when={query.isError}>
        <EmptyState icon="event_busy">
          <Trans>This event doesn't exist or was deleted.</Trans>
        </EmptyState>
      </Match>
    </Switch>
  );
}

function readDraft(server: string): EventForm | undefined {
  try {
    const raw = readPreference(draftKey(server));
    return raw ? { ...emptyForm(), ...JSON.parse(raw) } : undefined;
  } catch {
    return undefined;
  }
}

function Editor(props: { serverId: string; event?: CalendarEvent }) {
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  // The editor is created per event, so its starting values are read once
  const initial = untrack(() =>
    props.event
      ? eventToForm(props.event)
      : (readDraft(props.serverId) ?? emptyForm()),
  );
  const isNew = untrack(() => !props.event);
  const existingProposal = untrack(() => props.event?.status === "proposed");
  const [form, setForm] = createStore<EventForm>(initial);
  const [problem, setProblem] = createSignal<FormProblem>();
  const [saving, setSaving] = createSignal(false);
  const [showEnd, setShowEnd] = createSignal(
    !!(initial.endDate || initial.endTime),
  );

  // Keep unsent new events as a draft
  if (isNew) {
    createEffect(
      on(
        () => JSON.stringify(form),
        (json) => savePreference(draftKey(props.serverId), json),
        { defer: true },
      ),
    );
  }

  function clearDraft() {
    try {
      localStorage.removeItem(draftKey(props.serverId));
    } catch {
      // ignore
    }
  }

  function leave(eventId?: string) {
    if (eventId) navigate(`/calendar/event/${eventId}`);
    else navigate(`/calendar?server=${props.serverId}`);
  }

  // Announcing needs an events channel on the server
  const settings = useQuery(() => ({
    queryKey: calendarKeys.settings(props.serverId),
    queryFn: () => calendarApi(client()).settings(props.serverId),
    staleTime: 5 * 60_000,
  }));
  const eventsChannel = () => {
    const id = settings.data?.events_channel;
    return id ? client().channels.get(id) : undefined;
  };

  async function save() {
    const result = readForm(form, existingProposal);
    if (!result.ok) {
      setProblem(result.problem);
      return;
    }
    setProblem();
    setSaving(true);

    try {
      const api = calendarApi(client());
      if (props.event) {
        const edit = editPayload(props.event, result.value);
        if (Object.keys(edit).length) {
          const saved = await api.edit(props.event._id, edit);
          applyCalendarEvent(queryClient, {
            type: "CalendarEventUpdate",
            event: saved,
          });
        }
        leave(props.event._id);
      } else {
        const created = await api.create({
          ...result.value,
          announce: result.value.announce && !!eventsChannel(),
          server: props.serverId,
        });
        applyCalendarEvent(queryClient, {
          type: "CalendarEventCreate",
          event: created,
        });
        queryClient.setQueryData(calendarKeys.event(created._id), {
          event: created,
          rsvps: [],
          votes: [],
        });
        queryClient.invalidateQueries({ queryKey: calendarKeys.summary });
        clearDraft();
        leave(created._id);
      }
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  }

  const problemText = (): string | undefined => {
    switch (problem()) {
      case "title":
        return t`Give the event a name.`;
      case "date":
        return t`Pick when it starts.`;
      case "end":
        return t`The end has to be after the start.`;
      case "capacity":
        return t`Spots must be a whole number above zero.`;
      case "location":
        return t`Add a place name to go with the address or link.`;
      case "slots":
        return form.allDay
          ? t`Add at least one date for people to vote on (up to 20).`
          : t`Add at least one date and time for people to vote on (up to 20).`;
      case "deadline":
        return t`The voting deadline isn't a valid date.`;
    }
  };

  return (
    <div class={main()} style={{ "padding-inline": 0 }}>
      <Header placement="primary">
        <IconButton
          aria-label={t`Close without saving`}
          onPress={() => leave(props.event?._id)}
        >
          <Symbol>close</Symbol>
        </IconButton>
        <HeaderTitle>
          <Show when={isNew} fallback={<Trans>Edit event</Trans>}>
            <Trans>New event</Trans>
          </Show>
        </HeaderTitle>
        <Button isDisabled={saving()} onPress={save}>
          <Show when={isNew} fallback={<Trans>Save</Trans>}>
            <Trans>Create</Trans>
          </Show>
        </Button>
      </Header>

      <PageBody>
        <form
          class="inner"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Show when={problemText()}>
            <Problem role="alert">
              <Symbol>error</Symbol>
              {problemText()}
            </Problem>
          </Show>

          <SectionTitle>
            <Trans>What</Trans>
          </SectionTitle>
          <Fields>
            <TextField
              variant="outlined"
              label={t`Title`}
              placeholder={t`Game night`}
              maxlength={100}
              required
              value={form.title}
              onInput={(e) => setForm("title", e.currentTarget.value)}
            />
            <TextField
              variant="outlined"
              label={t`Description`}
              placeholder={t`What's the plan? Markdown works.`}
              maxlength={2000}
              autosize
              min-rows={3}
              value={form.description}
              onInput={(e) => setForm("description", e.currentTarget.value)}
            />
          </Fields>

          <SectionTitle>
            <Trans>When</Trans>
          </SectionTitle>
          <Fields>
            <Show when={isNew}>
              <ModeToggle
                role="radiogroup"
                aria-label={t`How to pick the date`}
              >
                <Button
                  group="connected-start"
                  groupActive={form.mode === "date"}
                  role="radio"
                  aria-checked={form.mode === "date"}
                  onPress={() => setForm("mode", "date")}
                >
                  <Trans>Pick a date</Trans>
                </Button>
                <Button
                  group="connected-end"
                  groupActive={form.mode === "vote"}
                  role="radio"
                  aria-checked={form.mode === "vote"}
                  onPress={() => setForm("mode", "vote")}
                >
                  <Trans>Let people vote</Trans>
                </Button>
              </ModeToggle>
            </Show>
            <Show when={!existingProposal}>
              <Checkbox
                checked={form.allDay}
                onChange={(e) => setForm("allDay", e.currentTarget.checked)}
              >
                <Trans>All day</Trans>
              </Checkbox>
            </Show>
            <Show when={form.mode === "vote"}>
              <VoteFields
                form={form}
                setForm={setForm}
                existingProposal={existingProposal}
              />
            </Show>
            <Show when={form.mode === "date"}>
              <Pair>
                <TextField
                  variant="outlined"
                  type="date"
                  label={t`Date`}
                  value={form.date}
                  onInput={(e) => setForm("date", e.currentTarget.value)}
                />
                <Show when={!form.allDay}>
                  <TextField
                    variant="outlined"
                    type="time"
                    label={t`Starts`}
                    value={form.startTime}
                    onInput={(e) => setForm("startTime", e.currentTarget.value)}
                  />
                </Show>
              </Pair>
              <Show
                when={showEnd()}
                fallback={
                  <Button variant="text" onPress={() => setShowEnd(true)}>
                    <Symbol size={18}>add</Symbol> <Trans>Add an end</Trans>
                  </Button>
                }
              >
                <Pair>
                  <TextField
                    variant="outlined"
                    type="date"
                    label={form.allDay ? t`Last day` : t`End date`}
                    value={form.endDate}
                    helper={
                      form.allDay ? undefined : t`Leave empty for same day`
                    }
                    onInput={(e) => setForm("endDate", e.currentTarget.value)}
                  />
                  <Show when={!form.allDay}>
                    <TextField
                      variant="outlined"
                      type="time"
                      label={t`Ends`}
                      value={form.endTime}
                      onInput={(e) => setForm("endTime", e.currentTarget.value)}
                    />
                  </Show>
                  <IconButton
                    aria-label={t`Remove the end`}
                    onPress={() => {
                      setForm({ endDate: "", endTime: "" });
                      setShowEnd(false);
                    }}
                  >
                    <Symbol>close</Symbol>
                  </IconButton>
                </Pair>
              </Show>
            </Show>
          </Fields>

          <SectionTitle>
            <Trans>Where</Trans>
          </SectionTitle>
          <Fields>
            <TextField
              variant="outlined"
              label={t`Place`}
              placeholder={t`Ana's place`}
              maxlength={100}
              value={form.locationName}
              onInput={(e) => setForm("locationName", e.currentTarget.value)}
            />
            <TextField
              variant="outlined"
              label={t`Address (optional)`}
              maxlength={200}
              value={form.address}
              onInput={(e) => setForm("address", e.currentTarget.value)}
            />
            <TextField
              variant="outlined"
              type="url"
              label={t`Link (optional)`}
              maxlength={500}
              value={form.url}
              onInput={(e) => setForm("url", e.currentTarget.value)}
            />
          </Fields>

          <SectionTitle>
            <Trans>Extras</Trans>
          </SectionTitle>
          <Fields>
            <TextField
              variant="outlined"
              type="number"
              label={t`Spots (optional)`}
              helper={t`Most people who can come, guests included`}
              min={1}
              value={form.capacity}
              onInput={(e) => setForm("capacity", e.currentTarget.value)}
            />
            <Checkbox
              checked={form.allowGuests}
              onChange={(e) => setForm("allowGuests", e.currentTarget.checked)}
            >
              <Trans>People can bring guests</Trans>
            </Checkbox>
            <CoHosts
              serverId={props.serverId}
              creator={props.event?.creator ?? client().user?.id}
              value={form.coHosts}
              onChange={(ids) => setForm("coHosts", ids)}
            />
            <Show when={eventsChannel()}>
              <Checkbox
                checked={form.announce}
                onChange={(e) => setForm("announce", e.currentTarget.checked)}
              >
                <Trans>Announce in #{eventsChannel()!.name}</Trans>
              </Checkbox>
            </Show>
          </Fields>

          <Footer>
            <Button type="submit" isDisabled={saving()}>
              <Show when={isNew} fallback={<Trans>Save changes</Trans>}>
                <Trans>Create event</Trans>
              </Show>
            </Button>
          </Footer>
        </form>
      </PageBody>
    </div>
  );
}

/**
 * Candidate dates, deadline and suggestions for a proposal
 */
function VoteFields(props: {
  form: EventForm;
  setForm: ReturnType<typeof createStore<EventForm>>[1];
  existingProposal: boolean;
}) {
  const { t } = useLingui();

  function addSlot() {
    const last = props.form.slots[props.form.slots.length - 1];
    const next = last?.date
      ? dayjs(last.date).add(1, "day").format("YYYY-MM-DD")
      : dayjs().add(1, "day").format("YYYY-MM-DD");
    props.setForm("slots", (slots) => [
      ...slots,
      { date: next, time: last?.time || "19:00" },
    ]);
  }

  return (
    <>
      <Show
        when={!props.existingProposal}
        fallback={
          <Hint>
            <Trans>Add or remove dates on the event page.</Trans>
          </Hint>
        }
      >
        <Hint>
          <Trans>
            Add the dates that could work. Everyone marks which suit them, then
            you pick one.
          </Trans>
        </Hint>
        <Index each={props.form.slots}>
          {(slot, i) => (
            <Pair>
              <TextField
                variant="outlined"
                type="date"
                label={t`Option ${i + 1}`}
                value={slot().date}
                onInput={(e) =>
                  props.setForm("slots", i, "date", e.currentTarget.value)
                }
              />
              <Show when={!props.form.allDay}>
                <TextField
                  variant="outlined"
                  type="time"
                  label={t`Starts`}
                  value={slot().time}
                  onInput={(e) =>
                    props.setForm("slots", i, "time", e.currentTarget.value)
                  }
                />
              </Show>
              <IconButton
                aria-label={t`Remove option ${i + 1}`}
                isDisabled={props.form.slots.length <= 1}
                onPress={() =>
                  props.setForm("slots", (slots) =>
                    slots.filter((_, j) => j !== i),
                  )
                }
              >
                <Symbol>close</Symbol>
              </IconButton>
            </Pair>
          )}
        </Index>
        <Show when={props.form.slots.length < 20}>
          <div>
            <Button variant="text" onPress={addSlot}>
              <Symbol size={18}>add</Symbol> <Trans>Add another date</Trans>
            </Button>
          </div>
        </Show>
      </Show>
      <Pair>
        <TextField
          variant="outlined"
          type="date"
          label={t`Voting closes (optional)`}
          value={props.form.deadlineDate}
          onInput={(e) => props.setForm("deadlineDate", e.currentTarget.value)}
        />
        <Show when={props.form.deadlineDate}>
          <TextField
            variant="outlined"
            type="time"
            label={t`At`}
            placeholder="23:59"
            value={props.form.deadlineTime}
            onInput={(e) =>
              props.setForm("deadlineTime", e.currentTarget.value)
            }
          />
        </Show>
      </Pair>
      <Checkbox
        checked={props.form.allowSuggestions}
        onChange={(e) =>
          props.setForm("allowSuggestions", e.currentTarget.checked)
        }
      >
        <Trans>Anyone can suggest more dates</Trans>
      </Checkbox>
    </>
  );
}

/**
 * Pick members who can manage the event too
 */
function CoHosts(props: {
  serverId: string;
  creator?: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t } = useLingui();
  const client = useClient();

  onMount(() => {
    client()
      .servers.get(props.serverId)
      ?.syncMembers()
      .catch(() => {});
  });

  const nameOf = (id: string) => {
    const member = client().serverMembers.getByKey({
      server: props.serverId,
      user: id,
    });
    const user = client().users.get(id);
    return member?.nickname ?? user?.displayName ?? user?.username ?? "…";
  };

  const candidates = createMemo(() => {
    const list: { id: string; name: string }[] = [];
    for (const member of client().serverMembers.values()) {
      const id = member.id.user;
      if (member.id.server !== props.serverId) continue;
      if (id === props.creator || props.value.includes(id)) continue;
      if (member.user?.bot) continue;
      list.push({ id, name: nameOf(id) });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  });

  return (
    <CoHostField>
      <span class="label">
        <Trans>Co-hosts</Trans>
      </span>
      <span class="hint">
        <Trans>They can edit, pick the date and cancel, like you.</Trans>
      </span>
      <Show when={props.value.length}>
        <div class="chosen">
          <For each={props.value}>
            {(id) => (
              <Chip>
                {nameOf(id)}
                <button
                  type="button"
                  aria-label={t`Remove ${nameOf(id)}`}
                  onClick={() =>
                    props.onChange(props.value.filter((other) => other !== id))
                  }
                >
                  <Symbol size={16}>close</Symbol>
                </button>
              </Chip>
            )}
          </For>
        </div>
      </Show>
      <Show when={props.value.length < 10 && candidates().length}>
        <NativeSelect
          aria-label={t`Add a co-host`}
          value=""
          onChange={(e) => {
            const id = e.currentTarget.value;
            e.currentTarget.value = "";
            if (id) props.onChange([...props.value, id]);
          }}
        >
          <option value="">{t`Add a co-host…`}</option>
          <For each={candidates()}>
            {(candidate) => (
              <option value={candidate.id}>{candidate.name}</option>
            )}
          </For>
        </NativeSelect>
      </Show>
    </CoHostField>
  );
}

const ModeToggle = styled("div", {
  base: {
    display: "flex",
    gap: "2px",
    "& > button": { flex: 1, minHeight: "44px" },
  },
});

const Hint = styled("span", {
  base: {
    fontSize: "13px",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});

const CoHostField = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-sm)",

    "& .label": { fontWeight: 600 },
    "& .hint": {
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .chosen": { display: "flex", flexWrap: "wrap", gap: "var(--gap-sm)" },
    "& .chosen > span": {
      height: "32px",
      borderRadius: "16px",
      fontSize: "14px",
    },
    "& .chosen button": {
      all: "unset",
      display: "flex",
      cursor: "pointer",
      marginInlineStart: "4px",
      borderRadius: "50%",
    },
    "& .chosen button:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
    },
  },
});

const HeaderTitle = styled("span", {
  base: { flexGrow: 1, minWidth: 0 },
});

const Fields = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-md)",
    paddingInline: "var(--gap-md)",
  },
});

const Pair = styled("div", {
  base: {
    display: "flex",
    gap: "var(--gap-md)",
    alignItems: "center",

    "& > mdui-text-field": { flex: "1 1 0", minWidth: 0 },
  },
});

const Problem = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-error-container)",
    color: "var(--md-sys-color-on-error-container)",
  },
});

const Footer = styled("div", {
  base: {
    display: "flex",
    justifyContent: "flex-end",
    padding: "var(--gap-md)",
  },
});
