// Keeping Claude Code up to date (spec 53.6), in Settings > Agents.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { App } from "../../App";
import type { Client } from "../../lib/client";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";

afterEach(cleanup);

async function agentsPage(fake: FakeBotloft) {
  render(<App host={new FakeHost()} connect={() => fake as Client} />);
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  fireEvent.click(screen.getByRole("tab", { name: "Agents" }));
  return screen.getByRole("tabpanel", { name: "Agents" });
}

const LABEL = "Keep Claude Code up to date";

describe("updating Claude Code", () => {
  test("is on, and the owner can turn it off", async () => {
    const fake = new FakeBotloft();
    const page = await agentsPage(fake);
    const toggle = await within(page).findByRole("switch", { name: LABEL });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    await waitFor(() => expect(fake.settings.updateClaude).toBe(false));
    expect(within(page).getByText(/after you update Claude Code yourself/)).toBeDefined();
  });

  test("says when the last one did not work, with Claude Code's words folded", async () => {
    const fake = new FakeBotloft();
    const page = await agentsPage(fake);
    await within(page).findByRole("switch", { name: LABEL });
    act(() => fake.models.updated("npm error EACCES"));
    expect(await within(page).findByText(/did not work/)).toBeDefined();
    expect(within(page).getByText("npm error EACCES")).toBeDefined();
    act(() => fake.models.updated(null));
    expect(within(page).queryByText(/did not work/)).toBeNull();
  });

  test("is not offered on a server, where it comes with Botloft", async () => {
    const fake = new FakeBotloft();
    fake.system = { ...fake.system, server: true };
    const page = await agentsPage(fake);
    await within(page).findByRole("switch", { name: "Claude Code" });
    expect(within(page).queryByRole("switch", { name: LABEL })).toBeNull();
  });
});
