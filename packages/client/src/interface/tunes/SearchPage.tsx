import { For, Match, Show, Switch, createSignal, onCleanup } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { keepPreviousData, useQuery } from "@tanstack/solid-query";

import { useClient } from "@revolt/client";
import { tunesApi, tunesKeys } from "@revolt/client/tunes/api";
import { useLocation, useNavigate } from "@revolt/routing";
import { CircularProgress, TextField } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { ReleaseRow } from "./ReleaseRow";
import {
  EmptyState,
  ErrorMessage,
  PageBody,
  Row,
  SectionTitle,
  TunesLayout,
} from "./common";

const MIN_LENGTH = 2;
const DEBOUNCE_MS = 400;

/**
 * Search Apple Music: artists, then releases
 */
export function SearchPage() {
  const { t } = useLingui();
  const client = useClient();
  const location = useLocation();
  const navigate = useNavigate();

  // The query lives in the URL, so coming back from an artist restores it
  const initial = new URLSearchParams(location.search).get("q") ?? "";
  const [text, setText] = createSignal(initial);
  const [term, setTerm] = createSignal(initial.trim());

  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  function onInput(value: string) {
    setText(value);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const next = value.trim();
      setTerm(next);
      navigate(next ? `/tunes?q=${encodeURIComponent(next)}` : "/tunes", {
        replace: true,
      });
    }, DEBOUNCE_MS);
  }

  const query = useQuery(() => ({
    queryKey: tunesKeys.search(term().toLowerCase()),
    queryFn: () => tunesApi(client()).search(term()),
    enabled: term().length >= MIN_LENGTH,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  }));

  return (
    <TunesLayout tab="search">
      <PageBody>
        <div class="inner">
          <TextField
            variant="outlined"
            type="search"
            label={t`Search Apple Music`}
            placeholder={t`Artist or album`}
            maxlength={200}
            autofocus={!initial}
            value={text()}
            onInput={(e) => onInput(e.currentTarget.value)}
          />

          <Switch>
            <Match when={term().length < MIN_LENGTH}>
              <EmptyState icon="library_music">
                <Trans>
                  Find an artist for their whole discography, or pick single
                  releases.
                </Trans>
              </EmptyState>
            </Match>
            <Match when={query.isError}>
              <EmptyState icon="cloud_off">
                <ErrorMessage error={query.error} />
              </EmptyState>
            </Match>
            <Match when={query.isPending}>
              <div style={{ display: "flex", "justify-content": "center" }}>
                <CircularProgress />
              </div>
            </Match>
            <Match
              when={
                query.data &&
                !query.data.artists.length &&
                !query.data.releases.length
              }
            >
              <EmptyState icon="search_off">
                <Trans>Nothing found for “{term()}”.</Trans>
              </EmptyState>
            </Match>
            <Match when={query.data}>
              <Show when={query.data!.artists.length}>
                <SectionTitle>
                  <Trans>Artists</Trans>
                </SectionTitle>
                <For each={query.data!.artists}>
                  {(artist) => (
                    <Row
                      link
                      role="link"
                      tabIndex={0}
                      onClick={() =>
                        navigate(`/tunes/artist/${artist.artist_id}`)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter")
                          navigate(`/tunes/artist/${artist.artist_id}`);
                      }}
                    >
                      <Symbol size={32}>person</Symbol>
                      <div class="text">
                        <span class="title">{artist.name}</span>
                        <span class="detail">
                          {[
                            artist.genre,
                            artist.library_count
                              ? t`${artist.library_count} in library`
                              : undefined,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      <Symbol>chevron_right</Symbol>
                    </Row>
                  )}
                </For>
              </Show>

              <Show when={query.data!.releases.length}>
                <SectionTitle>
                  <Trans>Releases</Trans>
                </SectionTitle>
                <For each={query.data!.releases}>
                  {(release) => <ReleaseRow release={release} showArtist />}
                </For>
              </Show>
            </Match>
          </Switch>
        </div>
      </PageBody>
    </TunesLayout>
  );
}
