// The preview's wait (spec 7.11), with `?waiting`: Lia tells the owner she
// waits for a page, ends her turn with a wait of a few seconds running and
// goes on by herself when the time is up, then waits a little inside the
// turn, over and over. A second agent left a build running, which says no
// time.

import type { FakeBotloft } from "../lib/fake";
import type { CrewId } from "../lib/protocol.gen";

/** How long each wait lasts in the preview, and each stretch of work after it. */
const WAIT_MS = 20_000;
const WORK_MS = 4_000;
/** A wait she makes inside a turn. */
const PAUSE_MS = 8_000;

export function seedStandby(fake: FakeBotloft, crew: CrewId): void {
  const lia = fake.addBot(crew, "Lia", "Answers customers on the shop's chat").id;
  const builder = fake.addBot(crew, "Builder", "Builds the site before each release").id;

  fake.chat.reply(builder, "The build is running; I will check the result when it ends.");
  fake.chat.turn(builder, null, undefined, 61_000);
  fake.setBotState(builder, "idle", 1);
  fake.setBackground(builder, [
    {
      taskId: "b7h2k9q0x",
      kind: "command",
      description: "Build the site for release",
      seenAt: Date.now() - 4 * 60_000,
      until: null,
    },
  ]);

  fake.chat.tool(lia, "mcp__botloft__browser_open", {
    summary: "shop.example/chat",
    status: "done",
  });
  fake.chat.tool(lia, "mcp__botloft__browser_look", { status: "done" });

  const wait = () => {
    // The fake's clock stands still unless told: each step happens now.
    fake.now = Date.now();
    fake.chat.reply(
      lia,
      "I am waiting for the chat page to finish loading, then I will look for new messages.",
    );
    fake.chat.turn(lia, null, undefined, 190_000);
    fake.setBotState(lia, "idle", 1);
    const now = Date.now();
    fake.setBackground(lia, [
      {
        taskId: `b${now}`,
        kind: "command",
        description: "Wait for the page to load",
        seenAt: now,
        until: now + WAIT_MS,
      },
    ]);
    // The engine notices the end a moment after the time is up.
    setTimeout(work, WAIT_MS + 800);
  };
  const work = () => {
    fake.now = Date.now();
    fake.setBackground(lia, []);
    fake.setBotState(lia, "busy", 1);
    const click = fake.chat.tool(lia, "mcp__botloft__browser_click", { summary: "e12" });
    setTimeout(() => {
      fake.now = Date.now();
      fake.chat.finish(click, "ok");
      // A wait inside the turn: the step says so and counts down.
      const pause = fake.chat.tool(lia, "Bash", {
        summary: "sleep 8",
        explanation: "Give the new messages a moment to show",
        waitMs: PAUSE_MS,
      });
      setTimeout(() => {
        fake.chat.finish(pause, "");
        wait();
      }, PAUSE_MS + 600);
    }, WORK_MS);
  };
  wait();
}
