// The owner's reactions on the phone (spec 28.12, 8.9): one emoji on a reply
// of the agent, as the computer says it is now.

import type { PhoneItem } from "../lib/protocol.gen";

/** `items` with the reaction on reply `itemId` set to `emoji`, or taken off. */
export function withReaction(
  items: PhoneItem[],
  itemId: string,
  emoji: string | null,
): PhoneItem[] {
  return items.map((item) => {
    if (item.kind !== "reply" || item.id !== itemId) {
      return item;
    }
    const { reaction: _, ...rest } = item;
    return emoji ? { ...rest, reaction: emoji } : rest;
  });
}
