// The last reply the owner has seen of each bot (spec 28.12): the only thing
// about conversations the phone keeps on the device, one number per bot.

import type { ChatLine } from "../lib/protocol.gen";
import type { PhoneState } from "./phoneApi";

/** The number kept for each bot: the last reply the owner has seen. */
export interface SeenStore {
  /** `null` when nothing was kept yet. */
  load(): Record<string, number> | null;
  save(seen: Record<string, number>): void;
}

/** The browser's own storage: one number per bot, and nothing else. */
export function browserSeen(key = "botloft.phone.seen"): SeenStore {
  return {
    load: () => {
      try {
        const kept = localStorage.getItem(key);
        return kept === null ? null : (JSON.parse(kept) as Record<string, number>);
      } catch {
        return null;
      }
    },
    save: (seen) => {
      try {
        localStorage.setItem(key, JSON.stringify(seen));
      } catch {
        // Without it every reply looks new once; nothing is lost.
      }
    },
  };
}

export class Seen {
  constructor(
    private readonly get: () => PhoneState,
    private readonly set: (change: Partial<PhoneState>) => void,
    private readonly store?: SeenStore,
  ) {
    this.set({ seen: store?.load() ?? {} });
  }

  private keep(seen: Record<string, number>): void {
    this.set({ seen });
    this.store?.save(seen);
  }

  /** A phone that never looked at the list starts with everything read. */
  startWith(bots: ChatLine[]): void {
    if (this.store && this.store.load() === null) {
      this.keep(Object.fromEntries(bots.map((bot) => [bot.botId, bot.lastReplyAt ?? 0])));
    }
  }

  /** What the owner read on the computer counts as seen here too. */
  absorb(read: Record<string, number>): void {
    const seen = { ...this.get().seen };
    let changed = false;
    for (const [botId, upto] of Object.entries(read)) {
      if (upto > (seen[botId] ?? 0)) {
        seen[botId] = upto;
        changed = true;
      }
    }
    if (changed) {
      this.keep(seen);
    }
  }

  absorbLines(lines: ChatLine[]): void {
    this.absorb(
      Object.fromEntries(
        lines.filter((line) => line.readAt !== undefined).map((line) => [line.botId, line.readAt]),
      ) as Record<string, number>,
    );
  }

  /** The bot's newest reply, as the list knows it, is seen now. */
  mark(botId: string, lastReplyAt: number | undefined): void {
    if (lastReplyAt === undefined || this.get().seen[botId] === lastReplyAt) {
      return;
    }
    this.keep({ ...this.get().seen, [botId]: lastReplyAt });
  }
}
