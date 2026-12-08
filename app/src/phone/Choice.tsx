// One choice of a group in a phone sheet, as a row a thumb finds: the
// agent's model, effort and mode (spec 28.16).

import type { ReactNode } from "react";

export function Choice(props: {
  group: string;
  checked: boolean;
  disabled: boolean;
  label: ReactNode;
  hint: string;
  /** A choice that lets the agent do more than it should lightly. */
  danger?: boolean;
  onPick(): void;
}) {
  return (
    <label className="flex min-h-12 items-start gap-3 rounded-xl px-3 py-2 active:bg-sunken">
      <input
        type="radio"
        name={props.group}
        checked={props.checked}
        disabled={props.disabled}
        onChange={props.onPick}
        className="mt-1 h-5 w-5 flex-none accent-ink"
      />
      <span className="flex min-w-0 flex-col">
        <span
          className={`${props.checked ? "font-semibold" : ""} ${props.danger ? "text-danger" : ""}`}
        >
          {props.label}
        </span>
        <span className="text-muted text-sm">{props.hint}</span>
      </span>
    </label>
  );
}
