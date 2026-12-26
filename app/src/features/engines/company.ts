import type { AgentKind } from "../../lib/protocol.gen";

/** Whose each engine is: names, the same in every language. */
export const COMPANY: Record<AgentKind, string> = {
  claude: "Anthropic",
  agy: "Google",
  codex: "OpenAI",
};
