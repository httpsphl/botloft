// Keeping Codex up to date (spec 53.8), in Settings > Agents.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { App } from "../../App";
import type { Client } from "../../lib/client";
import { FakeBotloft } from "../../lib/fake";
import { FakeHost } from "../../lib/fakeHost";

afterEach(cleanup);

const LABEL = "Keep Codex up to date";

async function agentsPage(updatable: boolean) {
  const fake = new FakeBotloft();
  fake.settings = { ...fake.settings, showExperimentalAgents: true };
  fake.system = {
    ...fake.system,
    enabledAgents: ["claude", "agy", "codex"],
    agentChecks: [
      { agent: "agy", version: "1.6.1", path: "C:/agy/agy.exe", updatable: false },
      { agent: "codex", version: "0.179.0", path: "C:/codex/codex.exe", updatable },
    ],
  };
  render(<App host={new FakeHost()} connect={() => fake as Client} />);
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
  fireEvent.click(screen.getByRole("tab", { name: "Agents" }));
  const page = screen.getByRole("tabpanel", { name: "Agents" });
  await within(page).findByLabelText("Where Codex is");
  return { fake, page };
}

describe("updating Codex", () => {
  test("is on, says what it runs, and the owner can turn it off", async () => {
    const { fake, page } = await agentsPage(true);
    const toggle = within(page).getByRole("switch", { name: LABEL });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(within(page).getByText(/downloads and runs OpenAI's own installer/)).toBeDefined();
    fireEvent.click(toggle);
    await waitFor(() => expect(fake.settings.updateCodex).toBe(false));
    expect(fake.settings.updateClaude).toBe(true);
    expect(within(page).getByText(/after you update Codex yourself/)).toBeDefined();
  });

  test("says when the last one did not work", async () => {
    const { fake, page } = await agentsPage(true);
    act(() => fake.models.engines.updated("the installer failed"));
    expect(await within(page).findByText(/last update of Codex did not work/)).toBeDefined();
    expect(within(page).getByText("the installer failed")).toBeDefined();
  });

  test("is not offered for a Codex that came with something else", async () => {
    const { page } = await agentsPage(false);
    expect(within(page).queryByRole("switch", { name: LABEL })).toBeNull();
  });
});
