// What the owner can do with a message in a conversation (spec 28.12): a
// long press on what the agent wrote opens a sheet to react to it (8.9),
// reply to it (9.3) or copy its text. Keyboards and screen readers reach
// the same sheet by a button that shows when focused.

import { Copy, CornerUpLeft } from "lucide-react";
import { type ReactNode, useState } from "react";
import { asks } from "../features/chat/asks";
import { useT } from "../i18n";
import { plainText } from "../lib/plainText";
import { REACTIONS } from "../lib/protocol.gen";
import type { ReplyTarget } from "./Composer";
import { can } from "./hello";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { Sheet } from "./shell/Sheet";
import { useLongPress } from "./useLongPress";

/** The message a long press is on. */
export interface Held {
  itemId: string;
  /** Whose words: the agent's name, or who wrote to it. */
  who: string;
  text: string;
  /** The agent's own reply: it takes a reaction. */
  reply: boolean;
  /** The owner's reaction on it now. */
  reaction?: string | undefined;
}

/** A balloon that opens its sheet on a long press. */
export function Holdable({
  held,
  hold,
  children,
}: {
  held: Held;
  hold: ((held: Held) => void) | undefined;
  children: ReactNode;
}) {
  const w = useT().phoneTurn;
  const press = useLongPress(() => hold?.(held));
  if (!hold) {
    return <>{children}</>;
  }
  return (
    <div {...press} className="flex select-none flex-col gap-1 [-webkit-touch-callout:none]">
      {children}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => hold(held)}
        className="sr-only self-start rounded-lg px-2 py-1 text-muted text-xs focus:not-sr-only"
      >
        {w.options(held.who)}
      </button>
    </div>
  );
}

/** The owner's reaction under a reply; a tap opens the sheet to change it. */
export function ReactionMark({
  emoji,
  onTap,
}: {
  emoji: string;
  onTap?: (() => void) | undefined;
}) {
  const w = useT().phoneTurn;
  return (
    <button
      type="button"
      aria-label={w.yours(emoji)}
      onClick={onTap}
      disabled={!onTap}
      className="-mt-2 ml-3 flex h-8 min-w-11 items-center justify-center self-start rounded-full border border-line bg-panel px-2 text-base shadow-rest"
    >
      {emoji}
    </button>
  );
}

export function MessageActions({
  held,
  api,
  state,
  reply,
  onClose,
}: {
  held: Held;
  api: PhoneApi;
  state: PhoneState;
  reply(target: ReplyTarget): void;
  onClose(): void;
}) {
  const t = useT();
  const w = t.phoneTurn;
  const able = can(state, "reactions");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; alert: boolean } | null>(null);
  const react = async (emoji: string | null) => {
    setBusy(true);
    setNote(null);
    const done = await api.react(held.itemId, emoji);
    setBusy(false);
    if (done.ok) {
      onClose();
    } else {
      setNote({ text: t.chat.react.failed, alert: true });
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(held.text);
      setNote({ text: w.copied, alert: false });
    } catch {
      setNote({ text: w.copyFailed, alert: true });
    }
  };
  const footer = (
    <>
      {able && (
        <PhoneButton
          disabled={busy}
          onClick={() => {
            reply({ itemId: held.itemId, who: held.who, text: held.text });
            onClose();
          }}
        >
          <CornerUpLeft aria-hidden size={18} />
          {t.chat.reply.action}
        </PhoneButton>
      )}
      <PhoneButton disabled={busy} onClick={() => void copy()}>
        <Copy aria-hidden size={18} />
        {w.copy}
      </PhoneButton>
    </>
  );
  return (
    <Sheet title={w.about(held.who)} onClose={onClose} busy={busy} footer={footer}>
      <div className="flex flex-col gap-4">
        <p className="line-clamp-3 text-ink-soft text-sm">{plainText(held.text)}</p>
        {able && held.reply && (
          <div className="flex flex-col gap-2">
            <fieldset className="flex justify-between">
              <legend className="sr-only">{t.chat.react.action}</legend>
              {REACTIONS.map((emoji) => {
                const on = held.reaction === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    aria-pressed={on}
                    disabled={busy}
                    onClick={() => void react(on ? null : emoji)}
                    className={`flex size-11 items-center justify-center rounded-full text-2xl active:scale-95 disabled:opacity-45 ${
                      on ? "bg-sunken ring-2 ring-work" : "bg-bubble"
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </fieldset>
            {asks(held.text) && <p className="text-muted text-xs">{t.chat.react.answerHint}</p>}
          </div>
        )}
        {note && (
          <p
            role={note.alert ? "alert" : "status"}
            className={note.alert ? "text-danger text-sm" : "text-muted text-sm"}
          >
            {note.text}
          </p>
        )}
      </div>
    </Sheet>
  );
}
