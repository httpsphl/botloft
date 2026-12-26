// Settings > Usage with more than one engine (spec 8.13): the plan of each
// one that is on is read when it opens, before any agent works, and one
// with nothing to show says why.

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FakeBotloft } from "../../lib/fake";
import { engineCheck, setFakeEngines } from "../../lib/fakeEngines";
import type { AgentKind, AgentUsage } from "../../lib/protocol.gen";
import { renderApp } from "../../test/app";

afterEach(cleanup);

function plan(agent: AgentKind, model: string | null, utilization: number): AgentUsage {
  return {
    agent,
    plan: null,
    usage: {
      status: "allowed",
      resetsAt: null,
      observedAt: Date.now(),
      extraUsage: false,
      fromAccount: agent === "claude",
      windows: [
        { name: "seven_day", utilization, resetsAt: null, ...(model === null ? {} : { model }) },
      ],
    },
  };
}

async function openUsage(fake: FakeBotloft): Promise<HTMLElement> {
  renderApp(fake);
  fireEvent.click(await screen.findByRole("button", { name: /Ana Lima/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Usage" }));
  return screen.findByRole("tabpanel", { name: "Usage and costs" });
}

test("the plan of every AI that is on shows before any agent works", async () => {
  const fake = new FakeBotloft();
  setFakeEngines(fake, ["claude", "agy", "codex"]);
  // The computer has nothing of them until it is asked.
  fake.plans = [plan("claude", null, 0.2), plan("agy", "Gemini", 0.4), plan("codex", null, 0.7)];
  const page = await openUsage(fake);
  expect(await within(page).findByRole("progressbar", { name: "This week, Gemini" })).toBeDefined();
  const titles = within(page).getAllByRole("heading", { level: 4 });
  expect(titles.map((title) => title.textContent)).toEqual(["Claude Code", "Antigravity", "Codex"]);
  expect(page.querySelectorAll("[data-engine-logo]")).toHaveLength(3);
  expect(page.textContent).toContain("70% used");
});

test("one without a sign-in says so and leads to where it is put right", async () => {
  const fake = new FakeBotloft();
  setFakeEngines(fake, ["agy", "codex"], engineCheck("codex", { signedIn: false }));
  const page = await openUsage(fake);
  // Asked, and nothing came.
  expect(
    await within(page).findByText("Antigravity did not say how much of its plan is used."),
  ).toBeDefined();
  expect(page.textContent).toContain("Codex is not ready on this computer yet.");
  // One that is off has no place here.
  expect(page.textContent).not.toContain("Claude Code");
  fireEvent.click(within(page).getByRole("button", { name: "Fix it in Agents" }));
  expect(await screen.findByRole("tabpanel", { name: "Agents" })).toBeDefined();
});
