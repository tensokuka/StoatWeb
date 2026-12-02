import { For, Match, Show, Switch } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery } from "@tanstack/solid-query";

import { useClient } from "@revolt/client";
import { tunesApi, tunesKeys } from "@revolt/client/tunes/api";
import { basket } from "@revolt/client/tunes/basket";
import { byType, canAdd } from "@revolt/client/tunes/logic";
import type { Release } from "@revolt/client/tunes/types";
import { useParams } from "@revolt/routing";
import { Button, CircularProgress } from "@revolt/ui";

import { ReleaseRow } from "./ReleaseRow";
import {
  EmptyState,
  ErrorMessage,
  PageBody,
  SectionTitle,
  TunesLayout,
  useCanRequest,
} from "./common";

/**
 * An artist's own releases by type, with "add everything new"
 */
export function ArtistPage() {
  const { t } = useLingui();
  const client = useClient();
  const params = useParams<{ id: string }>();
  const canRequest = useCanRequest();

  const query = useQuery(() => ({
    queryKey: tunesKeys.artist(params.id),
    queryFn: () => tunesApi(client()).artist(params.id),
    staleTime: 5 * 60_000,
    retry: false,
  }));

  const sectionTitle = (type: Release["type"]) =>
    ({
      album: t`Albums`,
      ep: t`EPs`,
      single: t`Singles`,
      compilation: t`Compilations`,
    })[type];

  const newOnes = (releases: Release[]) =>
    releases.filter((release) => canAdd(release.status));

  const allPicked = (releases: Release[]) =>
    newOnes(releases).every((release) => basket.has(release.collection_id));

  function toggleAll(releases: Release[]) {
    const fresh = newOnes(releases);
    if (allPicked(releases))
      basket.remove(fresh.map((release) => release.collection_id));
    else basket.add(fresh);
  }

  return (
    <TunesLayout back="/tunes" title={query.data?.artist.name ?? t`Artist`}>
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
            <Match when={query.data && !query.data.releases.length}>
              <EmptyState icon="album">
                <Trans>No releases found for this artist.</Trans>
              </EmptyState>
            </Match>
            <Match when={query.data}>
              <Show when={canRequest() && newOnes(query.data!.releases).length}>
                <Button
                  variant={allPicked(query.data!.releases) ? "tonal" : "filled"}
                  onPress={() => toggleAll(query.data!.releases)}
                >
                  <Show
                    when={allPicked(query.data!.releases)}
                    fallback={
                      <Trans>
                        Pick the whole discography (
                        {newOnes(query.data!.releases).length} new)
                      </Trans>
                    }
                  >
                    <Trans>Unpick the whole discography</Trans>
                  </Show>
                </Button>
              </Show>

              <For each={byType(query.data!.releases)}>
                {(group) => (
                  <>
                    <SectionTitle>
                      <span class="grow">{sectionTitle(group.type)}</span>
                      <Show
                        when={canRequest() && newOnes(group.releases).length}
                      >
                        <Button
                          variant="text"
                          size="xs"
                          onPress={() => toggleAll(group.releases)}
                        >
                          <Show
                            when={allPicked(group.releases)}
                            fallback={<Trans>Pick all</Trans>}
                          >
                            <Trans>Unpick all</Trans>
                          </Show>
                        </Button>
                      </Show>
                    </SectionTitle>
                    <For each={group.releases}>
                      {(release) => <ReleaseRow release={release} />}
                    </For>
                  </>
                )}
              </For>
            </Match>
          </Switch>
        </div>
      </PageBody>
    </TunesLayout>
  );
}
