// One kind of data on Settings > Disk space: its name and size, what it is
// in one sentence, and a bar with its share of all Botloft takes. The
// browsers and the conversations offer to free what is safe to free; the
// agents' folders unfold into the folders left by agents that are gone.

import { useT } from "../../i18n";
import { fileSize } from "../../lib/format";
import type { StorageKind, StoragePart, StorageUsage } from "../../lib/protocol.gen";
import { CleanAction, type CleanControl, roomShort } from "./StorageClean";
import { LeftoverFolders } from "./StorageLists";

/** Kinds shown even when empty: every Botloft has them. */
const ALWAYS: readonly StorageKind[] = ["browsers", "folders", "database"];

/** The kinds worth a row, biggest first. */
export function shownParts(parts: StoragePart[]): StoragePart[] {
  return parts
    .filter((part) => part.bytes > 0 || ALWAYS.includes(part.kind))
    .sort((a, b) => b.bytes - a.bytes);
}

export function StoragePartRow({
  part,
  total,
  usage,
  control,
}: {
  part: StoragePart;
  total: number;
  usage: StorageUsage;
  control: CleanControl;
}) {
  const x = useT().storage;
  const words = x.parts[part.kind];
  const percent = total > 0 ? Math.round(Math.min(1, part.bytes / total) * 100) : 0;
  return (
    <li className="flex flex-col gap-1.5 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{words.name}</span>
        <span className="shrink-0 text-ink-soft tabular-nums">{fileSize(part.bytes)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={words.name}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={x.share(percent)}
        className="h-1.5 w-full overflow-hidden rounded-full bg-sunken"
      >
        <div
          className="h-full origin-left animate-grow rounded-full bg-work"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-muted text-xs leading-relaxed">{words.about}</p>
      {part.kind === "browsers" && (
        <CleanAction what="browserCache" part={part} control={control} />
      )}
      {part.kind === "database" && (
        <CleanAction what="database" part={part} control={control} short={roomShort(usage)} />
      )}
      {part.kind === "folders" && <LeftoverFolders leftovers={usage.leftovers} />}
    </li>
  );
}
