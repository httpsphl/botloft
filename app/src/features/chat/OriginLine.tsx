// What the agent was working on when it asked (spec 10.7). Botloft found
// it, the agent did not write it: the owner sees whether the request fits
// what was asked, e.g. an e-mail to send while it only summed up a page.

import { MessageSquareQuote } from "lucide-react";
import { useT } from "../../i18n";
import type { Messages } from "../../i18n/en";
import type { ApprovalOrigin } from "../../lib/protocol.gen";

/** The whole line in the owner's language: who sent it, then its words. */
export function originText(origin: ApprovalOrigin, words: Messages["requestOrigin"]): string {
  const lead = (() => {
    switch (origin.from) {
      case "owner":
        return words.owner;
      case "note":
        return words.note(origin.name);
      case "task":
        return words.task(origin.name);
      case "result":
        return words.result(origin.name);
      case "routine":
        return words.routine(origin.name);
      case "botloft":
        return words.botloft;
    }
  })();
  return origin.text ? `${lead}: “${origin.text}”` : lead;
}

/** The line under a request's title; nothing when the daemon found no message. */
export function OriginLine({
  origin,
  bot,
  className = "mt-1.5 text-xs",
  whole = false,
  hint,
}: {
  origin?: ApprovalOrigin | undefined;
  /** The agent that asks, for the hint. */
  bot: string;
  className?: string;
  /** All of it, for a screen with no hover (the phone); else two lines. */
  whole?: boolean;
  /** What the hover says instead of the request's hint. */
  hint?: string | undefined;
}) {
  const t = useT();
  if (!origin) {
    return null;
  }
  const text = originText(origin, t.requestOrigin);
  return (
    <p
      className={`flex items-start gap-1.5 text-muted ${className}`}
      title={`${text}\n${hint ?? t.requestOrigin.hint(bot)}`}
    >
      <MessageSquareQuote aria-hidden className="mt-0.5 size-3.5 flex-none" />
      <span className={`break-words ${whole ? "" : "line-clamp-2"}`} data-selectable>
        {text}
      </span>
    </p>
  );
}
