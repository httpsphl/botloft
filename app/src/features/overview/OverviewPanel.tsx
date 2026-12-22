// The overview beside an agent's chat (spec 33): what fills its
// conversation now, what it left running in the background, what changed
// in its git folders with its pull requests, what it did outside its
// folders and its connected tools.

import { X } from "lucide-react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { SidePanel } from "../../ui/SidePanel";
import { OVERVIEW_WIDTH } from "../bots/usePanel";
import { SeatContext } from "../chat/seat";
import { useSeat } from "../chat/useSeat";
import { ActionsSection } from "./ActionsSection";
import { BackgroundSection } from "./BackgroundSection";
import { ChangesSection } from "./ChangesSection";
import { ContextSection } from "./ContextSection";
import { ToolsSection } from "./ToolsSection";

export function OverviewPanel({ bot: agent, onClose }: { bot: Bot; onClose(): void }) {
  const t = useT().overview;
  // The open conversation's space and background work, not the main one's.
  const { bot, seat } = useSeat(agent);
  return (
    <SeatContext.Provider value={seat}>
      <SidePanel label={t.panel(bot.name)} name="overview" defaultWidth={OVERVIEW_WIDTH}>
        <header className="flex h-11 shrink-0 items-center justify-between pr-1.5 pl-4">
          <h2 className="font-semibold text-base">{t.heading}</h2>
          <Button variant="ghost" size="sm" icon={X} label={t.close} onClick={onClose} />
        </header>
        <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-4 pt-1 pb-4">
          <ContextSection bot={bot} />
          <BackgroundSection bot={bot} />
          <ChangesSection bot={bot} />
          <ActionsSection bot={bot} />
          <ToolsSection bot={bot} />
        </div>
      </SidePanel>
    </SeatContext.Provider>
  );
}
