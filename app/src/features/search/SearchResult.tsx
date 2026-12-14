// One search result: whose chat, who wrote it, when, and the words around
// what was found, highlighted. A click, or Enter on it from the field,
// opens the chat there.

import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { SearchHit } from "../../lib/protocol.gen";
import { snippetParts } from "../../lib/snippet";
import { isSolo } from "../../store/assistants";
import { useApp } from "../../store/context";
import { BotAvatar } from "../bots/BotAvatar";

export function SearchResult({
  hit,
  id,
  active = false,
}: {
  hit: SearchHit;
  /** For the field to point at while the keyboard is on it. */
  id?: string;
  active?: boolean;
}) {
  const t = useT();
  const words = t.search;
  const bot = useApp((state) => state.bots[hit.item.botId]);
  const crew = useApp((state) => state.crews[hit.crewId]);
  const sender = useApp((state) => {
    const body = hit.item.body;
    return body.kind === "inbound" && body.message.fromBotId
      ? (state.bots[body.message.fromBotId]?.name ?? null)
      : null;
  });
  const openAt = useApp((state) => state.openAt);
  // Which of the agent's conversations it is in, when not the main one (spec 40.7).
  const conversation = useApp(
    (state) =>
      state.conversations[hit.item.botId]?.find(
        (each) => each.id === hit.item.conversationId && !each.main,
      ) ?? null,
  );
  if (!bot) {
    return null;
  }
  const body = hit.item.body;
  let author = bot.name;
  if (body.kind === "inbound") {
    const from = body.message.fromKind;
    author =
      from === "owner" ? words.you : from === "system" ? words.botloft : (sender ?? words.goneBot);
  }
  return (
    <li>
      <button
        type="button"
        id={id}
        title={words.openHere(bot.name)}
        onClick={() => openAt(bot.id, hit.item.id, hit.item.conversationId)}
        className={`flex w-full gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-sunken ${active ? "bg-sunken" : ""}`}
      >
        <BotAvatar color={bot.color} botId={bot.id} size={32} still />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-sm">
            <span className="truncate font-semibold">{bot.name}</span>
            {conversation && (
              <span className="truncate text-muted text-xs">
                {conversation.title ?? t.conversations.untitled}
              </span>
            )}
            {crew && (
              <span className="truncate text-muted text-xs">
                {isSolo(crew) ? t.assistants.place : words.inCrew(crew.name)}
              </span>
            )}
            <time
              className="ml-auto shrink-0 text-muted text-xs"
              dateTime={new Date(hit.item.createdAt).toISOString()}
            >
              {when(hit.item.createdAt)}
            </time>
          </span>
          <span className="line-clamp-2 text-ink-soft text-sm">
            <span className="font-medium text-ink">{author}: </span>
            {snippetParts(hit.snippet).map((part, index) =>
              part.found ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move
                <mark key={index} className="rounded-sm bg-warn/25 px-0.5 text-ink">
                  {part.text}
                </mark>
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move
                <span key={index}>{part.text}</span>
              ),
            )}
          </span>
        </span>
      </button>
    </li>
  );
}
