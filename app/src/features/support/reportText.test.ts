import { describe, expect, test } from "vitest";
import type { Problem } from "../../ui/problems";
import { buildReportText, CUT_LINE, REPORT_MAX_CHARS, type ReportFacts } from "./reportText";

const AT = Date.UTC(2026, 11, 18, 12, 0, 0);

function problem(overrides: Partial<Problem> = {}): Problem {
  return {
    at: AT - 60_000,
    layer: "panel",
    name: "TypeError",
    message: "cannot read the item",
    stack: ["at Item (app.js:1:1)", "at List (app.js:2:1)"],
    componentStack: ["in Item", "in List"],
    ...overrides,
  };
}

function facts(overrides: Partial<ReportFacts> = {}): ReportFacts {
  return {
    version: "0.27.0",
    system: "Windows",
    language: "pt-BR",
    theme: "dark",
    claude: "2.1.318",
    page: "settings/about",
    problems: [problem()],
    at: AT,
    ...overrides,
  };
}

describe("the text that goes along with a report", () => {
  test("has the same shape every time", () => {
    expect(
      buildReportText(
        facts({
          problems: [
            problem(),
            problem({
              layer: "row",
              name: "Error",
              message: "older",
              stack: [],
              componentStack: [],
            }),
          ],
        }),
      ),
    ).toBe(
      [
        "Botloft 0.27.0",
        "System: Windows",
        "Language: pt-BR",
        "Theme: dark",
        "Claude Code: 2.1.318",
        "Page: settings/about",
        "Time: 2026-12-18T12:00:00.000Z",
        "",
        "Problems (2, newest first):",
        "1. 2026-12-18T11:59:00.000Z [panel] TypeError: cannot read the item",
        "   stack:",
        "     at Item (app.js:1:1)",
        "     at List (app.js:2:1)",
        "   components:",
        "     in Item",
        "     in List",
        "2. 2026-12-18T11:59:00.000Z [row] Error: older",
      ].join("\n"),
    );
  });

  test("leaves out the lines it does not know: no Claude Code, no page", () => {
    const text = buildReportText(facts({ claude: null, page: undefined, problems: [] }));
    expect(text).not.toContain("Claude Code");
    expect(text).not.toContain("Page:");
    expect(text).toContain("Problems: none recorded");
  });

  test("carries only the values it is given: no ids, names or paths of its own", () => {
    const text = buildReportText(facts());
    expect(text).not.toMatch(/\b(bot|crw|cht|msg|tsk)_[0-9A-Z]/);
    expect(text).not.toMatch(/[A-Za-z]:\\/);
  });

  test("a text that fits is not touched", () => {
    const text = buildReportText(facts());
    expect(text.length).toBeLessThan(REPORT_MAX_CHARS);
    expect(text).not.toContain(CUT_LINE);
  });

  test("is cut at 12000 characters, with a last line that says so", () => {
    const line = "z".repeat(300);
    const heavy = problem({
      stack: Array.from({ length: 10 }, () => line),
      componentStack: Array.from({ length: 15 }, () => line),
    });
    const text = buildReportText(facts({ problems: Array.from({ length: 5 }, () => heavy) }));
    expect(text.length).toBeLessThanOrEqual(REPORT_MAX_CHARS);
    expect(text.endsWith(`\n${CUT_LINE}`)).toBe(true);
    // The top of the block is kept: what it is about comes first.
    expect(text.startsWith("Botloft 0.27.0\nSystem: Windows")).toBe(true);
  });

  test("never ends on half of an emoji when it cuts", () => {
    const heavy = problem({
      message: "😀".repeat(200),
      stack: ["😀".repeat(150)],
      componentStack: [],
    });
    const text = buildReportText(facts({ problems: Array.from({ length: 80 }, () => heavy) }));
    expect(text.length).toBeLessThanOrEqual(REPORT_MAX_CHARS);
    const head = text.slice(0, -(CUT_LINE.length + 1));
    expect(/[\uD800-\uDBFF]$/.test(head)).toBe(false);
  });
});
