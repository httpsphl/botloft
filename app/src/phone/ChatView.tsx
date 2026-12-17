// One conversation (spec 28.12): the newest items at the bottom, older ones
// a tap away, the reply as it is written, and the box to write in. A long
// press on what the agent wrote opens what can be done with it. Opened at
// a search's hit, it starts there (spec 28.18).

import { ChevronLeft } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ownBalloon } from "../features/bots/ownBalloon";
import { useT } from "../i18n";
import { AgentButton } from "./AgentSheet";
import { ChatItem, PendingItem } from "./ChatItems";
import { Composer, type Draft, type ReplyTarget } from "./Composer";
import { ConvoTitle, choiceOf } from "./ConvoSheet";
import { can } from "./hello";
import { type Held, MessageActions } from "./MessageActions";
import { BotDot, PhoneButton, PhoneMarkdown } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { Skeleton } from "./shell/Skeleton";
import { StopButton } from "./TurnWork";
import { useHit } from "./useHit";
import { followsWelcome } from "./Welcome";

export type { Draft } from "./Composer";

/** How far from the end still counts as reading the end. */
const FOLLOW_PX = 120;

export function ChatView({
  api,
  state,
  back,
  top,
  panel,
  draft,
}: {
  api: PhoneApi;
  state: PhoneState;
  back(): void;
  /** Under the name, such as the main assistant's tabs (spec 49.6). */
  top?: ReactNode;
  /** Shown in place of the conversation and the box. */
  panel?: ReactNode;
  /** Goes in the box when the box is empty; a draft already there stays. */
  draft?: Draft | undefined;
}) {
  const words = useT();
  const c = words.phone.chats;
  const named = words.assistants.welcome.named;
  const { convo } = state;
  const line = state.chats.find((one) => one.botId === convo?.botId);
  const [held, setHeld] = useState<Held | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const column = useRef<HTMLDivElement>(null);
  /** The owner is at the end of the conversation, so what comes is followed. */
  const atEnd = useRef(true);
  // Whatever makes the conversation taller (a new item, the reply as it is
  // written, "working…", a card) keeps its end in view for whoever is
  // reading the end; someone who scrolled up is left where they are.
  // A panel in its place (the main assistant's tabs) puts the column back
  // when it closes: it is followed again from the end.
  const open = convo !== null && !panel;
  const hit = useHit(convo, atEnd);
  useEffect(() => {
    const node = column.current;
    if (!open || !node) {
      return;
    }
    const onScroll = () => {
      const page = document.documentElement;
      atEnd.current = page.scrollHeight - window.scrollY - window.innerHeight < FOLLOW_PX;
    };
    const follow = () => {
      if (atEnd.current) {
        window.scrollTo({ top: document.documentElement.scrollHeight });
      }
    };
    atEnd.current = true;
    window.addEventListener("scroll", onScroll, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(follow);
    observer?.observe(node);
    follow();
    return () => {
      window.removeEventListener("scroll", onScroll);
      observer?.disconnect();
    };
  }, [open]);

  if (!convo) {
    return null;
  }
  const name = line?.name ?? "";
  const convos = choiceOf(state);
  // A quote holds only for what is in the open conversation.
  const quoting =
    replyTo && convo.items.some((item) => item.id === replyTo.itemId) ? replyTo : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" style={ownBalloon(line?.color)}>
      <header className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 bg-panel px-4 py-2">
        <div className="flex items-center gap-2">
          {/* An arrow, so the name keeps its room beside Stop and the
              settings; it is still "Chats" to a screen reader. */}
          <button
            type="button"
            aria-label={c.back}
            onClick={back}
            className="-ml-2 flex h-11 w-11 flex-none items-center justify-center rounded-xl text-ink active:bg-sunken"
          >
            <ChevronLeft aria-hidden size={26} />
          </button>
          {line && (
            <BotDot botId={line.botId} name={line.name} color={line.color} state={line.state} />
          )}
          {convos ? (
            <ConvoTitle api={api} state={state} name={name} convos={convos} />
          ) : (
            <div className="flex min-w-0 flex-1 flex-col">
              <h1 className="truncate font-semibold text-lg">{name}</h1>
              {line && <span className="truncate text-muted text-xs">{c.inCrew(line.crew)}</span>}
            </div>
          )}
          {convo.working && can(state, "stop") && (
            <StopButton api={api} botId={convo.botId} name={name} />
          )}
          {line && can(state, "control") && (
            <AgentButton
              api={api}
              botId={line.botId}
              name={name}
              crew={line.crew}
              working={convo.working}
            />
          )}
        </div>
        {top}
      </header>

      {panel ?? (
        <>
          <div ref={column} className="flex flex-1 flex-col gap-3">
            {convo.more && (
              <PhoneButton
                className="flex-none"
                onClick={() => {
                  atEnd.current = false;
                  void api.olderItems();
                }}
                disabled={convo.older}
              >
                {convo.older ? c.loadingOlder : c.older}
              </PhoneButton>
            )}
            {!convo.loaded && <Skeleton label={c.loadingChat} shape="chat" />}
            {convo.loaded && convo.items.length === 0 && convo.pending.length === 0 && (
              <p className="py-8 text-center text-muted text-sm">{c.nothing}</p>
            )}
            {convo.items.map((item, index) =>
              followsWelcome(convo.items, index) ? (
                <p key={item.id} className="self-center text-muted text-xs">
                  {named}
                </p>
              ) : item.id === convo.target ? (
                <div
                  key={item.id}
                  ref={hit.node}
                  data-hit={hit.marked || undefined}
                  className={`-mx-2 -my-1 flex flex-col gap-3 rounded-2xl px-2 py-1 transition-colors duration-700 motion-reduce:transition-none ${
                    hit.marked ? "bg-warn/15" : ""
                  }`}
                >
                  <ChatItem item={item} api={api} state={state} hold={setHeld} />
                </div>
              ) : (
                <ChatItem key={item.id} item={item} api={api} state={state} hold={setHeld} />
              ),
            )}
            {convo.pending.map((pending) => (
              <PendingItem key={pending.clientId} pending={pending} />
            ))}
            {convo.live !== "" && (
              <div className="chat-bubble self-start rounded-bubble bg-bubble px-4 py-2.5">
                <PhoneMarkdown>{convo.live}</PhoneMarkdown>
              </div>
            )}
            {hit.tooFar && (
              <p
                role="status"
                className="self-center rounded-xl bg-sunken px-3 py-2 text-center text-muted text-sm"
              >
                {words.phoneSearch.tooFar}
              </p>
            )}
            {convo.working && convo.live === "" && (
              <p role="status" className="text-muted text-sm">
                {c.busy(name)}
              </p>
            )}
          </div>

          <Composer
            api={api}
            state={state}
            convo={convo}
            name={name}
            draft={draft}
            replyTo={quoting}
            setReplyTo={setReplyTo}
            onSend={() => {
              atEnd.current = true;
            }}
          />
          {held && (
            <MessageActions
              held={held}
              api={api}
              state={state}
              reply={setReplyTo}
              onClose={() => setHeld(null)}
            />
          )}
        </>
      )}
    </div>
  );
}
