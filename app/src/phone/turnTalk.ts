// The work of a turn, asked from the phone (spec 28.12): a tool call's
// input and what it returned, and Stop (9.2). Each answer is waited for by
// its own key; one that does not come in time is a failure.

import type { FromPhone, ToPhone } from "../lib/protocol.gen";
import { mainOf } from "./convos";

/** What a tool call was given and gave back, cut to fit a message. */
export interface ToolDetail {
  explanation: string | null;
  input: string;
  output: string | null;
  cut: boolean;
}

/** What came of something done in a conversation. */
export interface Acted {
  ok: boolean;
  reason?: string;
  /** The conversation that `conversation.new` made. */
  conversationId?: string;
  /** The agent that `agent.create` made. */
  botId?: string;
}

/** A button of a card pressed, or its form sent (spec 8.11). */
export type CardChoice = { button: string } | { form: Record<string, string> };

/** The open conversation, if one is. */
export interface Open {
  botId: string;
  conversationId: string;
}

const WAIT = 20_000;
/** For what the computer asks Claude first (spec 54.6). */
export const CLAUDE_WAIT = 3 * 60_000;

/** Answers waited for, each by a key; `null` for one that never came. */
export class Waiting<T> {
  private readonly waiting = new Map<
    string,
    { done: (answer: T | null) => void; timer: ReturnType<typeof setTimeout> }
  >();

  async ask(key: string, send: () => Promise<boolean>, wait = WAIT): Promise<T | null> {
    const answer = new Promise<T | null>((done) => {
      const timer = setTimeout(() => this.settle(key, null), wait);
      this.waiting.set(key, { done, timer });
    });
    if (!(await send())) {
      this.settle(key, null);
    }
    return answer;
  }

  settle(key: string, answer: T | null): void {
    const one = this.waiting.get(key);
    if (one) {
      this.waiting.delete(key);
      clearTimeout(one.timer);
      one.done(answer);
    }
  }

  dispose(): void {
    for (const key of [...this.waiting.keys()]) {
      this.settle(key, null);
    }
  }
}

export class TurnTalk {
  private counter = 0;
  private readonly details = new Waiting<ToolDetail | false>();
  private readonly acts = new Waiting<Acted>();

  constructor(
    private readonly send: (message: FromPhone) => Promise<boolean>,
    private readonly open: () => Open | undefined = () => undefined,
  ) {}

  /** The call's input and output; `null` when they did not come. */
  async toolDetail(itemId: string): Promise<ToolDetail | null> {
    this.counter += 1;
    const req = this.counter;
    const answer = await this.details.ask(String(req), () =>
      this.send({ t: "tool.detail", req, itemId }),
    );
    return answer || null;
  }

  /** Puts the owner's reaction on a reply in the open conversation, or takes it off with `null`. */
  async react(itemId: string, emoji: string | null): Promise<Acted> {
    const botId = this.open()?.botId;
    if (!botId) {
      return { ok: false, reason: "not_found" };
    }
    return this.act("react", (clientId) => ({ t: "react", clientId, botId, itemId, emoji }));
  }

  /** Answers the version `version` of a card in the open conversation. */
  async actOnCard(itemId: string, version: number, choice: CardChoice): Promise<Acted> {
    const botId = this.open()?.botId;
    if (!botId) {
      return { ok: false, reason: "not_found" };
    }
    return this.act("card", (clientId) => ({
      t: "card.act",
      clientId,
      botId,
      itemId,
      version,
      ...choice,
    }));
  }

  /** Stops what the agent is doing in the open conversation, or its main one. */
  stop(botId: string): Promise<Acted> {
    const open = this.open();
    const which =
      open?.botId === botId && open.conversationId !== mainOf(botId)
        ? { conversationId: open.conversationId }
        : {};
    return this.act("stop", (clientId) => ({ t: "stop", clientId, botId, ...which }));
  }

  /** Sends what `message` makes, and waits for its `chat.acted`. */
  async act(kind: string, message: (clientId: string) => FromPhone, wait?: number): Promise<Acted> {
    this.counter += 1;
    const clientId = `${kind}-${Date.now().toString(36)}-${this.counter}`;
    const answer = await this.acts.ask(clientId, () => this.send(message(clientId)), wait);
    return answer ?? { ok: false, reason: "offline" };
  }

  handle(message: ToPhone): boolean {
    if (message.t === "tool.detail") {
      this.details.settle(
        String(message.req),
        message.ok
          ? {
              explanation: message.explanation ?? null,
              input: message.input ?? "",
              output: message.output ?? null,
              cut: message.cut,
            }
          : false,
      );
      return true;
    }
    if (message.t === "chat.acted") {
      this.acts.settle(message.clientId, {
        ok: message.ok,
        ...(message.reason ? { reason: message.reason } : {}),
        ...(message.conversationId ? { conversationId: message.conversationId } : {}),
        ...(message.botId ? { botId: message.botId } : {}),
      });
      return true;
    }
    return false;
  }

  /** The page locks or leaves: nothing is waited for any more. */
  dispose(): void {
    this.details.dispose();
    this.acts.dispose();
  }
}
