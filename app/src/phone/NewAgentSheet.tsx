// A new agent from the phone (spec 28.19): its crew, or none for an
// assistant of its own (spec 46.3), its name, role and instructions, and
// how it looks. The computer makes it as its own dialog does; once made,
// its chat opens.

import { useId, useState } from "react";
import { BotAvatar } from "../features/bots/BotAvatar";
import { PICKED_SHAPES } from "../features/bots/ShapePicker";
import { useT } from "../i18n";
import { leastUsedShape, NO_WEAR } from "../lib/mascot";
import { AVATAR_PALETTE, type BotShape, type PhoneCrew } from "../lib/protocol.gen";
import { isAssistant } from "./chatOrder";
import { Field, fieldClass, NoPowers, useMaking } from "./making";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { Sheet } from "./shell/Sheet";

/** How a toy shows before its color is picked, as on the computer. */
const UNSET = "#8a8a84";

/** The crews a new agent may join, in the owner's order: not the Maker's, nor an assistant's own. */
export function joinable(state: PhoneState): PhoneCrew[] {
  const place = (id: string) => {
    const at = state.crewOrder.indexOf(id);
    return at < 0 ? Number.MAX_SAFE_INTEGER : at;
  };
  return Object.values(state.marks)
    .filter((crew) => !crew.maker && !crew.assistant)
    .sort((a, b) => place(a.id) - place(b.id) || a.name.localeCompare(b.name));
}

/** The shapes the crew's agents have, or the assistants' with no crew. */
function shapesIn(state: PhoneState, crewId: string): BotShape[] {
  return state.chats
    .filter((line) => (crewId === "" ? isAssistant(line, state.marks) : line.crewId === crewId))
    .flatMap((line) => (line.shape ? [line.shape] : []));
}

export function NewAgentSheet({
  api,
  state,
  crew,
  onClose,
}: {
  api: PhoneApi;
  state: PhoneState;
  /** The crew the list shows, to start in. */
  crew: string | null;
  onClose(): void;
}) {
  const t = useT();
  const w = t.phoneCreate;
  const d = t.bots.dialog;
  const crews = joinable(state);
  const [crewId, setCrewId] = useState(
    () => crews.find((one) => one.id === crew)?.id ?? crews[0]?.id ?? "",
  );
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [instructions, setInstructions] = useState("");
  const [color, setColor] = useState<string | null>(null);
  // Until the owner picks one, a shape its crew uses least (spec 44.2).
  const [picked, setPicked] = useState<BotShape | null>(null);
  const shape = picked ?? leastUsedShape("new", shapesIn(state, crewId));
  const { powers, busy, said, make } = useMaking(api);
  const formId = useId();

  const submit = async () => {
    const acted = await make({
      kind: "agent",
      ...(crewId ? { crewId } : {}),
      name: name.trim(),
      role: role.trim(),
      instructions: instructions.trim(),
      ...(color ? { color } : {}),
      shape,
    });
    if (acted) {
      onClose();
      if (acted.botId) {
        void api.openChat(acted.botId);
      }
    }
  };

  const footer = powers.on && (
    <PhoneButton look="primary" type="submit" form={formId} disabled={busy || name.trim() === ""}>
      {busy ? w.creating : w.create}
    </PhoneButton>
  );

  return (
    <Sheet title={w.newAgent} onClose={onClose} busy={busy} footer={footer}>
      {!powers.on ? (
        <NoPowers powers={powers} title={w.newAgent} />
      ) : (
        <form
          id={formId}
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Field label={w.crew}>
            {(id) => (
              <select
                id={id}
                value={crewId}
                disabled={busy}
                onChange={(event) => setCrewId(event.target.value)}
                className={fieldClass}
              >
                {crews.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
                <option value="">{w.noCrew}</option>
              </select>
            )}
          </Field>
          <Field label={d.name} hint={d.nameHint}>
            {(id) => (
              <input
                id={id}
                required
                maxLength={60}
                value={name}
                disabled={busy}
                placeholder={d.namePlaceholder}
                onChange={(event) => setName(event.target.value)}
                className={fieldClass}
              />
            )}
          </Field>
          <Field label={d.role}>
            {(id) => (
              <input
                id={id}
                value={role}
                disabled={busy}
                placeholder={d.rolePlaceholder}
                onChange={(event) => setRole(event.target.value)}
                className={fieldClass}
              />
            )}
          </Field>
          <Field label={d.instructions}>
            {(id) => (
              <textarea
                id={id}
                rows={4}
                value={instructions}
                disabled={busy}
                placeholder={d.instructionsPlaceholder}
                onChange={(event) => setInstructions(event.target.value)}
                className={`${fieldClass} resize-none`}
              />
            )}
          </Field>
          <Colors color={color} pick={setColor} disabled={busy} />
          <Shapes shape={shape} color={color ?? UNSET} pick={setPicked} disabled={busy} />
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

const choiceClass = (on: boolean) =>
  `inline-flex h-11 min-w-11 items-center justify-center rounded-xl ${on ? "ring-2 ring-accent" : ""}`;

function Colors({
  color,
  pick,
  disabled,
}: {
  color: string | null;
  pick(color: string | null): void;
  disabled: boolean;
}) {
  const t = useT();
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-1.5">
      <legend className="mb-1.5 font-medium text-ink-soft text-sm">{t.phoneCreate.color}</legend>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          aria-pressed={color === null}
          onClick={() => pick(null)}
          className={`${choiceClass(color === null)} px-3 text-ink-soft text-sm`}
        >
          {t.phoneCreate.colorAuto}
        </button>
        {AVATAR_PALETTE.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={t.bots.dialog.swatch(swatch)}
            aria-pressed={color === swatch}
            onClick={() => pick(swatch)}
            className={choiceClass(color === swatch)}
          >
            <span
              aria-hidden
              className="h-7 w-7 rounded-full border border-line"
              style={{ background: swatch }}
            />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Shapes({
  shape,
  color,
  pick,
  disabled,
}: {
  shape: BotShape;
  color: string;
  pick(shape: BotShape): void;
  disabled: boolean;
}) {
  const words = useT().bots.wear;
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-1.5">
      <legend className="mb-1.5 font-medium text-ink-soft text-sm">{words.shape}</legend>
      <div className="flex flex-wrap gap-1">
        {PICKED_SHAPES.map((one) => (
          <button
            key={one}
            type="button"
            aria-label={words.shapes[one]}
            aria-pressed={shape === one}
            onClick={() => pick(one)}
            className={choiceClass(shape === one)}
          >
            {/* Made again for each color, as on the computer. */}
            <BotAvatar key={color} color={color} size={32} shape={one} wear={NO_WEAR} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
