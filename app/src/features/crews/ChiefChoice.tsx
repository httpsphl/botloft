import { type ReactNode, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Crew } from "../../lib/protocol.gen";
import { botsOf } from "../../store/app";
import { useApi, useApp } from "../../store/context";
import { SelectField } from "../../ui/Field";
import { BotDialog } from "../bots/BotDialog";
import { LoseChief } from "./LoseChief";

const NO_CHIEF = "none";
const NEW_CHIEF = "new";

/** Who leads, as the field has it: an agent's id, nobody or a new agent. */
type Choice = string;

export interface ChiefChoice {
  /** `null` for a crew being created, which always starts with its chief. */
  field: ReactNode | null;
  /**
   * Before saving: `true` when the crew would be left without a chief; the
   * question about what it loses shows instead, and `save` runs once the
   * owner agrees.
   */
  asks(save: () => Promise<void>): boolean;
  /**
   * After the rest is saved: the crew gets the chief chosen. `true` when the
   * new chief's form now shows; it closes the dialog itself.
   */
  apply(): Promise<boolean>;
  /** What shows in place of the dialog: the question or the new chief's form. */
  dialog: ReactNode | null;
}

/**
 * The chief of a crew that exists (spec 10.2): one of its agents, nobody or
 * a new agent made as chief. The crew's menu and its edit dialog both use
 * it, so they work the same.
 */
export function useChiefChoice(crew: Crew | undefined, onClose: () => void): ChiefChoice {
  const t = useT();
  const api = useApi();
  const putCrew = useApp((state) => state.putCrew);
  const current: Choice = crew?.leadBotId ?? NO_CHIEF;
  const [choice, setChoice] = useState<Choice>(current);
  const [stage, setStage] = useState<{ save: () => Promise<void> } | "new" | null>(null);

  const asks = (save: () => Promise<void>) => {
    if (!crew || choice !== NO_CHIEF || current === NO_CHIEF) {
      return false;
    }
    setStage({ save });
    return true;
  };
  const apply = async () => {
    if (!crew || choice === current) {
      return false;
    }
    if (choice === NEW_CHIEF) {
      setStage("new");
      return true;
    }
    const botId = choice === NO_CHIEF ? null : choice;
    putCrew(await api.call("crews.setLead", { crewId: crew.id, botId }));
    return false;
  };

  if (!crew) {
    return { field: null, asks, apply, dialog: null };
  }
  let dialog: ReactNode | null = null;
  if (stage === "new") {
    dialog = <BotDialog crewId={crew.id} chief onClose={onClose} />;
  } else if (stage !== null) {
    dialog = (
      <LoseChief
        crew={crew}
        confirmLabel={t.crews.chief.lose.confirm}
        onConfirm={stage.save}
        onClose={() => setStage(null)}
      />
    );
  }
  return {
    field: <ChiefField crew={crew} value={choice} onChange={setChoice} />,
    asks,
    apply,
    dialog,
  };
}

function ChiefField({
  crew,
  value,
  onChange,
}: {
  crew: Crew;
  value: Choice;
  onChange(value: Choice): void;
}) {
  const c = useT().crews.chief;
  const bots = useApp(useShallow((state) => botsOf(state, crew.id)));
  return (
    <SelectField
      label={c.field}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      options={[
        ...bots.map((bot) => ({ value: bot.id, label: bot.name })),
        { value: NO_CHIEF, label: c.none },
        { value: NEW_CHIEF, label: c.createNew },
      ]}
      hint={value === NO_CHIEF ? c.noneHint : value === NEW_CHIEF ? c.newHint : c.hint}
    />
  );
}
