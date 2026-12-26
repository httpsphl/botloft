// What picking a model of another engine means (spec 30.5), told the first
// time for each engine: what stays, what goes to that company and whose
// plan is used from then on.

import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { Confirm } from "../../ui/Confirm";
import { COMPANY } from "../engines/company";
import type { Pick } from "./useChooseModel";

export function EngineChange({
  bot,
  pick,
  onMove,
  onClose,
}: {
  bot: Bot;
  pick: Pick;
  onMove(pick: Pick): Promise<void>;
  onClose(): void;
}) {
  const t = useT();
  const words = t.bots.dialog.agent;
  const m = t.chat.engines;
  const name = words.engine[pick.engine];
  return (
    <Confirm
      title={m.changeTitle(bot.name, name)}
      confirmLabel={m.change}
      variant="primary"
      failureText={t.chat.model.failed}
      onConfirm={() => onMove(pick)}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2.5">
        <p>{words.changes(bot.name)}</p>
        <p>{words.goesTo(COMPANY[pick.engine])}</p>
        {pick.engine === "agy" && <p>{words.experimental}</p>}
        {pick.engine === "codex" && <p>{words.experimentalCodex}</p>}
        <p className="text-muted text-xs">{m.once(name)}</p>
      </div>
    </Confirm>
  );
}
