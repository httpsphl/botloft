// "Where it runs" in the routine form (spec 54.6): this computer or Claude's
// cloud, what each one means, and what is in the way of the cloud.

import { LoaderCircle } from "lucide-react";
import { useT } from "../../../i18n";
import type { Bot, CloudBlock, RoutinePlace } from "../../../lib/protocol.gen";
import { Button } from "../../../ui/Button";
import { Callout } from "../../../ui/Callout";
import { Choices } from "../../../ui/Choices";
import { FolderSetup } from "./FolderSetup";
import type { CheckState } from "./useCloudCheck";

export function PlaceField({
  bot,
  place,
  state,
  onChange,
}: {
  bot: Bot;
  place: RoutinePlace;
  state: CheckState;
  onChange(place: RoutinePlace): void;
}) {
  const c = useT().cloudRoutines;
  const cloud = place === "claude_cloud";
  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium text-ink-soft text-sm">{c.where}</p>
      <Choices
        label={c.where}
        value={place}
        options={[
          { value: "computer", label: c.computer },
          { value: "claude_cloud", label: c.cloud },
        ]}
        onChange={onChange}
      />
      <p className="text-muted text-xs">
        {cloud ? c.cloudHint(bot.name) : c.computerHint(bot.name)}
      </p>
      {cloud && <InTheWay bot={bot} state={state} />}
    </div>
  );
}

function InTheWay({ bot, state }: { bot: Bot; state: CheckState }) {
  const t = useT();
  const c = t.cloudRoutines;
  if (state.failed) {
    return (
      <Callout
        tone="danger"
        title={c.checkFailed}
        action={
          <Button size="sm" onClick={state.again}>
            {t.common.tryAgain}
          </Button>
        }
      />
    );
  }
  if (!state.check) {
    return (
      <p role="status" className="flex items-center gap-1.5 text-muted text-xs">
        <LoaderCircle aria-hidden size={12} className="animate-spin" />
        {c.checking}
      </p>
    );
  }
  const block: CloudBlock | undefined = state.check.blocks[0];
  if (!block) {
    return null;
  }
  if (block === "github") {
    return <FolderSetup bot={bot} onReady={state.again} />;
  }
  return <Callout tone="warn" title={c.blocks[block]} />;
}
