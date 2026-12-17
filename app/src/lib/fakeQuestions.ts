// The fake daemon's questions to the owner (spec 23): `ask` plays a bot
// calling `ask_owner`, `tell` one calling `tell_owner` (23.10), and
// `questions.*` answer and dismiss them like the daemon does, the answer
// going to the bot as the owner's message. The owner writing to a bot
// closes its notes.

import type { FakeBotloft, Handlers } from "./fake";
import { conflict, invalid, notFound } from "./fakeRules";
import type { BotId, ChatItem, Question, QuestionKind } from "./protocol.gen";

type QuestionMethods = Extract<keyof Handlers, `questions.${string}`>;

export class FakeQuestions {
  /** Every question, oldest first, with the chat item that shows it. */
  readonly asked: { question: Question; itemId: string }[] = [];

  constructor(private readonly fake: FakeBotloft) {}

  /** The bot asks the owner something; the app hears of it. */
  ask(
    botId: BotId,
    text: string,
    options: string[] = [],
    hints: Pick<Question, "recommended" | "meanwhile"> = {},
  ): Question {
    return this.keep(botId, "question", text, options, hints);
  }

  /** The bot leaves the owner a note; the app hears of it. */
  tell(botId: BotId, text: string): Question {
    return this.keep(botId, "note", text, []);
  }

  /** The owner wrote to the bot: its open notes close as seen. */
  closeNotes(botId: BotId): void {
    for (const entry of this.asked) {
      const { question } = entry;
      if (question.botId === botId && question.kind === "note" && question.status === "open") {
        this.close(entry, { status: "dismissed" });
      }
    }
  }

  private keep(
    botId: BotId,
    kind: QuestionKind,
    text: string,
    options: string[],
    hints: Pick<Question, "recommended" | "meanwhile"> = {},
  ): Question {
    const bot = this.fake.bot(botId);
    const question: Question = {
      id: this.fake.id("qst"),
      crewId: bot.crewId,
      botId,
      kind,
      text,
      options,
      ...hints,
      status: "open",
      answer: null,
      createdAt: this.fake.now,
      answeredAt: null,
    };
    const item: ChatItem = this.fake.chat.add(botId, { kind: "question", question });
    this.asked.push({ question, itemId: item.id });
    this.fake.emit({ name: "question.changed", params: question });
    return question;
  }

  private open(questionId: string): { question: Question; itemId: string } {
    const found = this.asked.find((entry) => entry.question.id === questionId);
    if (!found) {
      throw notFound(`question ${questionId}`);
    }
    if (found.question.status !== "open") {
      throw conflict(`question ${questionId} was already answered or dismissed`);
    }
    this.fake.bot(found.question.botId);
    return found;
  }

  private close(entry: { question: Question; itemId: string }, changes: Partial<Question>) {
    const question: Question = { ...entry.question, ...changes, answeredAt: this.fake.now };
    entry.question = question;
    this.fake.chat.update(entry.itemId, { kind: "question", question });
    this.fake.emit({ name: "question.changed", params: question });
    return question;
  }

  handlers(): Pick<Handlers, QuestionMethods> {
    return {
      "questions.list": ({ status }) => {
        const wanted = status ?? "open";
        return this.asked
          .map((entry) => entry.question)
          .filter((question) => {
            const bot = this.fake.bots.get(question.botId);
            const crew = this.fake.crews.get(question.crewId);
            return (
              question.status === wanted && bot?.archivedAt === null && crew?.archivedAt === null
            );
          })
          .reverse();
      },
      "questions.answer": ({ questionId, answer, lesson }) => {
        const body = answer.trim();
        if (!body) {
          throw invalid("answer must not be empty");
        }
        const entry = this.open(questionId);
        const question = this.close(entry, {
          status: "answered",
          answer: body,
          ...(lesson === undefined ? {} : { lesson: lesson.trim() }),
        });
        this.fake.conversation.record({
          id: this.fake.id("msg"),
          crewId: question.crewId,
          fromKind: "owner",
          fromBotId: null,
          toBotId: question.botId,
          kind: "note",
          body,
          taskId: null,
          routineId: null,
          questionId: question.id,
          attachments: [],
          replyTo: null,
          createdAt: this.fake.now,
        });
        this.closeNotes(question.botId);
        return question;
      },
      "questions.dismiss": ({ questionId }) =>
        this.close(this.open(questionId), { status: "dismissed" }),
    };
  }
}
