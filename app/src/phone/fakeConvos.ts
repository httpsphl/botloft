// The made-up computer's conversations (spec 40), for the tests and the
// preview: an agent starts with its main one, and a new one, a title or
// archiving come back as the real computer sends them.

import type { PhoneConversation, ToPhone } from "../lib/protocol.gen";
import { mainOf, ordered, withConversation } from "./convos";
import type { PhoneState } from "./phoneApi";
import type { Acted } from "./turnTalk";

export class FakeConvos {
  /** Each agent's conversations, by bot id. */
  readonly of: Record<string, PhoneConversation[]> = {};
  /** Agents that may have only their main one: those on Antigravity and
   * Codex, on a computer with 0.27 or older. */
  readonly single = new Set<string>();
  /** The answer to the next thing done to a conversation. */
  answer: Acted = { ok: true };
  private count = 0;

  constructor(
    private readonly get: () => PhoneState,
    private readonly set: (change: Partial<PhoneState>) => void,
    private readonly called: (method: string, args: unknown[]) => void,
    private readonly sendable: () => boolean,
  ) {}

  /** The conversations of `botId`, the main one at least. */
  listOf(botId: string): PhoneConversation[] {
    this.of[botId] ??= [{ id: mainOf(botId), botId, main: true, state: "idle", lastActivity: 1 }];
    return this.of[botId];
  }

  /** The chat of `botId` opened: its list comes. */
  listFor(botId: string): void {
    const list = ordered(this.listOf(botId));
    this.set({ convos: { botId, list, canCreate: !this.single.has(botId), loaded: true } });
  }

  /** Plays a `conversation` the computer sends. */
  handle(message: ToPhone): boolean {
    if (message.t !== "conversation") {
      return false;
    }
    const one = message.conversation;
    this.of[one.botId] = withConversation(this.listOf(one.botId), one);
    const now = this.get().convos;
    if (now?.botId === one.botId) {
      this.set({ convos: { ...now, list: withConversation(now.list, one) } });
    }
    return true;
  }

  private done(method: string, args: unknown[], change?: PhoneConversation): Acted {
    this.called(method, args);
    if (!this.sendable()) {
      return { ok: false, reason: "offline" };
    }
    if (!this.answer.ok || !change) {
      return this.answer.ok ? { ok: false, reason: "not_found" } : this.answer;
    }
    this.handle({ t: "conversation", conversation: change });
    return method === "newConversation" ? { ok: true, conversationId: change.id } : { ok: true };
  }

  create = async (botId: string): Promise<Acted> => {
    this.count += 1;
    const made: PhoneConversation = {
      id: `cnv_fake${this.count}`,
      botId,
      main: false,
      state: "sleeping",
      lastActivity: Date.now(),
    };
    return this.done("newConversation", [botId], made);
  };

  private find(id: string): PhoneConversation | undefined {
    return Object.values(this.of)
      .flat()
      .find((one) => one.id === id);
  }

  rename = async (id: string, title: string): Promise<Acted> => {
    const one = this.find(id);
    return this.done("renameConversation", [id, title], one && { ...one, title });
  };

  archive = async (id: string): Promise<Acted> => {
    const one = this.find(id);
    return this.done("archiveConversation", [id], one && { ...one, archivedAt: Date.now() });
  };
}
