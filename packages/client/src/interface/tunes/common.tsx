import { JSX, Match, Show, Switch, createEffect } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { useFlag, useIsFlagAdmin } from "@revolt/client/flags";
import { basket } from "@revolt/client/tunes/basket";
import { artworkUrl, describeError } from "@revolt/client/tunes/logic";
import type {
  Job,
  JobStage,
  LibraryStatus,
  Release,
  ReleaseType,
} from "@revolt/client/tunes/types";
import { useNavigate } from "@revolt/routing";
import { Button, Header, IconButton, main } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { HeaderIcon } from "../common/CommonHeader";

import { BasketBar } from "./Basket";

/**
 * The signed-in user's id
 */
export function useMe() {
  const client = useClient();
  return () => client().user?.id;
}

/**
 * Whether the user may add releases and act on jobs: `tunes_requests`,
 * which only counts together with `tunes`
 */
export function useCanRequest() {
  const tunes = useFlag("tunes");
  const requests = useFlag("tunes_requests");
  return () => tunes() && requests();
}

/**
 * Whether the user may act on a job: whoever added it, or a flag admin
 */
export function useMayAct() {
  const me = useMe();
  const canRequest = useCanRequest();
  const admin = useIsFlagAdmin();
  return (job: Job) =>
    canRequest() && (admin() || job.requested_by.id === me());
}

/**
 * Page frame: header with the Search / Queue tabs (or a back button), the
 * scrolling body, and the basket bar for people who can add music
 */
export function TunesLayout(props: {
  tab?: "search" | "queue";
  title?: JSX.Element;
  back?: string;
  children: JSX.Element;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const me = useMe();
  const canRequest = useCanRequest();

  createEffect(() => {
    const id = me();
    if (id) basket.use(id);
  });

  return (
    <div class={main()} style={{ "padding-inline": 0, position: "relative" }}>
      <Header placement="primary">
        <Show
          when={props.back}
          fallback={
            <HeaderIcon>
              <Symbol>music_note</Symbol>
            </HeaderIcon>
          }
        >
          <IconButton
            aria-label={t`Back`}
            onPress={() => navigate(props.back!)}
          >
            <Symbol>arrow_back</Symbol>
          </IconButton>
        </Show>
        <Title>{props.title ?? <Trans>Tunes</Trans>}</Title>
        <Show when={props.tab}>
          <Tabs role="tablist">
            <Button
              group="connected-start"
              groupActive={props.tab === "search"}
              size="sm"
              role="tab"
              aria-selected={props.tab === "search"}
              onPress={() => navigate("/tunes")}
            >
              <Trans>Search</Trans>
            </Button>
            <Button
              group="connected-end"
              groupActive={props.tab === "queue"}
              size="sm"
              role="tab"
              aria-selected={props.tab === "queue"}
              onPress={() => navigate("/tunes/queue")}
            >
              <Trans>Queue</Trans>
            </Button>
          </Tabs>
        </Show>
      </Header>

      {props.children}

      <Show when={canRequest()}>
        <BasketBar />
      </Show>
    </div>
  );
}

const Title = styled("div", {
  base: {
    flexGrow: 1,
    minWidth: 0,
    fontWeight: 600,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

const Tabs = styled("div", {
  base: { display: "flex", flexShrink: 0 },
});

/**
 * Scrolling page body with a readable width. Bottom padding keeps the last
 * row clear of the basket bar.
 */
export const PageBody = styled("div", {
  base: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: "auto",
    paddingBlock: "var(--gap-md) 120px",
    paddingInline: "var(--gap-md)",

    "& > .inner": {
      maxWidth: "760px",
      marginInline: "auto",
      display: "flex",
      flexDirection: "column",
      gap: "var(--gap-sm)",
    },
  },
});

export const SectionTitle = styled("h2", {
  base: {
    margin: "var(--gap-lg) 0 var(--gap-xs)",
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-sm)",
    fontSize: "13px",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--md-sys-color-primary)",

    "& .grow": { flexGrow: 1 },
  },
});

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
    whiteSpace: "nowrap",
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
      tertiary: {
        background: "var(--md-sys-color-tertiary-container)",
        color: "var(--md-sys-color-on-tertiary-container)",
      },
      error: {
        background: "var(--md-sys-color-error-container)",
        color: "var(--md-sys-color-on-error-container)",
      },
    },
  },
  defaultVariants: { tone: "neutral" },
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
 * A failed Tunes request, in words
 */
export function ErrorMessage(props: { error: unknown }) {
  const error = () => describeError(props.error);
  return (
    <Switch>
      <Match when={error().kind === "offline"}>
        <Trans>Music server offline. Try again in a bit.</Trans>
      </Match>
      <Match when={error().kind === "rate_limited"}>
        <Trans>
          Too many searches at once. Try again in{" "}
          {(error() as { retryAfter: number }).retryAfter} s.
        </Trans>
      </Match>
      <Match when={error().kind === "apple"}>
        <Trans>Apple Music isn't answering. Try again in a bit.</Trans>
      </Match>
      <Match when={error().kind === "not_found"}>
        <Trans>Not found.</Trans>
      </Match>
      <Match when={error().kind === "forbidden"}>
        <Trans>Only whoever added it, or an admin, can do that.</Trans>
      </Match>
      <Match when={error().kind === "message"}>
        {(error() as { message: string }).message}
      </Match>
    </Switch>
  );
}

/**
 * Square cover art
 */
export function Artwork(props: {
  release: Pick<Release, "artwork">;
  size: number;
}) {
  return (
    <Cover style={{ width: `${props.size}px`, height: `${props.size}px` }}>
      <Show
        when={artworkUrl(props.release, props.size * 2)}
        fallback={<Symbol>album</Symbol>}
      >
        {(src) => <img src={src()} alt="" loading="lazy" />}
      </Show>
    </Cover>
  );
}

const Cover = styled("div", {
  base: {
    flexShrink: 0,
    borderRadius: "var(--borderRadius-md)",
    overflow: "hidden",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "var(--md-sys-color-surface-container-high)",
    color: "var(--md-sys-color-on-surface-variant)",

    "& img": { width: "100%", height: "100%", objectFit: "cover" },
  },
});

export function useTypeLabel() {
  const { t } = useLingui();
  return (type: ReleaseType) =>
    ({
      album: t`Album`,
      ep: t`EP`,
      single: t`Single`,
      compilation: t`Compilation`,
    })[type];
}

/**
 * "Album · 2016 · 7 tracks"
 */
export function useReleaseDetail() {
  const { t } = useLingui();
  const typeLabel = useTypeLabel();
  return (release: Pick<Release, "type" | "year" | "track_count">) =>
    [
      typeLabel(release.type),
      release.year,
      release.track_count === 1 ? t`1 track` : t`${release.track_count} tracks`,
    ]
      .filter(Boolean)
      .join(" · ");
}

/**
 * Library badge on a release
 */
export function StatusChip(props: { status: LibraryStatus | undefined }) {
  return (
    <Switch>
      <Match when={props.status === "in_library"}>
        <Chip tone="primary">
          <Trans>In library</Trans>
        </Chip>
      </Match>
      <Match when={props.status === "likely"}>
        <Chip tone="tertiary">
          <Trans>Other edition in library</Trans>
        </Chip>
      </Match>
      <Match when={props.status === "queued"}>
        <Chip>
          <Trans>Queued</Trans>
        </Chip>
      </Match>
    </Switch>
  );
}

export function useStageLabel() {
  const { t } = useLingui();
  return (stage: JobStage) =>
    ({
      queued: t`Queued`,
      downloading: t`Downloading`,
      matching: t`Matching`,
      needs_input: t`Needs input`,
      done: t`Added`,
      skipped: t`Skipped`,
      failed: t`Failed`,
      cancelled: t`Cancelled`,
    })[stage];
}

/**
 * Stage of a job as a chip
 */
export function StageChip(props: { job: Job }) {
  const label = useStageLabel();
  const tone = () => {
    switch (props.job.stage) {
      case "done":
        return "primary" as const;
      case "needs_input":
        return "tertiary" as const;
      case "failed":
        return "error" as const;
      default:
        return "neutral" as const;
    }
  };

  return (
    <Chip tone={tone()}>
      {label(props.job.stage)}
      <Show when={props.job.stage === "downloading" && props.job.progress}>
        {" "}
        {props.job.progress}
      </Show>
    </Chip>
  );
}

/**
 * A row with artwork, two lines of text and something on the right
 */
export const Row = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    padding: "var(--gap-sm)",
    minHeight: "64px",
    borderRadius: "var(--borderRadius-lg)",
    color: "var(--md-sys-color-on-surface)",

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
      fontSize: "13px",
      color: "var(--md-sys-color-on-surface-variant)",
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    "& .chips": {
      display: "flex",
      flexWrap: "wrap",
      gap: "4px",
      marginTop: "2px",
    },
    "& .chips:empty": { display: "none" },
  },
  variants: {
    link: {
      true: {
        cursor: "pointer",
        "&:hover": { background: "var(--md-sys-color-surface-container)" },
        "&:focus-visible": {
          outline: "2px solid var(--md-sys-color-primary)",
        },
      },
    },
  },
});
