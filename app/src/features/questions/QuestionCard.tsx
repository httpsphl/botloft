// A question a bot asked the owner (spec 23.6): the question, what the bot
// does meanwhile, ready answers as buttons and a field for any other answer,
// with a way to teach it not to ask again (23.11). A note it left them
// (23.10) asks nothing: a field to reply, if they want, and Seen. The same
// card is in the bot's chat, the inbox and the home. Once closed it shrinks
// to one line.

import {
  Check,
  Eye,
  GraduationCap,
  Hourglass,
  MessageCircleQuestion,
  Reply,
  StickyNote,
  X,
} from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Question } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { NoteArea, SectionCard, SettledLine } from "../../ui/ChatCard";
import { attempt, notifyError } from "../../ui/toast";
import { Markdown } from "../chat/Markdown";
import { QuestionOptions } from "./QuestionOptions";
import { TeachNext } from "./TeachNext";

/** `title` replaces "<bot> asks" at the card's head where the bot's name is already above it. */
export function QuestionCard({
  question,
  bot,
  title,
}: {
  question: Question;
  bot: string;
  title?: string;
}) {
  if (question.status !== "open") {
    return <Closed question={question} />;
  }
  return <OpenQuestion question={question} bot={bot} title={title} />;
}

function OpenQuestion({
  question,
  bot,
  title,
}: {
  question: Question;
  bot: string;
  title: string | undefined;
}) {
  const t = useT();
  const q = t.questions.card;
  const api = useApi();
  const [text, setText] = useState("");
  const [lesson, setLesson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const note = question.kind === "note";

  const answer = async (value: string) => {
    setBusy(true);
    const sent = await attempt(q.answerFailed, async () => {
      const closed = await api.call("questions.answer", {
        questionId: question.id,
        answer: value,
        ...(lesson === null ? {} : { lesson: lesson.trim() }),
      });
      if (lesson !== null && closed.lesson === undefined) {
        notifyError(q.teachFailed(bot));
      }
    });
    setBusy(false);
    if (sent) {
      setText("");
    }
  };
  const answerText = () => {
    if (text.trim()) {
      void answer(text);
    }
  };
  const dismiss = async () => {
    setBusy(true);
    await attempt(note ? q.seenFailed : q.dismissFailed, () =>
      api.call("questions.dismiss", { questionId: question.id }),
    );
    setBusy(false);
  };

  return (
    <SectionCard
      label={note ? q.tells(bot) : q.asks(bot)}
      title={title}
      icon={note ? StickyNote : MessageCircleQuestion}
      tone={note ? "accent" : "warn"}
      footer={
        <form
          onSubmit={(event) => {
            event.preventDefault();
            answerText();
          }}
        >
          <NoteArea
            label={note ? q.replyLabel(bot) : q.answerLabel(bot)}
            value={text}
            onChange={setText}
            onEnter={answerText}
            placeholder={
              note
                ? q.replyPlaceholder
                : question.options.length > 0
                  ? q.otherPlaceholder
                  : q.placeholder
            }
          />
          {!note && (
            <TeachNext
              bot={bot}
              lesson={lesson}
              disabled={busy}
              onChange={setLesson}
              onEnter={answerText}
            />
          )}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button type="submit" variant="primary" icon={Reply} disabled={busy || !text.trim()}>
              {note ? q.reply : lesson === null ? q.send : q.sendAndTeach}
            </Button>
            {/* Dismissing teaches nothing: not with the tick on. */}
            {lesson === null && (
              <Button
                type="button"
                variant="ghost"
                icon={note ? Check : X}
                disabled={busy}
                title={
                  note
                    ? q.seenHint(bot)
                    : question.meanwhile
                      ? q.dismissHintWaiting(bot)
                      : q.dismissHint(bot)
                }
                onClick={dismiss}
              >
                {note ? q.seen : q.dismiss}
              </Button>
            )}
          </div>
        </form>
      }
    >
      <div className="flex flex-col gap-3 px-4 py-3" data-selectable>
        <Markdown text={question.text} />
        <Meanwhile question={question} />
        {question.options.length > 0 && (
          <QuestionOptions
            label={q.pick}
            options={question.options}
            recommended={question.recommended}
            by={bot}
            disabled={busy}
            onPick={(option) => void answer(option)}
          />
        )}
      </div>
    </SectionCard>
  );
}

/** How things stay until the owner answers, in the bot's words. */
function Meanwhile({ question }: { question: Question }) {
  const q = useT().questions.card;
  if (!question.meanwhile) {
    return null;
  }
  return (
    <p className="flex items-start gap-2 text-muted text-sm">
      <Hourglass aria-hidden size={14} className="mt-[3px] shrink-0" />
      <span>
        <span className="font-medium">{q.meanwhile}</span> {question.meanwhile}
      </span>
    </p>
  );
}

/** One line: what the owner answered, or that they dismissed it (a note: saw it). */
function Closed({ question }: { question: Question }) {
  const q = useT().questions.card;
  const answered = question.status === "answered";
  const note = question.kind === "note";
  const taught = question.lesson !== undefined;
  const said = note
    ? answered
      ? q.replied
      : q.wasSeen
    : answered
      ? taught
        ? q.answeredAndTaught
        : q.answered
      : q.dismissed;
  return (
    <SettledLine
      icon={answered ? Check : note ? Eye : X}
      tone={answered ? "ok" : "quiet"}
      text={said}
      note={answered ? question.answer : null}
      aside={
        question.answeredAt !== null && (
          <time
            className="ml-auto shrink-0 text-muted text-xs"
            dateTime={new Date(question.answeredAt).toISOString()}
          >
            {when(question.answeredAt)}
          </time>
        )
      }
      details={
        <>
          <Markdown text={question.text} />
          {answered && question.answer && (
            <p className="whitespace-pre-wrap border-line border-t pt-2 text-ink-soft">
              {question.answer}
            </p>
          )}
          {taught && (
            <p className="flex items-start gap-2 text-muted">
              <GraduationCap aria-hidden size={15} className="mt-[3px] shrink-0" />
              <span>
                {q.taught}
                {question.lesson && <span className="block text-ink-soft">{question.lesson}</span>}
              </span>
            </p>
          )}
        </>
      }
    />
  );
}
