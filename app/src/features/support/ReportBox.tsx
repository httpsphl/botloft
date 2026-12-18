// The box that sends a report or a message to support (spec 52.4): the same
// everywhere. It needs no provider: the caller says what kind it is, gives
// the technical text and a function that sends. The owner can read all that
// goes before pressing Send; nothing is sent on its own.

import { Check, Copy, Send } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { SupportKind } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Details } from "../../ui/Details";
import { TextArea } from "../../ui/Field";
import { failureReason, NOTE_MAX_CHARS, type SendReport } from "./send";

/** How long "Copied" shows. */
const COPIED_MS = 2000;

type Status = "idle" | "sending" | "sent" | { failed: string };

interface Props {
  kind: SupportKind;
  /** The technical text that goes along (`useReportText`); shown in full. */
  details: string;
  /** Sends the note and the technical text (empty when the owner left it out). */
  send: SendReport;
  /** Called once after a send worked. */
  onSent?: () => void;
}

export function ReportBox({ kind, details, send, onSent }: Props) {
  const t = useT().support;
  const [note, setNote] = useState("");
  const [include, setInclude] = useState(true);
  const [status, setStatus] = useState<Status>("idle");
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const checkId = useId();
  const emailId = useId();
  const statusLine = useRef<HTMLDivElement>(null);

  // The form leaves once it is sent, and the button that had the keyboard
  // with it: the line that says so takes it, not the top of the window.
  useEffect(() => {
    if (status === "sent") {
      statusLine.current?.focus();
    }
  }, [status]);

  useEffect(() => {
    if (copy !== "copied") {
      return;
    }
    const timer = setTimeout(() => setCopy("idle"), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copy]);

  const message = kind === "message";
  // A message always has its note; a problem may go with the details alone.
  const goes = message && !include ? "" : details;
  const needsNote = message && note.trim() === "";
  const tooLong = note.length > NOTE_MAX_CHARS;
  const sending = status === "sending";

  const submit = async () => {
    if (sending || needsNote || tooLong) {
      return;
    }
    setStatus("sending");
    try {
      await send(note, goes);
      setStatus("sent");
      onSent?.();
    } catch (error) {
      setStatus({ failed: failureReason(error) });
    }
  };

  const copyAll = async () => {
    const text = [note.trim(), goes].filter((part) => part !== "").join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopy("copied");
    } catch {
      // No clipboard here: the text opens below, selectable.
      setCopy("failed");
    }
  };

  const words = status === "idle" ? null : sentence(t, status);

  return (
    <div className="flex flex-col gap-3">
      {status !== "sent" && (
        <>
          <TextArea
            label={message ? t.box.noteMessage : t.box.noteProblem}
            hint={message ? t.box.noteMessageHint : t.box.noteProblemHint}
            max={NOTE_MAX_CHARS}
            rows={4}
            // A dialog that opens the box puts the keyboard here (useModal.ts).
            data-autofocus
            value={note}
            required={message}
            onChange={(event) => setNote(event.target.value)}
          />
          {message && (
            <label htmlFor={checkId} className="flex items-center gap-2 text-sm">
              <input
                id={checkId}
                type="checkbox"
                checked={include}
                onChange={(event) => setInclude(event.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              {t.box.includeDetails}
            </label>
          )}
          {goes === "" ? (
            <p className="text-muted text-xs">{t.box.nothingTechnical}</p>
          ) : (
            <Details label={t.box.whatGoes} open={copy === "failed"}>
              <div className="max-h-48 overflow-auto">{goes}</div>
            </Details>
          )}
          <p id={emailId} className="text-muted text-xs">
            {t.box.emailNote}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              icon={Send}
              aria-describedby={emailId}
              aria-busy={sending}
              disabled={sending || needsNote || tooLong}
              onClick={submit}
            >
              {sending ? t.box.sending : t.box.send}
            </Button>
            <Button icon={copy === "copied" ? Check : Copy} onClick={copyAll}>
              {copy === "copied" ? t.box.copied : t.box.copy}
            </Button>
          </div>
        </>
      )}
      {/* Always there, so what it says is announced when it changes. */}
      <div
        ref={statusLine}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="text-sm outline-none empty:hidden"
      >
        {copy === "failed" && status !== "sent" ? (
          // With no technical text shown, there is no "What goes along" to point at.
          <p>{goes === "" ? t.box.copyFailedNote : t.box.copyFailed}</p>
        ) : null}
        {words ? <p className={failed(status) ? "text-danger" : "text-ink-soft"}>{words}</p> : null}
      </div>
    </div>
  );
}

function failed(status: Status): status is { failed: string } {
  return typeof status === "object";
}

/** What the status line says; nothing while it is only sending. */
function sentence(t: ReturnType<typeof useT>["support"], status: Exclude<Status, "idle">) {
  if (status === "sent") {
    return t.box.sent;
  }
  if (failed(status)) {
    const sentences: Record<string, string> = t.failures;
    return (
      (Object.hasOwn(sentences, status.failed) ? sentences[status.failed] : undefined) ??
      t.failures.other
    );
  }
  return null;
}
