// The routines that go on in Claude's cloud while the computer is off (spec
// 54.8): their names and the way to each, which is all the phone keeps.

import { ChevronRight, Cloud } from "lucide-react";
import { useT } from "../i18n";
import type { KeptRoutine } from "./store";

export function CloudKept({ routines }: { routines: KeptRoutine[] }) {
  const t = useT().cloudRoutines;
  return (
    <section aria-labelledby="phone-cloud-kept" className="flex flex-col gap-2">
      <h2 id="phone-cloud-kept" className="flex items-center gap-2 font-semibold text-base">
        <Cloud aria-hidden size={18} className="text-muted" />
        {t.phone.still}
      </h2>
      <p className="text-ink-soft text-sm">{t.phone.stillHint}</p>
      <ul className="flex flex-col gap-2">
        {routines.map((routine) => (
          <li key={routine.id}>
            <a
              href={routine.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-14 items-center gap-3 rounded-2xl bg-bubble px-3 py-2 active:bg-sunken"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{routine.name}</span>
                <span className="text-muted text-sm">{t.follow}</span>
              </span>
              <ChevronRight aria-hidden size={18} className="flex-none text-muted" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
