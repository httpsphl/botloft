import { type ReactNode, useState } from "react";
import { useT } from "../i18n";
import { errorText } from "../lib/api";
import { Button } from "./Button";
import { Callout } from "./Callout";
import { Details } from "./Details";
import { Dialog } from "./Dialog";

/**
 * Asks before something that cannot be undone from the app. The keyboard
 * starts on Cancel, so Enter alone never does it. When it fails, it stays
 * open and says so, and the owner can try again.
 */
export function Confirm({
  title,
  children,
  confirmLabel,
  variant = "danger",
  failureText,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** "primary" for what deletes nothing; the red button is for what does. */
  variant?: "danger" | "primary";
  /** A plain sentence for a failure; the error's own text stays under Details. */
  failureText?: string;
  onConfirm(): Promise<unknown>;
  onClose(): void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await onConfirm();
    } catch (error) {
      setFailure(errorText(error));
      setBusy(false);
      return;
    }
    setBusy(false);
    onClose();
  };
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button data-autofocus onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button variant={variant} disabled={busy} onClick={confirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-ink-soft text-sm leading-relaxed">{children}</div>
      {failure !== null && (
        <div className="mt-3">
          <Callout tone="danger" title={t.common.failed}>
            {failureText !== undefined && <p>{failureText}</p>}
            <Details>{failure}</Details>
          </Callout>
        </div>
      )}
    </Dialog>
  );
}
