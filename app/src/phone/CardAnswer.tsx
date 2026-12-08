// An agent's card answered from the phone (spec 8.11, 28.12): its buttons
// and the options to choose, its form with fields a thumb can fill, and,
// once answered, what was chosen. Only the version on screen is answered;
// the computer says when it moved on.

import { Check } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { useT } from "../i18n";
import { when } from "../lib/format";
import type { CardField, PhoneCardAct } from "../lib/protocol.gen";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";
import type { CardChoice } from "./turnTalk";

/** 16 px, so the phone does not zoom in on a field. */
const INPUT =
  "w-full rounded-xl border border-line-strong bg-panel px-3 py-2.5 text-base text-ink disabled:opacity-60";

export function CardAnswer({
  itemId,
  card,
  bot,
  api,
}: {
  itemId: string;
  card: PhoneCardAct;
  bot: string;
  api: Pick<PhoneApi, "actOnCard">;
}) {
  const t = useT().agentCards;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (card.answered) {
    return (
      <p className="mt-1 flex items-center gap-2 border-line border-t pt-2 text-sm">
        <Check aria-hidden size={16} className="shrink-0 text-ok" />
        <span className="min-w-0 flex-1">
          {card.answered.button !== undefined ? t.pressed(card.answered.button) : t.sent}
        </span>
        <time className="shrink-0 text-muted text-xs">{when(card.answered.at)}</time>
      </p>
    );
  }
  const send = async (choice: CardChoice) => {
    setBusy(true);
    setProblem(null);
    const acted = await api.actOnCard(itemId, card.version, choice);
    // Taken: the card comes back answered.
    if (acted.ok) {
      return;
    }
    setBusy(false);
    setProblem(
      acted.reason === "changed"
        ? t.changed(bot)
        : acted.reason === "invalid"
          ? t.invalid
          : t.failed,
    );
  };
  return (
    <div className="mt-1 flex flex-col gap-3">
      {card.buttons.length > 0 && (
        <div className="flex flex-col gap-2">
          {card.buttons.map((button) => (
            <PhoneButton
              key={button.id}
              className="flex-none"
              disabled={busy}
              onClick={() => void send({ button: button.id })}
            >
              {button.label}
            </PhoneButton>
          ))}
        </div>
      )}
      {card.form && (
        <CardFormHere
          fields={card.form.fields}
          submit={card.form.submit ?? t.send}
          disabled={busy}
          send={(form) => void send({ form })}
        />
      )}
      {problem && (
        <p role="alert" className="text-danger text-sm">
          {problem}
        </p>
      )}
    </div>
  );
}

function CardFormHere({
  fields,
  submit,
  disabled,
  send,
}: {
  fields: CardField[];
  submit: string;
  disabled: boolean;
  send: (values: Record<string, string>) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const set = (id: string, value: string) => setValues((now) => ({ ...now, [id]: value }));
  const missing = fields.some(
    (field) => field.required && field.kind !== "check" && !(values[field.id] ?? "").trim(),
  );
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!missing && !disabled) {
      send(
        Object.fromEntries(
          fields.map((field) => [
            field.id,
            values[field.id] ?? (field.kind === "check" ? "false" : ""),
          ]),
        ),
      );
    }
  };
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {fields.map((field) => (
        <FieldHere
          key={field.id}
          field={field}
          value={values[field.id] ?? ""}
          disabled={disabled}
          set={(value) => set(field.id, value)}
        />
      ))}
      <PhoneButton
        type="submit"
        look="primary"
        className="flex-none"
        disabled={disabled || missing}
      >
        {submit}
      </PhoneButton>
    </form>
  );
}

function FieldHere({
  field,
  value,
  disabled,
  set,
}: {
  field: CardField;
  value: string;
  disabled: boolean;
  set: (value: string) => void;
}) {
  const t = useT().agentCards;
  const id = useId();
  if (field.kind === "check") {
    return (
      <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-base">
        <input
          id={id}
          type="checkbox"
          checked={value === "true"}
          disabled={disabled}
          onChange={(event) => set(event.target.checked ? "true" : "false")}
          className="h-5 w-5 shrink-0 accent-[var(--accent)]"
        />
        {field.label}
      </label>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm">
        {field.label}
        {field.required && <span className="ml-1.5 text-muted text-xs">{t.required}</span>}
      </label>
      {field.kind === "choice" ? (
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => set(event.target.value)}
          className={INPUT}
        >
          <option value="">{t.pick}</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : field.kind === "long_text" ? (
        <textarea
          id={id}
          rows={3}
          maxLength={2000}
          value={value}
          disabled={disabled}
          onChange={(event) => set(event.target.value)}
          className={`resize-y ${INPUT}`}
        />
      ) : (
        <input
          id={id}
          type="text"
          maxLength={2000}
          inputMode={field.kind === "number" ? "decimal" : undefined}
          value={value}
          disabled={disabled}
          onChange={(event) => set(event.target.value)}
          className={INPUT}
        />
      )}
    </div>
  );
}
