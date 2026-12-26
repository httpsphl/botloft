// Whether the Maker is offered: one rule for the sidebar and the welcome
// screen, so the two always agree.

import type { Bot, Crew } from "../../lib/protocol.gen";
import { prefs, usePref } from "../../shell/prefs";
import { makerBot } from "../../store/app";
import { mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";
import { useEngines } from "../bots/useEngines";

/**
 * The Maker and its crew, unless the owner hid it (spec 36.3), has a main
 * assistant, who builds the crews in its place (spec 49.9), or turned off
 * Claude Code, which it runs on (spec 30.6).
 */
export function useShownMaker(): { maker: Bot; crew: Crew } | null {
  const shown = usePref(prefs.showMaker);
  const hasMain = useApp((state) => mainAssistant(state) !== undefined);
  const maker = useApp(makerBot);
  const crew = useApp((state) => (maker ? state.crews[maker.crewId] : undefined));
  const runs = useEngines().includes("claude");
  if (!shown || hasMain || !runs || !maker || !crew) {
    return null;
  }
  return { maker, crew };
}
