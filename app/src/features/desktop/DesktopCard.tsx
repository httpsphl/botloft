// A bot asking to see, or to use, an app on the owner's desktop (spec
// 24.2): the app, why the bot wants it, what that means, and Allow or
// Deny. Once answered it shrinks to one line.

import { Ban, Check, Clock, Monitor, TimerOff } from "lucide-react";
import { useT } from "../../i18n";
import type { ApprovalItem, Bot } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { RequestCard, SettledLine } from "../../ui/ChatCard";
import { OriginLine } from "../chat/OriginLine";
import { RequestAnswers } from "../chat/RequestAnswers";
import { useAnswer } from "../chat/useAnswer";

/** The request the daemon opens from the desktop tools. */
export const DESKTOP_TOOL = "mcp__botloft__desktop";

interface Asked {
  path: string | null;
  why: string | null;
  /** To use the app, not only see it. */
  use: boolean;
}

function askedOf(input: string): Asked {
  try {
    const parsed = JSON.parse(input) as { path?: unknown; why?: unknown; level?: unknown };
    const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
    return { path: text(parsed.path), why: text(parsed.why), use: parsed.level === "act" };
  } catch {
    return { path: null, why: null, use: false };
  }
}

function Answered({
  approval,
  bot,
  app,
  use,
}: {
  approval: ApprovalItem;
  bot: Bot;
  app: string;
  use: boolean;
}) {
  const words = useT().desktop.card;
  switch (approval.status) {
    case "allowed": {
      const once = approval.once === true;
      const text = use
        ? once
          ? words.allowedUseOnce
          : words.allowedUse
        : once
          ? words.allowedOnce
          : words.allowed;
      return <SettledLine icon={Check} tone="ok" text={text(bot.name, app)} />;
    }
    case "denied":
      return (
        <SettledLine
          icon={Ban}
          tone="danger"
          text={(use ? words.deniedUse : words.denied)(bot.name, app)}
          note={approval.note}
        />
      );
    default:
      return <SettledLine icon={TimerOff} tone="quiet" text={words.expired(app)} />;
  }
}

export function DesktopCard({ approval, bot }: { approval: ApprovalItem; bot: Bot }) {
  const t = useT();
  const words = t.desktop.card;
  const { note, setNote, busy, answer } = useAnswer(approval, {
    allow: t.chat.approval.allowFailed,
    deny: t.chat.approval.denyFailed,
  });
  const app = approval.summary;
  const { path, why, use } = askedOf(approval.input);
  if (approval.status !== "pending") {
    return <Answered approval={approval} bot={bot} app={app} use={use} />;
  }

  return (
    <RequestCard
      label={(use ? words.asksUse : words.asks)(bot.name, app)}
      icon={Monitor}
      tone="warn"
      title={
        <span>
          {(use ? words.wantsUse : words.wants)(bot.name)}{" "}
          <span className="font-semibold">{app}</span>
        </span>
      }
    >
      <OriginLine origin={approval.origin} bot={bot.name} />
      {why && (
        <p className="mt-2 text-sm" data-selectable>
          <span className="text-muted">{words.because(bot.name)}</span> {why}
        </p>
      )}
      {path && (
        <p className="mt-1.5 break-all font-mono text-ink-soft text-xs" data-selectable>
          {path}
        </p>
      )}
      <p className="mt-1.5 text-muted text-xs">{(use ? words.meansUse : words.means)(bot.name)}</p>
      <RequestAnswers
        bot={bot.name}
        deny={t.chat.approval.deny}
        busy={busy}
        note={note}
        onNote={setNote}
        onDeny={() => answer(false)}
      >
        <Button variant="primary" icon={Check} disabled={busy} onClick={() => answer(true)}>
          {t.chat.approval.allow}
        </Button>
        <Button
          variant="secondary"
          icon={Clock}
          disabled={busy}
          onClick={() => answer(true, undefined, false, true)}
        >
          {t.chat.approval.once}
        </Button>
      </RequestAnswers>
    </RequestCard>
  );
}
