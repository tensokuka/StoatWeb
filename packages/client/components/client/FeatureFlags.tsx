import { JSX, Show, createEffect, on, onCleanup } from "solid-js";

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

  createEffect(
    on(
      () => client().user?.id,
      (userId) => userId && featureFlags.load(userId),
    ),
  );

  createEffect(() => {
    if (client().events.state() !== ConnectionState.Connected) return;

    apiRequest(client(), "GET", "/flags/@me")
      .then((response: unknown) => {
        const snapshot = parseSnapshot(response);
        if (snapshot) featureFlags.set(snapshot);
      })
      .catch(() => {
        // Keep the cached flags; retried on the next connection
      });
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
}) {
  return (
    <Show when={useFlag(props.flag)()} fallback={props.fallback}>
      {props.children}
    </Show>
  );
}
