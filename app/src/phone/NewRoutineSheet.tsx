// A new routine from the phone (spec 28.19): which agent runs it, its name,
// what it asks and when. The computer sets it in the owner's time zone,
// as a routine made there, and it joins the list as it comes back.

import { useId, useState } from "react";
import { blankForm, type RoutineForm, scheduleOf } from "../features/routines/form";
import { useT } from "../i18n";
import type { ChatLine } from "../lib/protocol.gen";
import { isMaker } from "./chatOrder";
import { Field, fieldClass, NoPowers, useMaking } from "./making";
import { PhoneSchedule } from "./PhoneSchedule";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { Sheet } from "./shell/Sheet";

/** The agents a routine can be for: the main assistant first, then by name; not the Maker. */
export function routineAgents(state: PhoneState): ChatLine[] {
  const main = (line: ChatLine) => (line.botId === state.mainBotId ? 0 : 1);
  return state.chats
    .filter((line) => !isMaker(line, state.marks))
    .sort((a, b) => main(a) - main(b) || a.name.localeCompare(b.name));
}

/** Whether the form can go: what the computer would refuse anyway stays its to say. */
function filled(form: RoutineForm, botId: string): boolean {
  return (
    botId !== "" &&
    form.name.trim() !== "" &&
    form.prompt.trim() !== "" &&
    (form.frequency !== "days" || form.days.length > 0) &&
    (form.frequency !== "interval" || form.every >= 1)
  );
}

export function NewRoutineSheet({
  api,
  state,
  onClose,
}: {
  api: PhoneApi;
  state: PhoneState;
  onClose(): void;
}) {
  const t = useT();
  const w = t.phoneCreate;
  const d = t.routines.dialog;
  const agents = routineAgents(state);
  const [botId, setBotId] = useState(() => agents[0]?.botId ?? "");
  const [form, setForm] = useState<RoutineForm>(blankForm);
  const change = (patch: Partial<RoutineForm>) => setForm((was) => ({ ...was, ...patch }));
  const bot = agents.find((line) => line.botId === botId)?.name ?? "";
  const { powers, busy, said, make } = useMaking(api);
  const formId = useId();

  const submit = async () => {
    const acted = await make({
      kind: "routine",
      botId,
      name: form.name.trim(),
      prompt: form.prompt.trim(),
      schedule: scheduleOf(form),
    });
    if (acted) {
      onClose();
    }
  };

  const footer = powers.on && (
    <PhoneButton look="primary" type="submit" form={formId} disabled={busy || !filled(form, botId)}>
      {busy ? w.creating : w.create}
    </PhoneButton>
  );

  return (
    <Sheet title={w.newRoutine} onClose={onClose} busy={busy} footer={footer}>
      {!powers.on ? (
        <NoPowers powers={powers} title={w.newRoutine} />
      ) : (
        <form
          id={formId}
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Field label={d.agent}>
            {(id) => (
              <select
                id={id}
                value={botId}
                disabled={busy}
                onChange={(event) => setBotId(event.target.value)}
                className={fieldClass}
              >
                {agents.map((line) => (
                  <option key={line.botId} value={line.botId}>
                    {line.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={d.name}>
            {(id) => (
              <input
                id={id}
                required
                maxLength={80}
                value={form.name}
                disabled={busy}
                placeholder={d.namePlaceholder}
                onChange={(event) => change({ name: event.target.value })}
                className={fieldClass}
              />
            )}
          </Field>
          <Field label={d.prompt(bot)}>
            {(id) => (
              <textarea
                id={id}
                required
                rows={4}
                value={form.prompt}
                disabled={busy}
                placeholder={d.promptPlaceholder}
                onChange={(event) => change({ prompt: event.target.value })}
                className={`${fieldClass} resize-none`}
              />
            )}
          </Field>
          <PhoneSchedule form={form} change={change} bot={bot} disabled={busy} />
          {said && (
            <p role="alert" className="text-danger text-sm">
              {said}
            </p>
          )}
        </form>
      )}
    </Sheet>
  );
}
