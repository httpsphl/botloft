import { describe, expect, test } from "vitest";
import { en } from "../i18n/en";
import { AFTER } from "../test/models";
import { changesModel, choiceHint, chosenModel, modelChoices, modelOptions } from "./modelChoices";
import { modelFamily, modelName, runningVersion } from "./models";

describe("model names", () => {
  test("Claude ids read as their family and version", () => {
    expect(modelName("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelName("claude-haiku-4-5-20251001")).toBe("Haiku 4.5");
    expect(modelName("claude-haiku-5-5")).toBe("Haiku 5.5");
    expect(modelFamily("claude-haiku-5-5")).toBe("haiku");
    expect(modelName("claude-fable-5-1")).toBe("Fable 5.1");
    expect(modelName("claude-sonnet-5")).toBe("Sonnet 5");
    expect(modelFamily("claude-sonnet-5-5")).toBe("sonnet");
  });

  test("a family newer than the app reads as well", () => {
    expect(modelName("claude-saga-1-2")).toBe("Saga 1.2");
    expect(modelFamily("claude-saga-1-2")).toBe("saga");
    expect(modelName("saga")).toBe("Saga");
  });

  test("other ids stay as they are", () => {
    expect(modelName("gpt-oss")).toBe("gpt-oss");
    expect(modelFamily("claude-opus-5-5[1m]")).toBeNull();
  });

  test("the version an agent runs on is the one it is held at", () => {
    const used = "claude-opus-5-5";
    expect(
      runningVersion({ model: "opus", modelVersion: "claude-opus-5-6", modelInUse: used }),
    ).toBe("claude-opus-5-6");
    expect(runningVersion({ model: "default", modelVersion: null, modelInUse: used })).toBe(used);
    // It has not started on Haiku yet.
    expect(runningVersion({ model: "haiku", modelVersion: null, modelInUse: used })).toBeNull();
  });
});

describe("the choices", () => {
  const words = en.chat.model;
  const names = (choices: { name: string }[]) => choices.map((choice) => choice.name);

  test("are the families everyone has until Claude Code listed them", () => {
    const five = ["Plan default", "Fable", "Opus", "Sonnet", "Haiku"];
    expect(names(modelChoices(undefined, words))).toEqual(five);
    expect(names(modelChoices([], words))).toEqual(five);
  });

  test("are the account's, by version, the older ones in a group", () => {
    const choices = modelChoices(AFTER, words);
    expect(names(choices)).toEqual([
      "Plan default",
      "Opus 5.6",
      "Opus 5.5",
      "Fable 5.2",
      "Sonnet 5.6",
      "Sonnet 5.5",
      "Haiku 5.5",
      "Opus 4.8",
    ]);
    const options = modelOptions(choices, words);
    expect(options.at(-1)).toEqual({
      value: "claude-opus-4-8",
      label: "Opus 4.8",
      group: "Previous versions",
    });
    expect(options.filter((option) => option.group)).toHaveLength(1);
  });

  test("take Claude Code's name for an id the app cannot read", () => {
    const odd = { value: "opus[1m]", id: "claude-opus-5-6[1m]", name: "Opus (1M)", older: false };
    expect(names(modelChoices([odd], words))).toEqual(["Plan default", "Opus (1M)"]);
  });

  test("an agent that stayed on an older version is on that version", () => {
    const choices = modelChoices(AFTER, words);
    const stayed = { model: "opus", modelVersion: "claude-opus-5-5" };
    expect(chosenModel(choices, stayed)).toBe("claude-opus-5-5");
    const opus = choices.find((choice) => choice.value === "opus");
    expect(opus && changesModel(opus, stayed)).toBe(true);
    const current = { model: "opus", modelVersion: "claude-opus-5-6" };
    expect(chosenModel(choices, current)).toBe("opus");
    expect(opus && changesModel(opus, current)).toBe(false);
    // Asked by the name it shows, as an agent may.
    expect(chosenModel(choices, { model: "Sonnet 5.6" })).toBe("sonnet");
  });

  test("keep the version an agent is on when nothing lists it any more", () => {
    const on = { model: "claude-opus-4-5" };
    const choices = modelChoices(AFTER, words, on);
    expect(choices.at(-1)).toMatchObject({ name: "Opus 4.5", older: true });
    expect(chosenModel(choices, on)).toBe("claude-opus-4-5");
  });

  test("the default says when it became another model than the agent's", () => {
    const [plan] = modelChoices(AFTER, words);
    if (!plan) {
      throw new Error("no default");
    }
    expect(choiceHint(plan, words, "Scout", { model: "sonnet" })).toBe(
      "Scout uses your plan's default model, now Opus 5.5",
    );
    const stayed = { model: "default", modelVersion: "claude-sonnet-5-5" };
    expect(choiceHint(plan, words, "Scout", stayed)).toBe(
      "Scout stays on Sonnet 5.5. Your plan's default is now Opus 5.5: pick it again to move.",
    );
  });
});
