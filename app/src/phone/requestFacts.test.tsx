// Requests of Botloft's own tools read in words on the phone (spec 28.7):
// the agent a chief suggests, a routine, a crew to reach, an app to use and
// a plan, with the raw request still a tap away; a cut request, or one whose
// input does not read, falls back to its text.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import type { ApprovalCard } from "../lib/protocol.gen";
import { FakePhone } from "./fake";
import { PhoneApp } from "./PhoneApp";

afterEach(cleanup);

const card = (toolName: string, input: unknown, change: Partial<ApprovalCard> = {}) => ({
  approvalId: "apr_1",
  bot: { id: "bot_scout", name: "Scout", color: "#aabbcc" },
  crew: "Ops",
  createdAt: Date.now(),
  toolName,
  summary: "A request",
  explanation: "",
  text: typeof input === "string" ? input : JSON.stringify(input),
  cut: false,
  atComputer: false,
  ...change,
});

function show(request: ApprovalCard) {
  const phone = new FakePhone();
  phone.add(request);
  render(<PhoneApp api={phone} />);
}

const noExplanation = /did not say what this is for/;

describe("a request in words on the phone", () => {
  test("the agent a chief suggests", () => {
    show(
      card("mcp__botloft__suggest_bot", {
        name: "Lia",
        role: "Writes the posts",
        runs_on: "agy",
        reason: "There is too much to write",
        instructions: "Write short posts.",
      }),
    );
    expect(screen.getByText("Lia")).toBeTruthy();
    expect(screen.getByText("Writes the posts")).toBeTruthy();
    expect(screen.getByText("Runs on").nextSibling?.textContent).toBe("Antigravity");
    expect(screen.getByText("There is too much to write")).toBeTruthy();
    expect(screen.getByText("Instructions")).toBeTruthy();
    expect(screen.queryByText(noExplanation)).toBeNull();
    expect(screen.getByRole("button", { name: "Show the whole request" })).toBeTruthy();
  });

  test("a routine, with its times in words", () => {
    show(
      card("mcp__botloft__schedule_routine", {
        name: "Morning summary",
        schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
        prompt: "Summarize the inbox",
      }),
    );
    expect(screen.getByText("Morning summary")).toBeTruthy();
    expect(screen.getByText(/^Weekdays at /)).toBeTruthy();
    expect(screen.getByText("What should Scout do?")).toBeTruthy();
    expect(screen.getByText("Summarize the inbox")).toBeTruthy();
  });

  test("a crew to reach, with what it would allow", () => {
    show(
      card("mcp__botloft__ask_crew_access", {
        crew: "Sales",
        bot: "Ana",
        access: ["talk", "read"],
        why: "Needs the price list",
      }),
    );
    expect(screen.getByText("Scout wants to reach Ana, of the crew Sales")).toBeTruthy();
    expect(screen.getByText(/^Talk with Ana/)).toBeTruthy();
    expect(screen.getByText(/^Read the files of Ana/)).toBeTruthy();
    expect(screen.queryByText(/^Change and add files/)).toBeNull();
    expect(screen.getByText("Needs the price list")).toBeTruthy();
  });

  test("an app to use", () => {
    show(card("mcp__botloft__desktop", { path: "Word", level: "act", why: "To format the post" }));
    expect(screen.getByText("Scout asks to use Word")).toBeTruthy();
    expect(screen.getByText("To format the post")).toBeTruthy();
    expect(screen.getByText(/^Scout will click, type and choose/)).toBeTruthy();
  });

  test("a plan, as text to read", () => {
    show(card("ExitPlanMode", "# The plan\n\n- Read the files\n- Write the post"));
    expect(screen.getByRole("heading", { name: "The plan" })).toBeTruthy();
    expect(screen.getByText("Write the post")).toBeTruthy();
    expect(screen.queryByText(noExplanation)).toBeNull();
  });

  test("a cut request, or one that does not read, keeps its text only", () => {
    show(card("mcp__botloft__suggest_bot", { name: "Lia", role: "Writes" }, { cut: true }));
    expect(screen.queryByText("Lia")).toBeNull();
    cleanup();

    show(card("mcp__botloft__schedule_routine", "not an object"));
    expect(screen.queryByText("What should Scout do?")).toBeNull();
    expect(screen.getByText(noExplanation)).toBeTruthy();
  });
});
