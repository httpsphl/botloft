// Choosing the notes of the memory and the files that go to the cloud
// (spec 54.5). Nothing is chosen for the owner.

import { useEffect, useState } from "react";
import { useT } from "../../../i18n";
import { fileSize } from "../../../lib/format";
import type { Bot } from "../../../lib/protocol.gen";
import { useApi } from "../../../store/context";
import { LoadError } from "../../../ui/LoadError";
import { dayText } from "../../bots/MemoryNotes";

interface Pick {
  id: string;
  label: string;
  detail?: string | undefined;
}

interface PickerProps {
  bot: Bot;
  chosen: string[];
  onChange(chosen: string[]): void;
}

export function MemoryPicker({ bot, chosen, onChange }: PickerProps) {
  const p = useT().cloudRoutines.step;
  const api = useApi();
  return (
    <PickList
      key={bot.id}
      read={async () => {
        const { notes } = await api.call("memory.notes", { botId: bot.id });
        return notes.map((note) => ({
          id: note.line,
          label: note.text,
          detail: dayText(note.day),
        }));
      }}
      empty={p.noNotes(bot.name)}
      chosen={chosen}
      onChange={onChange}
    />
  );
}

export function FilePicker({ bot, chosen, onChange }: PickerProps) {
  const p = useT().cloudRoutines.step;
  const api = useApi();
  return (
    <PickList
      key={bot.id}
      read={async () => {
        const files = await api.call("files.list", { botId: bot.id });
        return files.map((file) => ({
          id: file.path,
          label: file.name,
          detail: [file.folder, fileSize(file.size)].filter(Boolean).join(" · "),
        }));
      }}
      empty={p.noFiles(bot.name)}
      chosen={chosen}
      onChange={onChange}
    />
  );
}

function PickList({
  read,
  empty,
  chosen,
  onChange,
}: {
  read(): Promise<Pick[]>;
  empty: string;
  chosen: string[];
  onChange(chosen: string[]): void;
}) {
  const p = useT().cloudRoutines.step;
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  // At once on the screen: the copy is read again after each one.
  const [marked, setMarked] = useState(chosen);
  const load = async () => {
    try {
      setPicks(await read());
      setError(null);
    } catch (failure) {
      setError(failure);
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as it opens
  useEffect(() => {
    void load();
  }, []);

  if (error !== null) {
    return <LoadError title={p.readFailed} error={error} onRetry={load} />;
  }
  if (!picks) {
    return (
      <p role="status" className="text-muted text-sm">
        {p.reading}
      </p>
    );
  }
  if (picks.length === 0) {
    return <p className="text-muted text-sm">{empty}</p>;
  }
  return (
    <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
      {picks.map((pick) => (
        <li key={pick.id}>
          <label className="flex items-start gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-sunken">
            <input
              type="checkbox"
              className="mt-1"
              checked={marked.includes(pick.id)}
              onChange={(event) => {
                const next = event.target.checked
                  ? [...marked, pick.id]
                  : marked.filter((id) => id !== pick.id);
                setMarked(next);
                onChange(next);
              }}
            />
            <span className="min-w-0">
              <span className="break-words">{pick.label}</span>
              {pick.detail && <span className="block text-muted text-xs">{pick.detail}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
