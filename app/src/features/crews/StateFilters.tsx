// Chips above the conversation list (spec 15.1): all, needs you, working,
// unread. On one line at the list's narrowest: "All" in words, the others
// as their icon and count, named in the tooltip and to a screen reader.

import { Circle, Hand, type LucideIcon, Zap } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { useApp } from "../../store/context";
import {
  filterCounts,
  STATE_FILTERS,
  type StateFilter,
  setStateFilter,
  useStateFilter,
} from "./stateFilter";

/** The icon of each filter but "all", the same as the rows' signals. */
const ICONS: Record<Exclude<StateFilter, "all">, LucideIcon> = {
  needs: Hand,
  working: Zap,
  unread: Circle,
};

export function StateFilters() {
  const t = useT();
  const words = t.crews.sidebar.filters;
  const active = useStateFilter();
  const counts = useApp(useShallow(filterCounts));
  const label: Record<StateFilter, string> = {
    all: words.all,
    needs: words.needs,
    working: words.working,
    unread: words.unread,
  };
  return (
    <fieldset
      aria-label={words.label}
      className="m-0 flex min-w-0 flex-nowrap gap-1 border-0 p-0 px-2 pb-1.5"
    >
      {STATE_FILTERS.map((filter) => {
        const on = filter === active;
        const Icon = filter === "all" ? null : ICONS[filter];
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={on}
            title={label[filter]}
            onClick={() => setStateFilter(filter)}
            className={`flex h-6 shrink-0 items-center gap-1 rounded-full px-2 font-medium text-xs transition-colors ${on ? "bg-ink text-canvas" : "bg-sunken text-muted hover:text-ink"}`}
          >
            {Icon ? (
              <>
                <Icon
                  aria-hidden
                  size={12}
                  className={filter === "unread" ? "fill-current" : undefined}
                />
                <span className="sr-only">{label[filter]}</span>
              </>
            ) : (
              label[filter]
            )}
            {counts[filter] > 0 && (
              <span className="tabular-nums opacity-75">{counts[filter]}</span>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}
