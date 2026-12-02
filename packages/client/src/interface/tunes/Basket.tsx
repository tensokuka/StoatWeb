import { For, Show, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQueryClient } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { tunesApi, tunesKeys } from "@revolt/client/tunes/api";
import { basket } from "@revolt/client/tunes/basket";
import { describeError } from "@revolt/client/tunes/logic";
import type { CreateResult } from "@revolt/client/tunes/types";
import { useNavigate } from "@revolt/routing";
import { Button, IconButton, useSnackbar } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { Artwork } from "./common";

/**
 * Bottom bar with what's picked, a review list, and "Add to library"
 */
export function BasketBar() {
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();

  const [open, setOpen] = createSignal(false);
  const [sending, setSending] = createSignal(false);

  const count = () => basket.items().length;

  function summary(result: CreateResult) {
    const added = result.created.length;
    const known = result.rejected.filter(
      (r) => r.reason === "in_library" || r.reason === "already_queued",
    ).length;
    const other = result.rejected.length - known;

    const parts = [
      added === 1
        ? t`1 release added to the queue`
        : t`${added} releases added to the queue`,
    ];
    if (known) parts.push(t`${known} already in the library or queue`);
    if (other) parts.push(t`${other} couldn't be added`);
    return parts.join(" · ");
  }

  async function submit() {
    const ids = basket.items().map((item) => item.collection_id);
    if (!ids.length) return;

    setSending(true);
    try {
      const result = await tunesApi(client()).add(ids);

      // Keep only what may work later (the per-person limit of open jobs)
      const retryable = new Set(
        result.rejected
          .filter((r) => r.reason === "too_many_open_jobs")
          .map((r) => r.collection_id),
      );
      basket.remove(ids.filter((id) => !retryable.has(id)));
      setOpen(false);

      snackbar.show({ message: summary(result) });
      queryClient.invalidateQueries({ queryKey: tunesKeys.all });
      if (result.created.length) navigate("/tunes/queue");
    } catch (error) {
      const described = describeError(error);
      snackbar.show({
        message:
          described.kind === "offline"
            ? t`Music server offline. Your picks are kept.`
            : described.kind === "message"
              ? described.message
              : t`Couldn't add these. Your picks are kept.`,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <Show when={count()}>
      <Dock>
        <Panel>
          <Show when={open()}>
            <List>
              <For each={basket.items()}>
                {(item) => (
                  <div class="item">
                    <Artwork release={item} size={40} />
                    <div class="text">
                      <span class="title">{item.title}</span>
                      <span class="detail">{item.artist}</span>
                    </div>
                    <IconButton
                      aria-label={t`Remove ${item.title}`}
                      onPress={() => basket.remove([item.collection_id])}
                    >
                      <Symbol>close</Symbol>
                    </IconButton>
                  </div>
                )}
              </For>
              <div class="actions">
                <Button
                  variant="text"
                  size="sm"
                  onPress={() => {
                    basket.clear();
                    setOpen(false);
                  }}
                >
                  <Trans>Clear all</Trans>
                </Button>
              </div>
            </List>
          </Show>

          <Bar>
            <button
              type="button"
              class="count"
              aria-expanded={open()}
              onClick={() => setOpen((value) => !value)}
            >
              <Symbol>{open() ? "expand_more" : "expand_less"}</Symbol>
              <span>
                {count() === 1 ? t`1 release` : t`${count()} releases`}
              </span>
            </button>
            <Button isDisabled={sending()} onPress={submit}>
              <Trans>Add to library</Trans>
            </Button>
          </Bar>
        </Panel>
      </Dock>
    </Show>
  );
}

const Dock = styled("div", {
  base: {
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    zIndex: 2,
    paddingInline: "var(--gap-md)",
    paddingBottom: "calc(var(--gap-md) + env(safe-area-inset-bottom, 0px))",
    pointerEvents: "none",
  },
});

const Panel = styled("div", {
  base: {
    pointerEvents: "auto",
    maxWidth: "760px",
    marginInline: "auto",
    borderRadius: "var(--borderRadius-xl, 20px)",
    background: "var(--md-sys-color-surface-container-highest)",
    color: "var(--md-sys-color-on-surface)",
    boxShadow: "0 4px 16px rgba(0, 0, 0, 0.25)",
    overflow: "hidden",
  },
});

const Bar = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    padding: "var(--gap-sm) var(--gap-sm) var(--gap-sm) var(--gap-md)",

    "& .count": {
      all: "unset",
      cursor: "pointer",
      flexGrow: 1,
      minWidth: 0,
      minHeight: "44px",
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-sm)",
      fontWeight: 600,
    },
    "& .count:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
      borderRadius: "var(--borderRadius-md)",
    },
  },
});

const List = styled("div", {
  base: {
    maxHeight: "min(50vh, 420px)",
    overflowY: "auto",
    padding: "var(--gap-sm)",
    borderBottom: "1px solid var(--md-sys-color-outline-variant)",

    "& .item": {
      display: "flex",
      alignItems: "center",
      gap: "var(--gap-md)",
      padding: "4px var(--gap-sm)",
    },
    "& .text": {
      flexGrow: 1,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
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
    "& .actions": { display: "flex", justifyContent: "flex-end" },
  },
});
