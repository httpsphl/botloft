// The models of Antigravity or Codex in the chat's menu (spec 53.8), each
// with what it is for. The effort is picked beside the menu, the same way
// on every engine.

import { useT } from "../../i18n";
import {
  type EngineModel,
  familyOf,
  idAt,
  type Level,
  modelOf,
  type OtherEngine,
  runningId,
} from "../../lib/engineModels";
import { useAppStore } from "../../store/context";
import { needsHelp } from "../engines/engineFacts";
import { useEngineCheck } from "../engines/useEngineCheck";
import { useEngineModels } from "../models/useEngineModels";
import type { ModelsProps } from "./ClaudeModels";
import { OlderModels } from "./OlderModels";
import { PickerOption } from "./PickerOption";

export function EngineModels({
  bot,
  engine,
  open,
  waits,
  onPick,
}: ModelsProps & { engine: OtherEngine }) {
  const t = useT();
  const m = t.chat.agentModel;
  const { stage } = useEngineCheck(engine);
  const here = bot.agent === engine;
  const away = !here && needsHelp(stage);
  const { models, failed } = useEngineModels(engine, open && !away);
  if (away) {
    return <NotReady name={t.bots.dialog.agent.engine[engine]} />;
  }

  const chosen = here ? bot.agentModel : null;
  const on = models && modelOf(models, chosen);
  // On the engine's default it stays on the one it ran on (spec 53.8).
  const held = here && chosen === null ? bot.modelVersion : null;
  const heldName = held && models && modelOf(models, held)?.model.name;
  // The effort it has goes along, where the model takes it.
  const now = here && models ? modelOf(models, runningId(bot))?.level : null;
  const effort: Level | null = now ?? (bot.effort === "default" ? null : bot.effort);

  const pick = (model: EngineModel) => {
    const id = idAt(model, effort);
    const changes = !here || on?.model !== model;
    onPick({ engine, model: id, name: model.name, changes });
  };

  const purpose = (model: EngineModel) => {
    const family = familyOf(model);
    const { purposes, other } = t.chat.engines;
    const words = family && { ...t.chat.model.hints.families, ...purposes }[family];
    return words?.(bot.name) ?? model.description ?? other(bot.name, model.name);
  };
  const option = (model: EngineModel) => (
    <PickerOption
      key={model.ids[0]?.id ?? model.name}
      name={model.name}
      hint={purpose(model)}
      checked={on?.model === model}
      disabled={waits}
      onSelect={() => pick(model)}
    />
  );

  return (
    <>
      <PickerOption
        name={m.short}
        hint={held ? m.defaultHeld(bot.name, heldName ?? held) : m.defaultHint(bot.name)}
        checked={here && chosen === null}
        disabled={waits}
        onSelect={() =>
          // The default again takes it to what that is today.
          onPick({
            engine,
            model: null,
            name: m.short,
            changes: !here || chosen !== null || held !== null,
          })
        }
      />
      {models === null && (
        <p className={`px-2.5 py-2 text-xs ${failed ? "text-danger" : "text-muted"}`}>
          {failed ? m.listFailed : m.loading}
        </p>
      )}
      {models?.filter((model) => !model.older).map(option)}
      <OlderModels inUse={on?.model.older ?? false}>
        {(models ?? []).filter((model) => model.older).map(option)}
      </OlderModels>
      {/* Chosen before and not on the list any more: it is still its model. */}
      {models && chosen && !on && (
        <PickerOption
          name={chosen}
          hint={m.gone}
          checked
          onSelect={() => onPick({ engine, model: chosen, name: chosen, changes: false })}
        />
      )}
    </>
  );
}

/** Not installed, or without a sign-in: where to put that right. */
function NotReady({ name }: { name: string }) {
  const t = useT();
  const store = useAppStore();
  return (
    <div className="flex flex-col items-start gap-1 px-2.5 pb-2 text-xs">
      <p className="text-muted">{t.engines.off.notReady(name)}</p>
      <button
        type="button"
        role="menuitem"
        onClick={() => store.getState().openSettingsPart("agents")}
        className="font-medium text-accent-text hover:underline"
      >
        {t.chat.engines.setUp}
      </button>
    </div>
  );
}
