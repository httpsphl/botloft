// What a search in Settings found (spec 15.1): each setting with the page it
// is on, and a click takes the owner there.

import { useT } from "../../i18n";
import type { Page, search } from "./settingsIndex";

export function SettingsResults({
  found,
  query,
  names,
  open,
}: {
  found: ReturnType<typeof search>;
  query: string;
  names: Record<Page, string>;
  open(page: Page): void;
}) {
  const s = useT().settings;
  if (found.length === 0) {
    return <p className="text-muted text-sm">{s.searchNone(query.trim())}</p>;
  }
  return (
    <ul aria-label={s.search} className="flex flex-col divide-y divide-line">
      {found.map((entry) => (
        <li key={`${entry.page}/${entry.label}`}>
          <button
            type="button"
            onClick={() => open(entry.page)}
            className="flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left hover:bg-sunken"
          >
            <span className="font-medium text-sm">{entry.label}</span>
            <span className="text-muted text-xs">{s.searchIn(names[entry.page])}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
