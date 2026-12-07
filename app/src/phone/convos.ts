// An agent's conversations on the phone (spec 28.12, 40): the list of the
// open chat's agent, a new one, the owner's title and archiving. With a
// computer older than `conversations`, the phone shows the main one only:
// the computer drops what it does not know, and nothing is listed.

import type { FromPhone, PhoneConversation, ToPhone } from "../lib/protocol.gen";
import type { PhoneState } from "./phoneApi";
import type { Acted } from "./turnTalk";

/** The id of a bot's main conversation: `cnv_` and the bot's own (spec 40.3). */
export const mainOf = (botId: string): string => `cnv_${botId.slice(botId.indexOf("_") + 1)}`;

/** The conversations of the open chat's agent. */
export interface ConvoList {
  botId: string;
  /** The main one first, then the last used. */
  list: PhoneConversation[];
  /** The agent may have one more (only agents of Claude Code have more than one). */
  canCreate: boolean;
  loaded: boolean;
}

export interface ConvoPart {
  convos: ConvoList | null;
}

export const noConvos: ConvoPart = { convos: null };

/** The main one first, then the last used. */
export const ordered = (list: PhoneConversation[]): PhoneConversation[] =>
  [...list].sort((a, b) => Number(b.main) - Number(a.main) || b.lastActivity - a.lastActivity);

/** `list` with `one` as it is now; an archived one leaves it. */
export function withConversation(
  list: PhoneConversation[],
  one: PhoneConversation,
): PhoneConversation[] {
  const rest = list.filter((other) => other.id !== one.id);
  return one.archivedAt ? rest : ordered([...rest, one]);
}

export class ConvoTalk {
  private req = 0;

  constructor(
    private readonly get: () => PhoneState,
    private readonly set: (change: Partial<PhoneState>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    private readonly act: (
      kind: string,
      message: (clientId: string) => FromPhone,
    ) => Promise<Acted>,
  ) {}

  /** Asks for the list of `botId`'s conversations. */
  async ask(botId: string): Promise<void> {
    if (this.get().convos?.botId !== botId) {
      this.set({ convos: { botId, list: [], canCreate: false, loaded: false } });
    }
    this.req += 1;
    await this.send({ t: "conversations", req: this.req, botId });
  }

  /** The chat closed: no list is kept. */
  forget(): void {
    this.set({ convos: null });
  }

  /** A new conversation of `botId`; `conversationId` says which. */
  create = (botId: string): Promise<Acted> =>
    this.act("convo", (clientId) => ({ t: "conversation.new", clientId, botId }));

  rename = (conversationId: string, title: string): Promise<Acted> =>
    this.act("convo", (clientId) => ({
      t: "conversation.rename",
      clientId,
      conversationId,
      title,
    }));

  archive = (conversationId: string): Promise<Acted> =>
    this.act("convo", (clientId) => ({ t: "conversation.archive", clientId, conversationId }));

  handle(message: ToPhone): boolean {
    const now = this.get().convos;
    if (message.t === "conversations") {
      if (now?.botId === message.botId && message.req === this.req) {
        this.set({
          convos: {
            botId: message.botId,
            list: ordered(message.conversations),
            canCreate: message.canCreate,
            loaded: true,
          },
        });
      }
      return true;
    }
    if (message.t === "conversation") {
      const one = message.conversation;
      if (now?.botId === one.botId) {
        this.set({ convos: { ...now, list: withConversation(now.list, one) } });
      }
      return true;
    }
    return false;
  }
}
