// The conversations on the phone (spec 28.12): the list, the open chat, the
// messages the owner writes. All of it in memory; the only thing kept on the
// device is one number per bot (the last reply seen), never a text.

import type {
  BotState,
  ChatLine,
  FromPhone,
  MessageReply,
  PhoneCrew,
  PhoneItem,
  TodoItem,
  ToPhone,
} from "../lib/protocol.gen";
import type { Outgoing } from "./outgoing";
import type { PhoneState } from "./phoneApi";
import { withReaction } from "./reactions";
import { Seen, type SeenStore } from "./seen";
import { type Pending, Sending, type Upload } from "./sending";

/** The open conversation. */
export interface Convo {
  botId: string;
  /** Oldest first. */
  items: PhoneItem[];
  /** There are older items than these. */
  more: boolean;
  loaded: boolean;
  /** Older items are on their way. */
  older: boolean;
  /** The reply the bot is writing now, whole. */
  live: string;
  working: boolean;
  pending: Pending[];
  /** The agent's list of steps as it works (spec 45.2); empty when none. */
  todos: TodoItem[];
}

/** The part of the phone's state that is about conversations. */
export interface ChatPart {
  /** The list, the newest activity first. */
  chats: ChatLine[];
  chatsLoaded: boolean;
  convo: Convo | null;
  /** The last reply the owner has seen, by bot. */
  seen: Record<string, number>;
  /** Each crew's mark, by crew id (spec 43.6). */
  marks: Record<string, PhoneCrew>;
  /** The crews in the owner's order, as on the computer (spec 15.1). */
  crewOrder: string[];
  /** The owner's main assistant (spec 49.1), first in the list. */
  mainBotId: string | null;
}

export const noChats: ChatPart = {
  chats: [],
  chatsLoaded: false,
  convo: null,
  seen: {},
  marks: {},
  crewOrder: [],
  mainBotId: null,
};

const working = (state: BotState) => state === "busy" || state === "needs_approval";

const byActivity = (lines: ChatLine[]) =>
  [...lines].sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));

export class Talk {
  private req = 0;
  private current: { req: number; botId: string; older: boolean; buffer: PhoneItem[] } | null =
    null;
  private list: ChatLine[] = [];
  private readonly seen: Seen;
  private readonly sending: Sending;

  constructor(
    private readonly get: () => PhoneState,
    private readonly set: (change: Partial<PhoneState>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    store?: SeenStore,
    sentWait = 20000,
    upload?: Upload,
  ) {
    this.seen = new Seen(get, set, store);
    this.sending = new Sending(
      () => this.convo(),
      (change) => this.change(change),
      send,
      sentWait,
      upload,
    );
  }

  private convo(): Convo | null {
    return this.get().convo;
  }

  private change(change: Partial<Convo>): void {
    const convo = this.convo();
    if (convo) {
      this.set({ convo: { ...convo, ...change } });
    }
  }

  /** The connection is up (again): ask for the list, and the open chat. */
  async ask(): Promise<void> {
    await this.send({ t: "chats" });
    const convo = this.convo();
    if (convo) {
      await this.watch(convo.botId);
    }
  }

  private async watch(botId: string): Promise<void> {
    await this.send({ t: "watch", botId });
    this.req += 1;
    this.current = { req: this.req, botId, older: false, buffer: [] };
    await this.send({ t: "history", req: this.req, botId });
  }

  open = async (botId: string): Promise<void> => {
    this.set({
      convo: {
        botId,
        items: [],
        more: false,
        loaded: false,
        older: false,
        live: "",
        working: this.list.find((line) => line.botId === botId)?.state === "busy",
        pending: [],
        todos: [],
      },
    });
    this.markSeen(botId);
    await this.watch(botId);
  };

  leave = async (): Promise<void> => {
    const convo = this.convo();
    if (convo) {
      this.markSeen(convo.botId);
    }
    this.current = null;
    this.set({ convo: null });
    await this.send({ t: "watch" });
  };

  older = async (): Promise<void> => {
    const convo = this.convo();
    const oldest = convo?.items[0];
    if (!convo || !oldest || convo.older || !convo.more) {
      return;
    }
    this.req += 1;
    this.current = { req: this.req, botId: convo.botId, older: true, buffer: [] };
    this.change({ older: true });
    const sent = await this.send({
      t: "history",
      req: this.req,
      botId: convo.botId,
      before: oldest.id,
    });
    if (!sent) {
      this.change({ older: false });
    }
  };

  /**
   * Writes to the open bot, with files if any; the message shows at once as
   * sending. The files go to the server first, and their keys with the text.
   */
  write = (text: string, files: Outgoing[] = [], replyTo?: MessageReply): Promise<boolean> =>
    this.sending.write(text, files, replyTo);

  private markSeen(botId: string): void {
    this.seen.mark(botId, this.list.find((line) => line.botId === botId)?.lastReplyAt);
  }

  /** Whether `message` was about conversations. */
  handle(message: ToPhone): boolean {
    switch (message.t) {
      case "chats":
        this.onChats(message.bots, message.first);
        return true;
      case "read":
        this.seen.absorb({ [message.botId]: message.upto });
        return true;
      case "crew.mark":
        this.set({ marks: { ...this.get().marks, [message.crew.id]: message.crew } });
        return true;
      case "crews.order":
        this.set({ crewOrder: message.crewIds });
        return true;
      case "assistants.main":
        this.set({ mainBotId: message.botId });
        return true;
      case "line": {
        const rest = this.list.filter((line) => line.botId !== message.bot.botId);
        this.list = byActivity([...rest, message.bot]);
        this.set({ chats: this.list });
        this.seen.absorbLines([message.bot]);
        if (this.convo()?.botId === message.bot.botId) {
          this.markSeen(message.bot.botId);
        }
        return true;
      }
      case "history":
        this.onHistory(message);
        return true;
      case "item":
        this.onItem(message.botId, message.item);
        return true;
      case "live":
        if (this.convo()?.botId === message.botId) {
          this.change({ live: message.text });
        }
        return true;
      case "state":
        if (this.convo()?.botId === message.botId) {
          this.change({ working: working(message.state) });
        }
        return true;
      case "todos":
        if (this.convo()?.botId === message.botId) {
          this.change({ todos: message.todos });
        }
        return true;
      case "reaction": {
        const convo = this.convo();
        if (convo?.botId === message.botId) {
          this.change({ items: withReaction(convo.items, message.itemId, message.emoji) });
        }
        return true;
      }
      case "sent":
        this.sending.settle(message.clientId, message.ok ? "sent" : "failed", message.reason);
        return true;
      default:
        return false;
    }
  }

  private onChats(bots: ChatLine[], first: boolean): void {
    this.list = byActivity(first ? bots : [...this.list, ...bots]);
    if (first) {
      this.seen.startWith(bots);
    }
    this.set({ chats: this.list, chatsLoaded: true });
    this.seen.absorbLines(bots);
  }

  private onHistory(message: Extract<ToPhone, { t: "history" }>): void {
    const current = this.current;
    const convo = this.convo();
    if (!current || !convo || current.req !== message.req || current.botId !== message.botId) {
      return;
    }
    current.buffer.push(...message.items);
    if (!message.done) {
      return;
    }
    this.current = null;
    const page = current.buffer;
    const known = new Set(page.map((item) => item.id));
    let items: PhoneItem[];
    if (current.older) {
      items = [...page, ...convo.items.filter((item) => !known.has(item.id))];
    } else {
      // What came while the page was on its way is newer than the page.
      const start = page[0]?.at ?? 0;
      items = [...page, ...convo.items.filter((item) => !known.has(item.id) && item.at >= start)];
    }
    this.change({ items, more: message.more, loaded: true, older: false });
  }

  private onItem(botId: string, item: PhoneItem): void {
    const convo = this.convo();
    if (!convo || convo.botId !== botId) {
      return;
    }
    const at = convo.items.findIndex((other) => other.id === item.id);
    const items =
      at >= 0
        ? convo.items.map((other, index) => (index === at ? item : other))
        : [...convo.items, item];
    const pending = item.kind === "you" ? this.sending.took(item, convo.pending) : convo.pending;
    this.change({ items, pending });
  }
}
