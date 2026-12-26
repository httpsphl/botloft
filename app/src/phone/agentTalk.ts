// An agent's settings from the phone (spec 28.16): asked for when the
// sheet opens, and changed one at a time, each answered by `chat.acted`.

import type {
  BotEffort,
  BotModel,
  FromPhone,
  PermissionMode,
  PhoneAgent,
  PhoneRunsOn,
  ToPhone,
} from "../lib/protocol.gen";
import { type Acted, Waiting } from "./turnTalk";

/** One change of an agent's settings; the mode only with the PIN's powers (28.5). */
export type AgentChange =
  | { paused: boolean }
  | { model: BotModel }
  | { effort: BotEffort }
  | { mode: PermissionMode }
  | { runsOn: PhoneRunsOn };

/** The settings once a change took hold; a model comes with the version it runs on. */
export function afterChange(agent: PhoneAgent, change: AgentChange): PhoneAgent {
  if ("runsOn" in change) {
    const { agent: engine, model } = change.runsOn;
    if (engine === "claude") {
      const there = { ...agent, agent: engine };
      return afterChange(there, { model: (model ?? "default") as BotModel });
    }
    // What the old one ran on says nothing of the new one.
    const { agentModel: _model, modelVersion: _version, modelInUse: _inUse, ...rest } = agent;
    return { ...rest, agent: engine, ...(model && { agentModel: model }) };
  }
  if (!("model" in change)) {
    return { ...agent, ...change };
  }
  const { modelVersion: _before, ...rest } = agent;
  const id = agent.models?.find((model) => model.value === change.model)?.id;
  return { ...rest, ...change, ...(id && id !== change.model && { modelVersion: id }) };
}

export class AgentTalk {
  private counter = 0;
  private readonly answers = new Waiting<PhoneAgent | false>();

  constructor(
    private readonly send: (message: FromPhone) => Promise<boolean>,
    private readonly act: (
      kind: string,
      message: (clientId: string) => FromPhone,
    ) => Promise<Acted>,
  ) {}

  /** The agent's settings; `null` when they did not come or it is gone. */
  async settings(botId: string): Promise<PhoneAgent | null> {
    this.counter += 1;
    const req = this.counter;
    const answer = await this.answers.ask(String(req), () => this.send({ t: "agent", req, botId }));
    return answer || null;
  }

  set(botId: string, change: AgentChange): Promise<Acted> {
    return this.act("agent", (clientId) => ({ t: "agent.set", clientId, botId, ...change }));
  }

  handle(message: ToPhone): boolean {
    if (message.t !== "agent") {
      return false;
    }
    this.answers.settle(String(message.req), message.agent ?? false);
    return true;
  }

  dispose(): void {
    this.answers.dispose();
  }
}
