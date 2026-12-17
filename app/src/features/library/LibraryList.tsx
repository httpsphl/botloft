// The library's list (spec 51): by day, newest first; chips keep one kind,
// a picker keeps one crew or assistant, and the search looks in names.

import { useMemo, useState } from "react";
import { useT } from "../../i18n";
import { day } from "../../lib/format";
import type { CrewId } from "../../lib/protocol.gen";
import { isSolo, placeName } from "../../store/assistants";
import { Button } from "../../ui/Button";
import { SearchField } from "../../ui/SearchField";
import { Select } from "../../ui/Select";
import { FileCard } from "../files/FileRow";
import type { FileGroup } from "../files/kinds";
import { byDay, daysAgo, type Entry, type FileEntry, groupsIn, matching } from "./entries";
import { LibraryRow } from "./LibraryRow";

/** How many show at first, and how many more each time. */
const STEP = 60;
/** What the picker calls "every agent". */
const ANYWHERE = "";

export function LibraryList({ entries, onOpen }: { entries: Entry[]; onOpen(entry: Entry): void }) {
  const t = useT();
  const words = t.library;
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<FileGroup | null>(null);
  const [from, setFrom] = useState<CrewId>(ANYWHERE);
  const [most, setMost] = useState(STEP);

  // The crews and assistants with something here, by name.
  const places = useMemo(() => {
    const found = new Map<CrewId, string>();
    for (const { crew, bot } of entries) {
      if (crew.system !== "maker") {
        found.set(crew.id, isSolo(crew) ? bot.name : crew.name);
      }
    }
    return [...found].sort(([, a], [, b]) => a.localeCompare(b));
  }, [entries]);
  // A place or a kind that emptied out shows everything again.
  const place = places.some(([id]) => id === from) ? from : ANYWHERE;
  const found = useMemo(
    () => matching(entries, query, place || null, (crew) => placeName(t, crew)),
    [entries, query, place, t],
  );
  const groups = groupsIn(found);
  const group = groups.some((each) => each.group === only) ? only : null;
  const kept = group === null ? found : found.filter((entry) => entry.group === group);
  const shown = kept.slice(0, most);
  /** Another question starts from the top again. */
  const ask = (change: () => void) => {
    change();
    setMost(STEP);
  };

  const chip = (id: FileGroup | null, label: string, count: number) => (
    <button
      key={id ?? "all"}
      type="button"
      aria-pressed={group === id}
      onClick={() => ask(() => setOnly(id))}
      className={`shrink-0 rounded-full px-3 py-1 font-medium text-xs transition-colors ${
        group === id ? "bg-ink text-canvas" : "bg-bubble text-ink-soft hover:bg-sunken"
      }`}
    >
      {label} <span className="tabular-nums opacity-75">{count}</span>
    </button>
  );

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            label={words.search}
            value={query}
            onChange={(value) => ask(() => setQuery(value))}
            className="min-w-56 flex-1"
          />
          {places.length > 1 && (
            <div className="w-56">
              <Select
                label={words.from}
                value={place}
                options={[
                  { value: ANYWHERE, label: words.anywhere },
                  ...places.map(([value, label]) => ({ value, label })),
                ]}
                onChange={(value) => ask(() => setFrom(value))}
              />
            </div>
          )}
        </div>
        {groups.length > 1 && (
          <fieldset aria-label={t.files.filter} className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
            {chip(null, t.files.groups.all, found.length)}
            {groups.map((each) => chip(each.group, t.files.groups[each.group], each.count))}
          </fieldset>
        )}
      </div>
      {shown.length === 0 ? (
        <p role="status" className="py-6 text-center text-muted text-sm">
          {words.nothing}
        </p>
      ) : (
        <div className="@container flex flex-col gap-5">
          {byDay(shown).map((each) => (
            <Day key={each.day} {...each} pictures={group === "images"} onOpen={onOpen} />
          ))}
        </div>
      )}
      {kept.length > most && (
        <Button className="self-center" onClick={() => setMost(most + STEP)}>
          {words.more}
        </Button>
      )}
    </>
  );
}

/** What changed in one day: as lines or, among the pictures, as a grid of them. */
function Day({
  day: start,
  entries,
  pictures,
  onOpen,
}: {
  day: number;
  entries: Entry[];
  pictures: boolean;
  onOpen(entry: Entry): void;
}) {
  const words = useT().library;
  const ago = daysAgo(start);
  const id = `library-${start}`;
  const files = pictures
    ? entries.filter((entry): entry is FileEntry => entry.kind === "file")
    : [];
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5">
      <h2 id={id} className="px-2 font-semibold text-sm first-letter:uppercase">
        {ago === 0 ? words.today : ago === 1 ? words.yesterday : day(start)}
      </h2>
      {pictures ? (
        <ul
          aria-labelledby={id}
          className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-1 px-1"
        >
          {files.map((entry) => (
            <FileCard
              key={entry.id}
              botId={entry.bot.id}
              file={entry.file}
              fresh={false}
              entry={entry.id}
              onOpen={() => onOpen(entry)}
            />
          ))}
        </ul>
      ) : (
        <ul aria-labelledby={id} className="flex flex-col">
          {entries.map((entry) => (
            <LibraryRow key={entry.id} entry={entry} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </section>
  );
}
