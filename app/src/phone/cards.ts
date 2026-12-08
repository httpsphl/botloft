// What waits for the owner on the phone (spec 28.5): the requests and the
// questions as the computer sends them, and the owner's answers to them.

import { currentLocale } from "../i18n";
import type { FromPhone, ToPhone } from "../lib/protocol.gen";
import type { AnswerHow, Ended, PhoneState } from "./phoneApi";

function oldestFirst<T extends { createdAt: number }>(cards: T[]): T[] {
  return [...cards].sort((a, b) => a.createdAt - b.createdAt);
}

export class Cards {
  constructor(
    private readonly get: () => PhoneState,
    private readonly set: (change: Partial<PhoneState>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    /** How long an answer may be on its way before the button comes back. */
    private readonly answerWait = 15000,
  ) {}

  /** Whether `message` was about requests or questions. */
  handle(message: ToPhone): boolean {
    const state = this.get();
    switch (message.t) {
      case "snapshot":
        this.set({
          loaded: true,
          approvals: oldestFirst(message.approvals),
          questions: oldestFirst(message.questions),
        });
        return true;
      case "approval.open":
        this.set({
          approvals: oldestFirst([
            ...state.approvals.filter((card) => card.approvalId !== message.card.approvalId),
            message.card,
          ]),
          sending: state.sending.filter((id) => id !== message.card.approvalId),
        });
        return true;
      case "approval.closed":
        if (message.status !== "pending") {
          this.close(message.approvalId, message.status);
        }
        return true;
      case "question.open":
        this.set({
          questions: oldestFirst([
            ...state.questions.filter((card) => card.questionId !== message.card.questionId),
            message.card,
          ]),
        });
        return true;
      case "question.closed":
        if (message.status !== "open") {
          this.close(message.questionId, message.status);
        }
        return true;
      default:
        return false;
    }
  }

  private close(id: string, status: Ended): void {
    const state = this.get();
    const ended = { ...state.ended, [id]: status };
    for (const old of Object.keys(ended).slice(0, -20)) {
      delete ended[old];
    }
    this.set({
      approvals: state.approvals.filter((card) => card.approvalId !== id),
      questions: state.questions.filter((card) => card.questionId !== id),
      sending: state.sending.filter((sending) => sending !== id),
      ended,
    });
  }

  private withoutSending(id: string): void {
    this.set({ sending: this.get().sending.filter((other) => other !== id) });
  }

  private async answer(id: string, message: FromPhone): Promise<boolean> {
    this.set({ sending: [...this.get().sending.filter((other) => other !== id), id] });
    const sent = await this.send(message).catch(() => false);
    if (!sent) {
      this.withoutSending(id);
      return false;
    }
    // If nothing comes back, the button returns and the owner may try again.
    setTimeout(() => this.withoutSending(id), this.answerWait);
    return true;
  }

  answerApproval = (
    id: string,
    allow: boolean,
    note?: string,
    how: AnswerHow = {},
  ): Promise<boolean> => {
    const trimmed = note?.trim();
    return this.answer(id, {
      t: "approval.answer",
      approvalId: id,
      allow,
      ...(trimmed ? { note: trimmed } : {}),
      ...(allow && how.always ? { always: true } : {}),
      ...(allow && how.once ? { once: true } : {}),
    });
  };

  answerQuestion = (id: string, answer: string): Promise<boolean> =>
    this.answer(id, { t: "question.answer", questionId: id, answer });

  dismissQuestion = (id: string): Promise<boolean> =>
    this.answer(id, { t: "question.dismiss", questionId: id });

  meet = (botId: string, name: string): Promise<boolean> =>
    this.answer(botId, { t: "assistants.meet", botId, name, language: currentLocale() });
}
