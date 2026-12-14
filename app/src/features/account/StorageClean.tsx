// Freeing what is safe to free on Settings > Disk space: the temporary files
// from sites in the agents' browsers, or the room the conversations' file no
// longer uses. Offered only when there is enough to make it worth it, asked
// first, then the page says what was freed (and, for the browsers, how many
// kept some of their files: in use, or a file that could not be removed).
// The page runs one thing at a time (StorageSettings), so this only asks.

import { useState } from "react";
import { type Messages, useT } from "../../i18n";
import { fileSize } from "../../lib/format";
import type { StorageClean, StoragePart, StorageUsage } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";

const MIB = 1024 * 1024;

/** Below this, the cleaning is not offered. */
const WORTH: Record<StorageClean, number> = { browserCache: 10 * MIB, database: 16 * MIB };

/** What a cleaning gave back. */
export interface Freed {
  kind: StorageClean;
  freed: number;
  skipped: number;
}

/** A cleaning's answer, before the page keeps it. */
export interface Cleaned extends Freed {
  usage: StorageUsage;
}

/** How the page lets a cleaning run: one thing at a time. */
export interface CleanControl {
  /** A measurement or another cleaning is running. */
  blocked: boolean;
  run(clean: () => Promise<Cleaned>): Promise<void>;
  /** The dialog closed. */
  closed(): void;
}

/**
 * The free room tidying up needs when the disk has less than that, or
 * `null`: there is enough, or the system cannot say how much is free.
 */
export function roomShort(usage: StorageUsage): number | null {
  return usage.disk !== null && usage.disk.free < usage.compactNeeds ? usage.compactNeeds : null;
}

/** The sentence the page announces after a cleaning. */
export function freedText(done: Freed, x: Messages["storage"]): string {
  const note =
    done.kind === "browserCache" && done.skipped > 0 ? ` ${x.browsers.skipped(done.skipped)}` : "";
  return `${x.freed(fileSize(done.freed))}${note}`;
}

export function CleanAction({
  what,
  part,
  control,
  short = null,
}: {
  what: StorageClean;
  part: StoragePart;
  control: CleanControl;
  /** The free room the cleaning needs and the disk lacks: said instead of the offer. */
  short?: number | null;
}) {
  const x = useT().storage;
  const api = useApi();
  const [asking, setAsking] = useState(false);
  const browsers = what === "browserCache";
  const words = browsers
    ? {
        offer: x.browsers.offer,
        button: x.browsers.clear,
        title: x.browsers.confirmTitle,
        body: x.browsers.confirmBody,
      }
    : {
        offer: x.database.offer,
        button: x.database.tidy,
        title: x.database.confirmTitle,
        body: x.database.confirmBody,
      };

  const clean = () =>
    control.run(async () => {
      const cleaned = await api.call("storage.clean", { what });
      return { kind: what, freed: cleaned.freed, skipped: cleaned.skipped, usage: cleaned.usage };
    });

  return (
    <>
      {part.reclaimable >= WORTH[what] && short !== null && (
        <p className="text-ink-soft text-sm">{x.database.noRoom(fileSize(short))}</p>
      )}
      {part.reclaimable >= WORTH[what] && short === null && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-ink-soft text-sm">
            {words.offer(fileSize(part.reclaimable))}
          </p>
          <Button disabled={control.blocked} onClick={() => setAsking(true)}>
            {words.button}
          </Button>
        </div>
      )}
      {asking && (
        <Confirm
          title={words.title}
          confirmLabel={words.button}
          variant={browsers ? "danger" : "primary"}
          failureText={x.cleanFailed}
          onConfirm={clean}
          onClose={() => {
            setAsking(false);
            control.closed();
          }}
        >
          {words.body}
        </Confirm>
      )}
    </>
  );
}
