import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import type { MemoryNote } from "../../lib/protocol.gen";
import { RpcError } from "../../lib/rpc";
import { crewOpened, openBot, openPanel, renderApp } from "../../test/app";

afterEach(cleanup);

function note(
  day: string,
  origin: string,
  text: string,
  more: Partial<MemoryNote> = {},
): MemoryNote {
  const from = origin.startsWith("@") ? "agent" : (origin as MemoryNote["from"]);
  return {
    line: `- ${day} (${origin}) ${text}`,
    day,
    from,
    text,
    ...(from === "agent" ? { handle: origin.slice(1) } : {}),
    ...more,
  };
}

/** Scout's details, with the notes `seed` gives its memory. */
async function scoutDetails(seed: (fake: FakeBotloft, scout: string) => void) {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const scout = fake.addBot(ops.id, "Scout", "Finds sources");
  seed(fake, scout.id);
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Scout");
  await screen.findByRole("region", { name: "Chat with Scout" });
  openPanel("Details");
  const details = await screen.findByRole("complementary", { name: "About Scout" });
  return { fake, scout, details };
}

async function rows(details: HTMLElement): Promise<HTMLElement[]> {
  const list = await within(details).findByRole("list", { name: "Scout's notes" });
  return within(list).getAllByRole("listitem");
}

describe("the notes of an agent's memory (spec 8.14)", () => {
  test("each note says who said it and what the agent was working on", async () => {
    const { details } = await scoutDetails((fake, scout) => {
      fake.memoryNotes.set(
        scout,
        [
          note("2026-11-02", "me", "Uses Gmail for reports."),
          note("2026-11-20", "owner", "Prefers short replies.", {
            came: {
              author: "agent",
              at: fake.now,
              origin: { from: "owner", text: "Keep it short", messageId: "msg_1" },
            },
          }),
          note("2026-11-05", "@writer", "The client is Acme.", { until: "2020-01-01" }),
        ],
        2,
      );
    });
    const [short, acme, gmail] = (await rows(details)) as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(short).getByText("Prefers short replies.")).toBeDefined();
    expect(within(short).getByText("You said it")).toBeDefined();
    expect(within(short).getByText("Working on your message: “Keep it short”")).toBeDefined();
    expect(within(acme).getByText("@writer told it")).toBeDefined();
    expect(within(acme).getByText(/^Ended on /)).toBeDefined();
    expect(within(gmail).getByText("Scout found it")).toBeDefined();
    expect(within(details).getByText("2 more lines outside the notes")).toBeDefined();
  });

  test("Forget takes the note out and says the history keeps it", async () => {
    const { fake, details } = await scoutDetails((fake, scout) => {
      fake.memoryNotes.set(scout, [
        note("2026-11-02", "me", "Uses Gmail for reports."),
        note("2026-11-20", "owner", "Prefers short replies."),
      ]);
    });
    const [short] = (await rows(details)) as [HTMLElement];
    fireEvent.click(
      within(short).getByRole("button", { name: "Make Scout forget: Prefers short replies." }),
    );
    await waitFor(async () => expect(await rows(details)).toHaveLength(1));
    const forgot = fake.calls.find((call) => call.method === "memory.forget");
    expect(forgot?.params).toMatchObject({ line: "- 2026-11-20 (owner) Prefers short replies." });
    expect(
      await screen.findByText("Scout forgot the note. The memory history still has it."),
    ).toBeDefined();
  });

  test("a new version of the memory reads the notes again", async () => {
    const { fake, scout, details } = await scoutDetails(() => {});
    expect(await within(details).findByText("Scout has not kept any notes yet.")).toBeDefined();
    fake.memoryNotes.set(scout.id, [note("2026-12-01", "owner", "Report on Fridays.")]);
    fake.versions.add(scout.id, "memory", "agent", "- 2026-12-01 (owner) Report on Fridays.\n");
    expect(await within(details).findByText("Report on Fridays.")).toBeDefined();
  });

  test("more than eight notes fold, and a failed read can be tried again", async () => {
    const { fake, details } = await scoutDetails((fake, scout) => {
      const many = Array.from({ length: 10 }, (_, i) =>
        note(`2026-11-${String(i + 10)}`, "me", `Note ${i}`),
      );
      fake.memoryNotes.set(scout, many);
      fake.failNext("memory.notes", new RpcError(-32603, "internal error"));
    });
    fireEvent.click(await within(details).findByRole("button", { name: "Try again" }));
    expect(await rows(details)).toHaveLength(8);
    fireEvent.click(within(details).getByRole("button", { name: "Show all (10)" }));
    expect(await rows(details)).toHaveLength(10);
    expect(fake.calls.filter((call) => call.method === "memory.notes").length).toBeGreaterThan(1);
  });
});
