// The parts of the title bar that Workspace.tsx puts in it: each piece
// goes missing alone when it breaks, and the crumb of where an agent sits.

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { AssistantsMark } from "../features/assistants/AssistantsEntry";
import { BotAvatar } from "../features/bots/BotAvatar";
import { CrewMark } from "../features/crews/CrewMark";
import { useT } from "../i18n";
import { isSolo } from "../store/assistants";
import { useApp } from "../store/context";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { hideOnCrash } from "./ScreenCrashed";

/** A piece of the title bar: when it breaks, only it goes missing. */
export function Piece({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary layer="piece" fallback={hideOnCrash}>
      {children}
    </ErrorBoundary>
  );
}

export function Breadcrumb() {
  const crew = useApp((state) => (state.selectedCrewId ? state.crews[state.selectedCrewId] : null));
  const bot = useApp((state) => (state.selectedBotId ? state.bots[state.selectedBotId] : null));
  const selectCrew = useApp((state) => state.selectCrew);
  const openPage = useApp((state) => state.openPage);
  const page = useApp((state) => state.page);
  const t = useT();
  // A rail page or the home says its name in big letters already: no crumb
  // repeats it. The crumb is for where an agent sits, crew > agent.
  if (page || !crew) {
    return null;
  }
  return (
    <>
      {/* An assistant sits in the assistants, not in its hidden crew (spec 46.5). */}
      {isSolo(crew) && (
        <>
          <ChevronRight aria-hidden size={14} className="text-muted" />
          <button
            type="button"
            onClick={() => openPage("assistants")}
            className="flex min-w-0 items-center gap-1.5 text-ink-soft hover:text-ink"
          >
            <AssistantsMark size={16} />
            <span className="truncate">{t.assistants.title}</span>
          </button>
        </>
      )}
      {/* The Maker's crew is no place of the owner's (spec 36.2). */}
      {!crew.system && (
        <>
          <ChevronRight aria-hidden size={14} className="text-muted" />
          <button
            type="button"
            onClick={() => selectCrew(crew.id)}
            className="flex min-w-0 items-center gap-1.5 text-ink-soft hover:text-ink"
          >
            <CrewMark crew={crew} size={16} />
            <span className="truncate">{crew.name}</span>
          </button>
        </>
      )}
      {bot && (
        <>
          <ChevronRight aria-hidden size={14} className="text-muted" />
          <BotAvatar color={bot.color} botId={bot.id} size={14} />
          <span className="truncate font-medium">{bot.name}</span>
        </>
      )}
    </>
  );
}
