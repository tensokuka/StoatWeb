import { For, Show, createMemo, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQueryClient } from "@tanstack/solid-query";
import dayjs from "dayjs";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { calendarApi } from "@revolt/client/calendar/api";
import {
  SlotTally,
  calendarKeys,
  findVote,
  tallySlots,
} from "@revolt/client/calendar/cache";
import { applyCalendarEvent } from "@revolt/client/calendar/CalendarSync";
import { dateToAllDay, formatSlot } from "@revolt/client/calendar/dates";
import type {
  CalendarEventData,
  CalendarVote,
  VoteChoice,
} from "@revolt/client/calendar/types";
import { useModals } from "@revolt/modal";
import { Button, IconButton, TextField } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { Chip } from "./common";

/**
 * Voting on a proposal's dates: your availability per date, how everyone
 * else answered, and (for hosts) picking the date
 */
export function DateVotes(props: {
  data: CalendarEventData;
  canManage: boolean;
  nameOf: (id: string) => string;
}) {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const event = () => props.data.event;
  const me = () => client().user?.id;
  const tallies = createMemo(() => tallySlots(event(), props.data.votes));
  const mine = () => findVote(props.data.votes, event()._id, me());
  const closed = () =>
    event().vote_deadline !== undefined && Date.now() >= event().vote_deadline!;
  const voters = () =>
    new Set(
      (props.data.votes ?? [])
        .filter((vote) => vote._id.event === event()._id)
        .map((vote) => vote._id.user),
    ).size;

  const [saving, setSaving] = createSignal(false);
  const [confirming, setConfirming] = createSignal<string>();

  async function choose(slot: string, choice: VoteChoice) {
    const choices = { ...(mine()?.choices ?? {}) };
    // Tapping your current answer again clears it
    if (choices[slot] === choice) delete choices[slot];
    else choices[slot] = choice;

    const previous = mine();
    const optimistic: CalendarVote = {
      _id: { event: event()._id, user: me()! },
      choices,
      updated_at: Date.now(),
    };
    applyCalendarEvent(queryClient, { type: "CalendarVote", vote: optimistic });
    setSaving(true);
    try {
      const saved = await calendarApi(client()).vote(event()._id, choices);
      applyCalendarEvent(queryClient, { type: "CalendarVote", vote: saved });
    } catch (error) {
      applyCalendarEvent(queryClient, {
        type: "CalendarVote",
        vote: previous ?? { ...optimistic, choices: {} },
      });
      showError(error);
    } finally {
      setSaving(false);
      queryClient.invalidateQueries({ queryKey: calendarKeys.summary });
    }
  }

  async function confirm(slot: string) {
    setSaving(true);
    try {
      const result = await calendarApi(client()).confirm(event()._id, {
        slot,
      });
      queryClient.setQueryData(calendarKeys.event(event()._id), result);
      applyCalendarEvent(queryClient, {
        type: "CalendarEventUpdate",
        event: result.event,
      });
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
      setConfirming();
    }
  }

  async function removeSlot(slot: string) {
    try {
      const updated = await calendarApi(client()).removeSlot(event()._id, slot);
      applyCalendarEvent(queryClient, {
        type: "CalendarEventUpdate",
        event: updated,
      });
    } catch (error) {
      showError(error);
    }
  }

  const canSuggest = () =>
    !closed() &&
    (props.canManage || !!event().allow_suggestions) &&
    (event().slots?.length ?? 0) < 20;

  return (
    <Votes>
      <div class="intro">
        <Show
          when={!closed()}
          fallback={
            <Trans>Voting has closed. A host will pick the date.</Trans>
          }
        >
          <Trans>Tap the dates that work for you.</Trans>
        </Show>
        <span class="sub">
          <Show when={event().vote_deadline !== undefined && !closed()}>
            <Trans>
              Voting closes{" "}
              {dayjs(event().vote_deadline).format("ddd, MMM D · LT")}
            </Trans>
            {" · "}
          </Show>
          <Trans>{voters()} voted</Trans>
        </span>
      </div>

      <For each={tallies()}>
        {(tally) => (
          <SlotRow
            tally={tally}
            label={formatSlot(event(), tally.slot)}
            choice={mine()?.choices[tally.slot.id]}
            disabled={saving() || closed()}
            canManage={props.canManage}
            canRemove={
              (props.canManage || tally.slot.suggested_by === me()) &&
              (event().slots?.length ?? 0) > 1
            }
            confirming={confirming() === tally.slot.id}
            nameOf={props.nameOf}
            onChoose={(choice) => choose(tally.slot.id, choice)}
            onConfirm={() =>
              confirming() === tally.slot.id
                ? confirm(tally.slot.id)
                : setConfirming(tally.slot.id)
            }
            onCancelConfirm={() => setConfirming()}
            onRemove={() => removeSlot(tally.slot.id)}
          />
        )}
      </For>

      <Show when={canSuggest()}>
        <SuggestDate allDay={event().all_day} eventId={event()._id} />
      </Show>
      <Show when={!props.canManage && closed()}>
        <span class="sub">{t`Waiting for a host to pick the date.`}</span>
      </Show>
    </Votes>
  );
}

function SlotRow(props: {
  tally: SlotTally;
  label: string;
  choice?: VoteChoice;
  disabled: boolean;
  canManage: boolean;
  canRemove: boolean;
  confirming: boolean;
  nameOf: (id: string) => string;
  onChoose: (choice: VoteChoice) => void;
  onConfirm: () => void;
  onCancelConfirm: () => void;
  onRemove: () => void;
}) {
  const { t } = useLingui();
  const [open, setOpen] = createSignal(false);
  const total = () =>
    props.tally.yes.length + props.tally.maybe.length + props.tally.no.length;
  const pct = (n: number) => `${total() ? (n / total()) * 100 : 0}%`;

  const options: { choice: VoteChoice; icon: string; label: string }[] = [
    { choice: "yes", icon: "check", label: t`Yes` },
    { choice: "maybe", icon: "question_mark", label: t`If need be` },
    { choice: "no", icon: "close", label: t`No` },
  ];

  return (
    <Row best={props.tally.best}>
      <div class="top">
        <div class="when">
          <span class="date">{props.label}</span>
          <Show when={props.tally.best}>
            <Chip tone="primary">
              <Trans>Best</Trans>
            </Chip>
          </Show>
        </div>
        <div
          class="choices"
          role="radiogroup"
          aria-label={t`Can you make ${props.label}?`}
        >
          <For each={options}>
            {(option) => (
              <button
                type="button"
                role="radio"
                aria-checked={props.choice === option.choice}
                aria-label={option.label}
                title={option.label}
                data-choice={option.choice}
                disabled={props.disabled}
                onClick={() => props.onChoose(option.choice)}
              >
                <Symbol size={20}>{option.icon}</Symbol>
              </button>
            )}
          </For>
        </div>
      </div>

      <button
        type="button"
        class="tally"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <span class="bar" aria-hidden="true">
          <span class="yes" style={{ width: pct(props.tally.yes.length) }} />
          <span
            class="maybe"
            style={{ width: pct(props.tally.maybe.length) }}
          />
          <span class="no" style={{ width: pct(props.tally.no.length) }} />
        </span>
        <span class="counts">
          <Trans>
            {props.tally.yes.length} yes · {props.tally.maybe.length} if need be
            · {props.tally.no.length} no
          </Trans>
        </span>
        <Symbol size={18}>{open() ? "expand_less" : "expand_more"}</Symbol>
      </button>

      <Show when={open()}>
        <div class="who">
          <Show when={props.tally.yes.length}>
            <div>
              <b>
                <Trans>Yes:</Trans>
              </b>{" "}
              {props.tally.yes.map(props.nameOf).join(", ")}
            </div>
          </Show>
          <Show when={props.tally.maybe.length}>
            <div>
              <b>
                <Trans>If need be:</Trans>
              </b>{" "}
              {props.tally.maybe.map(props.nameOf).join(", ")}
            </div>
          </Show>
          <Show when={props.tally.no.length}>
            <div>
              <b>
                <Trans>No:</Trans>
              </b>{" "}
              {props.tally.no.map(props.nameOf).join(", ")}
            </div>
          </Show>
          <Show when={props.tally.slot.suggested_by}>
            <div class="sub">
              <Trans>
                Suggested by {props.nameOf(props.tally.slot.suggested_by!)}
              </Trans>
            </div>
          </Show>
        </div>
      </Show>

      <Show when={props.canManage || props.canRemove}>
        <div class="host">
          <Show when={props.canManage}>
            <Show
              when={props.confirming}
              fallback={
                <Button variant="text" onPress={props.onConfirm}>
                  <Symbol size={18}>event_available</Symbol>{" "}
                  <Trans>Pick this date</Trans>
                </Button>
              }
            >
              <Button onPress={props.onConfirm}>
                <Trans>Yes, confirm it</Trans>
              </Button>
              <Button variant="text" onPress={props.onCancelConfirm}>
                <Trans>Not yet</Trans>
              </Button>
            </Show>
          </Show>
          <Show when={props.canRemove && !props.confirming}>
            <IconButton
              aria-label={t`Remove ${props.label}`}
              onPress={props.onRemove}
            >
              <Symbol>delete</Symbol>
            </IconButton>
          </Show>
        </div>
      </Show>
    </Row>
  );
}

function SuggestDate(props: { allDay: boolean; eventId: string }) {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const { showError } = useModals();
  const [open, setOpen] = createSignal(false);
  const [date, setDate] = createSignal("");
  const [time, setTime] = createSignal("19:00");
  const [saving, setSaving] = createSignal(false);

  async function add() {
    if (!date() || (!props.allDay && !time())) return;
    const start = props.allDay
      ? dateToAllDay(date())
      : dayjs(`${date()}T${time()}`).valueOf();

    setSaving(true);
    try {
      const updated = await calendarApi(client()).addSlot(props.eventId, {
        start,
      });
      applyCalendarEvent(queryClient, {
        type: "CalendarEventUpdate",
        event: updated,
      });
      setDate("");
      setOpen(false);
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Show
      when={open()}
      fallback={
        <div>
          <Button variant="text" onPress={() => setOpen(true)}>
            <Symbol size={18}>add</Symbol> <Trans>Suggest another date</Trans>
          </Button>
        </div>
      }
    >
      <form
        class="suggest"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <TextField
          variant="outlined"
          type="date"
          label={t`Date`}
          value={date()}
          onInput={(e) => setDate(e.currentTarget.value)}
        />
        <Show when={!props.allDay}>
          <TextField
            variant="outlined"
            type="time"
            label={t`Starts`}
            value={time()}
            onInput={(e) => setTime(e.currentTarget.value)}
          />
        </Show>
        <Button type="submit" isDisabled={saving() || !date()}>
          <Trans>Add</Trans>
        </Button>
        <IconButton aria-label={t`Never mind`} onPress={() => setOpen(false)}>
          <Symbol>close</Symbol>
        </IconButton>
      </form>
    </Show>
  );
}

const Votes = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-md)",
    paddingInline: "var(--gap-md)",

    "& .intro": { display: "flex", flexDirection: "column", gap: "2px" },
    "& .sub": {
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .suggest": {
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: "var(--gap-sm)",
    },
    "& .suggest > mdui-text-field": { flex: "1 1 140px", minWidth: 0 },
  },
});

const Row = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-sm)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-surface-container-low)",
    border: "2px solid transparent",
    color: "var(--md-sys-color-on-surface)",

    "& .top": {
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-md)",
      flexWrap: "wrap",
    },
    "& .when": {
      flex: "1 1 150px",
      minWidth: 0,
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: "var(--gap-sm)",
    },
    "& .date": { fontWeight: 600, color: "var(--md-sys-color-on-surface)" },

    "& .choices": { display: "flex", gap: "4px", marginLeft: "auto" },
    "& .choices > button": {
      all: "unset",
      boxSizing: "border-box",
      width: "48px",
      height: "44px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: "var(--borderRadius-md)",
      cursor: "pointer",
      color: "var(--md-sys-color-on-surface-variant)",
      background: "var(--md-sys-color-surface-container-highest)",
    },
    "& .choices > button:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
    },
    "& .choices > button:disabled": { cursor: "default", opacity: 0.6 },
    "& .choices > button[aria-checked=true][data-choice=yes]": {
      background: "var(--md-sys-color-primary)",
      color: "var(--md-sys-color-on-primary)",
    },
    "& .choices > button[aria-checked=true][data-choice=maybe]": {
      background: "var(--md-sys-color-tertiary-container)",
      color: "var(--md-sys-color-on-tertiary-container)",
    },
    "& .choices > button[aria-checked=true][data-choice=no]": {
      background: "var(--md-sys-color-error-container)",
      color: "var(--md-sys-color-on-error-container)",
    },

    "& .tally": {
      all: "unset",
      boxSizing: "border-box",
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-sm)",
      minHeight: "32px",
      cursor: "pointer",
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .tally:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
    },
    "& .bar": {
      display: "flex",
      width: "72px",
      flexShrink: 0,
      height: "8px",
      borderRadius: "4px",
      overflow: "hidden",
      background: "var(--md-sys-color-surface-container-highest)",
    },
    "& .bar .yes": { background: "var(--md-sys-color-primary)" },
    "& .bar .maybe": { background: "var(--md-sys-color-tertiary)" },
    "& .bar .no": { background: "var(--md-sys-color-error)" },
    "& .counts": { flexGrow: 1, minWidth: 0 },
    "& .who": {
      display: "flex",
      flexDirection: "column",
      gap: "2px",
      fontSize: "13px",
      overflowWrap: "anywhere",
    },
    "& .host": {
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: "var(--gap-sm)",
    },
    "& .host > :last-child:is(button, mdui-button-icon)": {
      marginLeft: "auto",
    },
  },
  variants: {
    best: {
      true: { borderColor: "var(--md-sys-color-primary)" },
    },
  },
});
