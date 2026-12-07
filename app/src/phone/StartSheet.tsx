// A sheet that starts something in the chat (spec 49.6): a field for what
// the owner wants, and a button that sends the phrase built from it. It does
// not close while the message goes, so the chat does not switch unseen.

import { useState } from "react";
import { useT } from "../i18n";
import { Dialog } from "../ui/Dialog";
import { PhoneButton } from "./parts";

export function StartSheet({
  title,
  explain,
  field,
  placeholder,
  go,
  failed,
  send,
  close,
}: {
  title: string;
  explain: string;
  field: string;
  placeholder: string;
  go: string;
  failed: string;
  /** False when it could not be sent. */
  send(what: string): Promise<boolean>;
  close(): void;
}) {
  const words = useT().phoneMain;
  const [what, setWhat] = useState("");
  const [sending, setSending] = useState(false);
  const [didFail, setDidFail] = useState(false);
  const start = async () => {
    setSending(true);
    setDidFail(false);
    const sent = await send(what.trim());
    setSending(false);
    if (sent) {
      close();
    } else {
      setDidFail(true);
    }
  };
  return (
    <Dialog
      title={title}
      onClose={sending ? () => undefined : close}
      footer={
        <div className="flex w-full gap-2">
          <PhoneButton disabled={sending} onClick={close}>
            {words.cancel}
          </PhoneButton>
          <PhoneButton look="primary" disabled={sending || what.trim() === ""} onClick={start}>
            {go}
          </PhoneButton>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-ink-soft text-sm">{explain}</p>
        <label className="flex flex-col gap-1.5">
          <span className="font-medium text-sm">{field}</span>
          <textarea
            autoFocus
            value={what}
            placeholder={placeholder}
            rows={3}
            onChange={(event) => setWhat(event.target.value)}
            className="resize-none rounded-bubble border border-line bg-panel px-4 py-2.5 text-base text-ink"
          />
        </label>
        {didFail && (
          <p role="alert" className="text-danger text-sm">
            {failed}
          </p>
        )}
      </div>
    </Dialog>
  );
}
