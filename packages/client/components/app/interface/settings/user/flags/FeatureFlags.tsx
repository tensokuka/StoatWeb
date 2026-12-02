import {
  For,
  Index,
  Match,
  Show,
  Switch,
  createSignal,
  onMount,
} from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import dayjs from "dayjs";
import { User } from "stoat.js";
import { css } from "styled-system/css";

import { useClient } from "@revolt/client";
import { apiRequest } from "@revolt/client/request";
import { useModals } from "@revolt/modal";
import {
  Avatar,
  Button,
  CircularProgress,
  Column,
  IconButton,
  Row,
  Text,
  TextField,
} from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import {
  AdminFeatureFlag,
  FlagChange,
  FlagRollout,
  filterCandidates,
  needsConfirmation,
} from "./candidates";

const QUERY_KEY = ["feature-flags"];

/**
 * Manage who each feature flag is on for (flag admins only)
 */
export function FeatureFlagsSettings() {
  const client = useClient();

  const query = useQuery(() => ({
    queryKey: QUERY_KEY,
    queryFn: () => apiRequest<AdminFeatureFlag[]>(client(), "GET", "/flags"),
  }));

  return (
    <Column gap="lg">
      <Text class="body">
        <Trans>
          Turn features on for testers before everyone. Changes apply right
          away, without anyone reloading.
        </Trans>
      </Text>
      <Switch>
        <Match when={query.isLoading}>
          <CircularProgress />
        </Match>
        <Match when={query.isError}>
          <Text class="body">
            <Trans>Couldn't load feature flags.</Trans>
          </Text>
        </Match>
        <Match when={query.data}>
          {(flags) => (
            <Show
              when={flags().length}
              fallback={
                <Text class="body">
                  <Trans>There are no feature flags right now.</Trans>
                </Text>
              }
            >
              {/* Index keeps each card (and its open picker) across saves */}
              <Index each={flags()}>
                {(flag) => <FlagCard flag={flag()} />}
              </Index>
            </Show>
          )}
        </Match>
      </Switch>
    </Column>
  );
}

const card = css({
  display: "flex",
  flexDirection: "column",
  gap: "var(--gap-md)",
  padding: "var(--gap-lg)",
  borderRadius: "var(--borderRadius-lg)",
  background: "var(--md-sys-color-surface-container)",
  color: "var(--md-sys-color-on-surface)",
});

const personRow = css({
  display: "flex",
  alignItems: "center",
  gap: "var(--gap-md)",
  minHeight: "44px",
  "& > span": {
    flexGrow: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

const permissionChip = css({
  paddingInline: "var(--gap-sm)",
  paddingBlock: "2px",
  borderRadius: "var(--borderRadius-full)",
  background: "var(--md-sys-color-secondary-container)",
  color: "var(--md-sys-color-on-secondary-container)",
  fontSize: "12px",
  fontWeight: 500,
});

const pickButton = css({
  all: "unset",
  cursor: "pointer",
  borderRadius: "var(--borderRadius-md)",
  paddingInline: "var(--gap-sm)",
  "&:hover, &:focus-visible": {
    background: "var(--md-sys-color-surface-container-highest)",
  },
});

/**
 * One feature flag: rollout, testers and recent changes
 */
function FlagCard(props: { flag: AdminFeatureFlag }) {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const [pending, setPending] = createSignal<FlagRollout>();
  const [saving, setSaving] = createSignal(false);
  const [picking, setPicking] = createSignal(false);

  // Make sure everyone named on the card can be shown by name
  onMount(() => {
    const ids = new Set([
      ...props.flag.testers,
      ...props.flag.history.flatMap((change) => [
        change.by,
        ...(change.added ?? []),
        ...(change.removed ?? []),
      ]),
    ]);
    for (const id of ids) {
      if (!client().users.get(id))
        client()
          .users.fetch(id)
          .catch(() => {});
    }
  });

  async function edit(body: {
    state?: FlagRollout;
    add_testers?: string[];
    remove_testers?: string[];
  }) {
    setSaving(true);
    try {
      const updated = await apiRequest<AdminFeatureFlag>(
        client(),
        "PATCH",
        `/flags/${props.flag.key}`,
        body,
      );

      queryClient.setQueryData<AdminFeatureFlag[]>(QUERY_KEY, (flags) =>
        flags?.map((flag) => (flag.key === updated.key ? updated : flag)),
      );
    } catch (error) {
      showError(error);
    } finally {
      setSaving(false);
    }
  }

  function choose(state: FlagRollout) {
    if (needsConfirmation(props.flag.state, state)) {
      setPending(state);
    } else if (state !== props.flag.state) {
      setPending();
      edit({ state });
    }
  }

  const rollouts: { state: FlagRollout; label: () => string }[] = [
    { state: "off", label: () => t`Off` },
    {
      state: "testers",
      label: () => (props.flag.permanent ? t`Allowed users` : t`Testers`),
    },
    { state: "everyone", label: () => t`Everyone` },
  ];

  const name = (id: string) => client().users.get(id)?.displayName ?? id;

  return (
    <section class={card}>
      <Column gap="xs">
        <Row gap="sm" align>
          <Text class="title" size="medium">
            {props.flag.name}
          </Text>
          <Show when={props.flag.permanent}>
            <span class={permissionChip}>
              <Trans>Permission</Trans>
            </span>
          </Show>
        </Row>
        <Text class="body">{props.flag.description}</Text>
      </Column>

      <Row gap="xs" justify="stretch">
        <For each={rollouts}>
          {(rollout, index) => (
            <Button
              group={
                index() === 0
                  ? "connected-start"
                  : index() === rollouts.length - 1
                    ? "connected-end"
                    : "connected"
              }
              groupActive={(pending() ?? props.flag.state) === rollout.state}
              isDisabled={saving()}
              onPress={() => choose(rollout.state)}
            >
              {rollout.label()}
            </Button>
          )}
        </For>
      </Row>

      <Show when={pending()}>
        {(state) => (
          <Column gap="sm">
            <Text class="body">
              <Switch>
                <Match when={state() === "everyone"}>
                  <Trans>
                    Turn {props.flag.name} on for everyone? They'll see it right
                    away.
                  </Trans>
                </Match>
                <Match when={state() === "off"}>
                  <Trans>
                    Turn {props.flag.name} off for everyone, testers included?
                  </Trans>
                </Match>
                <Match when={state() === "testers"}>
                  <Trans>
                    Limit {props.flag.name} to testers? Everyone else loses it
                    right away.
                  </Trans>
                </Match>
              </Switch>
            </Text>
            <Row gap="sm">
              <Button
                isDisabled={saving()}
                onPress={() => {
                  setPending();
                  edit({ state: state() });
                }}
              >
                <Trans>Confirm</Trans>
              </Button>
              <Button variant="text" onPress={() => setPending()}>
                <Trans>Cancel</Trans>
              </Button>
            </Row>
          </Column>
        )}
      </Show>

      <Column gap="xs">
        <Text class="label">
          <Show when={props.flag.permanent} fallback={<Trans>Testers</Trans>}>
            <Trans>Allowed users</Trans>
          </Show>
        </Text>
        <Show
          when={props.flag.testers.length}
          fallback={
            <Text class="body">
              <Show
                when={props.flag.permanent}
                fallback={<Trans>No testers yet.</Trans>}
              >
                <Trans>Nobody yet.</Trans>
              </Show>
            </Text>
          }
        >
          <For each={props.flag.testers}>
            {(id) => (
              <div class={personRow}>
                <Avatar
                  size={32}
                  src={client().users.get(id)?.avatarURL}
                  fallback={name(id)}
                />
                <span>{name(id)}</span>
                <IconButton
                  isDisabled={saving()}
                  onPress={() => edit({ remove_testers: [id] })}
                  use:floating={{
                    tooltip: {
                      placement: "top",
                      content: props.flag.permanent
                        ? t`Remove`
                        : t`Remove tester`,
                    },
                  }}
                >
                  <Symbol>close</Symbol>
                </IconButton>
              </div>
            )}
          </For>
        </Show>
        <Show
          when={picking()}
          fallback={
            <Row>
              <Button variant="tonal" onPress={() => setPicking(true)}>
                <Show
                  when={props.flag.permanent}
                  fallback={<Trans>Add tester</Trans>}
                >
                  <Trans>Add person</Trans>
                </Show>
              </Button>
            </Row>
          }
        >
          <TesterPicker
            testers={props.flag.testers}
            disabled={saving()}
            onPick={(id) => edit({ add_testers: [id] })}
            onClose={() => setPicking(false)}
          />
        </Show>
      </Column>

      <Show when={props.flag.history.length}>
        <Column gap="xs">
          <Text class="label">
            <Trans>Recent changes</Trans>
          </Text>
          <For each={[...props.flag.history].reverse().slice(0, 5)}>
            {(change) => <ChangeLine change={change} name={name} />}
          </For>
        </Column>
      </Show>
    </section>
  );
}

/**
 * Search people to add as testers
 */
function TesterPicker(props: {
  testers: string[];
  disabled: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const client = useClient();
  const [search, setSearch] = createSignal("");
  const [people, setPeople] = createSignal<User[]>(client().users.toList());

  // Member lists load lazily, so fetch them for everyone to be pickable
  onMount(() => {
    Promise.allSettled(
      client()
        .servers.toList()
        .map((server) => server.fetchMembers()),
    ).then(() => setPeople(client().users.toList()));
  });

  const matches = () => filterCandidates(people(), props.testers, search());

  return (
    <Column gap="xs">
      <Row align>
        <TextField
          autoFocus
          label={t`Search people`}
          value={search()}
          onInput={(event: InputEvent) =>
            setSearch((event.currentTarget as HTMLInputElement).value)
          }
          class={css({ flexGrow: 1 })}
        />
        <IconButton
          onPress={props.onClose}
          use:floating={{
            tooltip: { placement: "top", content: t`Done` },
          }}
        >
          <Symbol>check</Symbol>
        </IconButton>
      </Row>
      <For
        each={matches()}
        fallback={
          <Text class="body">
            <Trans>No one matches.</Trans>
          </Text>
        }
      >
        {(user) => (
          <button
            class={`${personRow} ${pickButton}`}
            disabled={props.disabled}
            onClick={() => props.onPick(user.id)}
          >
            <Avatar
              size={32}
              src={user.avatarURL}
              fallback={user.displayName}
            />
            <span>{user.displayName}</span>
            <Symbol>person_add</Symbol>
          </button>
        )}
      </For>
    </Column>
  );
}

/**
 * One line of a flag's history
 */
function ChangeLine(props: {
  change: FlagChange;
  name: (id: string) => string;
}) {
  const by = () => props.name(props.change.by);
  const when = () => dayjs(props.change.at).fromNow();
  const list = (ids?: string[]) => (ids ?? []).map(props.name).join(", ");

  return (
    <Text class="body">
      <Show when={props.change.state}>
        {(state) => (
          <Switch>
            <Match when={state() === "off"}>
              <Trans>{by()} turned it off</Trans>
            </Match>
            <Match when={state() === "testers"}>
              <Trans>{by()} limited it to testers</Trans>
            </Match>
            <Match when={state() === "everyone"}>
              <Trans>{by()} turned it on for everyone</Trans>
            </Match>
          </Switch>
        )}
      </Show>
      <Show when={props.change.added?.length}>
        {" "}
        <Trans>
          {by()} added {list(props.change.added)}
        </Trans>
      </Show>
      <Show when={props.change.removed?.length}>
        {" "}
        <Trans>
          {by()} removed {list(props.change.removed)}
        </Trans>
      </Show>{" "}
      <span class={css({ opacity: 0.6 })}>· {when()}</span>
    </Text>
  );
}
