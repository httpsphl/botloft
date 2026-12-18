// One icon of the rail (spec 15.1): a place of the app, or the Create menu.

import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { CountBadge } from "../ui/Badge";

export function RailButton({
  icon: Icon,
  label,
  hint = label,
  active,
  raised = false,
  count = 0,
  countLabel,
  ...button
}: {
  icon: LucideIcon;
  label: string;
  /** The tooltip, when it says more than the name. */
  hint?: string;
  /** This is the place open. */
  active: boolean;
  /** Looks pressed without being a place: its menu is open. */
  raised?: boolean;
  count?: number;
  countLabel?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title" | "className" | "children">) {
  const on = active || raised;
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={hint}
      className={`relative grid size-10 shrink-0 short:size-9 place-items-center rounded-xl transition-colors ${
        on ? "bg-sunken text-ink" : "text-muted hover:bg-sunken hover:text-ink"
      }`}
      {...button}
    >
      <Icon aria-hidden size={19} strokeWidth={on ? 2.25 : 1.9} />
      {count > 0 && (
        <span className="absolute -top-1 -right-1">
          <CountBadge tone="warn" count={count} label={countLabel ?? String(count)} />
        </span>
      )}
    </button>
  );
}
