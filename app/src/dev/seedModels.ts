// Dev only: the Claude models of the preview's account (spec 53), and with
// `arrived` Opus 5.6 and Sonnet 5.6 just out, with agents to ask about, and
// then a new Codex one for an agent on Codex (spec 53.8).

import type { FakeBotloft } from "../lib/fake";
import { engineCheck, setFakeEngines } from "../lib/fakeEngines";
import { AFTER, BEFORE, codexModel } from "../test/models";

export function seedModels(fake: FakeBotloft, arrived: boolean): void {
  if (!arrived) {
    fake.models.set(BEFORE);
    return;
  }
  const on: Record<string, string> = { Scout: "opus", Writer: "opus", Designer: "sonnet" };
  for (const bot of fake.bots.values()) {
    bot.model = on[bot.name] ?? bot.model;
  }
  fake.models.set(BEFORE);
  fake.models.set(AFTER);
  arrivedOnCodex(fake);
}

function arrivedOnCodex(fake: FakeBotloft): void {
  const path = "C:\\Users\\owner\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe";
  setFakeEngines(
    fake,
    ["claude", "codex"],
    engineCheck("codex", { version: "0.179.0", path, updatable: true }),
  );
  for (const bot of fake.bots.values()) {
    if (bot.name === "Watcher") {
      bot.agent = "codex";
      bot.agentModel = "gpt-6-sol";
    }
  }
  fake.models.engines.set("codex", [
    codexModel("gpt-6.2-sol", "GPT-6.2-Sol"),
    codexModel("gpt-6-sol", "GPT-6-Sol"),
    codexModel("gpt-6-luna", "GPT-6-Luna"),
  ]);
}
