import { createFormControl } from "solid-forms";
import { For, Show, createEffect, createSignal, on } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";

import { useClient } from "@revolt/client";
import { calendarApi } from "@revolt/client/calendar/api";
import { calendarKeys } from "@revolt/client/calendar/cache";
import { useModals } from "@revolt/modal";
import { CircularProgress, Column, Form2, MenuItem, Text } from "@revolt/ui";

import { ServerSettingsProps } from "../../ServerSettings";

/**
 * Server calendar settings: where event announcements are posted
 */
export function CalendarSettings(props: ServerSettingsProps) {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const query = useQuery(() => ({
    queryKey: calendarKeys.settings(props.server.id),
    queryFn: () => calendarApi(client()).settings(props.server.id),
  }));

  const control = createFormControl("none");
  const [saved, setSaved] = createSignal(false);

  // Show the stored choice once it loads
  createEffect(
    on(
      () => query.data?.events_channel,
      (channel) => control.setValue(channel ?? "none"),
    ),
  );

  // Save as soon as a different channel is picked
  createEffect(
    on(
      () => control.value,
      async (value) => {
        const current = query.data?.events_channel ?? "none";
        if (!query.data || value === current) return;

        setSaved(false);
        try {
          const settings = await calendarApi(client()).editSettings(
            props.server.id,
            value === "none" ? undefined : value,
          );
          queryClient.setQueryData(
            calendarKeys.settings(props.server.id),
            settings,
          );
          setSaved(true);
        } catch (error) {
          control.setValue(current);
          showError(error);
        }
      },
      { defer: true },
    ),
  );

  const channels = () =>
    props.server.channels.filter((channel) => channel.type === "TextChannel");

  return (
    <Column gap="lg">
      <Text class="label">
        <Trans>
          When someone creates an event, proposes dates, confirms or cancels
          one, a message with a link to it is posted here, as them. They need
          permission to send messages in the channel.
        </Trans>
      </Text>
      <Show when={!query.isPending} fallback={<CircularProgress />}>
        <Form2.Select label={t`Announcements channel`} control={control}>
          <MenuItem value="none">
            <Trans>Don't announce events</Trans>
          </MenuItem>
          <For each={channels()}>
            {(channel) => (
              <MenuItem value={channel.id}>#{channel.name}</MenuItem>
            )}
          </For>
        </Form2.Select>
        <div role="status">
          <Show when={saved()}>
            <Text class="label">
              <Trans>Saved.</Trans>
            </Text>
          </Show>
        </div>
      </Show>
    </Column>
  );
}
