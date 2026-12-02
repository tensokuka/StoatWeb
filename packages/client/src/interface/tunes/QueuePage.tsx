import {
  For,
  JSX,
  Match,
  Show,
  Switch,
  createMemo,
  createSignal,
} from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { useIsFlagAdmin } from "@revolt/client/flags";
import { tunesApi, tunesKeys } from "@revolt/client/tunes/api";
import {
  describeError,
  groupJobs,
  queueBusy,
} from "@revolt/client/tunes/logic";
import type { Job, JobList } from "@revolt/client/tunes/types";
import { useNavigate } from "@revolt/routing";
import { Button, CircularProgress, IconButton, useSnackbar } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import {
  Artwork,
  EmptyState,
  ErrorMessage,
  PageBody,
  Row,
  SectionTitle,
  StageChip,
  TunesLayout,
  useMayAct,
  useMe,
} from "./common";

const POLL_MS = 3000;

/**
 * The shared jobs list, polled while anything is moving
 */
export function useJobs() {
  const client = useClient();
  return useQuery(() => ({
    queryKey: tunesKeys.jobs,
    queryFn: () => tunesApi(client()).jobs({ limit: 300 }),
    refetchInterval: (query: { state: { data?: JobList } }) =>
      query.state.data && queueBusy(query.state.data.jobs) ? POLL_MS : false,
    retry: false,
  }));
}

/**
 * Queue: needs input, in progress, queued and recent jobs
 */
export function QueuePage() {
  const me = useMe();
  const admin = useIsFlagAdmin();
  const query = useJobs();

  const groups = createMemo(() => groupJobs(query.data?.jobs ?? [], me()));

  return (
    <TunesLayout tab="queue">
      <PageBody>
        <div class="inner">
          <Switch>
            <Match when={query.isPending}>
              <div style={{ display: "flex", "justify-content": "center" }}>
                <CircularProgress />
              </div>
            </Match>
            <Match when={query.isError}>
              <EmptyState icon="cloud_off">
                <ErrorMessage error={query.error} />
              </EmptyState>
            </Match>
            <Match when={query.data}>
              <Show when={query.data!.paused}>
                {(paused) => (
                  <PausedBanner reason={paused().reason} admin={admin()} />
                )}
              </Show>

              <Show
                when={query.data!.jobs.length}
                fallback={
                  <EmptyState icon="queue_music">
                    <Trans>Nothing has been added yet.</Trans>
                  </EmptyState>
                }
              >
                <Section
                  title={<Trans>Needs input</Trans>}
                  jobs={groups().needsInput}
                />
                <Section
                  title={<Trans>In progress</Trans>}
                  jobs={groups().running}
                />
                <Section title={<Trans>Queued</Trans>} jobs={groups().queued} />
                <Section title={<Trans>Recent</Trans>} jobs={groups().recent} />
              </Show>
            </Match>
          </Switch>
        </div>
      </PageBody>
    </TunesLayout>
  );
}

function Section(props: { title: JSX.Element; jobs: Job[] }) {
  return (
    <Show when={props.jobs.length}>
      <SectionTitle>{props.title}</SectionTitle>
      <For each={props.jobs}>{(job) => <JobRow job={job} />}</For>
    </Show>
  );
}

/**
 * Run a job action and refresh the list, reporting failures
 */
export function useJobAction() {
  const client = useClient();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const { t } = useLingui();
  const [busy, setBusy] = createSignal(false);

  async function run(
    action: (api: ReturnType<typeof tunesApi>) => Promise<unknown>,
  ) {
    setBusy(true);
    try {
      await action(tunesApi(client()));
      return true;
    } catch (error) {
      const described = describeError(error);
      snackbar.show({
        message:
          described.kind === "message"
            ? described.message
            : described.kind === "forbidden"
              ? t`Only whoever added it, or an admin, can do that.`
              : t`Music server offline. Try again in a bit.`,
      });
      return false;
    } finally {
      setBusy(false);
      queryClient.invalidateQueries({ queryKey: tunesKeys.all });
    }
  }

  return { run, busy };
}

function JobRow(props: { job: Job }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const mayAct = useMayAct();
  const { run, busy } = useJobAction();

  const open = () => navigate(`/tunes/jobs/${props.job.id}`);
  const finished = () =>
    ["done", "skipped", "failed", "cancelled"].includes(props.job.stage);

  return (
    <Row
      link
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget) open();
      }}
    >
      <Artwork release={props.job.apple} size={56} />
      <div class="text">
        <span class="title">{props.job.apple.title}</span>
        <span class="detail">
          {props.job.apple.artist} · {props.job.requested_by.name}
        </span>
        <div class="chips">
          <StageChip job={props.job} />
          <Show when={props.job.stage === "queued" && props.job.position}>
            <span class="detail">#{props.job.position}</span>
          </Show>
          <Show when={props.job.error}>
            <span class="detail">{props.job.error}</span>
          </Show>
        </div>
      </div>

      <Show when={mayAct(props.job)}>
        <Actions onClick={(e) => e.stopPropagation()}>
          <Switch>
            <Match when={props.job.stage === "needs_input"}>
              <Button size="sm" onPress={open}>
                <Trans>Answer</Trans>
              </Button>
            </Match>
            <Match when={props.job.stage === "failed"}>
              <IconButton
                aria-label={t`Retry`}
                isDisabled={busy()}
                onPress={() => run((api) => api.retry(props.job.id))}
              >
                <Symbol>refresh</Symbol>
              </IconButton>
            </Match>
            <Match when={props.job.stage === "queued"}>
              <IconButton
                aria-label={t`Cancel`}
                isDisabled={busy()}
                onPress={() => run((api) => api.cancel(props.job.id))}
              >
                <Symbol>close</Symbol>
              </IconButton>
            </Match>
          </Switch>
          <Show when={finished()}>
            <IconButton
              aria-label={t`Remove from the list`}
              isDisabled={busy()}
              onPress={() => run((api) => api.dismiss(props.job.id))}
            >
              <Symbol>delete</Symbol>
            </IconButton>
          </Show>
        </Actions>
      </Show>
    </Row>
  );
}

const Actions = styled("div", {
  base: { display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 },
});

function PausedBanner(props: { reason: string; admin: boolean }) {
  const { run, busy } = useJobAction();
  return (
    <Banner>
      <Symbol>pause_circle</Symbol>
      <div class="text">
        <strong>
          <Trans>Queue paused</Trans>
        </strong>
        <span>{props.reason}</span>
      </div>
      <Show when={props.admin}>
        <Button
          size="sm"
          isDisabled={busy()}
          onPress={() => run((api) => api.resume())}
        >
          <Trans>Resume</Trans>
        </Button>
      </Show>
    </Banner>
  );
}

const Banner = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-error-container)",
    color: "var(--md-sys-color-on-error-container)",

    "& .text": {
      flexGrow: 1,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      gap: "2px",
    },
  },
});
