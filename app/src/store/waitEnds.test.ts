import { describe, expect, test } from "vitest";
import { FakeBotloft } from "../lib/fake";
import type { BackgroundTask } from "../lib/protocol.gen";
import { createAppStore } from "./app";
import { syncStore } from "./sync";
import { HELD_MS } from "./waitEnds";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sleeps: BackgroundTask = {
  taskId: "b1",
  kind: "command",
  description: "Wait for the page",
  seenAt: 1000,
  until: 9000,
};

/** A free agent that left a wait running, and every look the store had of it. */
async function waiting() {
  const fake = new FakeBotloft();
  const scout = fake.addBot(fake.addCrew("Ops").id, "Scout");
  fake.setBotState(scout.id, "idle");
  fake.setBackground(scout.id, [sleeps]);
  const store = createAppStore(fake);
  syncStore(store, fake);
  await pause(0);
  const look = () => {
    const state = store.getState();
    const bot = state.bots[scout.id];
    const main = state.conversations[scout.id]?.find((each) => each.main);
    return `${bot?.state}/${bot?.background?.length} ${main?.state}/${main?.background?.length}`;
  };
  const seen = [look()];
  store.subscribe(() => {
    if (seen.at(-1) !== look()) {
      seen.push(look());
    }
  });
  return { fake, scout, look, seen };
}

describe("the end of a wait", () => {
  test("lands with the turn that follows: the agent is never free in between", async () => {
    const { fake, scout, look, seen } = await waiting();
    expect(look()).toBe("idle/1 idle/1");

    fake.setBackground(scout.id, []);
    // Held: as far as the app knows, it still waits.
    expect(look()).toBe("idle/1 idle/1");
    fake.setBotState(scout.id, "busy");
    expect(look()).toBe("busy/0 busy/0");
    expect(seen.some((each) => each.includes("idle/0"))).toBe(false);
  });

  test("with no turn after it, the agent is free a moment later", async () => {
    const { fake, scout, look } = await waiting();
    fake.setBackground(scout.id, []);
    expect(look()).toBe("idle/1 idle/1");
    await pause(HELD_MS + 60);
    expect(look()).toBe("idle/0 idle/0");
  });

  test("a held end is forgotten when the connection comes back", async () => {
    const { fake, scout, look } = await waiting();
    fake.setBackground(scout.id, []);
    // What came next was missed: by then it had left something else running.
    fake.setConnection({ kind: "waiting", retryAt: 0 });
    fake.bot(scout.id).background = [{ ...sleeps, taskId: "b2" }];
    fake.setConnection({ kind: "open", daemonVersion: "0.1.0" });
    await pause(HELD_MS + 60);
    // The reads brought the new list, and the old end did not empty it.
    expect(look()).toBe("idle/1 idle/1");
  });

  test("a new list, or one that empties at work, is not held", async () => {
    const { fake, scout, look } = await waiting();
    fake.setBackground(scout.id, [sleeps, { ...sleeps, taskId: "b2", until: null }]);
    expect(look()).toBe("idle/2 idle/2");
    fake.setBotState(scout.id, "busy");
    fake.setBackground(scout.id, []);
    expect(look()).toBe("busy/0 busy/0");
  });
});
