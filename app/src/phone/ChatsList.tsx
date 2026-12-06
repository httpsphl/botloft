// The list of conversations (spec 28.12), arranged and drawn as the
// computer's sidebar (spec 15.1): the main assistant on top (spec 49.1),
// the Maker, the assistants together (spec 46.7), then each crew in the owner's order with its mark (its logo,
// or its initial in its color, spec 43.6) and its agents in the order they
// were made. Chips at the top narrow it to one crew, or the assistants.

import { AssistantsMark } from "../features/assistants/AssistantsEntry";
import { type MarkedCrew, MarkView } from "../features/crews/MarkView";
import { useT } from "../i18n";
import type { ChatLine, PhoneCrew } from "../lib/protocol.gen";
import { CountBadge } from "../ui/Badge";
import { ChatRow, Dot } from "./ChatRow";
import { arranged, crewNames, withAssistants } from "./chatOrder";
import { failureOf } from "./FailedRuns";

export function isUnread(line: ChatLine, seen: Record<string, number>): boolean {
  return line.lastReplyAt !== undefined && line.lastReplyAt > (seen[line.botId] ?? 0);
}

/**
 * The crew `name` as its mark draws it: what the computer sent, or, from a
 * computer older than the logos, just its name.
 */
function marked(name: string, chats: ChatLine[], marks: Record<string, PhoneCrew>) {
  const id = chats.find((line) => line.crew === name)?.crewId;
  const sent = id === undefined ? undefined : marks[id];
  const crew: MarkedCrew = {
    id: id ?? name,
    name,
    color: sent?.color ?? null,
    logo: sent?.tone ? { tone: sent.tone, updatedAt: 0 } : null,
    logoBackground: sent?.background ?? null,
    icon: sent?.icon ?? null,
  };
  return { crew, logo: sent?.logo ?? null };
}

function Mark({
  name,
  chats,
  marks,
  size,
}: {
  name: string;
  chats: ChatLine[];
  marks: Record<string, PhoneCrew>;
  size: number;
}) {
  const { crew, logo } = marked(name, chats, marks);
  if (marks[crew.id]?.assistant) {
    return <AssistantsMark size={size} />;
  }
  return <MarkView crew={crew} logo={logo} size={size} />;
}

export function CrewChips({
  chats,
  seen,
  marks,
  order,
  crew,
  pick,
}: {
  chats: ChatLine[];
  seen: Record<string, number>;
  marks: Record<string, PhoneCrew>;
  order: readonly string[];
  crew: string | null;
  pick(crew: string | null): void;
}) {
  const all = useT();
  const t = all.phone;
  const lines = withAssistants(chats, marks, all.assistants.title);
  const crews = crewNames(lines, marks, order);
  if (crews.length < 2) {
    return null;
  }
  const chip = (name: string | null, label: string) => {
    const on = crew === name;
    const news = lines.some(
      (line) => (name === null || line.crew === name) && isUnread(line, seen),
    );
    return (
      <button
        key={label}
        type="button"
        aria-pressed={on}
        onClick={() => pick(name)}
        className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 font-medium text-sm ${name === null ? "" : "pl-2"} ${on ? "border-ink bg-ink text-canvas" : "border-transparent bg-bubble text-ink"}`}
      >
        {name !== null && <Mark name={name} chats={lines} marks={marks} size={24} />}
        {label}
        {news && <Dot label={t.tabs.newReply} />}
      </button>
    );
  };
  return (
    <fieldset
      aria-label={t.chats.crewsLabel}
      className="-mx-4 flex min-w-0 gap-2 overflow-x-auto border-0 px-4 pb-1"
    >
      {chip(null, t.chats.allCrews)}
      {crews.map((name) => chip(name, name))}
    </fieldset>
  );
}

export function ChatsList({
  chats,
  loaded,
  seen,
  marks,
  order,
  main,
  crew,
  open,
}: {
  chats: ChatLine[];
  loaded: boolean;
  seen: Record<string, number>;
  marks: Record<string, PhoneCrew>;
  order: readonly string[];
  /** The main assistant's id, or `null` with none. */
  main: string | null;
  crew: string | null;
  open(botId: string): void;
}) {
  const t = useT();
  const words = t.phone;
  if (chats.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-16 text-center">
        {loaded ? (
          <>
            <p className="font-medium text-base">{words.chats.empty}</p>
            <p className="text-muted text-sm">{words.chats.emptyBody}</p>
          </>
        ) : (
          <p className="text-muted text-sm">{words.chats.loading}</p>
        )}
      </div>
    );
  }
  const lines = withAssistants(chats, marks, t.assistants.title);
  const shown = crew === null ? lines : lines.filter((line) => line.crew === crew);
  // The main assistant has its own line on top, as on the computer.
  const first = shown.filter((line) => line.botId === main);
  const arrangedLines = arranged(
    shown.filter((line) => line.botId !== main),
    marks,
    order,
  );
  const groups = arrangedLines.groups;
  // With a main assistant the Maker is out of the list (spec 49.9).
  const maker = first.length > 0 ? [] : arrangedLines.maker;
  const headings = crew === null && groups.length > 1;
  const row = (line: ChatLine) => (
    <li key={line.botId}>
      <ChatRow
        line={line}
        unread={isUnread(line, seen)}
        failed={failureOf(line, seen)?.routine ?? null}
        open={() => open(line.botId)}
        showCrew={!headings && crew === null && maker.length === 0 && first.length === 0}
        main={line.botId === main}
      />
    </li>
  );
  return (
    <div className="flex flex-col">
      {first.length > 0 && <ul className="mb-2">{first.map(row)}</ul>}
      {maker.length > 0 && <ul className="mb-2">{maker.map(row)}</ul>}
      {groups.map((group) => {
        const unread = group.lines.filter((line) => isUnread(line, seen)).length;
        return (
          <section key={group.name} aria-label={group.name} className="mt-2 flex flex-col pb-2">
            {headings && (
              <h2 className="flex h-10 items-center gap-5 pr-2.5 pl-[18px] font-semibold text-sm">
                <Mark name={group.name} chats={lines} marks={marks} size={28} />
                <span className="min-w-0 flex-1 truncate">{group.name}</span>
                {unread > 0 && (
                  <CountBadge
                    tone="quiet"
                    count={unread}
                    label={t.crews.sidebar.unreadCount(unread)}
                  />
                )}
              </h2>
            )}
            <ul className={headings ? "mt-1" : undefined}>{group.lines.map(row)}</ul>
          </section>
        );
      })}
    </div>
  );
}
