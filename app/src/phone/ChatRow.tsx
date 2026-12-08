// One agent in the phone's list of conversations, drawn as the computer's
// sidebar draws it (spec 15.1, 28.12): its mascot, its name with the crown
// when it leads the crew, the time of its last activity, its state and its
// last words, and a dot for a reply not seen.

import { MainBadge } from "../features/assistants/MainBadge";
import { BotStateBadge } from "../features/bots/BotStateBadge";
import { ChiefBadge } from "../features/bots/ChiefBadge";
import { DOCUMENT_TOOL } from "../features/documents/kinds";
import { useT } from "../i18n";
import { when } from "../lib/format";
import type { ChatLine } from "../lib/protocol.gen";
import { BotDot } from "./parts";

export const Dot = ({ label }: { label: string }) => (
  <span role="img" aria-label={label} className="size-2.5 shrink-0 rounded-full bg-accent" />
);

export function ChatRow({
  line,
  unread,
  failed,
  open,
  showCrew,
  main = false,
}: {
  line: ChatLine;
  unread: boolean;
  /** The routine that failed since the owner read the chat. */
  failed: string | null;
  open(): void;
  showCrew: boolean;
  /** The owner's main assistant (spec 49.1). */
  main?: boolean;
}) {
  const words = useT();
  const t = words.phone;
  const busy = line.state === "busy" || line.state === "needs_approval";
  // A document says so (spec 48.4).
  const kind = !line.last
    ? ""
    : line.last.tool === DOCUMENT_TOOL
      ? words.documents.kinds.other
      : t.chats.kind[line.last.kind];
  const last = line.last ? `${kind ? `${kind}: ` : ""}${line.last.text}` : "";
  return (
    <button
      type="button"
      onClick={open}
      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left active:bg-line/60"
    >
      <BotDot botId={line.botId} name={line.name} color={line.color} state={line.state} size={34} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="flex min-w-0 flex-1 items-center gap-1">
            <span className={`truncate text-base ${unread ? "font-semibold" : "font-medium"}`}>
              {line.name}
            </span>
            {line.chief && <ChiefBadge crew={{ name: line.crew }} compact />}
            {main && <MainBadge compact />}
            {showCrew && (
              <span className="truncate text-muted text-xs">{t.chats.inCrew(line.crew)}</span>
            )}
          </span>
          {line.last && (
            <time
              className="shrink-0 text-muted text-xs"
              dateTime={new Date(line.last.at).toISOString()}
            >
              {when(line.last.at)}
            </time>
          )}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm">
          {/* Paused reads as paused at once: the line comes before the
              agent has stopped. */}
          <BotStateBadge
            bot={{ state: line.paused ? "offline" : line.state, paused: line.paused === true }}
            compact
          />
          {failed && !busy ? (
            <span className="min-w-0 flex-1 truncate text-danger">{t.failed.row(failed)}</span>
          ) : (
            <span className={`min-w-0 flex-1 truncate ${unread ? "text-ink" : "text-muted"}`}>
              {busy && !last ? t.chats.working : last}
            </span>
          )}
          {unread && <Dot label={t.tabs.newReply} />}
        </span>
      </span>
    </button>
  );
}
