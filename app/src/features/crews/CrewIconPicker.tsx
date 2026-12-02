// The icons a crew's mark can show in place of its initial (spec 43.8): all
// of them at once, in a grid, the chosen one pressed.

import { useT } from "../../i18n";
import type { CrewIcon } from "../../lib/protocol.gen";
import { CREW_ICONS, drawingOf } from "./crewIcons";

export function CrewIconPicker({
  chosen,
  onPick,
}: {
  chosen: CrewIcon | null;
  onPick(icon: CrewIcon): void;
}) {
  const t = useT();
  return (
    <fieldset className="m-0 min-w-0 rounded-xl border-0 bg-sunken p-1.5">
      <legend className="sr-only">{t.crews.logo.icons}</legend>
      <div className="grid grid-cols-8 gap-1">
        {CREW_ICONS.map((icon) => {
          const Drawing = drawingOf(icon);
          const on = chosen === icon;
          const name = t.crewIcons[icon];
          return (
            <button
              key={icon}
              type="button"
              aria-pressed={on}
              aria-label={name}
              title={name}
              onClick={() => onPick(icon)}
              className={`grid aspect-square place-items-center rounded-lg ${on ? "bg-panel text-ink ring-2 ring-accent" : "text-ink-soft hover:bg-panel hover:text-ink"}`}
            >
              {Drawing && <Drawing aria-hidden size={18} />}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
