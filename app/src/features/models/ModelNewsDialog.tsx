// Who moves to a new Claude model (spec 53.5): every agent it is about,
// with its crew and the version it is on, all of them checked at first.

import { useState } from "react";
import { useT } from "../../i18n";
import { modelName } from "../../lib/models";
import type { Bot, BotId } from "../../lib/protocol.gen";
import { isSolo } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { BotAvatar } from "../bots/BotAvatar";

export function ModelNewsDialog({
  model,
  agents,
  busy,
  onAnswer,
  onClose,
}: {
  model: string;
  agents: { bot: Bot; from: string }[];
  busy: boolean;
  /** The agents that move; the others stay. */
  onAnswer(botIds: BotId[]): void;
  onClose(): void;
}) {
  const t = useT();
  const d = t.models.dialog;
  const crews = useApp((state) => state.crews);
  const [staying, setStaying] = useState<ReadonlySet<BotId>>(new Set());
  const moving = agents.filter(({ bot }) => !staying.has(bot.id)).map(({ bot }) => bot.id);
  const toggle = (botId: BotId) => {
    const next = new Set(staying);
    if (!next.delete(botId)) {
      next.add(botId);
    }
    setStaying(next);
  };
  return (
    <Dialog
      title={d.title(model)}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button variant="primary" disabled={busy} onClick={() => onAnswer(moving)}>
            {moving.length === 0 ? t.models.news.stay : d.move(moving.length)}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-ink-soft text-sm">{d.intro}</p>
      <ul className="flex flex-col">
        {agents.map(({ bot, from }) => {
          const crew = crews[bot.crewId];
          return (
            <li key={bot.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-sunken">
                <input
                  type="checkbox"
                  aria-label={bot.name}
                  checked={!staying.has(bot.id)}
                  onChange={() => toggle(bot.id)}
                  className="size-4 shrink-0 accent-[var(--accent)]"
                />
                <BotAvatar color={bot.color} botId={bot.id} size={24} still />
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="font-medium">{bot.name}</span>
                  {crew && !isSolo(crew) && (
                    <span className="ml-2 text-muted text-xs">{crew.name}</span>
                  )}
                </span>
                <span className="shrink-0 text-muted text-xs">{modelName(from)}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
