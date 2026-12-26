// The engines' switches in Settings > Agents (spec 30.6).

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { engineCheck, engineMissing, setFakeEngines } from "../../lib/fakeEngines";
import type { AgentKind } from "../../lib/protocol.gen";
import { renderApp } from "../../test/app";

afterEach(cleanup);

async function agentsPage(fake: FakeBotloft) {
  const { host } = renderApp(fake);
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  fireEvent.click(screen.getByRole("tab", { name: "Agents" }));
  const page = within(screen.getByRole("tabpanel", { name: "Agents" }));
  return { host, page };
}

type Page = Awaited<ReturnType<typeof agentsPage>>["page"];
const card = (page: Page, name: string) => within(page.getByRole("listitem", { name }));
const toggle = (page: Page, name: string) => page.getByRole("switch", { name });
const isOn = (page: Page, name: string) =>
  toggle(page, name).getAttribute("aria-checked") === "true";
const updates = (fake: FakeBotloft) =>
  fake.calls.filter((call) => call.method === "settings.update").map((call) => call.params);

/** Agents of a crew, each on the engine given. */
function withAgents(fake: FakeBotloft, agents: Record<string, AgentKind>) {
  const crew = fake.addCrew("Ops");
  for (const [name, agent] of Object.entries(agents)) {
    fake.bot(fake.addBot(crew.id, name).id).agent = agent;
  }
}

describe("the engines in Settings", () => {
  test("each has its logo, what was found of it and its own switch", async () => {
    const { page } = await agentsPage(new FakeBotloft());
    expect(await page.findByText("Ready: version 2.1.284, signed in.")).toBeDefined();
    expect(isOn(page, "Claude Code")).toBe(true);
    expect(isOn(page, "Antigravity")).toBe(false);
    expect(isOn(page, "Codex")).toBe(false);
    for (const name of ["Antigravity", "Codex"]) {
      expect(card(page, name).getByText("Not found on this computer.")).toBeDefined();
      // Off: nothing to fix.
      expect(card(page, name).queryByRole("button", { name: /Install/ })).toBeNull();
    }
    const logos = [...document.querySelectorAll("[data-engine-logo]")];
    expect(logos.map((logo) => logo.getAttribute("data-engine-logo"))).toEqual([
      "claude",
      "agy",
      "codex",
    ]);
  });

  test("turning one on offers it for new agents, and helps when it is not there", async () => {
    const fake = new FakeBotloft();
    const { page } = await agentsPage(fake);
    await waitFor(() => expect(toggle(page, "Codex").hasAttribute("disabled")).toBe(false));
    expect(page.queryByText("New agents run on")).toBeNull();
    fireEvent.click(toggle(page, "Codex"));
    expect(isOn(page, "Codex")).toBe(true);
    expect(await page.findByText("New agents run on")).toBeDefined();
    expect(card(page, "Codex").getByRole("button", { name: "Install Codex" })).toBeDefined();
    expect(card(page, "Codex").getByText(/can read any file on this computer/)).toBeDefined();
    expect(updates(fake)).toEqual([{ engines: { claude: true, agy: false, codex: true } }]);
  });

  test("Claude can be the one that is off; the last one cannot", async () => {
    const fake = new FakeBotloft();
    setFakeEngines(fake, ["claude", "agy"]);
    const { page } = await agentsPage(fake);
    await waitFor(() => expect(toggle(page, "Claude Code").hasAttribute("disabled")).toBe(false));
    fireEvent.click(toggle(page, "Claude Code"));
    await waitFor(() => expect(fake.system.enabledAgents).toEqual(["agy"]));
    expect(isOn(page, "Claude Code")).toBe(false);
    expect(toggle(page, "Antigravity").hasAttribute("disabled")).toBe(true);
    expect(card(page, "Antigravity").getByText("At least one stays on.")).toBeDefined();
  });

  test("a program that does not open is told apart from one that is not there", async () => {
    const fake = new FakeBotloft();
    setFakeEngines(fake, ["claude", "codex"], engineCheck("codex", { version: null }));
    const { page } = await agentsPage(fake);
    expect(await page.findByText("Found, but it did not open.")).toBeDefined();
    expect(card(page, "Codex").getByRole("button", { name: "Look again" })).toBeDefined();
  });

  test("the owner says where one is, when it is somewhere else", async () => {
    const fake = new FakeBotloft();
    setFakeEngines(fake, ["claude", "codex"], engineMissing("codex"));
    const { page } = await agentsPage(fake);
    await page.findByRole("listitem", { name: "Codex" });
    const codex = card(page, "Codex");
    expect(codex.getByText("codex was not found")).toBeDefined();
    const save = codex.getByRole("button", { name: "Save" });
    expect(save.hasAttribute("disabled")).toBe(true);
    fireEvent.change(codex.getByLabelText("Where Codex is"), {
      target: { value: "C:/tools/mise/codex.exe" },
    });
    fireEvent.click(save);
    expect(await codex.findByText("Found at C:/tools/mise/codex.exe")).toBeDefined();
    expect(codex.getByText("Ready: version 1.0.0, signed in.")).toBeDefined();
    fireEvent.click(codex.getByRole("button", { name: "Look for it in the usual places" }));
    expect(await codex.findByText("Not found on this computer.")).toBeDefined();
    expect(
      fake.calls.filter((call) => call.method === "agents.setPath").map((call) => call.params),
    ).toEqual([
      { agent: "codex", path: "C:/tools/mise/codex.exe" },
      { agent: "codex", path: "" },
    ]);
  });
});

describe("turning off an engine that agents run on", () => {
  async function ask(fake: FakeBotloft) {
    const { page } = await agentsPage(fake);
    await waitFor(() => expect(toggle(page, "Claude Code").hasAttribute("disabled")).toBe(false));
    fireEvent.click(toggle(page, "Claude Code"));
    const dialog = within(await screen.findByRole("dialog", { name: "Turn off Claude Code?" }));
    return { page, dialog };
  }

  test("moves them all to another one, and says who stayed", async () => {
    const fake = new FakeBotloft();
    withAgents(fake, { Scout: "claude", Writer: "claude", Busy: "claude", Other: "agy" });
    setFakeEngines(fake, ["claude", "agy"]);
    const busy = [...fake.bots.values()].find((bot) => bot.name === "Busy");
    fake.setBotState(busy?.id ?? ("" as never), "busy");
    const { dialog } = await ask(fake);
    expect(dialog.getByText(/3 agents run on Claude Code: Scout, Writer, Busy/)).toBeDefined();
    expect(updates(fake)).toEqual([]);
    fireEvent.click(dialog.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(fake.system.enabledAgents).toEqual(["agy"]));
    const on = Object.fromEntries([...fake.bots.values()].map((bot) => [bot.name, bot.agent]));
    expect(on).toEqual({ Scout: "agy", Writer: "agy", Busy: "claude", Other: "agy" });
    expect(await screen.findByText("2 agents moved to Antigravity.")).toBeDefined();
    expect(screen.getByText("Still on Claude Code: Busy")).toBeDefined();
  });

  test("or leaves them as they are", async () => {
    const fake = new FakeBotloft();
    withAgents(fake, { Scout: "claude" });
    setFakeEngines(fake, ["claude", "codex"]);
    const { dialog } = await ask(fake);
    fireEvent.click(dialog.getByRole("radio", { name: "Leave them as they are" }));
    expect(dialog.getByText(/They go on working on Claude Code/)).toBeDefined();
    fireEvent.click(dialog.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(fake.system.enabledAgents).toEqual(["codex"]));
    expect([...fake.bots.values()].map((bot) => bot.agent)).toEqual(["claude"]);
  });

  test("cancelling keeps it on", async () => {
    const fake = new FakeBotloft();
    withAgents(fake, { Scout: "claude" });
    setFakeEngines(fake, ["claude", "agy"]);
    const { page, dialog } = await ask(fake);
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(isOn(page, "Claude Code")).toBe(true);
    expect(updates(fake)).toEqual([]);
  });
});

describe("the engines' names and logos", () => {
  test("Settings > About says whose they are and where to write", async () => {
    const { host } = renderApp();
    fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    fireEvent.click(screen.getByRole("tab", { name: "About" }));
    const page = within(screen.getByRole("tabpanel", { name: "About" }));
    expect(page.getByText(/not made, sponsored or endorsed by any of them/)).toBeDefined();
    expect(await page.findByText("Claude Code 2.1.284")).toBeDefined();
    fireEvent.click(page.getByRole("button", { name: "Write about a name or logo" }));
    await waitFor(() =>
      expect(host.opened).toEqual(["https://github.com/httpsphl/botloft/issues"]),
    );
  });
});
