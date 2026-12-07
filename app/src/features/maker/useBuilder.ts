// Who builds the owner's crews (spec 49.9): the main assistant when there
// is one, else the Maker. What used to be the Maker's alone (the plans, the
// owner's history, "build without asking") is said with that one's name.

import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { type AppState, makerBot } from "../../store/app";
import { mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";

/** The main assistant when there is one, else the Maker. */
export function builderBot(state: AppState): Bot | null {
  return mainAssistant(state) ?? makerBot(state);
}

export function useBuilder(): {
  bot: Bot | null;
  /** Its name inside a sentence: "the Maker", or the assistant's name. */
  who: string;
  /** Whether it is the main assistant. */
  main: boolean;
} {
  const t = useT();
  const main = useApp(mainAssistant);
  const maker = useApp(makerBot);
  return { bot: main ?? maker, who: main ? main.name : t.maker.who, main: main !== undefined };
}
