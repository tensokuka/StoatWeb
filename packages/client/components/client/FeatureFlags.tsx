import { JSX, Show, createEffect, onCleanup } from "solid-js";

import { ConnectionState } from "stoat.js";

import { useClient } from ".";
import {
  FeatureFlagKey,
  featureFlags,
  flagsFromEvent,
  parseSnapshot,
  useFlag,
} from "./flags";
import { apiRequest } from "./request";

/**
 * Keeps the current user's feature flags up to date: cached flags on
 * startup, a fresh copy on every connection, and live changes from the
 * server in between
 */
export function FeatureFlagsSync() {
  const client = useClient();

  createEffect(() => {
    // `client().user` isn't reactive by itself; the connection state is, and
    // the user is set by the time it changes. So the cached flags are loaded
    // here too, always before the server's answer can land.
    const connected = client().events.state() === ConnectionState.Connected;
    const userId = client().user?.id;
    if (userId) featureFlags.load(userId);
    if (!userId || !connected) return;

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
      stopped = true;
      clearTimeout(timer);
    });

    // A failure (e.g. rate limited while the app starts) is retried a few
    // times, rather than leaving features hidden until the next reconnect
    const fetchFlags = (attempt: number) =>
      apiRequest(client(), "GET", "/flags/@me")
        .then((response: unknown) => {
          const snapshot = parseSnapshot(response);
          if (snapshot && !stopped) featureFlags.set(snapshot);
        })
        .catch(() => {
          if (!stopped && attempt < 4) {
            timer = setTimeout(
              () => fetchFlags(attempt + 1),
              2000 * 2 ** attempt,
            );
          }
        });

    fetchFlags(0);
  });

  createEffect(() => {
    const events = client().events;
    const onEvent = (event: unknown) => {
      const flags = flagsFromEvent(event);
      if (flags) featureFlags.setFlags(flags);
    };

    events.on("event", onEvent as never);
    onCleanup(() => events.off("event", onEvent as never));
  });

  return null;
}

/**
 * Render children only while a feature flag is on for the current user
 */
export function Flagged(props: {
  flag: FeatureFlagKey;
  children: JSX.Element;
  fallback?: JSX.Element;
  /**
   * Hold off on the fallback until the flags are known, e.g. so a page
   * opened by link isn't redirected away before they load
   */
  waitUntilKnown?: boolean;
}) {
  return (
    <Show
      when={useFlag(props.flag)()}
      fallback={
        <Show when={!props.waitUntilKnown || featureFlags.known()}>
          {props.fallback}
        </Show>
      }
    >
      {props.children}
    </Show>
  );
}
