// Asks before something the owner should know the end of, in a sheet.

import { type ReactNode, useState } from "react";
import { useT } from "../../i18n";
import { PhoneButton } from "../parts";
import { Sheet } from "./Sheet";

export function ConfirmSheet({
  title,
  children,
  confirmLabel,
  look = "danger",
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** "danger" for what cannot be undone from here. */
  look?: "danger" | "primary";
  onConfirm(): Promise<unknown>;
  onClose(): void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
    onClose();
  };
  return (
    <Sheet
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <PhoneButton disabled={busy} onClick={onClose}>
            {t.common.cancel}
          </PhoneButton>
          <PhoneButton look={look} disabled={busy} onClick={() => void confirm()}>
            {confirmLabel}
          </PhoneButton>
        </>
      }
    >
      <p className="text-ink-soft">{children}</p>
    </Sheet>
  );
}
