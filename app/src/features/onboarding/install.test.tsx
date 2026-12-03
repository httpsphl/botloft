import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { App } from "../../App";
import type { Client } from "../../lib/client";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";

afterEach(cleanup);

/** A daemon that cannot find Claude Code, and no other agent. */
function missing(): FakeBotloft {
  const fake = new FakeBotloft();
  fake.system = {
    ...fake.system,
    claudeVersion: null,
    claudePath: null,
    claudeSignedIn: null,
    runtimeError: "claude.exe not found",
    agentChecks: [],
  };
  return fake;
}

describe("installing Claude Code", () => {
  test("one click installs it and then opens the sign-in", async () => {
    const fake = missing();
    const host = new FakeHost();
    host.onInstall = () => {
      fake.system = {
        ...fake.system,
        claudeVersion: "2.1.0",
        claudePath: "C:Usersme.local\binclaude.exe",
        claudeSignedIn: false,
        runtimeError: null,
      };
    };
    host.onSignIn = () => {
      fake.system = { ...fake.system, claudeSignedIn: true };
    };
    render(<App host={host} connect={() => fake as Client} />);
    fireEvent.click(await screen.findByRole("button", { name: "Install Claude Code" }));
    expect(await screen.findByText("Signed in.")).toBeDefined();
    expect(host.claudeInstalls).toBe(1);
    expect(host.signIns).toEqual(["C:Usersme.local\binclaude.exe"]);
  });

  test("an install closed early says so and can be tried again", async () => {
    const host = new FakeHost();
    host.installResult = false;
    render(<App host={host} connect={() => missing() as Client} />);
    fireEvent.click(await screen.findByRole("button", { name: "Install Claude Code" }));
    expect(await screen.findByText("The install didn't finish")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Install Claude Code" }));
    expect(host.claudeInstalls).toBe(2);
    expect(host.signIns).toEqual([]);
  });
});
