// "Move to…" (spec 46.8): an agent goes into another crew, or out of its
// crew to the assistants, and back. Its folder goes with it and it starts a
// new conversation, which the dialog says before anything moves.

import type { ReactNode } from "react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot, Crew, CrewId } from "../../lib/protocol.gen";
import { crewList } from "../../store/app";
import { isSolo } from "../../store/assistants";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { attempt } from "../../ui/toast";
import { CrewMark } from "../crews/CrewMark";
import { AssistantsMark } from "./AssistantsEntry";
import { useIsMain } from "./useMain";

/** Where it may go: `null` for the assistants. */
interface Place {
  id: CrewId | null;
  name: string;
  line: string;
  mark: ReactNode;
}

export function MoveBot({ bot, crew, onClose }: { bot: Bot; crew: Crew; onClose(): void }) {
  const t = useT();
  const words = t.assistants.move;
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const crews = useApp(useShallow(crewList));
  const sizes = useApp(
    useShallow((state) => {
      const count: Record<string, number> = {};
      for (const each of Object.values(state.bots)) {
        count[each.crewId] = (count[each.crewId] ?? 0) + 1;
      }
      return count;
    }),
  );
  const places: Place[] = [
    ...(isSolo(crew)
      ? []
      : [
          {
            id: null,
            name: t.assistants.title,
            line: words.toAssistants,
            mark: <AssistantsMark size={28} />,
          },
        ]),
    ...crews
      .filter((each) => each.id !== crew.id)
      .map((each) => ({
        id: each.id,
        name: each.name,
        line: words.agents(sizes[each.id] ?? 0),
        mark: <CrewMark crew={each} size={28} />,
      })),
  ];
  const [chosen, setChosen] = useState<CrewId | null | undefined>(places[0]?.id);
  const [busy, setBusy] = useState(false);
  const chief = crew.leadBotId === bot.id;
  const main = useIsMain(bot.id);

  const move = async () => {
    if (chosen === undefined) {
      return;
    }
    setBusy(true);
    await attempt(words.failed, async () => {
      const moved = await api.call("bots.move", {
        botId: bot.id,
        ...(chosen !== null && { crewId: chosen }),
      });
      putBot(moved);
      onClose();
    });
    setBusy(false);
  };

  return (
    <Dialog
      title={words.title(bot.name)}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button
            variant="primary"
            disabled={busy || chosen === undefined}
            onClick={() => void move()}
          >
            {words.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1">
          {places.map((place) => (
            <li key={place.id ?? "assistants"}>
              <button
                type="button"
                aria-pressed={chosen === place.id}
                onClick={() => setChosen(place.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${
                  chosen === place.id ? "bg-sunken ring-1 ring-ink" : "hover:bg-sunken"
                }`}
              >
                {place.mark}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-sm">{place.name}</span>
                  <span className="block truncate text-muted text-xs">{place.line}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-ink-soft text-sm leading-relaxed">{words.body(bot.name)}</p>
        {main && chosen !== undefined && chosen !== null && (
          <p role="note" className="rounded-lg bg-sunken p-2.5 text-ink-soft text-sm">
            {t.assistants.main.losesNote(bot.name)}
          </p>
        )}
        {chief && (
          <p role="note" className="rounded-lg bg-sunken p-2.5 text-ink-soft text-sm">
            {words.chief(crew.name)}
          </p>
        )}
      </div>
    </Dialog>
  );
}
