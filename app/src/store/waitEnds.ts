// The end of a wait (spec 7.11). When the command an agent waited for
// ends, Claude Code empties its list a few milliseconds before the turn it
// opens makes the agent busy (16 ms in a real run). Applied as they come,
// the agent is free for that instant: the waiting line blinks out, and the
// mascot starts to fall asleep and wakes at once. So the emptied list of a
// free agent is held until what follows for it arrives, or for a moment
// when nothing does, and the two land in the same frame.

import type { ServerEvent } from "../lib/rpcTypes";
import type { AppState } from "./app";

/** Longer than the gap seen, shorter than anyone notices. */
export const HELD_MS = 150;

/** Whose wait `event` ends: a free agent, or conversation, left with nothing running. */
function ended(state: AppState, event: ServerEvent): string | null {
  if (event.name === "bot.background") {
    const bot = state.bots[event.params.botId];
    const waited = bot?.state === "idle" && (bot.background?.length ?? 0) > 0;
    return waited && event.params.tasks.length === 0 ? event.params.botId : null;
  }
  if (event.name === "conversation.changed") {
    const next = event.params;
    const known = state.conversations[next.botId]?.find((each) => each.id === next.id);
    const waited = known?.state === "idle" && (known.background?.length ?? 0) > 0;
    const free = next.state === "idle" && (next.background?.length ?? 0) === 0;
    return waited && free ? next.id : null;
  }
  return null;
}

/** Whose held end `event` comes after. */
function follows(event: ServerEvent): string | null {
  if (event.name === "bot.state" || event.name === "bot.background") {
    return event.params.botId;
  }
  return event.name === "conversation.changed" ? event.params.id : null;
}

/**
 * Hands every event to `apply`, in order, holding back for a moment the
 * one that ends a wait: it goes together with the event that follows it, as
 * one change. `drop` forgets what is still held.
 */
export function holdWaitEnds(
  state: () => AppState,
  apply: (events: ServerEvent[]) => void,
): { take: (event: ServerEvent) => void; drop: () => void } {
  const held = new Map<string, { event: ServerEvent; timer: ReturnType<typeof setTimeout> }>();
  const release = (key: string) => {
    const waiting = held.get(key);
    if (waiting) {
      held.delete(key);
      apply([waiting.event]);
    }
  };
  return {
    take(event) {
      // Against the state as applied so far, without what is held.
      const key = ended(state(), event);
      const after = follows(event);
      const waiting = after === null ? undefined : held.get(after);
      if (waiting && after !== null) {
        if (key === after) {
          // The same end, said again: held until the first one's time.
          waiting.event = event;
          return;
        }
        clearTimeout(waiting.timer);
        held.delete(after);
        apply([waiting.event, event]);
        return;
      }
      if (key === null) {
        apply([event]);
        return;
      }
      held.set(key, { event, timer: setTimeout(() => release(key), HELD_MS) });
    },
    drop() {
      for (const { timer } of held.values()) {
        clearTimeout(timer);
      }
      held.clear();
    },
  };
}
