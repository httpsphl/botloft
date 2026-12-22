// The made-up computer's agent settings (spec 28.16), for the tests and the
// preview: an agent starts on Claude Code, running, on the plan's default,
// and a pause comes back on its line as the real computer sends it.

import type { PhoneAgent, ToPhone } from "../lib/protocol.gen";
import { type AgentChange, afterChange } from "./agentTalk";
import type { PhoneState } from "./phoneApi";
import type { Acted } from "./turnTalk";

export class FakeAgents {
  /** Each agent's settings, by bot id. */
  readonly of: Record<string, PhoneAgent> = {};
  /** The answer to the next change. */
  answer: Acted = { ok: true };

  constructor(
    private readonly get: () => PhoneState,
    private readonly receive: (message: ToPhone) => void,
    private readonly called: (method: string, args: unknown[]) => void,
    private readonly sendable: () => boolean,
  ) {}

  /** The settings of `botId`, made up the first time. */
  settingsOf(botId: string): PhoneAgent {
    this.of[botId] ??= {
      botId,
      agent: "claude",
      paused: false,
      crewPaused: false,
      model: "default",
      effort: "default",
      mode: "auto",
    };
    return this.of[botId];
  }

  settings = async (botId: string): Promise<PhoneAgent | null> => {
    this.called("agentSettings", [botId]);
    return this.sendable() ? { ...this.settingsOf(botId) } : null;
  };

  set = async (botId: string, change: AgentChange): Promise<Acted> => {
    this.called("setAgent", [botId, change]);
    if (!this.sendable()) {
      return { ok: false, reason: "offline" };
    }
    if (!this.answer.ok) {
      return this.answer;
    }
    this.of[botId] = afterChange(this.settingsOf(botId), change);
    const line = this.get().chats.find((one) => one.botId === botId);
    if ("paused" in change && line) {
      this.receive({ t: "line", bot: { ...line, paused: change.paused } });
    }
    return { ok: true };
  };
}
