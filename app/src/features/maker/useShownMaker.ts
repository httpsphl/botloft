// Whether the Maker is offered: one rule for the sidebar and the welcome
// screen, so the two always agree.

import type { Bot, Crew } from "../../lib/protocol.gen";
import { prefs, usePref } from "../../shell/prefs";
import { makerBot } from "../../store/app";
import { mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";

/**
 * The Maker and its crew, unless the owner hid it (spec 36.3) or has a main
 * assistant, who builds the crews in its place (spec 49.9).
 */
export function useShownMaker(): { maker: Bot; crew: Crew } | null {
  const shown = usePref(prefs.showMaker);
  const hasMain = useApp((state) => mainAssistant(state) !== undefined);
  const maker = useApp(makerBot);
  const crew = useApp((state) => (maker ? state.crews[maker.crewId] : undefined));
  if (!shown || hasMain || !maker || !crew) {
    return null;
  }
  return { maker, crew };
}
