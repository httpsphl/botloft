// A switch per agent, crew by crew and then the assistants: who may use a
// tool (spec 34.7) or a site login (spec 35.4).

import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { crewList } from "../../store/app";
import { isSolo } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Switch } from "../../ui/Switch";
import { AssistantsMark } from "../assistants/AssistantsEntry";
import { BotAvatar } from "../bots/BotAvatar";
import { CrewMark } from "../crews/CrewMark";

interface Group {
  key: string;
  title: string;
  mark: ReactNode;
  bots: Bot[];
}

export function AgentSwitches({
  bots,
  uses,
  onChange,
  label,
  note,
  empty,
  locked,
}: {
  /** The agents that may have it, archived ones left out by the caller. */
  bots: Bot[];
  uses(bot: Bot): boolean;
  onChange(bot: Bot, on: boolean): unknown;
  /** The switch's name for screen readers: "Scout can use it". */
  label(bot: Bot): string;
  /** A line under the agent's name: its change on the way, or refused. */
  note?(bot: Bot): ReactNode;
  empty: string;
  /** Shown but not changed one by one: given to every agent. */
  locked?: boolean;
}) {
  const t = useT();
  const crews = useApp(useShallow(crewList));
  // Each assistant is alone in a hidden crew (spec 46.2): they go together.
  const solo = useApp(
    useShallow((state) =>
      Object.values(state.crews)
        .filter(isSolo)
        .map((crew) => crew.id),
    ),
  );
  if (bots.length === 0) {
    return <p className="text-muted text-sm">{empty}</p>;
  }
  const groups: Group[] = [
    ...crews.map((crew) => ({
      key: crew.id,
      title: crew.name,
      mark: <CrewMark crew={crew} size={14} />,
      bots: bots.filter((bot) => bot.crewId === crew.id),
    })),
    {
      key: "assistants",
      title: t.assistants.title,
      mark: <AssistantsMark size={14} />,
      bots: bots.filter((bot) => solo.includes(bot.crewId)),
    },
  ];
  return groups.map(({ key, title, mark, bots: mine }) => {
    if (mine.length === 0) {
      return null;
    }
    return (
      <div key={key} className="flex flex-col gap-1">
        <p className="flex items-center gap-1.5 px-1 text-muted text-xs">
          {mark}
          {title}
        </p>
        <ul aria-label={title} className="flex flex-col gap-0.5 rounded-xl bg-bubble p-1.5">
          {mine.map((bot) => (
            <li key={bot.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
              <BotAvatar color={bot.color} botId={bot.id} size={24} still />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words text-sm">{bot.name}</span>
                {note?.(bot)}
              </span>
              <Switch
                checked={uses(bot)}
                disabled={locked}
                label={label(bot)}
                onChange={(next) => onChange(bot, next)}
              />
            </li>
          ))}
        </ul>
      </div>
    );
  });
}
