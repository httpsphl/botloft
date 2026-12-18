// The library (spec 51): everything the agents of every crew made, and the
// assistants, newest first (LibraryList.tsx). A click opens a file or a
// document in the page itself, over the list, which waits where it was.

import { LibraryBig, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { isUnknownMethod } from "../../lib/rpcErrors";
import { useApp } from "../../store/context";
import { Callout } from "../../ui/Callout";
import { EmptyState } from "../../ui/EmptyState";
import { LoadError } from "../../ui/LoadError";
import { entriesOf } from "./entries";
import { LibraryList } from "./LibraryList";
import { LibraryReader } from "./LibraryReader";
import { useLibrary } from "./useLibrary";

export function LibraryPage() {
  const words = useT().library;
  const library = useLibrary();
  const bots = useApp((state) => state.bots);
  const crews = useApp((state) => state.crews);
  const [openId, setOpenId] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const entries = useMemo(
    () => (library.value ? entriesOf(library.value, bots, crews) : []),
    [library.value, bots, crews],
  );
  const open = entries.find((entry) => entry.id === openId);

  const back = () => {
    const id = openId;
    setOpenId(null);
    // The keyboard goes back to the line it opened.
    requestAnimationFrame(() => {
      const rows = page.current?.querySelectorAll<HTMLElement>("[data-entry]") ?? [];
      [...rows].find((row) => row.dataset.entry === id)?.focus({ preventScroll: true });
    });
  };
  // What was open is gone: the list stays, and it does not open again alone.
  const lost = openId !== null && library.value !== null && !open;
  useEffect(() => {
    if (lost) {
      setOpenId(null);
    }
  }, [lost]);

  return (
    <>
      {open && <LibraryReader key={open.id} entry={open} onBack={back} />}
      <div ref={page} hidden={open !== undefined} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-4xl flex-col gap-5 px-5 py-6">
          <header>
            <h1 className="font-semibold text-xl">{words.title}</h1>
            <p className="text-muted text-sm">{words.lead}</p>
          </header>
          {library.error !== null &&
            (isUnknownMethod(library.error) ? (
              <Callout tone="info" title={words.tooOld.title}>
                {words.tooOld.body}
              </Callout>
            ) : (
              <LoadError title={words.loadFailed} error={library.error} onRetry={library.retry} />
            ))}
          {library.value === null ? (
            library.error === null && <Loading />
          ) : entries.length === 0 ? (
            <EmptyState icon={LibraryBig} title={words.emptyTitle} body={words.emptyBody} />
          ) : (
            <LibraryList entries={entries} onOpen={(entry) => setOpenId(entry.id)} />
          )}
        </div>
      </div>
    </>
  );
}

/** Seen only after a moment: most folders are read at once. */
function Loading() {
  const words = useT().library;
  return (
    <p
      role="status"
      className="flex animate-fade items-center gap-2 py-6 text-muted text-sm [animation-delay:400ms]"
    >
      <LoaderCircle aria-hidden size={16} className="animate-spin" />
      {words.loading}
    </p>
  );
}
