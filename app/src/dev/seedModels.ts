// Dev only: the Claude models of the preview's account (spec 53), and with
// `arrived` Opus 5.6 and Sonnet 5.6 just out, with agents to ask about.

import type { FakeBotloft } from "../lib/fake";
import { AFTER, BEFORE } from "../test/models";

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
}
