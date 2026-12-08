// Searching the chats from the phone (spec 28.18): the field at the top of
// Chats, and the hits in place of the list while there is a query. A tap
// opens the chat at the hit. The query and the hits live here only.

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { when } from "../lib/format";
import type { ChatLine, PhoneCrew, PhoneHit } from "../lib/protocol.gen";
import { snippetParts } from "../lib/snippet";
import { isAssistant } from "./chatOrder";
import { BotDot } from "./parts";
import type { PhoneApi } from "./phoneApi";
import type { Found } from "./searchTalk";

/** How long the typing rests before the search goes. */
export const SEARCH_REST_MS = 350;
const SHORTEST = 2;

interface Page {
  hits: PhoneHit[];
  more: boolean;
  /** A search, or the next page, is on its way. */
  busy: boolean;
  /** A search came back, so "nothing found" can be said. */
  done: boolean;
  /** Why it did not search: a computer's reason, or `offline`. */
  failed: string | null;
}

const EMPTY: Page = { hits: [], more: false, busy: false, done: false, failed: null };

const failure = (found: Found | null) => (found === null ? "offline" : (found.reason ?? null));

export interface ChatSearch extends Page {
  query: string;
  type(query: string): void;
  clear(): void;
  /** There is a query: the hits show in place of the list. */
  on: boolean;
  /** One letter: too short to search. */
  short: boolean;
  showMore(): void;
}

export function useChatSearch(api: PhoneApi): ChatSearch {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<Page>(EMPTY);
  // Only the newest search's answer is shown.
  const latest = useRef(0);
  const words = query.trim();

  useEffect(() => {
    latest.current += 1;
    const ask = latest.current;
    if (words.length < SHORTEST) {
      setPage(EMPTY);
      return;
    }
    setPage({ ...EMPTY, busy: true });
    const timer = setTimeout(() => {
      void api.search(words).then((found) => {
        if (ask === latest.current) {
          const failed = failure(found);
          setPage(
            found && !failed
              ? { ...EMPTY, hits: found.hits, more: found.more, done: true }
              : { ...EMPTY, done: true, failed },
          );
        }
      });
    }, SEARCH_REST_MS);
    return () => clearTimeout(timer);
  }, [api, words]);

  const showMore = () => {
    const last = page.hits.at(-1);
    if (!last || page.busy) {
      return;
    }
    const ask = latest.current;
    setPage((now) => ({ ...now, busy: true, failed: null }));
    void api.search(words, last.itemId).then((found) => {
      if (ask !== latest.current) {
        return;
      }
      const failed = failure(found);
      setPage((now) =>
        found && !failed
          ? { ...now, hits: [...now.hits, ...found.hits], more: found.more, busy: false }
          : { ...now, busy: false, failed },
      );
    });
  };

  return {
    ...page,
    query,
    type: setQuery,
    clear: () => setQuery(""),
    on: words !== "",
    short: words.length > 0 && words.length < SHORTEST,
    showMore,
  };
}

export function SearchField({ search }: { search: ChatSearch }) {
  const t = useT();
  return (
    <search className="flex items-center gap-2 rounded-full bg-sunken pl-3.5">
      <Search aria-hidden size={18} className="shrink-0 text-muted" />
      <input
        type="search"
        enterKeyHint="search"
        aria-label={t.search.field}
        placeholder={t.search.placeholder}
        value={search.query}
        onChange={(event) => search.type(event.target.value)}
        // Enter puts the keyboard away: the hits are already there.
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {search.query !== "" && (
        <button
          type="button"
          aria-label={t.phoneSearch.clear}
          onClick={search.clear}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-line"
        >
          <X aria-hidden size={18} />
        </button>
      )}
    </search>
  );
}

export function SearchResults({
  search,
  chats,
  marks,
  open,
}: {
  search: ChatSearch;
  chats: ChatLine[];
  marks: Record<string, PhoneCrew>;
  open(hit: PhoneHit): void;
}) {
  const words = useT();
  const t = words.search;
  if (search.short) {
    return <p className="px-2.5 py-4 text-muted text-sm">{t.tooShort}</p>;
  }
  // An agent the phone does not list is not shown: its chat would not open.
  const lines = new Map(chats.map((line) => [line.botId, line]));
  const shown = search.hits.flatMap((hit) => {
    const line = lines.get(hit.botId);
    return line ? [{ hit, line }] : [];
  });
  const failed = search.failed && failedText(words, search.failed);
  return (
    <section aria-label={t.results} aria-busy={search.busy} className="flex flex-col pb-4">
      {shown.length > 0 && (
        <ul className="flex flex-col">
          {shown.map(({ hit, line }) => (
            <li key={hit.itemId}>
              <HitRow hit={hit} line={line} assistant={isAssistant(line, marks)} open={open} />
            </li>
          ))}
        </ul>
      )}
      {search.busy ? (
        <p className="px-2.5 py-4 text-muted text-sm">{t.searching}</p>
      ) : failed ? (
        <p role="alert" className="px-2.5 py-4 text-danger text-sm">
          {failed}
        </p>
      ) : search.done && shown.length === 0 && !search.more ? (
        <p className="px-2.5 py-4 text-muted text-sm">{t.nothing(search.query.trim())}</p>
      ) : null}
      {search.more && !search.busy && (
        <button
          type="button"
          onClick={search.showMore}
          className="mx-auto mt-2 h-11 rounded-full px-5 font-medium text-accent text-sm active:bg-line/60"
        >
          {t.more}
        </button>
      )}
    </section>
  );
}

function failedText(words: ReturnType<typeof useT>, reason: string): string {
  switch (reason) {
    case "rate_limited":
      return words.phoneSearch.busy;
    case "offline":
      return words.phoneSearch.offline;
    case "invalid":
      return words.search.tooShort;
    default:
      return words.search.failed;
  }
}

function HitRow({
  hit,
  line,
  assistant,
  open,
}: {
  hit: PhoneHit;
  line: ChatLine;
  assistant: boolean;
  open(hit: PhoneHit): void;
}) {
  const words = useT();
  const t = words.search;
  // Without `from` the agent wrote it.
  const author =
    hit.from === undefined
      ? line.name
      : hit.from === "owner"
        ? t.you
        : hit.from === "system"
          ? t.botloft
          : (hit.fromName ?? t.goneBot);
  const where = hit.conversationId
    ? (hit.conversationTitle ?? words.conversations.untitled)
    : assistant
      ? words.assistants.place
      : t.inCrew(line.crew);
  return (
    <button
      type="button"
      onClick={() => open(hit)}
      className="flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left active:bg-line/60"
    >
      <BotDot botId={line.botId} color={line.color} size={34} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <span className="truncate font-medium text-base">{line.name}</span>
            <span className="truncate text-muted text-xs">{where}</span>
          </span>
          <time className="shrink-0 text-muted text-xs" dateTime={new Date(hit.at).toISOString()}>
            {when(hit.at)}
          </time>
        </span>
        <span className="mt-0.5 line-clamp-3 text-ink-soft text-sm">
          <span className="font-medium text-ink">{author}: </span>
          {snippetParts(hit.snippet).map((part, index) =>
            part.found ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move
              <mark key={index} className="rounded-sm bg-warn/25 px-0.5 text-ink">
                {part.text}
              </mark>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move
              <span key={index}>{part.text}</span>
            ),
          )}
        </span>
      </span>
    </button>
  );
}
