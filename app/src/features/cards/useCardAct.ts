// The owner answering one version of a card or document (spec 8.11):
// `chat.act` with a button or the form, and the answer to the version on
// screen, once there is one.

import { useState } from "react";
import { useT } from "../../i18n";
import type { CardItem, ChatItemId } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { attempt } from "../../ui/toast";
import type { CardAct } from "./CardBlockView";

export function useCardAct(id: ChatItemId, card: CardItem) {
  const t = useT().agentCards;
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const answer = card.answer?.version === card.version ? card.answer : null;
  const act = async (choice: CardAct) => {
    setBusy(true);
    await attempt(t.failed, () =>
      api.call("chat.act", { itemId: id, version: card.version, ...choice }),
    );
    setBusy(false);
  };
  return { busy, act, answer };
}
