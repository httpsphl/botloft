// The notes of an agent's memory, one by one (spec 8.14): what each says,
// who said it, the message the agent was working on when it wrote it, and
// Forget. Botloft reads them from the CLAUDE.md; the agent writes them.

import { Eraser } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import { isoDay, shortDate } from "../../lib/format";
import type { Bot, MemoryNote, MemoryNotes as Notes } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { LoadError } from "../../ui/LoadError";
import { attempt, notify } from "../../ui/toast";
import { OriginLine } from "../chat/OriginLine";

/** Notes shown before "Show all". */
const FOLDED = 8;
/** What an older daemon, which has no `memory.notes`, shows: nothing. */
const UNKNOWN: Notes = { notes: [], otherLines: 0, readable: false };

/** `2026-12-01` as "Dec 1". */
export function dayText(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return year && month && date ? shortDate(new Date(year, month - 1, date).getTime()) : day;
}

/** Newest day first; on the same day, the later line first. */
function newestFirst(notes: MemoryNote[]): MemoryNote[] {
  return notes
    .map((note, index) => ({ note, index }))
    .sort((a, b) => b.note.day.localeCompare(a.note.day) || b.index - a.index)
    .map(({ note }) => note);
}

export function MemoryNotes({ bot }: { bot: Bot }) {
  const api = useApi();
  const w = useT().memoryNotes;
  const [all, setAll] = useState(false);
  const read = useRead(() => api.call("memory.notes", { botId: bot.id }), [bot.id], {
    none: noneOn(UNKNOWN),
  });
  const { value, error, retry, set } = read;
  // Every new version of the memory may have changed its notes.
  useEffect(
    () =>
      api.subscribe((event) => {
        if (
          event.name === "version.created" &&
          event.params.botId === bot.id &&
          event.params.kind === "memory"
        ) {
          void retry();
        }
      }),
    [api, bot.id, retry],
  );

  if (value === UNKNOWN) {
    return null;
  }
  if (value === null) {
    return error === null ? (
      <p className="text-muted text-xs">{w.loading}</p>
    ) : (
      <LoadError title={w.failed} error={error} onRetry={retry} />
    );
  }
  if (!value.readable) {
    return <p className="text-muted text-xs">{w.unreadable(bot.name)}</p>;
  }
  const notes = newestFirst(value.notes);
  const shown = all ? notes : notes.slice(0, FOLDED);
  const forget = (note: MemoryNote) =>
    attempt(w.failedForget, async () => {
      set(await api.call("memory.forget", { botId: bot.id, line: note.line }));
      notify(w.forgotten(bot.name));
    });
  return (
    <div className="flex flex-col gap-2">
      {notes.length === 0 ? (
        <p className="text-muted text-xs">{w.none(bot.name)}</p>
      ) : (
        <ul aria-label={w.list(bot.name)} className="m-0 flex list-none flex-col gap-1.5 p-0">
          {shown.map((note) => (
            <Note key={note.line} note={note} bot={bot} onForget={() => void forget(note)} />
          ))}
        </ul>
      )}
      {notes.length > FOLDED && (
        <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
          {all ? w.showFewer : w.showAll(notes.length)}
        </Button>
      )}
      {value.otherLines > 0 && (
        <p className="text-muted text-xs">{w.otherLines(value.otherLines)}</p>
      )}
    </div>
  );
}

function Note({ note, bot, onForget }: { note: MemoryNote; bot: Bot; onForget(): void }) {
  const w = useT().memoryNotes;
  const from = (() => {
    switch (note.from) {
      case "owner":
        return w.from.owner;
      case "me":
        return w.from.me(bot.name);
      case "agent":
        return note.handle ? w.from.agent(note.handle) : w.from.other;
      case "page":
        return w.from.page;
      case "other":
        return w.from.other;
    }
  })();
  const ended = note.until !== undefined && note.until < isoDay(Date.now());
  return (
    <li className="group flex items-start gap-2 rounded-xl bg-bubble px-3 py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="break-words text-sm" data-selectable>
          {note.text}
        </p>
        <p className="flex flex-wrap gap-x-2 text-muted text-xs">
          <span>{dayText(note.day)}</span>
          <span>{from}</span>
          {note.until !== undefined && (
            <span className={ended ? "text-warn" : undefined}>
              {ended ? w.ended(dayText(note.until)) : w.until(dayText(note.until))}
            </span>
          )}
        </p>
        <OriginLine
          origin={note.came?.origin}
          bot={bot.name}
          className="text-xs"
          hint={w.cameHint(bot.name)}
        />
      </div>
      <Button
        variant="ghost"
        size="sm"
        icon={Eraser}
        label={w.forgetLabel(bot.name, note.text)}
        onClick={onForget}
      />
    </li>
  );
}
