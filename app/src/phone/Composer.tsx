// The box to write in, under a conversation (spec 28.12): text, photos and
// files (28.14), the agent's list of steps while it works (45.2), and what
// the message answers, quoted (9.3).

import { CornerUpLeft, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../i18n";
import { plainText } from "../lib/plainText";
import { AttachButtons, Chosen } from "./Attach";
import { asIs, FILE_MAX, FILES_MAX, type Outgoing, photo } from "./outgoing";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { SEND_MAX } from "./sending";
import { LiveSteps } from "./TurnWork";
import type { Convo } from "./talk";

/** Text left in the box from elsewhere; a new `at` leaves it again. */
export interface Draft {
  text: string;
  at: number;
}

/** What the message answers: an item of the chat, quoted, and whose it is. */
export interface ReplyTarget {
  itemId: string;
  who: string;
  text: string;
}

export function Composer({
  api,
  state,
  convo,
  name,
  draft,
  replyTo,
  setReplyTo,
  onSend,
}: {
  api: PhoneApi;
  state: PhoneState;
  convo: Convo;
  name: string;
  draft?: Draft | undefined;
  replyTo: ReplyTarget | null;
  setReplyTo(target: ReplyTarget | null): void;
  /** The owner sent something: the conversation follows its end again. */
  onSend(): void;
}) {
  const words = useT();
  const c = words.phone.chats;
  const [text, setText] = useState("");
  const [tooLong, setTooLong] = useState(false);
  const [files, setFiles] = useState<Outgoing[]>([]);
  /** Why a file was left out, if one was. */
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const failed = convo.pending.find((pending) => pending.status === "failed");

  // A message that did not go comes back to the box, if the box is empty,
  // and so do its files.
  const failedText = failed?.text;
  const failedFiles = failed?.files;
  useEffect(() => {
    if (failedText !== undefined) {
      setText((now) => (now === "" ? failedText : now));
    }
  }, [failedText]);
  useEffect(() => {
    if (failedFiles) {
      setFiles((now) => (now.length === 0 ? failedFiles : now));
    }
  }, [failedFiles]);
  useEffect(() => {
    if (draft) {
      setText((now) => (now.trim() === "" ? draft.text : now));
    }
  }, [draft]);

  const pick = async (picked: File[], asPhoto: boolean) => {
    setFileNote(null);
    const room = FILES_MAX - files.length;
    if (picked.length > room) {
      setFileNote(c.composer.tooMany);
    }
    setPreparing(asPhoto);
    const ready: Outgoing[] = [];
    for (const file of picked.slice(0, Math.max(0, room))) {
      const out = asPhoto ? await photo(file) : asIs(file);
      if (out.blob.size > FILE_MAX) {
        setFileNote(c.composer.tooBig(file.name));
      } else {
        ready.push(out);
      }
    }
    setPreparing(false);
    setFiles((now) => [...now, ...ready].slice(0, FILES_MAX));
  };
  const submit = async () => {
    const bytes = new TextEncoder().encode(text.trim()).length;
    if (bytes === 0 && files.length === 0) {
      return;
    }
    if (bytes > SEND_MAX) {
      setTooLong(true);
      return;
    }
    setTooLong(false);
    setFileNote(null);
    onSend();
    const [body, chosen, quoted] = [text, files, replyTo];
    setText("");
    setFiles([]);
    setReplyTo(null);
    await api.write(
      body,
      chosen,
      quoted ? { itemId: quoted.itemId, text: quoted.text } : undefined,
    );
  };

  return (
    <form
      className="sticky bottom-[var(--kb,0px)] flex flex-col gap-2 bg-panel pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <LiveSteps convo={convo} name={name} />
      {replyTo && (
        <div className="flex items-center gap-2 rounded-xl border-work border-l-2 bg-bubble py-1.5 pr-1 pl-3 text-sm">
          <CornerUpLeft aria-hidden size={14} className="shrink-0 text-muted" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-muted text-xs">{words.chat.reply.replyingTo(replyTo.who)}</span>
            <span className="truncate">{plainText(replyTo.text)}</span>
          </div>
          <button
            type="button"
            aria-label={words.chat.reply.cancel}
            onClick={() => setReplyTo(null)}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted active:bg-sunken"
          >
            <X aria-hidden size={18} />
          </button>
        </div>
      )}
      {tooLong && (
        <p role="alert" className="text-danger text-sm">
          {c.composer.tooLong}
        </p>
      )}
      {fileNote && (
        <p role="alert" className="text-danger text-sm">
          {fileNote}
        </p>
      )}
      {preparing && (
        <p role="status" className="text-muted text-sm">
          {c.composer.preparing}
        </p>
      )}
      <Chosen files={files} remove={(at) => setFiles((now) => now.filter((_, i) => i !== at))} />
      <div className="flex items-end gap-2">
        <AttachButtons disabled={preparing || files.length >= FILES_MAX} pick={pick} />
        <textarea
          aria-label={c.composer.label(name)}
          placeholder={c.composer.placeholder}
          value={text}
          rows={2}
          onChange={(event) => {
            setText(event.target.value);
            setTooLong(false);
          }}
          className="max-h-40 min-h-12 min-w-0 flex-1 resize-none rounded-bubble border border-line bg-panel px-4 py-2.5 text-base text-ink shadow-rest"
        />
        <PhoneButton
          look="primary"
          type="submit"
          disabled={
            (text.trim() === "" && files.length === 0) || preparing || state.link !== "online"
          }
          className="flex-none"
        >
          {c.composer.send}
        </PhoneButton>
      </div>
    </form>
  );
}
