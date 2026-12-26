import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import {
  changeFakeEngine,
  engineCheck,
  engineMissing,
  setFakeEngines,
} from "../../lib/fakeEngines";
import { FakeHost } from "../../lib/fakeHost";
import { crewOpened, openBot, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

async function agyBot() {
  const fake = new FakeBotloft();
  const crew = fake.addCrew("Ops");
  const bot = fake.addBot(crew.id, "Zed");
  fake.bot(bot.id).agent = "agy";
  fake.setBotState(bot.id, "idle");
  fake.setContext(bot.id, {
    usedTokens: 120_000,
    windowTokens: 1_000_000,
    autoCompactTokens: null,
    compacting: false,
    updatedAt: 0,
    parts: [],
    memoryFiles: [],
  });
  renderApp(fake);
  await crewOpened("Ops");
  openBot("Zed");
  await screen.findByRole("list", { name: "Messages" });
  return fake;
}

describe("an agent that runs on another agent", () => {
  test("shows its models, not Claude's, and picks one", async () => {
    const fake = await agyBot();
    expect(screen.queryByRole("button", { name: /^Effort:/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Plan default|Opus|Sonnet/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Model: Default" }));
    const menu = await screen.findByRole("menu", { name: "Model" });
    fireEvent.click(await within(menu).findByRole("menuitemradio", { name: /Gemini 3.8 Flash/ }));
    // Its middle effort, or the nearest it has below.
    await waitFor(() =>
      expect(fake.bots.values().next().value?.agentModel).toBe("gemini-3.8-flash-low"),
    );
    expect(await screen.findByRole("button", { name: "Effort: Low" })).toBeDefined();
  });

  test("shows how full the conversation is, and compacts it when asked", async () => {
    const fake = await agyBot();
    fireEvent.click(screen.getByRole("button", { name: /Conversation space/ }));
    const panel = await screen.findByRole("dialog", { name: "Conversation space" });
    expect(within(panel).getByText(/^Antigravity compacts it by itself/)).toBeDefined();
    fireEvent.click(within(panel).getByRole("button", { name: "Compact now" }));
    await waitFor(() =>
      expect(fake.calls.some((call) => call.method === "bots.compact")).toBe(true),
    );
  });

  test("can be stopped while it works", async () => {
    const fake = await agyBot();
    const [bot] = [...fake.bots.values()];
    act(() => fake.setBotState(bot?.id ?? "", "busy"));
    fireEvent.click(await screen.findByRole("button", { name: /^Stop / }));
    await waitFor(() =>
      expect(fake.calls.some((call) => call.method === "bots.interrupt")).toBe(true),
    );
  });
});

describe("an Antigravity agent without a sign-in", () => {
  async function signedOut(host: FakeHost) {
    const fake = new FakeBotloft();
    setFakeEngines(
      fake,
      ["claude", "agy"],
      engineCheck("agy", { path: "C:/agy/agy.exe", signedIn: false }),
    );
    const crew = fake.addCrew("Ops");
    for (const name of ["Zed", "Yan"]) {
      const bot = fake.addBot(crew.id, name);
      fake.bot(bot.id).agent = "agy";
      fake.setBotState(bot.id, "auth_error");
    }
    renderApp(fake, host);
    await crewOpened("Ops");
    openBot("Zed");
    return fake;
  }
  const restarts = (fake: FakeBotloft) =>
    fake.calls.filter((call) => call.method === "bots.restart").length;

  test("asks for Antigravity's sign-in, not Claude's, and all of them start again", async () => {
    const host = new FakeHost();
    const fake = await signedOut(host);
    host.onSignIn = () => changeFakeEngine(fake, "agy", { signedIn: true });
    expect(await screen.findByText(/^Antigravity is not signed in/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Sign in to Claude" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in to Antigravity" }));
    await waitFor(() => expect(restarts(fake)).toBe(2));
    expect(host.signIns).toEqual([{ engine: "agy", path: "C:/agy/agy.exe" }]);
  });

  test("a sign-in that did not finish says so and restarts nobody", async () => {
    const host = new FakeHost();
    host.signInResult = false;
    const fake = await signedOut(host);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in to Antigravity" }));
    expect(await screen.findByText("The sign-in didn't finish")).toBeDefined();
    expect(restarts(fake)).toBe(0);
  });
});

describe("the commands an agent runs without asking", () => {
  test("are a list in the agent's edit dialog", async () => {
    const fake = await agyBot();
    const bot = [...fake.bots.values()][0];
    expect(bot?.allowedCommands).toEqual([]);
    // The bot's right-click menu in the list opens its edit dialog.
    fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: /^Zed,/ }), {
      clientX: 120,
      clientY: 200,
    });
    const menu = await screen.findByRole("menu", { name: "Actions for Zed" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog", { name: /Edit Zed/ }));
    fireEvent.change(dialog.getByLabelText("Commands it runs without asking"), {
      target: { value: "git status\n npm test \ngit status" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bot?.allowedCommands).toEqual(["git status", "npm test"]));
  });
});

describe("Claude Code missing", () => {
  test("is only a warning for someone who has an agent that runs on it", async () => {
    const make = async (agent: "claude" | "agy") => {
      const fake = new FakeBotloft();
      changeFakeEngine(fake, "claude", engineMissing("claude"));
      const crew = fake.addCrew("Ops");
      fake.bot(fake.addBot(crew.id, "Zed").id).agent = agent;
      renderApp(fake);
      await crewOpened("Ops");
    };
    await make("agy");
    expect(screen.queryByText("Agents can't start")).toBeNull();
    cleanup();
    await make("claude");
    expect(await screen.findByText("Agents can't start")).toBeDefined();
  });
});

describe("a Codex agent", () => {
  test("has an effort and a model list under the message box", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Ops");
    const bot = fake.addBot(crew.id, "Cody");
    fake.bot(bot.id).agent = "codex";
    fake.setBotState(bot.id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Cody");
    await screen.findByRole("list", { name: "Messages" });
    expect(screen.getByRole("button", { name: /^Effort:/ })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Model: Default" }));
    expect(await screen.findByRole("menu", { name: "Model" })).toBeDefined();
  });

  test("can compact its conversation, and says Codex does it by itself", async () => {
    const fake = new FakeBotloft();
    const crew = fake.addCrew("Ops");
    const bot = fake.addBot(crew.id, "Cody");
    fake.bot(bot.id).agent = "codex";
    fake.setBotState(bot.id, "idle");
    fake.setContext(bot.id, {
      usedTokens: 90_000,
      windowTokens: 258_400,
      autoCompactTokens: null,
      compacting: false,
      updatedAt: 0,
      parts: [],
      memoryFiles: [],
    });
    renderApp(fake);
    await crewOpened("Ops");
    openBot("Cody");
    await screen.findByRole("list", { name: "Messages" });
    fireEvent.click(screen.getByRole("button", { name: /Conversation space/ }));
    const panel = within(await screen.findByRole("dialog", { name: "Conversation space" }));
    expect(panel.getByText(/Codex compacts it by itself/)).toBeDefined();
    expect(panel.getByRole("button", { name: "Compact now" })).toBeDefined();
  });
});
