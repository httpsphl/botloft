import { useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import type { Crew } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { useChiefChoice } from "./ChiefChoice";

/**
 * "Chief…" in the crew's menu (spec 10.2): who leads the crew, nobody, or
 * a new agent made as its chief.
 */
export function ChiefDialog({ crew, onClose }: { crew: Crew; onClose(): void }) {
  const t = useT();
  const chief = useChiefChoice(crew, onClose);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!(await chief.apply())) {
        onClose();
      }
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  };

  if (chief.dialog) {
    return chief.dialog;
  }
  return (
    <Dialog
      title={t.crews.chief.title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t.common.cancel}</Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              if (!chief.asks(save)) {
                void save();
              }
            }}
          >
            {t.crews.save}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {chief.field}
        {error && (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
