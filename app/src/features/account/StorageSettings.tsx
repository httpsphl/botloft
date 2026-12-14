// Settings, "Disk space": how much room Botloft takes, by
// kind of data, with a bar for each kind's share. Only what is worthless by
// nature can be freed here (the browsers' temporary files from sites, and
// the room the conversations' file no longer uses); the rest is shown, never
// deleted. Measuring walks every folder, so the daemon keeps the last result
// for a while, and "Measure again" asks for a new one.

import { LoaderCircle, RefreshCw } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useT } from "../../i18n";
import { fileSize, fromNow } from "../../lib/format";
import type { StorageUsage } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { LoadError } from "../../ui/LoadError";
import { type CleanControl, type Freed, freedText } from "./StorageClean";
import { AgentSizes } from "./StorageLists";
import { StoragePartRow, shownParts } from "./StoragePartRow";
import { Section } from "./settingsParts";

/** A Botloft from before the page: it does not know how to measure. */
const TOO_OLD = "tooOld" as const;
type Measured = StorageUsage | typeof TOO_OLD;

export function StorageSettings({ goToHistory }: { goToHistory(): void }) {
  const x = useT().storage;
  const api = useApi();
  // The next read asks the daemon to measure again, not to answer from memory.
  const fresh = useRef(false);
  const { value, error, retry, set } = useRead<Measured>(
    () => {
      const params = fresh.current ? { fresh: true } : {};
      fresh.current = false;
      return api.call("storage.usage", params);
    },
    [],
    { none: noneOn<Measured>(TOO_OLD) },
  );
  // One thing at a time: a measurement still on its way must never land on
  // top of a cleaning's answer, and no cleaning starts while one measures.
  const running = useRef<"measure" | "clean" | null>(null);
  const [busy, setBusy] = useState<"measure" | "clean" | null>(null);
  const [freed, setFreed] = useState<Freed | null>(null);
  const status = useRef<HTMLParagraphElement>(null);

  const measureAgain = async () => {
    if (running.current !== null) {
      return;
    }
    running.current = "measure";
    fresh.current = true;
    setBusy("measure");
    setFreed(null);
    try {
      await retry();
    } finally {
      running.current = null;
      setBusy(null);
    }
  };

  const control: CleanControl = {
    blocked: busy !== null,
    async run(clean) {
      if (running.current !== null) {
        throw new Error(x.cleanFailed);
      }
      running.current = "clean";
      setBusy("clean");
      try {
        const done = await clean();
        set(done.usage);
        setFreed({ kind: done.kind, freed: done.freed, skipped: done.skipped });
      } finally {
        running.current = null;
        setBusy(null);
      }
    },
    // The button that opened the dialog may be gone: the keyboard goes to
    // the line that says what was freed.
    closed: useCallback(() => {
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || active === document.body) {
          status.current?.focus();
        }
      }, 0);
    }, []),
  };

  if (value === TOO_OLD) {
    return <p className="text-muted text-sm">{x.tooOld}</p>;
  }
  if (value === null) {
    return error !== null ? (
      <LoadError title={x.loadFailed} error={error} onRetry={retry} />
    ) : (
      <p role="status" className="flex items-center gap-2 text-muted text-sm">
        <LoaderCircle aria-hidden size={14} className="animate-spin" />
        {x.measuring}
      </p>
    );
  }

  const total = value.parts.reduce((sum, part) => sum + part.bytes, 0);
  return (
    <>
      {error !== null && <LoadError title={x.loadFailed} error={error} onRetry={measureAgain} />}
      <Section title={x.overview}>
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium">{x.takes(fileSize(total))}</p>
          {value.disk !== null && (
            <p className="text-ink-soft">
              {x.diskFree(fileSize(value.disk.free), fileSize(value.disk.total))}
            </p>
          )}
          <p
            ref={status}
            role="status"
            tabIndex={-1}
            className={`outline-none ${busy === "measure" ? "text-muted" : "text-ok"}`}
          >
            {busy === "measure" ? x.measuringAgain : freed !== null && freedText(freed, x)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Not `disabled` while it measures: that would drop the keyboard. */}
          <Button
            icon={RefreshCw}
            disabled={busy === "clean"}
            aria-disabled={busy === "measure" || undefined}
            className={busy === "measure" ? "pointer-events-none opacity-45" : ""}
            onClick={measureAgain}
          >
            {busy === "measure" ? x.measuringAgain : x.measureAgain}
          </Button>
          <span className="text-muted text-xs">{x.measured(fromNow(value.measuredAt))}</span>
        </div>
      </Section>
      <Section title={x.partsTitle}>
        <ul aria-label={x.partsTitle} className="flex flex-col gap-5">
          {shownParts(value.parts).map((part) => (
            <StoragePartRow
              key={part.kind}
              part={part}
              total={total}
              usage={value}
              control={control}
            />
          ))}
        </ul>
      </Section>
      <AgentSizes agents={value.agents} />
      <p className="px-1 text-muted text-xs leading-relaxed">
        {x.historyHint}{" "}
        <button
          type="button"
          onClick={goToHistory}
          className="font-medium text-ink-soft underline-offset-2 hover:text-ink hover:underline"
        >
          {x.historyLink}
        </button>
      </p>
    </>
  );
}
