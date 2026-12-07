// The main assistant's welcome on the phone (spec 49.2): the same card as
// on the computer, with the name sent through the sealed link.

import { WelcomeBody } from "../features/assistants/WelcomeBody";
import type { PhoneItem } from "../lib/protocol.gen";
import type { PhoneApi, PhoneState } from "./phoneApi";

type Notice = Extract<PhoneItem, { kind: "notice" }>;

/** Whether the item is the welcome. */
export function isWelcome(item: PhoneItem | undefined): boolean {
  return item?.kind === "notice" && item.code === "welcome";
}

/**
 * Whether the item is what Botloft asks the assistant once it has its name:
 * the daemon's own business, shown as one quiet line.
 */
export function followsWelcome(items: PhoneItem[], index: number): boolean {
  const item = items[index];
  return item?.kind === "bot_message" && item.from === "Botloft" && isWelcome(items[index - 1]);
}

export function PhoneWelcome({
  item,
  api,
  state,
}: {
  item: Notice;
  api: PhoneApi;
  state: PhoneState;
}) {
  const { convo } = state;
  const line = state.chats.find((one) => one.botId === convo?.botId);
  if (!convo || !line) {
    return null;
  }
  // Open while nothing came after it and nothing is on its way.
  const open =
    convo.items.at(-1)?.id === item.id && convo.pending.length === 0 && convo.live === "";
  return (
    <div className="self-stretch rounded-bubble border border-line bg-panel px-4 py-3.5">
      <WelcomeBody
        name={line.name}
        owner=""
        open={open}
        onName={(name) => api.meet(convo.botId, name)}
      />
    </div>
  );
}
