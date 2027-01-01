// The things in an open conversation (spec 28.12): the owner's words on the
// right, the bot's on the left, tool calls as one line each that opens to
// what they used, files as tiles that open on a tap (spec 28.14), and a
// request or a question that waits as its card, with the same buttons as the
// inbox. A long press on what the agent wrote reacts, replies or copies.

import { CornerUpLeft } from "lucide-react";
import { useT } from "../i18n";
import { plainText } from "../lib/plainText";
import type { PhoneChatFile, PhoneItem } from "../lib/protocol.gen";
import { Callout } from "../ui/Callout";
import { ApprovalView } from "./ApprovalView";
import { Attached } from "./Attach";
import { CardAnswer } from "./CardAnswer";
import { CloudReplyBox } from "./CloudReplyBox";
import { DocumentReply } from "./DocumentReply";
import { FileTiles } from "./FileTile";
import { type Held, Holdable, ReactionMark } from "./MessageActions";
import { PhoneMarkdown } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { QuestionView } from "./QuestionView";
import type { Pending } from "./sending";
import { ToolRow, TurnLine } from "./TurnWork";
import { isWelcome, PhoneWelcome } from "./Welcome";

function Cut() {
  return <p className="text-muted text-xs">{useT().phone.chats.cut}</p>;
}

function Mine({
  text,
  cut,
  note,
  files,
  tiles,
  quote,
}: {
  text: string;
  cut?: boolean;
  note?: string;
  files?: string[] | undefined;
  /** The files as tiles that open, when the computer sent what they are. */
  tiles?: React.ReactNode;
  /** What in the chat it answers (spec 9.3). */
  quote?: string | undefined;
}) {
  return (
    <div className="flex max-w-[85%] flex-col items-end gap-1 self-end">
      {quote && (
        <p className="flex max-w-full items-center gap-1.5 text-muted text-xs">
          <CornerUpLeft aria-hidden size={12} className="shrink-0" />
          <span className="truncate">{plainText(quote)}</span>
        </p>
      )}
      {text !== "" && (
        <p className="chat-own whitespace-pre-wrap break-words rounded-bubble bg-bubble-own px-4 py-2.5 text-base text-bubble-own-ink">
          {text}
        </p>
      )}
      {tiles ?? (files && files.length > 0 && <Attached names={files} />)}
      {cut && <Cut />}
      {note && <span className="text-muted text-xs">{note}</span>}
    </div>
  );
}

export function ChatItem({
  item,
  api,
  state,
  hold,
}: {
  item: PhoneItem;
  api: PhoneApi;
  state: PhoneState;
  /** Opens what can be done with a message, on a long press. */
  hold?: (held: Held) => void;
}) {
  const t = useT().phone;
  switch (item.kind) {
    case "you": {
      const attachments: PhoneChatFile[] = item.attachments ?? [];
      const tiles = attachments.length > 0 && (
        <FileTiles files={attachments} label={t.files.sent} api={api} state={state} mine />
      );
      return (
        <Mine
          text={item.text}
          cut={item.cut}
          files={item.files}
          tiles={tiles || undefined}
          quote={item.replyTo?.text}
        />
      );
    }
    case "bot_message":
      return (
        <Holdable
          held={{ itemId: item.id, who: item.from, text: item.text, reply: false }}
          hold={hold}
        >
          <div className="flex max-w-[85%] flex-col gap-1 self-start rounded-bubble border border-line bg-panel px-4 py-2.5">
            <span className="text-muted text-xs">{t.chats.from(item.from)}</span>
            <p className="whitespace-pre-wrap break-words text-base">{item.text}</p>
            {item.cut && <Cut />}
          </div>
        </Holdable>
      );
    case "reply": {
      const who = state.chats.find((line) => line.botId === state.convo?.botId)?.name ?? "";
      // A card's buttons and form, to answer it here (spec 28.12).
      const answer = item.card && (
        <CardAnswer itemId={item.id} card={item.card} bot={who} api={api} />
      );
      if (item.document) {
        return (
          <DocumentReply text={item.text} cut={item.cut} doc={item.document}>
            {answer}
          </DocumentReply>
        );
      }
      {
        const held: Held = {
          itemId: item.id,
          who,
          text: item.text,
          reply: true,
          reaction: item.reaction,
        };
        const balloon = (
          <Holdable held={held} hold={hold}>
            <div
              className={`chat-bubble flex max-w-full flex-col gap-1 self-start rounded-bubble bg-bubble px-4 py-2.5 ${answer ? "w-full" : ""}`}
            >
              <PhoneMarkdown>{item.text}</PhoneMarkdown>
              {item.cut && <Cut />}
              {answer}
            </div>
            {item.reaction && (
              <ReactionMark emoji={item.reaction} onTap={hold && (() => hold(held))} />
            )}
          </Holdable>
        );
        return item.cloud ? <CloudReplyBox cloud={item.cloud}>{balloon}</CloudReplyBox> : balloon;
      }
    }
    case "tool":
      return <ToolRow item={item} api={api} state={state} />;
    case "turn":
      return <TurnLine item={item} />;
    case "files":
      return <FileTiles files={item.files} label={t.files.shared} api={api} state={state} />;
    case "approval": {
      const card = state.approvals.find((one) => one.approvalId === item.approvalId);
      if (card) {
        return (
          <ApprovalView
            card={card}
            sending={state.sending.includes(card.approvalId)}
            answer={(allow, note, how) => api.answerApproval(card.approvalId, allow, note, how)}
          />
        );
      }
      return (
        <p className="break-words text-muted text-sm">
          {t.chats.approvalLine(item.summary)}
          {item.status !== "pending" && ` — ${t.approval.ended[item.status]}`}
        </p>
      );
    }
    case "question": {
      const card = state.questions.find((one) => one.questionId === item.questionId);
      if (card) {
        return (
          <QuestionView
            card={card}
            sending={state.sending.includes(card.questionId)}
            answer={(text) => api.answerQuestion(card.questionId, text)}
            dismiss={() => api.dismissQuestion(card.questionId)}
          />
        );
      }
      const ended = (
        (item.note ? t.question.noteEnded : t.question.ended) as Record<string, string>
      )[item.status];
      return (
        <p className="break-words text-muted text-sm">
          {item.note ? t.chats.noteLine(item.text) : t.chats.questionLine(item.text)}
          {ended && ` — ${ended}`}
        </p>
      );
    }
    case "failed":
      return (
        <p role="alert" className="break-words text-danger text-sm">
          {t.chats.failedTurn}
          {item.error ? `: ${item.error}` : ""}
        </p>
      );
    case "notice":
      if (isWelcome(item)) {
        return <PhoneWelcome item={item} api={api} state={state} />;
      }
      return <Callout tone={item.level === "info" ? "info" : "warn"} title={item.text} />;
    default:
      return null;
  }
}

/** What the owner wrote that the computer has not shown back yet. */
export function PendingItem({ pending }: { pending: Pending }) {
  const c = useT().phone.chats;
  const reason = c.pending.reasons[pending.reason ?? "failed"] ?? c.pending.reasons.failed;
  const note =
    pending.status === "sending"
      ? c.pending.sending
      : pending.status === "sent"
        ? c.pending.sent
        : `${c.pending.notSent} ${reason}`;
  return (
    <div className={pending.status === "failed" ? "self-end text-danger" : "self-end"}>
      <Mine
        text={pending.text}
        note={note}
        files={pending.files?.map((file) => file.name)}
        quote={pending.replyTo?.text}
      />
    </div>
  );
}
