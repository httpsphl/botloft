// The models of every engine that is on, in one menu below the chat (spec
// 30.5, 30.6, 53.8).

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { changeFakeEngine, setFakeEngines } from "../../lib/fakeEngines";
import type { Bot } from "../../lib/protocol.gen";
import { crewOpened, openBot, renderApp } from "../../test/app";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** A crew "Ops" with @zed, every engine on, open on its chat. */
async function zed(setup?: (bot: Bot, fake: FakeBotloft) => void) {
  const fake = new FakeBotloft();
  setFakeEngines(fake, ["claude", "agy", "codex"]);
  const crew = fake.addCrew("Ops");
  const bot = fake.bot(fake.addBot(crew.id, "Zed").id);
  fake.setBotState(bot.id, "idle");
  setup?.(bot, fake);
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Zed");
  await screen.findByRole("list", { name: "Messages" });
  return { fake, bot };
}

async function menu() {
  fireEvent.click(await screen.findByRole("button", { name: /^Model:/ }));
  return within(await screen.findByRole("menu", { name: "Model" }));
}

const moves = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "bots.setAgent").map((call) => call.params);
const chosen = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "bots.setAgentModel").map((call) => call.params);

describe("the model menu", () => {
  test("has the models of every engine that is on, the agent's own first", async () => {
    await zed();
    const open = await menu();
    const groups = open.getAllByRole("group");
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual([
      "Claude Code",
      "Antigravity",
      "Codex",
    ]);
    const [claude, agy, codex] = groups.map((group) => within(group));
    expect(
      claude?.getByRole("menuitemradio", { name: /^Plan default/, checked: true }),
    ).toBeDefined();
    // Its two efforts are one model's, and not a model each.
    const flash = await agy?.findAllByRole("menuitemradio", { name: /Gemini 3.8 Flash/ });
    expect(flash).toHaveLength(1);
    // In the app's words where it knows the family.
    expect(flash?.[0]?.textContent).toMatch(/Zed runs on Gemini 3.8 Flash/);
    expect(
      codex?.getByRole("menuitemradio", { name: /GPT-6-Luna.*simple and repeated tasks/ }),
    ).toBeDefined();
    // The earlier version of a family waits folded.
    expect(codex?.queryByRole("menuitemradio", { name: /GPT-5.6-Luna/ })).toBeNull();
    fireEvent.click(codex?.getByRole("menuitem", { name: "Previous versions" }) as HTMLElement);
    expect(codex?.getByRole("menuitemradio", { name: /GPT-5.6-Luna/ })).toBeDefined();
    expect(document.querySelectorAll('[role="menu"] [data-engine-logo]')).toHaveLength(3);
  });

  test("the first move to an engine says what it means; the next ones just go", async () => {
    const { fake, bot } = await zed();
    fireEvent.click(await (await menu()).findByRole("menuitemradio", { name: /Gemini/ }));
    const ask = within(await screen.findByRole("dialog", { name: "Move Zed to Antigravity?" }));
    expect(ask.getByText(/Google/)).toBeDefined();
    expect(moves(fake)).toEqual([]);
    fireEvent.click(ask.getByRole("button", { name: "Move" }));
    await screen.findByRole("button", { name: "Model: Gemini 3.8 Flash" });
    expect(moves(fake)).toEqual([{ botId: bot.id, agent: "agy", model: "gemini-3.8-flash-low" }]);

    fireEvent.click((await menu()).getByRole("menuitemradio", { name: /^Opus/ }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Move Zed to Claude Code?" })).getByRole(
        "button",
        { name: "Move" },
      ),
    );
    await waitFor(() => expect(bot.agent).toBe("claude"));
    fireEvent.click(await (await menu()).findByRole("menuitemradio", { name: /Gemini/ }));
    await waitFor(() => expect(bot.agent).toBe("agy"));
    expect(screen.queryByRole("dialog", { name: /^Move Zed/ })).toBeNull();
  });

  test("giving up on the move changes nothing", async () => {
    const { fake, bot } = await zed();
    fireEvent.click((await menu()).getByRole("menuitemradio", { name: /GPT-6-Luna/ }));
    const ask = within(await screen.findByRole("dialog", { name: "Move Zed to Codex?" }));
    fireEvent.click(ask.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Move Zed/ })).toBeNull());
    expect(moves(fake)).toEqual([]);
    expect(bot.agent).toBe("claude");
  });

  test("an agent at work only changes model on the engine it is on", async () => {
    const { fake, bot } = await zed();
    act(() => fake.setBotState(bot.id, "busy"));
    const open = await menu();
    const gemini = await open.findByRole("menuitemradio", { name: /Gemini/ });
    expect((gemini as HTMLButtonElement).disabled).toBe(true);
    const sonnet = open.getByRole("menuitemradio", { name: /^Sonnet/ });
    expect((sonnet as HTMLButtonElement).disabled).toBe(false);
  });

  test("an engine that needs help says so, with the way to put it right", async () => {
    await zed((_, fake) => changeFakeEngine(fake, "agy", { signedIn: false }));
    const open = await menu();
    const agy = within(open.getByRole("group", { name: "Antigravity" }));
    expect(agy.queryByRole("menuitemradio")).toBeNull();
    fireEvent.click(agy.getByRole("menuitem", { name: "Set it up in Settings" }));
    expect(await screen.findByRole("heading", { name: "Agents" })).toBeDefined();
  });

  test("with one engine on there are only its models", async () => {
    await zed((_, fake) => setFakeEngines(fake, ["claude"]));
    expect((await menu()).getAllByRole("group")).toHaveLength(1);
  });
});

describe("the effort of the other engines", () => {
  const slide = async (stop: number) => {
    fireEvent.click(await screen.findByRole("button", { name: /^Effort:/ }));
    const slider = await screen.findByRole("slider", { name: "Effort" });
    fireEvent.change(slider, { target: { value: String(stop) } });
    return slider as HTMLInputElement;
  };

  test("on Antigravity each level is a model of its own", async () => {
    const { fake, bot } = await zed((bot) => {
      Object.assign(bot, { agent: "agy", agentModel: "gemini-3.8-flash-low" });
    });
    expect(await screen.findByRole("button", { name: "Effort: Low" })).toBeDefined();
    const slider = await slide(1);
    expect(slider.max).toBe("1");
    await waitFor(() =>
      expect(chosen(fake)).toEqual([{ botId: bot.id, model: "gemini-3.8-flash-high" }]),
    );
    expect(await screen.findByRole("button", { name: "Effort: High" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Model: Gemini 3.8 Flash" })).toBeDefined();
  });

  test("a model with one level has nothing to choose", async () => {
    await zed((bot) => {
      Object.assign(bot, { agent: "agy", agentModel: "gemini-3.8-orchestrator" });
    });
    expect(await screen.findByRole("button", { name: /^Model: Orchestrator/ })).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Effort:/ })).toBeNull();
  });

  test("on Codex only what the model takes, at the nearest to what was asked", async () => {
    const { fake, bot } = await zed((bot) => {
      Object.assign(bot, { agent: "codex", agentModel: "gpt-5.6-luna", effort: "max" });
    });
    // It takes no more than high.
    expect(await screen.findByRole("button", { name: "Effort: High" })).toBeDefined();
    const slider = await slide(0);
    expect(slider.max).toBe("2");
    // Its own level is the recommended one.
    await waitFor(() =>
      expect(fake.calls.filter((call) => call.method === "bots.setEffort").at(-1)?.params).toEqual({
        botId: bot.id,
        effort: "default",
      }),
    );
  });
});
