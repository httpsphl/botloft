// Dev only: a history of Scout's memory and instructions for the preview
// (spec 8.10): how it started, what Scout wrote, a change from outside and
// the owner's own edit. And the notes of its memory, one by one (8.14).

import type { FakeBotloft } from "../lib/fake";
import { isoDay } from "../lib/format";
import type { BotId, MemoryNote } from "../lib/protocol.gen";

const HOUR = 60 * 60_000;

export function seedVersions(fake: FakeBotloft, scout: BotId): void {
  const day = fake.now - 26 * HOUR;
  fake.versions.add(scout, "memory", "start", "# Notes\n\n- Sources: blogs and papers.\n", day);
  fake.versions.add(
    scout,
    "memory",
    "agent",
    "# Notes\n\n- Sources: blogs and papers.\n- The owner wants three sources per claim.\n",
    day + 3 * HOUR,
  );
  fake.versions.add(
    scout,
    "memory",
    "outside",
    "# Notes\n\n- Sources: papers first, then blogs.\n- The owner wants three sources per claim.\n",
    day + 20 * HOUR,
  );
  fake.versions.add(scout, "instructions", "start", "Find sources and summarize them.", day);
  fake.versions.add(
    scout,
    "instructions",
    "owner",
    "Find sources and summarize them. Link every source.",
    day + 22 * HOUR,
  );
  seedNotes(fake, scout, day);
}

function seedNotes(fake: FakeBotloft, scout: BotId, day: number): void {
  const on = (at: number) => isoDay(at);
  const note = (at: number, origin: string, text: string, more: Partial<MemoryNote> = {}) => ({
    line: `- ${on(at)} (${origin}) ${text}`,
    day: on(at),
    from: (origin.startsWith("@") ? "agent" : origin) as MemoryNote["from"],
    text,
    ...(origin.startsWith("@") ? { handle: origin.slice(1) } : {}),
    ...more,
  });
  fake.memoryNotes.set(
    scout,
    [
      note(day, "page", "The best sources on the topic are the 2024 survey and the ACM papers."),
      note(day + 3 * HOUR, "owner", "Wants three sources for every claim.", {
        came: {
          author: "agent",
          at: day + 3 * HOUR,
          origin: {
            from: "owner",
            text: "Always back each claim with three sources, please",
            messageId: "msg_seed_notes",
          },
        },
      }),
      note(day + 20 * HOUR, "@writer", "Writer needs the summary by Friday noon.", {
        until: on(day + 4 * 24 * HOUR),
      }),
      note(day + 22 * HOUR, "me", "Papers first, then blogs: they cite better."),
    ],
    1,
  );
}
