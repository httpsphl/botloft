// The fake daemon's notes of each bot's memory (spec 8.14): set by a test
// or the preview, and forgetting one takes it out and saves a version of the
// owner's, as the daemon does.

import type { FakeBotloft, Handlers } from "./fake";
import { notFound } from "./fakeRules";
import type { BotId, MemoryNote, MemoryNotes } from "./protocol.gen";

export class FakeMemoryNotes {
  /** What `memory.notes` answers for each bot; no notes by default. */
  readonly byBot = new Map<BotId, MemoryNotes>();

  constructor(private readonly fake: FakeBotloft) {}

  /** The bot's notes, in the order of its file, and its other lines. */
  set(botId: BotId, notes: MemoryNote[], otherLines = 0): void {
    this.byBot.set(botId, { notes, otherLines, readable: true });
  }

  handlers(): Pick<Handlers, "memory.notes" | "memory.forget"> {
    const of = (botId: BotId): MemoryNotes => {
      this.fake.bot(botId);
      return this.byBot.get(botId) ?? { notes: [], otherLines: 0, readable: true };
    };
    return {
      "memory.notes": ({ botId }) => of(botId),
      "memory.forget": ({ botId, line }) => {
        const now = of(botId);
        if (!now.notes.some((note) => note.line === line)) {
          throw notFound("note");
        }
        const left = { ...now, notes: now.notes.filter((note) => note.line !== line) };
        this.byBot.set(botId, left);
        const text = left.notes.map((note) => `${note.line}\n`).join("");
        this.fake.versions.add(botId, "memory", "owner", text);
        return left;
      },
    };
  }
}
