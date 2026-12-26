// The Claude models of an account, as Claude Code lists them (spec 53.2).

import type { AgentModel, ClaudeModel } from "../lib/protocol.gen";

const model = (value: string, id: string, name: string, older = false): ClaudeModel => ({
  value,
  id,
  name,
  older,
});

/** Before Opus 5.6 and Sonnet 5.6. */
export const BEFORE: ClaudeModel[] = [
  model("default", "claude-opus-5-5", "Default (recommended)"),
  model("opus", "claude-opus-5-5", "Opus 5.5"),
  model("fable", "claude-fable-5-2", "Fable 5.2"),
  model("sonnet", "claude-sonnet-5-5", "Sonnet 5.5"),
  model("haiku", "claude-haiku-5-5", "Haiku 5.5"),
];

/** After: the plan's default did not follow Opus. */
export const AFTER: ClaudeModel[] = [
  model("default", "claude-opus-5-5", "Default (recommended)"),
  model("opus", "claude-opus-5-6", "Opus 5.6"),
  model("claude-opus-5-5", "claude-opus-5-5", "Opus 5.5"),
  model("fable", "claude-fable-5-2", "Fable 5.2"),
  model("sonnet", "claude-sonnet-5-6", "Sonnet 5.6"),
  model("claude-sonnet-5-5", "claude-sonnet-5-5", "Sonnet 5.5"),
  model("haiku", "claude-haiku-5-5", "Haiku 5.5"),
  model("claude-opus-4-8", "claude-opus-4-8", "Opus 4.8", true),
];

/** One of Codex's, with the efforts most of them take (spec 53.8). */
export const codexModel = (id: string, name: string): AgentModel => ({
  id,
  name,
  description: null,
  efforts: ["low", "medium", "high", "xhigh", "max"],
  effort: "medium",
});

/** One of Antigravity's, which lists every effort by itself. */
export const agyModels = (id: string, name: string, levels: string[]): AgentModel[] =>
  levels.map((level) => ({
    id: `${id}-${level.toLowerCase()}`,
    name: `${name} (${level})`,
    description: null,
    efforts: [],
    effort: null,
  }));
