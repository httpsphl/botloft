import { describe, expect, test } from "vitest";
import { type PanelSignals, panelSignals } from "./panelSignals";

const none: PanelSignals = { asking: false, browsing: false, drawing: false, freshFiles: 0 };
const all: PanelSignals = { asking: true, browsing: true, drawing: true, freshFiles: 3 };

describe("what the panels have for the owner", () => {
  test("nothing at all gives an empty list", () => {
    expect(panelSignals(none, null)).toEqual([]);
  });

  test("the most pressing comes first: help, drawing, browsing, files", () => {
    expect(panelSignals({ ...all, asking: false }, null).map((signal) => signal.kind)).toEqual([
      "drawing",
      "browsing",
      "files",
    ]);
    expect(panelSignals(all, null)).toEqual([
      { kind: "help", panel: "browser" },
      { kind: "drawing", panel: "screens" },
      { kind: "files", panel: "files" },
    ]);
  });

  test("an ask hides the browser being in use: one signal for the browser, not two", () => {
    const signals = panelSignals({ ...none, asking: true, browsing: true }, null);
    expect(signals).toEqual([{ kind: "help", panel: "browser" }]);
    expect(panelSignals({ ...none, browsing: true }, null)).toEqual([
      { kind: "browsing", panel: "browser" },
    ]);
  });

  test("each signal names the panel that shows it", () => {
    const panels = panelSignals({ ...all, asking: false, browsing: false }, null).map(
      (signal) => signal.panel,
    );
    expect(panels).toEqual(["screens", "files"]);
  });

  test("no new files gives no files signal, one or more does", () => {
    expect(panelSignals(none, null)).toEqual([]);
    expect(panelSignals({ ...none, freshFiles: 1 }, null)).toEqual([
      { kind: "files", panel: "files" },
    ]);
  });

  test("the open panel says nothing, the others stay", () => {
    expect(panelSignals(all, "browser")).toEqual([
      { kind: "drawing", panel: "screens" },
      { kind: "files", panel: "files" },
    ]);
    expect(panelSignals(all, "screens")).toEqual([
      { kind: "help", panel: "browser" },
      { kind: "files", panel: "files" },
    ]);
    expect(panelSignals(all, "files").map((signal) => signal.kind)).toEqual(["help", "drawing"]);
  });

  test("a panel with no signal open changes nothing", () => {
    expect(panelSignals(all, "details")).toEqual(panelSignals(all, null));
    expect(panelSignals(none, "browser")).toEqual([]);
  });
});
