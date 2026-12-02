// The search of a list page (spec 15.3): a gray pill with the magnifier,
// the same on every page. It takes the accent edge with the focus, as
// every field does, and its name is said to a screen reader as written.

import { Search } from "lucide-react";
import type { InputHTMLAttributes } from "react";

export function SearchField({
  label,
  value,
  onChange,
  large = false,
  className = "",
  ...input
}: {
  /** What it searches, said by a screen reader and shown inside it. */
  label: string;
  value: string;
  onChange(value: string): void;
  /** Taller, where the search is the first thing of the page (the agency). */
  large?: boolean;
  /** Its width in its row. */
  className?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className">) {
  return (
    <label className={`relative block ${className}`}>
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        size={15}
        className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3.5 text-muted"
      />
      <input
        type="search"
        value={value}
        placeholder={label}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        className={`${large ? "h-10 pl-10" : "h-9 pl-9"} w-full rounded-full border border-transparent bg-sunken pr-4 text-ink text-sm outline-none transition-colors placeholder:text-muted focus:border-accent focus:bg-panel`}
        {...input}
      />
    </label>
  );
}
