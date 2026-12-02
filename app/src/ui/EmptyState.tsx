// What a panel or page shows with nothing in it yet (spec 15.3): the bot's
// toy, resting, or Botloft's mark on a page of every agent, with what the
// place is for, and an icon of it.

import type { LucideIcon } from "lucide-react";
import { BotAvatar } from "../features/bots/BotAvatar";
import { BrandMark } from "../features/bots/BrandMark";
import type { Bot } from "../lib/protocol.gen";

export function EmptyState({
  bot,
  icon: Icon,
  title,
  body,
  framed = false,
}: {
  /** Whose panel this is; a page of every agent shows Botloft's mark. */
  bot?: Pick<Bot, "id" | "color"> | undefined;
  icon?: LucideIcon;
  title: string;
  body: string;
  /** On a dotted board or a busy page, the text sits on a card. */
  framed?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center gap-3 text-center ${
        framed ? "mx-auto max-w-80 rounded-2xl bg-panel/80 px-6 py-10" : "px-6 py-14"
      }`}
    >
      <span className="relative">
        {bot ? (
          <BotAvatar color={bot.color} botId={bot.id} size={44} mood="awake" />
        ) : (
          <BrandMark size={44} />
        )}
        {Icon && (
          <Icon
            aria-hidden
            size={18}
            className="absolute -right-2 -bottom-1 rounded-full bg-panel p-0.5 text-muted"
          />
        )}
      </span>
      <p className="font-semibold text-sm">{title}</p>
      <p className="max-w-80 text-muted text-sm">{body}</p>
    </div>
  );
}
