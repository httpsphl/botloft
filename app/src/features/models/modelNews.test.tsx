// A new Claude model (spec 53.5): the notice, who moves, and who stays.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { RpcError } from "../../lib/rpc";
import { prefs } from "../../shell/prefs";
import { crewOpened, renderApp } from "../../test/app";
import { AFTER, BEFORE } from "../../test/models";

afterEach(() => {
  cleanup();
  prefs.showMaker.reset();
});

/** A crew "Ops" with each agent on its model, before the new versions. */
async function ops(agents: Record<string, string>) {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Ops");
  const ids: Record<string, string> = {};
  for (const [name, model] of Object.entries(agents)) {
    const bot = fake.addBot(crew.id, name, "Works");
    fake.bot(bot.id).model = model;
    ids[name] = bot.id;
  }
  fake.models.set(BEFORE);
  renderApp(fake);
  await crewOpened("Ops");
  return { fake, ids };
}

const versionOf = (fake: FakeBotloft, id = "") => fake.bot(id).modelVersion;
const answers = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "models.answer").map((call) => call.params);

describe("a new Claude model", () => {
  test("is told once it is on the account, and moves every agent on a click", async () => {
    const { fake, ids } = await ops({ Scout: "opus", Writer: "opus", Clerk: "haiku" });
    expect(screen.queryByText(/is here/)).toBeNull();
    act(() => fake.models.set(AFTER));
    expect(await screen.findByText("Opus 5.6 is here")).toBeDefined();
    expect(screen.getByText("2 agents stay on Opus 5.5 until you decide.")).toBeDefined();
    // Nobody moved by itself.
    expect(versionOf(fake, ids.Scout)).toBe("claude-opus-5-5");

    fireEvent.click(screen.getByRole("button", { name: "Move all" }));
    await waitFor(() => expect(screen.queryByText("Opus 5.6 is here")).toBeNull());
    expect(versionOf(fake, ids.Scout)).toBe("claude-opus-5-6");
    expect(versionOf(fake, ids.Writer)).toBe("claude-opus-5-6");
    expect(versionOf(fake, ids.Clerk)).toBe("claude-haiku-5-5");
  });

  test("the owner picks who moves, and the others are not asked about again", async () => {
    const { fake, ids } = await ops({ Scout: "opus", Writer: "opus" });
    act(() => fake.models.set(AFTER));
    fireEvent.click(await screen.findByRole("button", { name: "Choose" }));
    const dialog = screen.getByRole("dialog", { name: "Who moves to Opus 5.6?" });
    expect(within(dialog).getAllByText("Opus 5.5")).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Writer" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Move 1 agent" }));

    await waitFor(() => expect(screen.queryByText("Opus 5.6 is here")).toBeNull());
    expect(answers(fake)).toEqual([
      { agent: "claude", id: "claude-opus-5-6", botIds: [ids.Scout] },
    ]);
    expect(versionOf(fake, ids.Writer)).toBe("claude-opus-5-5");
    act(() => fake.models.set(AFTER));
    expect(screen.queryByText("Opus 5.6 is here")).toBeNull();
  });

  test("two of them come one after the other, each with its agent's name", async () => {
    const { fake, ids } = await ops({ Scout: "opus", Writer: "sonnet" });
    act(() => fake.models.set(AFTER));
    expect(await screen.findByText("Scout stays on Opus 5.5 until you decide.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Choose" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave as is" }));
    expect(await screen.findByText("Sonnet 5.6 is here")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Move Writer" }));
    await waitFor(() => expect(screen.queryByText(/is here/)).toBeNull());
    expect(versionOf(fake, ids.Scout)).toBe("claude-opus-5-5");
    expect(versionOf(fake, ids.Writer)).toBe("claude-sonnet-5-6");
  });

  test("the plan's default becoming another family is not called a new version", async () => {
    const { fake } = await ops({ Scout: "default" });
    const [plan, ...rest] = BEFORE;
    act(() =>
      fake.models.set([{ ...plan, id: "claude-fable-5-2" } as (typeof BEFORE)[0], ...rest]),
    );
    expect(await screen.findByText("Your plan's default is now Fable 5.2")).toBeDefined();
  });

  test("a Maker out of sight is not named, and moves with everybody", async () => {
    const { fake, ids } = await ops({ Scout: "opus" });
    const maker = fake.maker.ensure();
    fake.bot(maker.id).model = "opus";
    act(() => prefs.showMaker.set(false));
    act(() => fake.models.set(AFTER));
    fireEvent.click(await screen.findByRole("button", { name: "Move Scout" }));
    await waitFor(() => expect(screen.queryByText("Opus 5.6 is here")).toBeNull());
    expect(versionOf(fake, ids.Scout)).toBe("claude-opus-5-6");
    expect(versionOf(fake, maker.id)).toBe("claude-opus-5-6");
  });

  test("an agent held to one version is not asked about", async () => {
    const { fake } = await ops({ Scout: "claude-opus-5-5" });
    act(() => fake.models.set(AFTER));
    expect(screen.queryByText(/is here/)).toBeNull();
  });

  test("an answer that does not go through says so and leaves the notice", async () => {
    const { fake } = await ops({ Scout: "opus" });
    act(() => fake.models.set(AFTER));
    await screen.findByText("Opus 5.6 is here");
    fake.failNext("models.answer", new RpcError(-32603, "internal error"));
    fireEvent.click(screen.getByRole("button", { name: "Move Scout" }));
    expect(await screen.findByText(/Could not change the model/)).toBeDefined();
    expect(screen.getByText("Opus 5.6 is here")).toBeDefined();
  });
});
