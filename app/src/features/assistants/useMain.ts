// Reading and choosing the main assistant (spec 49.1) from a component.

import { useT } from "../../i18n";
import type { BotId } from "../../lib/protocol.gen";
import { isMain } from "../../store/assistants";
import { useApi, useApp } from "../../store/context";
import { attempt } from "../../ui/toast";

/** Whether the bot is the main assistant. */
export function useIsMain(botId: BotId): boolean {
  return useApp((state) => isMain(state, { id: botId }));
}

/** Makes an assistant the main one, or none with `null`, here and for every app. */
export function useChooseMain(): (botId: BotId | null) => Promise<boolean> {
  const api = useApi();
  const failed = useT().assistants.main.failed;
  const put = useApp((state) => state.putMainAssistant);
  return (botId) =>
    attempt(failed, async () => put((await api.call("assistants.setMain", { botId })).botId));
}
