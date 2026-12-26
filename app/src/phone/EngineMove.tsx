// What moving an agent to another engine means (spec 30.5), told on the
// phone before each move: what stays, and what goes to that company.

import { COMPANY } from "../features/engines/company";
import { useT } from "../i18n";
import type { PickedModel } from "./ModelSection";
import { ConfirmSheet } from "./shell/ConfirmSheet";

export function EngineMove({
  name,
  picked,
  onMove,
  onClose,
}: {
  name: string;
  picked: PickedModel;
  onMove(): Promise<unknown>;
  onClose(): void;
}) {
  const t = useT();
  const words = t.bots.dialog.agent;
  const { agent } = picked.on;
  return (
    <ConfirmSheet
      title={t.chat.engines.changeTitle(name, words.engine[agent])}
      confirmLabel={t.chat.engines.change}
      look="primary"
      onConfirm={onMove}
      onClose={onClose}
    >
      <span className="block">{words.changes(name)}</span>
      <span className="mt-2 block">{words.goesTo(COMPANY[agent])}</span>
    </ConfirmSheet>
  );
}
