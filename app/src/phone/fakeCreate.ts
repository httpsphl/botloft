// The made-up computer making agents and routines (spec 28.19), for the
// tests and the preview: a new agent's line comes to the list, as the real
// computer sends it.

import type { ToPhone } from "../lib/protocol.gen";
import type { Creation } from "./createTalk";
import type { Acted } from "./turnTalk";

export class FakeCreate {
  /** The answer to the next creation. */
  answer: Acted = { ok: true };
  private made = 0;

  constructor(
    private readonly receive: (message: ToPhone) => void,
    private readonly called: (method: string, args: unknown[]) => void,
    private readonly sendable: () => boolean,
  ) {}

  create = async (what: Creation): Promise<Acted> => {
    this.called("create", [what]);
    if (!this.sendable()) {
      return { ok: false, reason: "offline" };
    }
    if (!this.answer.ok || what.kind !== "agent") {
      return this.answer;
    }
    this.made += 1;
    const botId = `bot_new${this.made}`;
    this.receive({
      t: "line",
      bot: {
        botId,
        name: what.name,
        color: what.color ?? "#5b8def",
        crew: what.crewId ? "Ops" : "",
        ...(what.crewId ? { crewId: what.crewId } : {}),
        state: "idle",
      },
    });
    return { ok: true, botId };
  };
}
