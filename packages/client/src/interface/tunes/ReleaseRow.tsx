import { Show } from "solid-js";

import { useLingui } from "@lingui/solid/macro";

import { basket } from "@revolt/client/tunes/basket";
import { canAdd } from "@revolt/client/tunes/logic";
import type { Release } from "@revolt/client/tunes/types";
import { IconButton } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import {
  Artwork,
  Chip,
  Row,
  StatusChip,
  useCanRequest,
  useReleaseDetail,
} from "./common";

/**
 * One release with its library badge and a basket toggle
 */
export function ReleaseRow(props: { release: Release; showArtist?: boolean }) {
  const { t } = useLingui();
  const canRequest = useCanRequest();
  const detail = useReleaseDetail();

  const picked = () => basket.has(props.release.collection_id);
  const addable = () => canAdd(props.release.status);

  function toggle() {
    if (picked()) basket.remove([props.release.collection_id]);
    else basket.add([props.release]);
  }

  return (
    <Row>
      <Artwork release={props.release} size={56} />
      <div class="text">
        <span class="title">{props.release.title}</span>
        <Show when={props.showArtist}>
          <span class="detail">{props.release.artist}</span>
        </Show>
        <span class="detail">{detail(props.release)}</span>
        <div class="chips">
          <StatusChip status={props.release.status} />
          <Show when={props.release.explicit}>
            <Chip>E</Chip>
          </Show>
        </div>
      </div>
      <Show when={canRequest() && addable()}>
        <IconButton
          variant={picked() ? "filled" : "tonal"}
          isDisabled={!picked() && basket.full()}
          aria-pressed={picked()}
          aria-label={
            picked()
              ? t`Remove ${props.release.title} from your picks`
              : t`Add ${props.release.title} to your picks`
          }
          onPress={toggle}
        >
          <Symbol>{picked() ? "check" : "add"}</Symbol>
        </IconButton>
      </Show>
    </Row>
  );
}
