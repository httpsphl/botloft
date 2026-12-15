// The search's "Go to" (spec 8.8): the agents, crews and parts of Settings
// that match what was typed, each with where it is. The field keeps the
// focus; a click or Enter there opens the row.

import { useT } from "../../i18n";
import { useApp } from "../../store/context";
import { settingsIcon } from "../account/settingsGroups";
import { BotAvatar } from "../bots/BotAvatar";
import { CrewMark } from "../crews/CrewMark";
import type { Jump } from "./jumps";
import type { ResultKeys } from "./useResultKeys";

export function JumpList({
  jumps,
  keys,
  go,
}: {
  jumps: Jump[];
  keys: ResultKeys;
  go(jump: Jump): void;
}) {
  const words = useT().search;
  if (jumps.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1">
      <h2 className="px-3 font-medium text-muted text-xs">{words.jumpTo}</h2>
      <div
        id={`${keys.listId}-jumps`}
        role="listbox"
        aria-label={words.jumpTo}
        className="flex flex-col gap-0.5"
      >
        {jumps.map((jump, index) => (
          <div
            key={`${jump.kind}/${jump.id}`}
            id={`${keys.listId}-${index}`}
            role="option"
            aria-selected={index === keys.active}
            aria-label={words.jumpLabel(jump.name, jump.detail)}
            tabIndex={-1}
            // The field keeps the focus.
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => index !== keys.active && keys.setActive(index)}
            onClick={() => go(jump)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                go(jump);
              }
            }}
            className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 ${
              index === keys.active ? "bg-sunken" : ""
            }`}
          >
            <JumpIcon jump={jump} />
            <span className="min-w-0 truncate font-medium text-sm">{jump.name}</span>
            {jump.detail && (
              <span className="min-w-0 truncate text-muted text-xs">{jump.detail}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function JumpIcon({ jump }: { jump: Jump }) {
  const bot = useApp((state) => (jump.kind === "bot" ? state.bots[jump.id] : undefined));
  const crew = useApp((state) => (jump.kind === "crew" ? state.crews[jump.id] : undefined));
  if (bot) {
    return <BotAvatar color={bot.color} botId={bot.id} size={28} still />;
  }
  if (crew) {
    return <CrewMark crew={crew} size={28} />;
  }
  if (jump.kind === "settings") {
    const Icon = settingsIcon(jump.id);
    return (
      <span className="grid size-7 shrink-0 place-items-center text-muted">
        <Icon aria-hidden size={16} />
      </span>
    );
  }
  return null;
}
