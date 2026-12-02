import { For, Match, Show, Switch, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { useIsFlagAdmin } from "@revolt/client/flags";
import { tunesApi, tunesKeys } from "@revolt/client/tunes/api";
import {
  OPEN_STAGES,
  RUNNING_STAGES,
  formatMatch,
  parseMbid,
} from "@revolt/client/tunes/logic";
import type { Answer, Candidate, Job } from "@revolt/client/tunes/types";
import { useParams } from "@revolt/routing";
import { Button, CircularProgress, TextField } from "@revolt/ui";

import { useJobAction } from "./QueuePage";
import {
  Artwork,
  Chip,
  EmptyState,
  ErrorMessage,
  PageBody,
  SectionTitle,
  StageChip,
  TunesLayout,
  useMayAct,
  useReleaseDetail,
} from "./common";

const POLL_MS = 3000;

/**
 * One job: its status, and the beets prompt while it needs input
 */
export function JobPage() {
  const { t } = useLingui();
  const client = useClient();
  const params = useParams<{ id: string }>();

  const query = useQuery(() => ({
    queryKey: tunesKeys.job(params.id),
    queryFn: () => tunesApi(client()).job(params.id),
    refetchInterval: (q: { state: { data?: Job } }) =>
      q.state.data &&
      (q.state.data.stage === "queued" ||
        RUNNING_STAGES.includes(q.state.data.stage))
        ? POLL_MS
        : false,
    retry: false,
  }));

  return (
    <TunesLayout back="/tunes/queue" title={query.data?.apple.title ?? t`Job`}>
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
              <JobDetails job={query.data!} />
            </Match>
          </Switch>
        </div>
      </PageBody>
    </TunesLayout>
  );
}

function JobDetails(props: { job: Job }) {
  const { t } = useLingui();
  const admin = useIsFlagAdmin();
  const mayAct = useMayAct();
  const detail = useReleaseDetail();
  const { run, busy } = useJobAction();

  const job = () => props.job;

  return (
    <>
      <Summary>
        <Artwork release={job().apple} size={96} />
        <div class="text">
          <span class="title">{job().apple.title}</span>
          <span class="detail">{job().apple.artist}</span>
          <span class="detail">{detail(job().apple)}</span>
          <span class="detail">
            <Trans>Added by {job().requested_by.name}</Trans>
          </span>
          <div class="chips">
            <StageChip job={job()} />
            <Show when={job().stage === "queued" && job().position}>
              <Chip>
                <Trans>#{job().position} in the queue</Trans>
              </Chip>
            </Show>
          </div>
        </div>
      </Summary>

      <Show when={job().error}>
        <Notice tone="error">{job().error}</Notice>
      </Show>

      <Show when={admin() && job().error_detail}>
        <Details>
          <summary>
            <Trans>Details</Trans>
          </summary>
          <pre>{job().error_detail}</pre>
        </Details>
      </Show>

      <Switch>
        <Match when={job().stage === "needs_input" && mayAct(job())}>
          <Resolve job={job()} />
        </Match>
        <Match when={job().stage === "needs_input"}>
          <Notice>
            <Trans>
              beets isn't sure which release this is. Waiting for{" "}
              {job().requested_by.name} to answer.
            </Trans>
          </Notice>
        </Match>
        <Match when={job().stage === "done"}>
          <Notice tone="primary">
            <Show
              when={job().result?.as_is}
              fallback={<Trans>Added to the library.</Trans>}
            >
              <Trans>Added to the library with Apple's tags.</Trans>
            </Show>
            <Show when={job().result?.mb_release_id}>
              {" "}
              <a
                href={`https://musicbrainz.org/release/${job().result!.mb_release_id}`}
                target="_blank"
                rel="noreferrer"
              >
                <Trans>MusicBrainz release</Trans>
              </a>
            </Show>
          </Notice>
        </Match>
        <Match when={job().stage === "skipped"}>
          <Notice>
            <Show
              when={job().result?.reason === "duplicate"}
              fallback={<Trans>Skipped.</Trans>}
            >
              <Trans>Skipped: it's already in the library.</Trans>
            </Show>
          </Notice>
        </Match>
        <Match when={job().stage === "matching"}>
          <Notice>
            <Trans>Matching with MusicBrainz…</Trans>
          </Notice>
        </Match>
      </Switch>

      <Show when={mayAct(job())}>
        <Row>
          <Show when={job().stage === "failed"}>
            <Button
              isDisabled={busy()}
              onPress={() => run((api) => api.retry(job().id))}
            >
              <Trans>Retry</Trans>
            </Button>
          </Show>
          <Show when={job().stage === "queued"}>
            <Button
              variant="tonal"
              isDisabled={busy()}
              onPress={() => run((api) => api.cancel(job().id))}
            >
              <Trans>Cancel</Trans>
            </Button>
          </Show>
        </Row>
      </Show>

      <Show when={!OPEN_STAGES.includes(job().stage)}>
        <a
          href={job().apple.url}
          target="_blank"
          rel="noreferrer"
          class="detail"
        >
          {t`Open in Apple Music`}
        </a>
      </Show>
    </>
  );
}

/**
 * The beets prompt: paste a MusicBrainz link, pick a candidate, search again,
 * import as-is or skip
 */
function Resolve(props: { job: Job }) {
  const { t } = useLingui();
  const { run, busy } = useJobAction();

  const [link, setLink] = createSignal("");
  const [linkError, setLinkError] = createSignal(false);
  const [artist, setArtist] = createSignal(
    props.job.current?.artist ?? props.job.apple.artist,
  );
  const [album, setAlbum] = createSignal(
    props.job.current?.album ?? props.job.apple.title,
  );
  const [confirmSkip, setConfirmSkip] = createSignal(false);

  const ours = () =>
    props.job.current?.track_count ?? props.job.apple.track_count;
  const answer = (value: Answer) =>
    run((api) => api.answer(props.job.id, value));

  const searchUrl = () =>
    `https://musicbrainz.org/search?type=release&query=${encodeURIComponent(
      `${props.job.apple.title} ${props.job.apple.artist}`,
    )}`;

  function submitLink() {
    const mbid = parseMbid(link());
    setLinkError(!mbid);
    if (mbid) answer({ kind: "mbid", value: mbid });
  }

  return (
    <>
      <Notice tone="tertiary">
        <Show
          when={props.job.candidates?.length}
          fallback={
            <Trans>
              beets found no match for these {ours()} tracks. Paste the right
              MusicBrainz release, or choose what to do below.
            </Trans>
          }
        >
          <Trans>
            beets isn't sure which release this is. Its best guess is{" "}
            {formatMatch(props.job.top_match)}. Pick the right one.
          </Trans>
        </Show>
      </Notice>

      <SectionTitle>
        <Trans>MusicBrainz link</Trans>
      </SectionTitle>
      <Card>
        <span class="detail">
          <Trans>
            The right release often isn't in beets' list. Find it on{" "}
            <a href={searchUrl()} target="_blank" rel="noreferrer">
              MusicBrainz
            </a>{" "}
            (the release with {ours()} tracks) and paste its link here.
          </Trans>
        </span>
        <form
          class="inline"
          onSubmit={(e) => {
            e.preventDefault();
            submitLink();
          }}
        >
          <TextField
            variant="outlined"
            label={t`Release link or ID`}
            placeholder="https://musicbrainz.org/release/…"
            value={link()}
            onInput={(e) => {
              setLink(e.currentTarget.value);
              setLinkError(false);
            }}
          />
          <Button type="submit" isDisabled={busy() || !link().trim()}>
            <Trans>Use</Trans>
          </Button>
        </form>
        <Show when={linkError()}>
          <span class="error">
            <Trans>
              That isn't a MusicBrainz release link. It should look like
              musicbrainz.org/release/…
            </Trans>
          </span>
        </Show>
      </Card>

      <Show when={props.job.candidates?.length}>
        <SectionTitle>
          <Trans>beets' candidates</Trans>
        </SectionTitle>
        <For each={props.job.candidates!}>
          {(candidate) => (
            <CandidateCard
              candidate={candidate}
              ours={ours()}
              busy={busy()}
              onUse={() =>
                answer({ kind: "candidate", value: candidate.mb_release_id })
              }
            />
          )}
        </For>
      </Show>

      <SectionTitle>
        <Trans>Search again</Trans>
      </SectionTitle>
      <Card>
        <form
          class="fields"
          onSubmit={(e) => {
            e.preventDefault();
            if (artist().trim() && album().trim())
              answer({
                kind: "search",
                artist: artist().trim(),
                album: album().trim(),
              });
          }}
        >
          <TextField
            variant="outlined"
            label={t`Artist`}
            value={artist()}
            onInput={(e) => setArtist(e.currentTarget.value)}
          />
          <TextField
            variant="outlined"
            label={t`Album`}
            value={album()}
            onInput={(e) => setAlbum(e.currentTarget.value)}
          />
          <div>
            <Button
              type="submit"
              variant="tonal"
              isDisabled={busy() || !artist().trim() || !album().trim()}
            >
              <Trans>Search</Trans>
            </Button>
          </div>
        </form>
      </Card>

      <SectionTitle>
        <Trans>Or</Trans>
      </SectionTitle>
      <Card>
        <span class="detail">
          <Trans>
            Import as-is keeps Apple's tags without MusicBrainz data. Skip drops
            the download.
          </Trans>
        </span>
        <Row>
          <Button
            variant="tonal"
            isDisabled={busy()}
            onPress={() => answer({ kind: "asis" })}
          >
            <Trans>Import as-is</Trans>
          </Button>
          <Show
            when={confirmSkip()}
            fallback={
              <Button
                variant="text"
                isDisabled={busy()}
                onPress={() => setConfirmSkip(true)}
              >
                <Trans>Skip</Trans>
              </Button>
            }
          >
            <Button
              isDisabled={busy()}
              onPress={() => answer({ kind: "skip" })}
            >
              <Trans>Skip and delete the download</Trans>
            </Button>
            <Button variant="text" onPress={() => setConfirmSkip(false)}>
              <Trans>Keep</Trans>
            </Button>
          </Show>
        </Row>
      </Card>
    </>
  );
}

function usePenaltyLabel() {
  const { t } = useLingui();
  return (key: string) =>
    ({
      missing_tracks: t`Missing tracks`,
      unmatched_tracks: t`Extra tracks`,
      tracks: t`Tracks differ`,
      year: t`Year`,
      artist: t`Artist`,
      album: t`Title`,
      country: t`Country`,
      label: t`Label`,
      media: t`Format`,
      mediums: t`Disc count`,
      catalognum: t`Catalog number`,
      albumdisambig: t`Edition`,
    })[key] ?? key.replaceAll("_", " ");
}

function CandidateCard(props: {
  candidate: Candidate;
  ours: number;
  busy: boolean;
  onUse: () => void;
}) {
  const penalty = usePenaltyLabel();
  const c = () => props.candidate;

  return (
    <Card>
      <div class="head">
        <div class="text">
          <span class="title">{c().title}</span>
          <span class="detail">{c().artist}</span>
          <span class="detail">
            {[c().year, c().country, c().label, c().format]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <Score>{formatMatch(c().match)}</Score>
      </div>
      <div class="chips">
        <Chip tone={c().track_count === props.ours ? "primary" : "error"}>
          <Trans>
            {c().track_count} of {props.ours} tracks
          </Trans>
        </Chip>
        <For each={c().penalties.filter((key) => key !== "tracks")}>
          {(key) => <Chip>{penalty(key)}</Chip>}
        </For>
      </div>
      <Row>
        <Button size="sm" isDisabled={props.busy} onPress={props.onUse}>
          <Trans>Use this</Trans>
        </Button>
        <Show when={c().url}>
          <a href={c().url!} target="_blank" rel="noreferrer">
            <Trans>View on MusicBrainz</Trans>
          </a>
        </Show>
      </Row>
    </Card>
  );
}

const Summary = styled("div", {
  base: {
    color: "var(--md-sys-color-on-surface)",
    display: "flex",
    gap: "var(--gap-md)",
    alignItems: "center",

    "& .text": {
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      gap: "2px",
    },
    "& .title": { fontSize: "18px", fontWeight: 700 },
    "& .detail": {
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .chips": {
      display: "flex",
      flexWrap: "wrap",
      gap: "4px",
      marginTop: "4px",
    },
  },
});

const Notice = styled("div", {
  base: {
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-surface-container)",
    color: "var(--md-sys-color-on-surface)",
    "& a": { color: "inherit", textDecoration: "underline" },
  },
  variants: {
    tone: {
      error: {
        background: "var(--md-sys-color-error-container)",
        color: "var(--md-sys-color-on-error-container)",
      },
      primary: {
        background: "var(--md-sys-color-primary-container)",
        color: "var(--md-sys-color-on-primary-container)",
      },
      tertiary: {
        background: "var(--md-sys-color-tertiary-container)",
        color: "var(--md-sys-color-on-tertiary-container)",
      },
    },
  },
});

const Details = styled("details", {
  base: {
    fontSize: "13px",
    "& summary": { cursor: "pointer", paddingBlock: "4px" },
    "& pre": {
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
      maxHeight: "240px",
      overflowY: "auto",
      padding: "var(--gap-sm)",
      borderRadius: "var(--borderRadius-md)",
      background: "var(--md-sys-color-surface-container)",
    },
  },
});

const Card = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-sm)",
    padding: "var(--gap-md)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-surface-container)",
    color: "var(--md-sys-color-on-surface)",

    "& a": { color: "var(--md-sys-color-primary)" },
    "& .head": { display: "flex", gap: "var(--gap-md)", alignItems: "start" },
    "& .text": {
      flexGrow: 1,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      gap: "2px",
    },
    "& .title": { fontWeight: 600, fontSize: "15px" },
    "& .detail": {
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
    },
    "& .chips": { display: "flex", flexWrap: "wrap", gap: "4px" },
    "& .error": {
      fontSize: "13px",
      color: "var(--md-sys-color-error)",
    },
    "& .inline": {
      display: "flex",
      gap: "var(--gap-sm)",
      alignItems: "center",
      "& > :first-child": { flexGrow: 1, minWidth: 0 },
    },
    "& .fields": {
      display: "flex",
      flexDirection: "column",
      gap: "var(--gap-sm)",
    },
  },
});

const Score = styled("span", {
  base: {
    flexShrink: 0,
    fontSize: "20px",
    fontWeight: 700,
    fontVariantNumeric: "tabular-nums",
  },
});

const Row = styled("div", {
  base: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "var(--gap-sm)",
    "&:empty": { display: "none" },
  },
});
