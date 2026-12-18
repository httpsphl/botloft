import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import packageJson from "../../../package.json";
import { FakeBotloft } from "../../lib/fake";
import type { SystemStatus } from "../../lib/protocol.gen";
import { type AppState, createAppStore } from "../../store/app";
import { StoreContext } from "../../store/storeContext";
import { clearProblems, recordProblem } from "../../ui/problems";
import { gatherFacts, pageKindOf, useReportText } from "./reportFacts";

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.shade;
});

beforeEach(() => {
  sessionStorage.clear();
  clearProblems();
});

const at = (state: Partial<AppState>) => pageKindOf(state as AppState);

describe("the kind of page open", () => {
  test("names the kind and never an agent, a crew or a thing of theirs", () => {
    expect(at({ page: null, selectedCrewId: null, selectedBotId: null })).toBe("home");
    expect(at({ page: null, selectedCrewId: "crw_01ABC", selectedBotId: null })).toBe("crew");
    expect(at({ page: null, selectedCrewId: "crw_01ABC", selectedBotId: "bot_01XYZ" })).toBe(
      "chat",
    );
    expect(at({ page: "library", selectedCrewId: null, selectedBotId: null })).toBe("library");
  });

  test("Settings may say its part", () => {
    const state = { page: "settings", selectedCrewId: null, selectedBotId: null } as const;
    expect(pageKindOf(state as AppState, "about")).toBe("settings/about");
    expect(pageKindOf(state as AppState)).toBe("settings");
  });
});

describe("the facts of a report", () => {
  test("work with no store and no connection: no page, no Claude Code", () => {
    const facts = gatherFacts();
    expect(facts.version).toBe(packageJson.version);
    expect(facts.page).toBeNull();
    expect(facts.claude).toBeNull();
    expect(["Windows", "macOS", "Linux"]).toContain(facts.system);
    expect(facts.language).toBe("en");
  });

  test("read the theme on screen, black included", () => {
    document.documentElement.dataset.theme = "dark";
    expect(gatherFacts().theme).toBe("dark");
    document.documentElement.dataset.shade = "black";
    expect(gatherFacts().theme).toBe("black");
  });

  test("carry the problems recorded, newest first", () => {
    recordProblem(new Error("first"), "", "area");
    recordProblem(new Error("second"), "", "row");
    expect(gatherFacts().problems.map((problem) => problem.message)).toEqual(["second", "first"]);
  });
});

function Text() {
  return <pre data-testid="text">{useReportText()}</pre>;
}

describe("useReportText", () => {
  test("outside the app it still gives the block, without a page or Claude Code", () => {
    recordProblem(new Error("window broke"), "", "window");
    render(<Text />);
    const text = screen.getByTestId("text").textContent ?? "";
    expect(text).toContain(`Botloft ${packageJson.version}`);
    expect(text).toContain("[window] Error: window broke");
    expect(text).not.toContain("Page:");
    expect(text).not.toContain("Claude Code:");
  });

  test("inside the app it adds the kind of page and Claude Code's version", () => {
    const store = createAppStore(new FakeBotloft());
    store.setState({
      page: "settings",
      selectedBotId: "bot_01SECRET",
      system: { claudeVersion: "2.1.318" } as SystemStatus,
    });
    render(
      <StoreContext.Provider value={store}>
        <Text />
      </StoreContext.Provider>,
    );
    const text = screen.getByTestId("text").textContent ?? "";
    expect(text).toContain("Page: settings");
    expect(text).toContain("Claude Code: 2.1.318");
    expect(text).not.toContain("bot_01SECRET");
  });
});
