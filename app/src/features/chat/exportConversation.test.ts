import { describe, expect, test } from "vitest";
import { en } from "../../i18n/en";
import type { BotloftApi } from "../../lib/api";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";
import { exportConversation, exportName, readWhole } from "./exportConversation";
import type { ExportContext } from "./exportMarkdown";

const DAY = new Date(2026, 11, 14, 23, 59).getTime();

const context: Omit<ExportContext, "now"> = {
  agent: "Scout",
  title: "Trip plans",
  botName: () => undefined,
  routineName: () => undefined,
  words: en,
  forgets: false,
};

const text = (bytes: number[]) => new TextDecoder().decode(new Uint8Array(bytes));

/** Scout with `count` replies in "Trip plans" and three in its main conversation. */
function scout(count: number, reply = (at: number) => `Reply ${at}`) {
  const fake = new FakeBotloft();
  const ops = fake.addCrew("Ops");
  const bot = fake.addBot(ops.id, "Scout");
  const trip = fake.conversations.add(bot.id, "Trip plans");
  for (let at = 0; at < count; at += 1) {
    fake.chat.reply(bot.id, reply(at), trip.id);
    if (at < 3) {
      fake.chat.reply(bot.id, `Main ${at}`);
    }
  }
  return { fake, bot, trip };
}

const histories = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "chat.history").map((call) => call.params);

describe("the file's name", () => {
  test("is the agent, the title and the local day, without what Windows refuses", () => {
    expect(exportName("Scout", 'Trip: "plans"?', DAY, "conversation")).toBe(
      "Scout - Trip plans - 2026-12-14.md",
    );
    expect(exportName("Scout", "Notes...", DAY, "conversation")).toBe(
      "Scout - Notes - 2026-12-14.md",
    );
  });

  test("cuts only the title, never the day", () => {
    const name = exportName("Scout", "x".repeat(200), DAY, "conversation");
    expect(name.endsWith(" - 2026-12-14.md")).toBe(true);
    expect(name.length).toBeLessThanOrEqual(80 + ".md".length);
    expect(name.startsWith("Scout - xxx")).toBe(true);
  });

  test("never cuts a character in half", () => {
    // With "Scout" the title keeps 59 units: the emoji's two halves fall on both sides.
    const title = `${"a".repeat(58)}🏖️ beach`;
    const name = exportName("Scout", title, DAY, "conversation");
    expect(name).toBe(`Scout - ${"a".repeat(58)} - 2026-12-14.md`);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(name)).toBe(false);
    const agent = `${"b".repeat(39)}🏖️`;
    expect(exportName(agent, "Notes", DAY, "conversation")).toBe(
      `${"b".repeat(39)} - Notes - 2026-12-14.md`,
    );
  });

  test("falls back when nothing is left", () => {
    expect(exportName("<>", "??", DAY, "conversation")).toBe("conversation - 2026-12-14.md");
  });
});

describe("reading the whole conversation", () => {
  test("pages back 200 at a time, oldest first, only from that conversation", async () => {
    const { fake, bot, trip } = scout(450);
    const items = await readWhole(fake, bot.id, trip.id);
    expect(items).toHaveLength(450);
    expect(items[0]?.body).toEqual({ kind: "reply", text: "Reply 0" });
    expect(items[1]?.body).toEqual({ kind: "reply", text: "Reply 1" });
    expect(items.at(-1)?.body).toEqual({ kind: "reply", text: "Reply 449" });
    expect(items.every((item) => item.conversationId === trip.id)).toBe(true);
    const calls = histories(fake) as { before?: string; limit?: number }[];
    expect(calls).toHaveLength(3);
    expect(calls.every((call) => call.limit === 200)).toBe(true);
    expect(calls[0]?.before).toBeUndefined();
    expect(calls[1]?.before).toBe(items[250]?.id);
    expect(calls[2]?.before).toBe(items[50]?.id);
  });
});

describe("saving the conversation", () => {
  test("writes the Markdown where the owner picked", async () => {
    const { fake, bot, trip } = scout(2, (at) => `Olá, ação ${at}`);
    const host = new FakeHost();
    const saved = await exportConversation(fake, host, bot.id, trip.id, context, DAY);
    expect(saved).toBe(true);
    const [download] = host.transfers.downloads;
    expect(download?.name).toBe("Scout - Trip plans - 2026-12-14.md");
    expect(download?.kept).toBe(true);
    const file = text(download?.bytes ?? []);
    expect(file.startsWith("# Scout — Trip plans\n")).toBe(true);
    expect(file).toContain("Olá, ação 0");
    expect(file.indexOf("ação 0")).toBeLessThan(file.indexOf("ação 1"));
  });

  test("a long conversation goes in more than one piece and comes back whole", async () => {
    const long = "é".repeat(500_000);
    const { fake, bot, trip } = scout(1, () => long);
    const host = new FakeHost();
    const writes: string[] = [];
    const write = host.transfers.write.bind(host.transfers);
    host.transfers.write = (id, data) => {
      writes.push(data);
      return write(id, data);
    };
    await exportConversation(fake, host, bot.id, trip.id, context, DAY);
    expect(writes.length).toBeGreaterThan(1);
    expect(text(host.transfers.downloads[0]?.bytes ?? [])).toContain(long);
  });

  test("cancelling the Save dialog writes nothing", async () => {
    const { fake, bot, trip } = scout(2);
    const host = new FakeHost();
    host.transfers.saveChosen = false;
    expect(await exportConversation(fake, host, bot.id, trip.id, context, DAY)).toBe(false);
    expect(host.transfers.downloads).toHaveLength(0);
  });

  test("a failed read never opens the Save dialog, so no file is touched", async () => {
    const { fake, bot, trip } = scout(250);
    let pages = 0;
    const api = {
      call: (method: string, params: unknown) => {
        if (method === "chat.history" && ++pages === 2) {
          return Promise.reject(new Error("Botloft stopped"));
        }
        return fake.call(method as "chat.history", params as never);
      },
    } as unknown as BotloftApi;
    const host = new FakeHost();
    await expect(exportConversation(api, host, bot.id, trip.id, context, DAY)).rejects.toThrow(
      "Botloft stopped",
    );
    expect(host.transfers.downloads).toHaveLength(0);
  });
});
