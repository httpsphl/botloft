// The fake daemon's agent cards (spec 8.11): `show` plays a bot calling
// `show_card`, `document` one calling `show_document` (spec 48), and
// `chat.act` answers one version like the daemon does, the answer going to
// the bot as the owner's message on the card. `documents.pdf` "prints" a
// page as a tiny PDF, or fails as a computer without a browser would.

import { encodeBytes } from "./base64";
import type { FakeBotloft, Handlers } from "./fake";
import { conflict, invalid, notFound } from "./fakeRules";
import {
  type BotId,
  type CardBlock,
  type CardDocument,
  type CardItem,
  type ChatItem,
  type ChatItemId,
  RpcErrorCode,
} from "./protocol.gen";
import { RpcError } from "./rpc";

/** What the fake's `documents.pdf` gives back, before base64. */
export const FAKE_PDF = "%PDF-1.7 fake";

export class FakeCards {
  /** The pages `documents.pdf` printed, oldest first. */
  readonly printed: string[] = [];
  /** Plays a computer with no Edge or Chrome (spec 48.6). */
  noBrowser = false;

  constructor(private readonly fake: FakeBotloft) {}

  /** The bot shows a card, or `card` again as its next version. */
  show(botId: BotId, title: string, blocks: CardBlock[], card?: ChatItemId): ChatItem {
    if (card) {
      const shown = this.card(card);
      return this.fake.chat.update(card, {
        kind: "card",
        version: shown.version + 1,
        title,
        blocks,
        answer: null,
      });
    }
    return this.fake.chat.add(botId, { kind: "card", version: 1, title, blocks, answer: null });
  }

  /** The bot shows a document, or `card` again as its next version. */
  document(
    botId: BotId,
    document: CardDocument,
    title: string,
    blocks: CardBlock[],
    card?: ChatItemId,
  ): ChatItem {
    const body = { kind: "card" as const, title, blocks, answer: null, document };
    if (card) {
      return this.fake.chat.update(card, { ...body, version: this.card(card).version + 1 });
    }
    return this.fake.chat.add(botId, { ...body, version: 1 });
  }

  private item(id: string): ChatItem {
    const item = this.fake.chat.items.find((entry) => entry.id === id);
    if (item?.body.kind !== "card") {
      throw notFound(`card ${id}`);
    }
    return item;
  }

  private card(id: string): CardItem {
    const { body } = this.item(id);
    if (body.kind !== "card") {
      throw notFound(`card ${id}`);
    }
    return body;
  }

  handlers(): Pick<Handlers, "chat.act" | "documents.pdf" | "documents.list"> {
    return {
      "documents.list": ({ botId }) => {
        this.fake.bot(botId);
        return this.fake.chat.items
          .filter((item) => item.botId === botId && item.body.kind === "card" && item.body.document)
          .reverse()
          .slice(0, 50);
      },
      "documents.pdf": ({ html }) => {
        if (this.noBrowser) {
          throw new RpcError(
            RpcErrorCode.validation,
            "no Microsoft Edge, Google Chrome or Brave was found on this computer",
            "no_browser",
          );
        }
        this.printed.push(html);
        return { data: encodeBytes(new TextEncoder().encode(FAKE_PDF)) };
      },
      "chat.act": ({ itemId, version, button, form }) => {
        const item = this.item(itemId);
        const card = this.card(itemId);
        const bot = this.fake.bot(item.botId);
        if (version !== card.version) {
          throw conflict(`${bot.name} changed this card since you saw it; look at the new one`);
        }
        if (card.answer) {
          throw conflict("this card was already answered");
        }
        const text = button !== undefined ? pressed(card, button) : sent(card, form ?? {});
        this.fake.conversation.record({
          id: this.fake.id("msg"),
          crewId: bot.crewId,
          fromKind: "owner",
          fromBotId: null,
          toBotId: bot.id,
          kind: "note",
          body: text,
          taskId: null,
          routineId: null,
          questionId: null,
          attachments: [],
          replyTo: { itemId, text: card.title },
          createdAt: this.fake.now,
        });
        return this.fake.chat.update(itemId, {
          ...card,
          kind: "card",
          answer: { version, button: button ?? null, text, at: this.fake.now },
        });
      },
    };
  }
}

function pressed(card: CardItem, id: string): string {
  for (const block of card.blocks) {
    if (block.type === "buttons") {
      const found = block.buttons.find((button) => button.id === id);
      if (found) {
        return found.label;
      }
    }
    // An option with an id is a button too, answered with its title (spec 48.3).
    if (block.type === "options") {
      const found = block.items.find((option) => option.id === id);
      if (found) {
        return found.title;
      }
    }
  }
  throw invalid(`the card has no button "${id}"`);
}

function sent(card: CardItem, values: Record<string, string>): string {
  const form = card.blocks.find((block) => block.type === "form");
  if (form?.type !== "form") {
    throw invalid("the card has no form");
  }
  return form.fields
    .map((field) => {
      const value = (values[field.id] ?? "").trim();
      if (field.kind === "check") {
        return `${field.label}: ${value === "true" ? "✓" : "✗"}`;
      }
      if (!value && field.required) {
        throw invalid(`"${field.label}" must be filled in`);
      }
      return `${field.label}: ${value || "—"}`;
    })
    .join("\n");
}
