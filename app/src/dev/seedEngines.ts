// Dev only: the preview's engines with `engines` in the address (spec 30.6):
// Antigravity waits for a sign-in and Codex is not on the computer. With
// `engines=ready` all three work, each with its models (53.8).

import type { FakeBotloft } from "../lib/fake";
import { engineCheck, engineMissing, setFakeEngines } from "../lib/fakeEngines";
import { agyModels, codexModel } from "../test/models";

const EVERY = ["Low", "Medium", "High", "XHigh"];

export function seedEngines(fake: FakeBotloft, ready: boolean): void {
  if (!ready) {
    setFakeEngines(
      fake,
      ["claude", "agy", "codex"],
      engineCheck("agy", { version: "1.6.3", signedIn: false }),
      engineMissing("codex"),
    );
    return;
  }
  setFakeEngines(fake, ["claude", "agy", "codex"]);
  fake.models.engines.set("agy", [
    ...agyModels("gemini-4-neon", "Gemini Neon", EVERY),
    ...agyModels("gemini-4-hydrogen", "Gemini Hydrogen", EVERY),
    ...agyModels("gemini-helium", "Gemini Helium", EVERY),
    {
      id: "gemini-pro-orchestrator-neon",
      name: "Orchestrator (Neon)",
      description: null,
      efforts: [],
      effort: null,
    },
    ...agyModels("claude-opus-5-5", "Claude Opus 5.5", ["Low", "Medium", "High"]),
  ]);
  fake.models.engines.set("codex", [
    codexModel("gpt-6.1-sol", "GPT-6.1-Sol"),
    codexModel("gpt-6-astra", "GPT-6-Astra"),
    codexModel("gpt-6-sol", "GPT-6-Sol"),
    codexModel("gpt-6-luna", "GPT-6-Luna"),
    codexModel("gpt-6.1-terra", "GPT-6.1 Terra"),
    codexModel("gpt-5.6-luna", "GPT-5.6-Luna"),
  ]);
  for (const bot of fake.bots.values()) {
    if (bot.name === "Writer") {
      Object.assign(bot, { agent: "agy", agentModel: "gemini-4-neon-high" });
    } else if (bot.name === "Watcher") {
      Object.assign(bot, { agent: "codex", agentModel: "gpt-6.1-sol" });
    }
  }
}
