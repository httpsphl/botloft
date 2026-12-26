import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { engineMissing, setFakeEngines } from "../../lib/fakeEngines";
import { crewOpened, renderApp, sidebar } from "../../test/app";

afterEach(cleanup);

describe("the engines on the first screen", () => {
  test("Claude Code missing is not a blocker: it can be turned off for another", async () => {
    const fake = new FakeBotloft();
    setFakeEngines(fake, ["claude", "agy"], engineMissing("claude"));
    renderApp(fake);
    expect(await screen.findByText("What your agents run on")).toBeDefined();
    expect(screen.getByText("Ready: version 1.0.0, signed in.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Install Claude Code" })).toBeDefined();
    fireEvent.click(screen.getByRole("switch", { name: "Claude Code" }));
    await waitFor(() => expect(fake.system.enabledAgents).toEqual(["agy"]));
    expect(screen.queryByRole("button", { name: "Install Claude Code" })).toBeNull();
  });
});

describe("without Claude Code", () => {
  test("nothing asks for its sign-in, and the Maker, which runs on it, is away", async () => {
    const fake = new FakeBotloft();
    setFakeEngines(fake, ["agy"], engineMissing("claude"));
    fake.system = { ...fake.system, claudeSignedIn: false, runtimeError: "not found" };
    const crew = fake.addCrew("Ops");
    fake.bot(fake.addBot(crew.id, "Zed").id).agent = "agy";
    renderApp(fake);
    await crewOpened("Ops");
    expect(screen.queryByText("Agents can't start")).toBeNull();
    expect(screen.queryByRole("button", { name: /Claude/ })).toBeNull();
  });
});

describe("the agent for new agents", () => {
  test("the new-bot dialog starts on the owner's choice", async () => {
    const fake = new FakeBotloft();
    fake.system = { ...fake.system, enabledAgents: ["claude", "agy"] };
    fake.settings = { ...fake.settings, defaultAgent: "agy" };
    fake.addCrew("Ops");
    renderApp(fake);
    await crewOpened("Ops");
    const [button] = await screen.findAllByRole("button", { name: "New agent" });
    fireEvent.click(button as HTMLElement);
    const dialog = within(await screen.findByRole("dialog", { name: "New agent" }));
    expect((dialog.getByLabelText("Runs on") as HTMLSelectElement).value).toBe("agy");
  });

  test("full access is a switch over the command list", async () => {
    const fake = new FakeBotloft();
    fake.system = { ...fake.system, enabledAgents: ["claude", "agy"] };
    const crew = fake.addCrew("Ops");
    const bot = fake.addBot(crew.id, "Zed");
    fake.bot(bot.id).agent = "agy";
    fake.setBotState(bot.id, "idle");
    renderApp(fake);
    await crewOpened("Ops");
    fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: /^Zed,/ }), {
      clientX: 100,
      clientY: 100,
    });
    fireEvent.click(
      within(await screen.findByRole("menu", { name: "Actions for Zed" })).getByRole("menuitem", {
        name: "Edit",
      }),
    );
    const dialog = within(await screen.findByRole("dialog", { name: /Edit Zed/ }));
    fireEvent.click(dialog.getByRole("switch", { name: "Run any command without asking" }));
    expect(dialog.queryByLabelText("Commands this agent may run")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fake.bot(bot.id).allowedCommands).toEqual(["*"]));
  });
});
