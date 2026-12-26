// Reading and choosing the main assistant (spec 49.1) from a component.

import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { BotId } from "../../lib/protocol.gen";
import { assistantList, isMain } from "../../store/assistants";
import { useApi, useApp } from "../../store/context";
import { attempt } from "../../ui/toast";
import { useNewAgentEngine } from "../bots/useEngines";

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

/**
 * Makes a new assistant in one click and the main one of it, then opens its
 * chat: there its welcome asks what to call it (spec 49.2). Until then it
 * has the first suggested name no assistant has.
 */
export function useCreateMain(): () => Promise<boolean> {
  const api = useApi();
  const words = useT().assistants;
  const putBot = useApp((state) => state.putBot);
  const put = useApp((state) => state.putMainAssistant);
  const selectBot = useApp((state) => state.selectBot);
  const agent = useNewAgentEngine();
  const taken = useApp(useShallow((state) => assistantList(state).map((bot) => bot.name)));
  return () =>
    attempt(words.main.failed, async () => {
      const { names, role, instructions } = words.welcome;
      const name = names.find((each) => !taken.includes(each)) ?? names[0] ?? words.place;
      // As the one Botloft makes (spec 49.1): where new agents run, and on
      // Claude Code on Opus at medium.
      const onClaude = agent === "claude";
      const made = await api.call("bots.create", {
        name,
        role,
        instructions,
        agent,
        ...(onClaude && { model: "opus" }),
      });
      const bot = onClaude
        ? await api.call("bots.setEffort", { botId: made.id, effort: "medium" })
        : made;
      putBot(bot);
      put((await api.call("assistants.setMain", { botId: bot.id })).botId);
      selectBot(bot.id);
    });
}
