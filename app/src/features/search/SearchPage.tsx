// Searching the chats (spec 8.8): a field, the crew to look in, and what
// was found as the owner types, newest first. A result opens its bot's
// chat at that point. Above the results, "Go to" lists the agents, crews
// and parts of Settings whose name has what was typed.

import { LoaderCircle, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import type { CrewId, SearchHit } from "../../lib/protocol.gen";
import { crewList } from "../../store/app";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Select } from "../../ui/Select";
import { JumpList } from "./JumpList";
import type { Jump } from "./jumps";
import { SearchResult } from "./SearchResult";
import { useJumps } from "./useJumps";
import { useResultKeys } from "./useResultKeys";

const PAGE = 30;
/** Quiet time after a key before searching. */
const TYPING_MS = 250;

/** What the owner searched, kept while the app is open. */
const kept = { query: "", crew: "" as CrewId | "" };

interface Found {
  hits: SearchHit[];
  /** More may be older than the last one. */
  more: boolean;
  /** A new search waits: the hits shown are not for it. */
  loading: boolean;
  /** Older hits of the same search are on their way: the shown ones still count. */
  paging: boolean;
  error: string | null;
}

const NONE: Found = { hits: [], more: false, loading: false, paging: false, error: null };

/** Letters and digits in the query: fewer than 2 are not searched. */
const enough = (query: string) => query.replace(/[^\p{L}\p{N}]/gu, "").length >= 2;

export function SearchPage() {
  const t = useT();
  const words = t.search;
  const api = useApi();
  const crews = useApp(useShallow(crewList));
  const [query, setQuery] = useState(kept.query);
  const [crew, setCrew] = useState<CrewId | "">(
    kept.crew && crews.some((c) => c.id === kept.crew) ? kept.crew : "",
  );
  const [found, setFound] = useState<Found>(NONE);
  /** Which search the shown results are for; older answers are dropped. */
  const latest = useRef(0);
  const fieldId = useId();
  const selectBot = useApp((state) => state.selectBot);
  const selectCrew = useApp((state) => state.selectCrew);
  const openSettingsPart = useApp((state) => state.openSettingsPart);
  const openAt = useApp((state) => state.openAt);

  kept.query = query;
  kept.crew = crew;
  const trimmed = query.trim();
  const searched = enough(trimmed);
  // The crew chosen is for the chats only: the places are all there.
  const jumps = useJumps(trimmed);
  // A result whose agent is gone since has no row: the keys skip it too.
  const shown = useApp(
    useShallow((state) => found.hits.filter((hit) => state.bots[hit.item.botId] !== undefined)),
  );
  // Results still on screen while a new search waits are not the new one's.
  const hits = searched && !found.loading ? shown : [];

  const go = (jump: Jump) => {
    if (jump.kind === "bot") {
      selectBot(jump.id);
    } else if (jump.kind === "crew") {
      selectCrew(jump.id);
    } else {
      openSettingsPart(jump.id);
    }
  };
  const keys = useResultKeys(query, jumps.length, hits.length, (index) => {
    const jump = jumps[index];
    const hit = hits[index - jumps.length];
    if (jump) {
      go(jump);
    } else if (hit) {
      openAt(hit.item.botId, hit.item.id, hit.item.conversationId);
    }
  });

  useEffect(() => {
    const ask = ++latest.current;
    if (!enough(trimmed)) {
      setFound(NONE);
      return;
    }
    setFound((current) => ({ ...current, loading: true, paging: false, error: null }));
    const timer = setTimeout(() => {
      api
        .call("chat.search", { query: trimmed, limit: PAGE, ...(crew ? { crewId: crew } : {}) })
        .then(
          (hits) =>
            ask === latest.current && setFound({ ...NONE, hits, more: hits.length === PAGE }),
          (error) => ask === latest.current && setFound({ ...NONE, error: errorText(error) }),
        );
    }, TYPING_MS);
    return () => clearTimeout(timer);
  }, [api, trimmed, crew]);

  const loadMore = () => {
    const before = found.hits.at(-1)?.item.id;
    if (!before) {
      return;
    }
    const ask = latest.current;
    setFound((current) => ({ ...current, paging: true }));
    api
      .call("chat.search", {
        query: trimmed,
        limit: PAGE,
        before,
        ...(crew ? { crewId: crew } : {}),
      })
      .then(
        (older) =>
          ask === latest.current &&
          setFound((current) => ({
            hits: [...current.hits, ...older],
            more: older.length === PAGE,
            loading: false,
            paging: false,
            error: null,
          })),
        (error) =>
          ask === latest.current &&
          setFound((current) => ({ ...current, paging: false, error: errorText(error) })),
      );
  };

  const scopes = [
    { value: "" as CrewId | "", label: words.allCrews },
    ...crews.map((c) => ({ value: c.id as CrewId | "", label: c.name })),
  ];

  return (
    <section aria-label={words.label} className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 px-5 pt-3.5 pb-2">
        <label htmlFor={fieldId} className="sr-only">
          {words.field}
        </label>
        <div className="flex min-w-60 flex-1 items-center gap-2 rounded-full border border-transparent bg-sunken px-4 transition-colors focus-within:border-accent focus-within:bg-panel">
          <Search aria-hidden size={16} className="shrink-0 text-muted" />
          <input
            id={fieldId}
            type="search"
            // What Ctrl+K selects (searchKey.ts), and no other search field.
            data-chat-search=""
            // biome-ignore lint/a11y/noAutofocus: opening the search is asking to type
            autoFocus
            value={query}
            placeholder={words.placeholder}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={keys.onKeyDown}
            {...keys.inputProps}
            // What was searched before comes back selected, ready to replace.
            onFocus={(event) => event.currentTarget.select()}
            className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          {(found.loading || found.paging) && (
            <LoaderCircle
              role="status"
              aria-label={words.searching}
              size={15}
              className="shrink-0 animate-spin text-muted"
            />
          )}
        </div>
        <div className="w-48">
          <Select label={words.scope} value={crew} options={scopes} onChange={setCrew} />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
          <p role="status" className="sr-only">
            {trimmed ? words.jumpCount(jumps.length) : ""}
          </p>
          <JumpList jumps={jumps} keys={keys} go={go} />
          {found.error && (
            <Callout tone="danger" title={words.failed}>
              {found.error}
            </Callout>
          )}
          {!searched && (
            <p className="text-muted text-sm">{trimmed ? words.tooShort : words.hint}</p>
          )}
          {!trimmed && <p className="text-muted text-sm">{words.hintJump}</p>}
          {searched && !found.loading && !found.error && shown.length === 0 && (
            <p className="text-muted text-sm">{words.nothing(trimmed)}</p>
          )}
          {searched && shown.length > 0 && (
            <ol
              id={`${keys.listId}-hits`}
              aria-label={words.results}
              className="flex flex-col gap-1"
            >
              {shown.map((hit, index) => (
                <SearchResult
                  key={hit.item.id}
                  hit={hit}
                  id={`${keys.listId}-${jumps.length + index}`}
                  active={keys.active === jumps.length + index}
                />
              ))}
            </ol>
          )}
          {searched && found.more && (
            <div className="flex justify-center">
              <Button size="sm" disabled={found.loading || found.paging} onClick={loadMore}>
                {words.more}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
