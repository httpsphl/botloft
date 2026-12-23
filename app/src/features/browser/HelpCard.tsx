// A bot asking the owner for a hand in its browser (spec 21.10): what to
// do, on which site, and the way into the browser. Done and "I won't do
// it" answer the request; once answered it shrinks to one line. A request
// to sign in to a site offers to save the login first (SignInRequest.tsx).

import { Ban, Check, Hand, TimerOff } from "lucide-react";
import { useContext } from "react";
import { useT } from "../../i18n";
import type { ApprovalItem, Bot } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { RequestCard, SettledLine } from "../../ui/ChatCard";
import { RequestAnswers } from "../chat/RequestAnswers";
import { useAnswer } from "../chat/useAnswer";
import { type SignIn, SignInRequest } from "../logins/SignInRequest";
import { ShowBrowser } from "./showBrowser";

/** The request the daemon opens from `browser_ask_owner`. */
export const HELP_TOOL = "mcp__botloft__browser_help";

interface Request {
  /** The task in full. */
  task: string;
  site: string | null;
  /** Set when the agent is signed out of a site (spec 35.7). */
  signIn: SignIn | null;
}

function read(approval: ApprovalItem): Request {
  try {
    const parsed = JSON.parse(approval.input) as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" && value ? value : null);
    const signIn = parsed.signIn as Partial<Record<keyof SignIn, unknown>> | null | undefined;
    const [site, address] = [text(signIn?.site), text(signIn?.address)];
    return {
      task: text(parsed.task) ?? approval.summary,
      site: text(parsed.site),
      signIn: site && address ? { site, address, keptOut: signIn?.keptOut === true } : null,
    };
  } catch {
    return { task: approval.summary, site: null, signIn: null };
  }
}

function Answered({ approval, task }: { approval: ApprovalItem; task: string }) {
  const words = useT().browser.help;
  switch (approval.status) {
    case "allowed":
      return <SettledLine icon={Check} tone="ok" text={words.doneLine(task)} />;
    case "denied":
      return (
        <SettledLine icon={Ban} tone="danger" text={words.wontLine(task)} note={approval.note} />
      );
    default:
      return <SettledLine icon={TimerOff} tone="quiet" text={words.expired(task)} />;
  }
}

export function HelpCard({ approval, bot }: { approval: ApprovalItem; bot: Bot }) {
  const t = useT();
  const words = t.browser.help;
  const showBrowser = useContext(ShowBrowser);
  const { note, setNote, busy, answer } = useAnswer(approval, {
    allow: t.chat.approval.allowFailed,
    deny: t.chat.approval.denyFailed,
  });
  const { task, site, signIn } = read(approval);
  if (approval.status !== "pending") {
    return <Answered approval={approval} task={task} />;
  }
  if (signIn) {
    return <SignInRequest approval={approval} bot={bot} task={task} signIn={signIn} />;
  }

  return (
    <RequestCard
      label={words.asks(bot.name, task)}
      icon={Hand}
      tone="accent"
      title={words.needs(bot.name)}
    >
      <p className="mt-2 break-words text-sm" data-selectable>
        {task}
      </p>
      {site && (
        <p className="mt-1 break-all font-mono text-ink-soft text-xs" data-selectable>
          {site}
        </p>
      )}
      <p className="mt-1.5 text-muted text-xs">{words.why}</p>
      <RequestAnswers
        bot={bot.name}
        deny={words.wontDo}
        busy={busy}
        note={note}
        onNote={setNote}
        onDeny={() => answer(false)}
      >
        {showBrowser && (
          <Button variant="primary" icon={Hand} onClick={() => showBrowser({ take: true })}>
            {words.take}
          </Button>
        )}
        <Button
          variant={showBrowser ? "secondary" : "primary"}
          icon={Check}
          disabled={busy}
          onClick={() => answer(true)}
        >
          {words.done}
        </Button>
      </RequestAnswers>
    </RequestCard>
  );
}
