// A bot's chat (spec 8 and 15): its items oldest first, the reply being
// written, and the composer. Files dropped anywhere on it are attached.

import { LoaderCircle, Paperclip } from "lucide-react";
import {
  type DragEvent,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useT } from "../../i18n";
import { clock, day } from "../../lib/format";
import type { Bot } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { SeenSince } from "../../ui/motion";
import { welcomeRow } from "../assistants/welcomeRow";
import { standbyOf } from "../bots/standby";
import { CallPills, useLiveCalls } from "../messages/CallPills";
import { Reminders } from "../routines/Reminders";
import { BotRun, type Live } from "./BotRun";
import { ChatComposer } from "./ChatComposer";
import { ChatEmpty } from "./ChatEmpty";
import { followTop } from "./follow";
import { InboundRow } from "./InboundRow";
import { NoticeRow } from "./NoticeRow";
import { ReactionsOf, useReactions } from "./Reactions";
import { askedAt, ReplyChoices } from "./ReplyChoices";
import { type ReplyTarget, StartReply } from "./Replying";
import { guardRow, guardRows } from "./RowGuard";
import { chatRows, rowHas } from "./rows";
import { StandbyLine } from "./StandbyLine";
import { SeatContext } from "./seat";
import { TodoCard } from "./TodoCard";
import { useChat } from "./useChat";
import { useFiles } from "./useFiles";
import { useSeat } from "./useSeat";
import { useSharedSound } from "./useSharedSound";
import { WaitingPill } from "./WaitingPill";

/** How long a search result stays marked (`search.css`). */
const FOCUS_MS = 2400;

/** Distance from the bottom that still counts as "reading the latest". */
const STICKY_PX = 80;

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/** Skips the renders of the view around it; the text being written re-renders only the last run. */
export const ChatView = memo(function ChatView({
  bot: agent,
  stopped,
}: {
  bot: Bot;
  stopped: boolean;
}) {
  // The open conversation's chat, with its state, context and background.
  const { bot, seat } = useSeat(agent);
  // The bots this one is calling, over the end of its chat (spec 15.3).
  const calls = useLiveCalls((call) => call.fromBotId === bot.id, bot.id);
  const t = useT();
  const focus = useApp((state) => (state.focus?.botId === bot.id ? state.focus.itemId : null));
  const chat = useChat(bot.id, focus, seat);
  const files = useFiles();
  const scroller = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const content = useRef<HTMLDivElement>(null);
  /** The search result already shown, so it is not scrolled to again. */
  const shownFocus = useRef<string | null>(null);
  const atEnd = useRef(true);
  /** Distance from the bottom to keep while older items load above. */
  const anchor = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  /** What the owner's next message replies to (spec 9.3). */
  const [replying, setReplying] = useState<ReplyTarget | null>(null);
  const cancelReply = useCallback(() => setReplying(null), []);
  const reactions = useReactions(bot.id);
  // What was there when the owner opened this chat stays still; what
  // arrives while they look animates in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new conversation is a new chat
  const openedAt = useMemo(() => Date.now(), [bot.id, seat.conversationId]);
  useSharedSound(chat.items, openedAt);
  const last = chat.items.at(-1);
  const working = bot.state === "busy";
  /** Changes whenever the end of the chat does. */
  const end = `${chat.items.length}/${last?.id}/${last?.updatedAt}/${chat.draft.length}/${working}`;
  const seenTail = useRef("");

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || end === seenTail.current) {
      return;
    }
    seenTail.current = end;
    if (anchor.current !== null) {
      element.scrollTop = element.scrollHeight - anchor.current;
      anchor.current = null;
    } else if (atEnd.current) {
      element.scrollTop = followTop(element, listRef.current);
    }
  }, [end]);

  // Whatever makes the chat taller (a card opening, an image loading) or its
  // view shorter (the list of steps) keeps the end in view for who reads it.
  useEffect(() => {
    const element = content.current;
    if (!element || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      const scrolled = scroller.current;
      if (scrolled && atEnd.current) {
        scrolled.scrollTop = followTop(scrolled, listRef.current);
      }
    });
    observer.observe(element);
    if (scroller.current) {
      observer.observe(scroller.current);
    }
    return () => observer.disconnect();
  }, []);

  const onSent = useCallback(() => {
    atEnd.current = true;
  }, []);

  const loadOlder = () => {
    const element = scroller.current;
    if (element) {
      anchor.current = element.scrollHeight - element.scrollTop;
    }
    // Whoever loads older items is reading up the chat, not following it.
    atEnd.current = false;
    void chat.loadOlder();
  };

  const live: Live | undefined = chat.draft || working ? { draft: chat.draft, working } : undefined;
  const rows = useMemo(() => chatRows(chat.items), [chat.items]);
  const tail = rows.at(-1);
  const openRun = tail?.kind === "run" && tail.items.at(-1)?.body.kind !== "turn";

  // The owner's newest message always says where it is; older ones only
  // while they are still on their way (InboundRow).
  const lastOwn = rows
    .filter((row) => row.kind === "inbound" && row.message.fromKind === "owner")
    .at(-1)?.key;

  // Each row on its own: one that breaks leaves the others (spec 15.3).
  const list: ReactNode[] = guardRows(rows, (row, index) => {
    if (row.kind === "day" || row.kind === "time") {
      return (
        // A line of the day or the time fades in with what it heads, not each
        // time the chat opens.
        <li
          key={row.key}
          className={`flex justify-center pt-2 ${row.at > openedAt ? "animate-fade" : ""}`}
        >
          <span className="font-medium text-muted text-xs">
            {row.kind === "day" ? `${day(row.at)} · ${clock(row.at)}` : clock(row.at)}
          </span>
        </li>
      );
    }
    // The main assistant's first contact draws its own two rows (spec 49.2).
    const welcome = welcomeRow(rows, index, bot, live !== undefined);
    if (welcome) {
      return welcome;
    }
    if (row.kind === "inbound") {
      return (
        <InboundRow
          key={row.key}
          message={row.message}
          bot={bot}
          itemId={row.item.id}
          last={row.key === lastOwn}
        />
      );
    }
    if (row.kind === "notice") {
      return <NoticeRow key={row.key} notice={row.notice} at={row.item.createdAt} />;
    }
    const isLast = index === rows.length - 1;
    return (
      <BotRun
        key={row.key}
        items={row.items}
        bot={bot}
        live={isLast && openRun ? live : undefined}
      />
    );
  });
  // A search result opened the chat: bring its row into view, marked.
  useLayoutEffect(() => {
    if (!focus || shownFocus.current === focus) {
      return;
    }
    const row = listRef.current?.children[rows.findIndex((each) => rowHas(each, focus))];
    if (!row) {
      return;
    }
    shownFocus.current = focus;
    atEnd.current = false;
    row.scrollIntoView?.({ block: "center" });
    row.classList.add("search-focus");
    // As long as the band's animation, also when it does not move.
    setTimeout(() => row.classList.remove("search-focus"), FOCUS_MS);
  }, [focus, rows]);

  const asked = live || stopped ? null : askedAt(tail);
  if (asked) {
    list.push(
      guardRow(
        "asked",
        <ReplyChoices key={asked.item.id} bot={bot} asked={asked} onSent={onSent} />,
      ),
    );
  }
  // Free, with something left running that brings it back (spec 7.11). Under
  // the choices of a question, which belong to the reply above them.
  const standby = live ? null : standbyOf(bot, stopped);
  if (standby) {
    list.push(guardRow("standby", <StandbyLine bot={bot} standby={standby} />));
  }
  if (live && !openRun) {
    list.push(guardRow("live", <BotRun items={[]} bot={bot} live={live} />));
  }

  return (
    <SeatContext.Provider value={seat}>
      <section
        aria-label={t.chat.view.label(bot.name)}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col"
        onDragOver={(event) => {
          if (hasFiles(event)) {
            event.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          if (hasFiles(event)) {
            event.preventDefault();
            setDragging(false);
            void files.add([...event.dataTransfer.files]);
          }
        }}
      >
        <div
          ref={scroller}
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
          onScroll={(event) => {
            const element = event.currentTarget;
            atEnd.current =
              element.scrollHeight - element.scrollTop - element.clientHeight < STICKY_PX;
          }}
        >
          <div ref={content} className="flex flex-col px-5 pt-5 pb-3">
            {chat.error && (
              <Callout tone="danger" title={t.chat.view.loadFailed}>
                {chat.error}
              </Callout>
            )}
            {chat.items.length > 0 && !chat.complete && (
              <div className="flex justify-center pb-3">
                <Button size="sm" disabled={chat.loading} onClick={loadOlder}>
                  {t.chat.view.loadEarlier}
                </Button>
              </div>
            )}
            {chat.items.length === 0 && chat.loading && (
              <p role="status" className="flex items-center gap-2 py-6 text-muted text-sm">
                <LoaderCircle aria-hidden size={14} className="animate-spin" />
                {t.chat.view.loading}
              </p>
            )}
            {chat.items.length === 0 && !chat.loading && !chat.error && !live && (
              <ChatEmpty bot={bot} stopped={stopped} />
            )}
            <StartReply.Provider value={setReplying}>
              <ReactionsOf.Provider value={reactions}>
                <SeenSince.Provider value={openedAt}>
                  <ol
                    ref={listRef}
                    aria-label={t.chat.view.messages}
                    className="@container/chat offscreen-rows flex flex-col gap-4"
                  >
                    {list}
                  </ol>
                </SeenSince.Provider>
              </ReactionsOf.Provider>
            </StartReply.Provider>
          </div>
        </div>
        <div className="relative w-full">
          {/* Floats over the chat's end, so nothing moves when it comes. */}
          <div className="absolute bottom-full left-1/2 z-10 mb-2 flex -translate-x-1/2 flex-col items-center gap-2">
            <CallPills calls={calls} className="justify-center" />
            <WaitingPill items={chat.items} scroller={scroller} />
            <Reminders bot={bot} />
          </div>
          <TodoCard bot={bot} conversationId={seat.conversationId} />
          {/* Keyed by conversation: each one has its own draft (spec 15.1). */}
          <ChatComposer
            key={seat.conversationId}
            bot={bot}
            files={files}
            stopped={stopped}
            onSent={onSent}
            replying={replying}
            onCancelReply={cancelReply}
          />
        </div>
        {dragging && (
          <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-2xl border-2 border-accent border-dashed bg-canvas/85">
            <p className="flex items-center gap-2 font-medium">
              <Paperclip aria-hidden size={16} />
              {t.chat.view.dropToAttach}
            </p>
          </div>
        )}
      </section>
    </SeatContext.Provider>
  );
});
