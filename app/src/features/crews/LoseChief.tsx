import { useT } from "../../i18n";
import { isDailySummary } from "../../lib/dailySummary";
import type { Crew } from "../../lib/protocol.gen";
import { routinesOf } from "../../store/app";
import { useApp } from "../../store/context";
import { Confirm } from "../../ui/Confirm";

/**
 * Asks before `crew` is left without a chief (spec 10.2), saying in plain
 * words what it loses: by deleting or archiving the chief, by "Stop being
 * chief" or by choosing nobody. The daily summary and automatic mode are
 * named only when the crew has them.
 */
export function LoseChief({
  crew,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  crew: Crew;
  confirmLabel: string;
  onConfirm(): Promise<unknown>;
  onClose(): void;
}) {
  const l = useT().crews.chief.lose;
  const chief = crew.leadBotId;
  const summary = useApp((state) =>
    chief === null
      ? false
      : routinesOf(state, chief).some((routine) => routine.enabled && isDailySummary(routine)),
  );
  return (
    <Confirm
      title={l.title(crew.name)}
      confirmLabel={confirmLabel}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <p>{l.intro}</p>
      <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
        <li>{l.plan}</li>
        <li>{l.failures}</li>
        <li>{l.newAgents}</li>
        {summary && <li>{l.summary}</li>}
        {crew.autoMode && <li>{l.autoMode}</li>}
      </ul>
      <p className="mt-3">{l.back}</p>
    </Confirm>
  );
}
