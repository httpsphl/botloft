// The agency as a place of its own, on the rail (spec 15.1, 26.5): every
// role, and where the one added goes: a crew, or no crew, an assistant
// (spec 46.3).

import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { crewList } from "../../store/app";
import { isSolo } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Select } from "../../ui/Select";
import { AgencyGrid } from "./AgencyGrid";

/** What the picker calls no crew. */
const ALONE = "";

export function AgencyPage() {
  const t = useT();
  const words = t.places.agency;
  const crews = useApp(useShallow(crewList));
  // The crew the owner was in, no crew from the assistants, or the first.
  const before = useApp((state) => state.cameFrom);
  const alone = useApp(
    (state) => state.cameFrom === "assistants" || isSolo(state.crews[state.cameFrom ?? ""]),
  );
  const [into, setInto] = useState<string>(() =>
    alone ? ALONE : (crews.find((crew) => crew.id === before)?.id ?? crews[0]?.id ?? ALONE),
  );
  const crew = crews.find((each) => each.id === into) ?? null;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-6">
        <header className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <div className="min-w-64 flex-1">
            <h1 className="font-semibold text-xl">{t.catalog.title}</h1>
            <p className="text-muted text-sm">{words.lead}</p>
          </div>
          {crews.length > 0 && (
            <div className="flex w-64 flex-col gap-1">
              <span aria-hidden className="text-muted text-xs">
                {words.into}
              </span>
              <Select
                label={words.into}
                value={crew?.id ?? ALONE}
                options={[
                  ...crews.map((each) => ({ value: each.id as string, label: each.name })),
                  { value: ALONE, label: words.alone },
                ]}
                onChange={setInto}
              />
            </div>
          )}
        </header>
        <AgencyGrid crew={crew} />
      </div>
    </div>
  );
}
