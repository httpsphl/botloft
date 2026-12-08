// The made-up computer's answers on an agent's cards (spec 8.11), for the
// tests and the preview: a card answered comes back to the open chat with
// what was chosen, as the real computer sends it.

import type { ToPhone } from "../lib/protocol.gen";
import type { PhoneState } from "./phoneApi";
import type { Acted, CardChoice } from "./turnTalk";

export class FakeCardAct {
  /** The answer to the next press or form. */
  answer: Acted = { ok: true };

  constructor(
    private readonly get: () => PhoneState,
    private readonly receive: (message: ToPhone) => void,
    private readonly called: (method: string, args: unknown[]) => void,
    private readonly sendable: () => boolean,
  ) {}

  act = async (itemId: string, version: number, choice: CardChoice): Promise<Acted> => {
    this.called("actOnCard", [itemId, version, choice]);
    const convo = this.get().convo;
    if (!this.sendable() || !convo) {
      return { ok: false, reason: "offline" };
    }
    const item = convo.items.find((one) => one.id === itemId);
    if (this.answer.ok && item?.kind === "reply" && item.card) {
      const button =
        "button" in choice
          ? item.card.buttons.find((one) => one.id === choice.button)?.label
          : undefined;
      const answered = { ...(button ? { button } : {}), at: Date.now() };
      this.receive({
        t: "item",
        botId: convo.botId,
        conversationId: convo.conversationId,
        item: { ...item, card: { ...item.card, answered } },
      });
    }
    return this.answer;
  };
}
