import { describe, expect, test } from "vitest";
import { engineModels, familyOf, idAt, listOf, modelOf, nearest, withList } from "./engineModels";
import type { AgentModel } from "./protocol.gen";

const plain = (id: string, name: string): AgentModel => ({
  id,
  name,
  description: null,
  efforts: [],
  effort: null,
});

/** As `agy models` listed them on 2026-12-26, out of order as they came. */
const AGY = engineModels([
  plain("gemini-4-neon-high", "Gemini Neon (High)"),
  plain("gemini-4-neon-xhigh", "Gemini Neon (XHigh)"),
  plain("gemini-4-neon-medium", "Gemini Neon (Medium)"),
  plain("gemini-4-neon-low", "Gemini Neon (Low)"),
  plain("gemini-pro-orchestrator-neon", "Orchestrator (Neon)"),
  plain("claude-opus-5-5-low", "Claude Opus 5.5 (Low)"),
  plain("claude-opus-5-5-high", "Claude Opus 5.5 (High)"),
  plain("alone-high", "Alone (High)"),
]);

describe("the models of the other engines", () => {
  test("Antigravity's efforts are one model's, not a model each", () => {
    expect(AGY.map((model) => [model.name, model.levels])).toEqual([
      ["Gemini Neon", ["low", "medium", "high", "xhigh"]],
      ["Orchestrator (Neon)", []],
      ["Claude Opus 5.5", ["low", "high"]],
      ["Alone (High)", []],
    ]);
    const on = modelOf(AGY, "gemini-4-neon-xhigh");
    expect([on?.model.name, on?.level]).toEqual(["Gemini Neon", "xhigh"]);
    expect(modelOf(AGY, "gone")).toBeNull();
    expect(modelOf(AGY, null)).toBeNull();
  });

  test("Codex says what each takes; one id serves them all", () => {
    const [luna, old] = engineModels([
      { ...plain("gpt-6-luna", "GPT-6-Luna"), efforts: ["low", "medium", "max"], effort: "medium" },
      // From a list kept before Botloft read the efforts.
      { id: "gpt-5.5", name: "GPT-5.5" } as AgentModel,
    ]);
    expect(luna).toMatchObject({ levels: ["low", "medium", "max"], own: "medium" });
    expect(luna && idAt(luna, "high")).toBe("gpt-6-luna");
    expect(old).toMatchObject({ levels: [], own: null });
  });

  test("a model is asked for at the effort the agent had, or near it", () => {
    const [neon, orchestrator, opus] = AGY;
    if (!neon || !orchestrator || !opus) {
      throw new Error("the list");
    }
    expect(idAt(neon, "high")).toBe("gemini-4-neon-high");
    expect(idAt(neon, "max")).toBe("gemini-4-neon-xhigh");
    expect(idAt(neon, null)).toBe("gemini-4-neon-medium");
    expect(idAt(opus, null)).toBe("claude-opus-5-5-low");
    expect(idAt(orchestrator, "low")).toBe("gemini-pro-orchestrator-neon");
    expect(nearest(["high", "max"], "low")).toBe("high");
    expect(nearest([], "low")).toBeNull();
  });

  test("what a model is for goes by its family, and the earlier ones are folded", () => {
    expect(AGY.map(familyOf)).toEqual(["neon", "orchestrator", "opus", null]);
    const codex = engineModels(
      ["gpt-6.1-sol", "gpt-6-astra", "gpt-6-sol", "gpt-5.5"].map((id) => plain(id, id)),
    );
    expect(codex.map(familyOf)).toEqual(["sol", "astra", "sol", "gpt"]);
    expect(codex.map((model) => model.older)).toEqual([false, false, true, false]);
  });

  test("a list read now takes the place of the one from before", () => {
    const one = withList(null, "agy", [plain("a", "A")]);
    const two = withList(withList(one, "codex", [plain("c", "C")]), "agy", [plain("b", "B")]);
    expect(listOf(two, "agy")?.map((model) => model.id)).toEqual(["b"]);
    expect(listOf(two, "codex")).toHaveLength(1);
    expect(listOf(null, "codex")).toBeNull();
  });
});
