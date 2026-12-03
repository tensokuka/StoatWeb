import { createEffect, onCleanup } from "solid-js";

import type { Message } from "stoat.js";

import { useClient } from ".";
import { marksOwnRead } from "./ownRead";

/**
 * Your own messages are never unread, whichever device sent them. The
 * server marks them read too, but its event arrives a moment after the
 * message, which would flash an unread dot in between.
 */
export function OwnMessagesRead() {
  const client = useClient();

  createEffect(() => {
    const c = client();

    const onMessage = (message: Message) => {
      const channel = message.channel;
      if (!channel) return;

      const readUpTo = c.channelUnreads.get(channel.id)?.lastMessageId;
      if (marksOwnRead(message.authorId, c.user?.id, message.id, readUpTo)) {
        // local only, the server records it itself
        channel.ack(message.id, false, true);
      }
    };

    c.on("messageCreate", onMessage);
    onCleanup(() => c.off("messageCreate", onMessage));
  });

  return null;
}
