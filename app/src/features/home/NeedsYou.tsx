// "Needs you" on the home (spec 15.1, 23.5): the requests, questions and
// notes of every crew, oldest first, each answered right here, and the
// requests for a key, answered in the chat; the first five, then the rest
// on a click. Below, messages that were not delivered, agents whose engine
// is signed out and routines that failed.

import { AlarmClock, CircleX, KeyRound } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useT } from "../../i18n";
import type {
  ApprovalCard,
  Bot,
  Delivery,
  KeyCard,
  Question,
  Routine,
} from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { FailedDialog } from "../messages/FailedDeliveries";
import { QuestionEntry } from "../questions/QuestionEntry";
import { FollowButton } from "../routines/cloud/CloudLine";
import { useRunActions } from "../routines/useRunActions";
import { KeyEntry } from "./KeyEntry";
import { RequestEntry } from "./RequestEntry";

/** How many requests and questions show before "See all". */
const FIRST = 5;

type Entry =
  | { kind: "request"; at: number; card: ApprovalCard }
  | { kind: "question"; at: number; question: Question }
  | { kind: "key"; at: number; card: KeyCard };

export function NeedsYou({
  requests,
  questions,
  keys,
  dead,
  signedOut,
  failures,
  partial = false,
  onAnswered,
}: {
  requests: ApprovalCard[];
  questions: Question[];
  keys: KeyCard[];
  dead: Delivery[];
  signedOut: Bot[];
  /** Routines whose last run failed since their agent was last opened. */
  failures: Routine[];
  /** The requests could not be read: an empty list is no "nothing waits". */
  partial?: boolean;
  onAnswered(approvalId: string): void;
}) {
  const t = useT().home;
  const [failedOpen, setFailedOpen] = useState(false);
  const [all, setAll] = useState(false);
  const selectBot = useApp((state) => state.selectBot);
  const bots = useApp((state) => state.bots);
  // Signing in does not help a Claude agent while a key in the environment is used (spec 7.4).
  const keyInEnv = useApp((state) => state.system?.apiKeyInEnv === true);
  const entries: Entry[] = [
    ...requests.map((card) => ({ kind: "request" as const, at: card.createdAt, card })),
    ...questions.map((question) => ({
      kind: "question" as const,
      at: question.createdAt,
      question,
    })),
    ...keys.map((card) => ({ kind: "key" as const, at: card.createdAt, card })),
  ].sort((a, b) => a.at - b.at);

  const lines = dead.length + signedOut.length + failures.length;
  if (entries.length === 0 && lines === 0) {
    return partial ? null : <EmptyState framed title={t.empty.title} body={t.empty.body} />;
  }
  const shown = all ? entries : entries.slice(0, FIRST);
  return (
    <>
      <ul className="flex flex-col gap-6">
        {shown.map((entry) =>
          entry.kind === "request" ? (
            <RequestEntry
              key={entry.card.approvalId}
              card={entry.card}
              onDone={() => onAnswered(entry.card.approvalId)}
            />
          ) : entry.kind === "key" ? (
            <KeyEntry key={entry.card.requestId} card={entry.card} />
          ) : (
            <QuestionEntry key={entry.question.id} question={entry.question} />
          ),
        )}
      </ul>
      {shown.length < entries.length && (
        <Button className="mt-4" onClick={() => setAll(true)}>
          {t.showAll(entries.length)}
        </Button>
      )}
      {lines > 0 && (
        <ul className="mt-4 flex flex-col overflow-hidden rounded-xl border border-line bg-panel">
          {dead.length > 0 && (
            <Line
              icon={<CircleX aria-hidden size={15} className="text-danger" />}
              text={t.failed.line(dead.length)}
            >
              <Button size="sm" onClick={() => setFailedOpen(true)}>
                {t.failed.show}
              </Button>
            </Line>
          )}
          {signedOut.map((bot) => (
            <Line
              key={bot.id}
              icon={<KeyRound aria-hidden size={15} className="text-danger" />}
              text={
                keyInEnv && bot.agent === "claude"
                  ? t.signedOut.keyLine(bot.name)
                  : t.signedOut.line(bot.name)
              }
            >
              <Button size="sm" onClick={() => selectBot(bot.id)}>
                {t.signedOut.open}
              </Button>
            </Line>
          ))}
          {failures.map((routine) => (
            <FailedRoutine
              key={routine.id}
              routine={routine}
              text={t.routineFailed.line(routine.name, bots[routine.botId]?.name ?? "")}
            />
          ))}
        </ul>
      )}
      {failedOpen && <FailedDialog dead={dead} onClose={() => setFailedOpen(false)} />}
    </>
  );
}

/** Opening it marks the run as seen, and running it again replaces it: either way it leaves. */
function FailedRoutine({ routine, text }: { routine: Routine; text: string }) {
  const t = useT();
  const actions = useRunActions();
  const selectBot = useApp((state) => state.selectBot);
  const run = routine.lastRun;
  const open = async () => {
    // Where it failed; the agent's chat when that part of it is gone.
    if (!run?.messageId || !(await actions.open(run))) {
      selectBot(routine.botId);
    }
  };
  return (
    <Line icon={<AlarmClock aria-hidden size={15} className="text-danger" />} text={text}>
      {run?.cloud && routine.cloud && <FollowButton cloud={routine.cloud} />}
      {run && !run.cloud && routine.schedule.kind !== "wait" && (
        <Button size="sm" disabled={actions.asking} onClick={() => void actions.again(run)}>
          {t.routines.runs.again}
        </Button>
      )}
      <Button size="sm" onClick={() => void open()}>
        {t.home.routineFailed.open}
      </Button>
    </Line>
  );
}

function Line({ icon, text, children }: { icon: ReactNode; text: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 border-line border-b px-3.5 py-2.5 text-sm last:border-b-0">
      {icon}
      <span className="min-w-0 flex-1">{text}</span>
      {children}
    </li>
  );
}
