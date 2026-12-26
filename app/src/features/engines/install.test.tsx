import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { App } from "../../App";
import type { Client } from "../../lib/client";
import { FakeBotloft } from "../../lib/fake";
import {
  changeFakeEngine,
  engineCheck,
  engineMissing,
  setFakeEngines,
} from "../../lib/fakeEngines";
import { FakeHost } from "../../lib/fakeHost";
import type { AgentKind } from "../../lib/protocol.gen";

afterEach(cleanup);

function open(fake: FakeBotloft, host: FakeHost) {
  render(<App host={host} connect={() => fake as Client} />);
}

/** A Botloft where `engine` is on and is not on the computer. */
function missing(engine: AgentKind): FakeBotloft {
  const fake = new FakeBotloft();
  setFakeEngines(fake, [engine], engineMissing(engine));
  return fake;
}

const card = (name: string) => screen.findByRole("listitem", { name });

describe("installing an engine from its card", () => {
  test.each([
    ["claude", "Claude Code"],
    ["agy", "Antigravity"],
    ["codex", "Codex"],
  ] as const)("one click installs %s and then opens its sign-in", async (engine, name) => {
    const fake = missing(engine);
    const host = new FakeHost();
    const { path } = engineCheck(engine);
    host.onInstall = () => changeFakeEngine(fake, engine, engineCheck(engine, { signedIn: false }));
    host.onSignIn = () => changeFakeEngine(fake, engine, { signedIn: true });
    open(fake, host);
    expect(within(await card(name)).getByText("Not found on this computer.")).toBeDefined();
    fireEvent.click(within(await card(name)).getByRole("button", { name: `Install ${name}` }));
    expect(await screen.findByText("Ready: version 1.0.0, signed in.")).toBeDefined();
    expect(host.engineInstalls).toEqual([engine]);
    expect(host.signIns).toEqual([{ engine, path }]);
    // Ready: nothing left to do on the card.
    expect(within(await card(name)).queryByRole("button", { name: /Install|Sign in/ })).toBeNull();
  });

  test("an install closed early says so and can be tried again", async () => {
    const host = new FakeHost();
    host.installResult = false;
    open(missing("claude"), host);
    fireEvent.click(await screen.findByRole("button", { name: "Install Claude Code" }));
    expect(await screen.findByText("The install didn't finish")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Install Claude Code" }));
    await waitFor(() => expect(host.engineInstalls).toHaveLength(2));
    expect(host.signIns).toEqual([]);
  });

  test("one that is too old offers its update", async () => {
    const fake = new FakeBotloft();
    setFakeEngines(
      fake,
      ["agy"],
      engineCheck("agy", { version: "1.2.0", needs: "1.5.30", signedIn: null }),
    );
    const host = new FakeHost();
    host.onInstall = () => changeFakeEngine(fake, "agy", engineCheck("agy", { version: "1.6.3" }));
    open(fake, host);
    expect(
      await screen.findByText("Version 1.2.0 is too old: Botloft needs 1.5.30 or later."),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Update Antigravity" }));
    expect(await screen.findByText("Ready: version 1.6.3, signed in.")).toBeDefined();
    expect(host.engineUpdates).toEqual(["agy"]);
  });

  test("one installed by hand meanwhile is found by looking again", async () => {
    const fake = missing("codex");
    const host = new FakeHost();
    open(fake, host);
    const button = await screen.findByRole("button", { name: "Look again" });
    changeFakeEngine(fake, "codex", engineCheck("codex", { version: "codex-cli 0.179.0" }));
    fireEvent.click(button);
    expect(await screen.findByText("Ready: version 0.179.0, signed in.")).toBeDefined();
    expect(host.engineInstalls).toEqual([]);
  });

  test("the guide is the engine's own page", async () => {
    const host = new FakeHost();
    open(missing("codex"), host);
    fireEvent.click(await screen.findByRole("button", { name: "Install it by hand" }));
    await waitFor(() => expect(host.opened).toEqual(["https://learn.chatgpt.com/docs/codex/cli"]));
  });

  test("on a server it says what to run there, and opens no window", async () => {
    const fake = missing("agy");
    fake.system = { ...fake.system, server: true };
    open(fake, new FakeHost());
    const agy = within(await card("Antigravity"));
    expect(agy.getByText("Not found on the computer where Botloft runs.")).toBeDefined();
    expect(
      agy.getByText(
        "curl -fsSL https://antigravity.google/cli/install.sh | sudo -u botloft-agents -i bash",
      ),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: "Install Antigravity" })).toBeNull();
  });
});
