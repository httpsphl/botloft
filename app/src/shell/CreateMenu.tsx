// "Create" on the rail (spec 15.1): a new agent, a new crew or a new
// routine, from anywhere in the app. A new agent goes to the crew open, or
// to the one the owner picks in the dialog.

import { AlarmClock, Bot as BotIcon, Plus, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import { BotDialog } from "../features/bots/BotDialog";
import { CrewDialog } from "../features/crews/CrewDialog";
import { RoutineDialog } from "../features/routines/RoutineDialog";
import { useAgents } from "../features/routines/useAgents";
import { useT } from "../i18n";
import { crewList } from "../store/app";
import { isSolo } from "../store/assistants";
import { useApp } from "../store/context";
import { Menu, type MenuItem } from "../ui/Menu";
import { RailButton } from "./RailButton";

type Making = "agent" | "crew" | "routine" | null;

export function CreateMenu() {
  const t = useT();
  const words = t.places.create;
  const crews = useApp(useShallow(crewList));
  const agents = useAgents();
  const openCrew = useApp((state) =>
    state.selectedCrewId ? state.crews[state.selectedCrewId] : undefined,
  );
  const openBot = useApp((state) => state.selectedBotId);
  const page = useApp((state) => state.page);
  const [making, setMaking] = useState<Making>(null);
  const close = () => setMaking(null);

  // The crew on screen; from the assistants, none; else the first one.
  const here = page === null ? openCrew : undefined;
  const alone = page === "assistants" || isSolo(here);
  const into = alone ? null : (crews.find((crew) => crew.id === here?.id) ?? crews[0] ?? null);
  // The agent on screen is picked first.
  const choices = useMemo(() => {
    const first = page === null ? agents.find((bot) => bot.id === openBot) : undefined;
    return first ? [first, ...agents.filter((bot) => bot !== first)] : agents;
  }, [agents, openBot, page]);
  const [first] = choices;

  const items: MenuItem[] = [
    { label: t.bots.dialog.newTitle, icon: BotIcon, onSelect: () => setMaking("agent") },
    { label: t.crews.newCrew, icon: UsersRound, onSelect: () => setMaking("crew") },
    {
      label: t.routines.newRoutine,
      icon: AlarmClock,
      // Someone has to run it.
      disabled: !first,
      onSelect: () => setMaking("routine"),
    },
  ];

  return (
    <>
      <Menu
        label={words.label}
        icon={Plus}
        items={items}
        beside
        trigger={(button) => (
          <RailButton
            icon={Plus}
            label={words.label}
            active={false}
            raised={button["aria-expanded"]}
            {...button}
          />
        )}
      />
      {/* Outside the rail: a dialog is not part of the navigation. */}
      {making &&
        createPortal(
          making === "agent" ? (
            <BotDialog crewId={into?.id ?? null} crews={crews} onClose={close} />
          ) : making === "crew" ? (
            <CrewDialog onClose={close} />
          ) : (
            first && <RoutineDialog bot={first} choices={choices} onClose={close} />
          ),
          document.body,
        )}
    </>
  );
}
