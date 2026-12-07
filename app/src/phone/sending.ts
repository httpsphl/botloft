// What the owner writes on the phone (spec 28.12, 28.14): the message shows at
// once as sending, its files go up to the server first, and it waits for the
// computer to take it.

import type { FromPhone, MessageReply, PhoneFile, PhoneItem } from "../lib/protocol.gen";
import { mainOf } from "./convos";
import { FILES_MAX, type Outgoing, UploadError } from "./outgoing";
import type { Convo } from "./talk";

/** A message the owner wrote that the computer has not shown back yet. */
export interface Pending {
  clientId: string;
  text: string;
  /** The files that go with it, kept here to try again. */
  files?: Outgoing[];
  /** What in the chat it answers (spec 9.3). */
  replyTo?: MessageReply;
  /** `sent`: the computer took it; it shows when the bot gets it. */
  status: "sending" | "sent" | "failed";
  reason?: string;
}

/** Leaves a file on the server for the computer (spec 28.14). */
export type Upload = (file: Outgoing) => Promise<PhoneFile>;

/** Longest text the phone sends, in bytes: the sealed message holds 16 KiB. */
export const SEND_MAX = 12 * 1024;

/** How much longer the computer may take for each MB it brings down. */
const WAIT_PER_MB = 5000;

export class Sending {
  private counter = 0;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly convo: () => Convo | null,
    private readonly change: (change: Partial<Convo>) => void,
    private readonly send: (message: FromPhone) => Promise<boolean>,
    private readonly sentWait = 20000,
    private readonly upload?: Upload,
  ) {}

  /**
   * Writes to the open bot, with files if any; the message shows at once as
   * sending. The files go to the server first, and their keys with the text.
   */
  write = async (
    text: string,
    files: Outgoing[] = [],
    replyTo?: MessageReply,
  ): Promise<boolean> => {
    const convo = this.convo();
    const body = text.trim();
    if (
      !convo ||
      (body === "" && files.length === 0) ||
      files.length > FILES_MAX ||
      new TextEncoder().encode(body).length > SEND_MAX
    ) {
      return false;
    }
    this.counter += 1;
    const clientId = `${Date.now().toString(36)}-${this.counter}`;
    this.change({
      pending: [
        ...convo.pending.filter((pending) => pending.status !== "failed"),
        {
          clientId,
          text: body,
          status: "sending",
          ...(files.length > 0 ? { files } : {}),
          ...(replyTo ? { replyTo } : {}),
        },
      ],
    });
    const left: PhoneFile[] = [];
    for (const file of files) {
      try {
        if (!this.upload) {
          throw new UploadError("failed");
        }
        left.push(await this.upload(file));
      } catch (failure) {
        this.settle(clientId, "failed", failure instanceof UploadError ? failure.reason : "failed");
        return false;
      }
    }
    const message: FromPhone = {
      t: "send",
      clientId,
      botId: convo.botId,
      text: body,
      ...(left.length > 0 ? { files: left } : {}),
      ...(replyTo ? { replyTo: replyTo.itemId } : {}),
      ...(convo.conversationId === mainOf(convo.botId)
        ? {}
        : { conversationId: convo.conversationId }),
    };
    const sent = await this.send(message).catch(() => false);
    if (!sent) {
      this.settle(clientId, "failed", "offline");
      return false;
    }
    // The computer brings the files down before it answers.
    const megabytes = Math.ceil(left.reduce((sum, file) => sum + file.size, 0) / (1 << 20));
    this.timers.set(
      clientId,
      setTimeout(
        () => this.settle(clientId, "failed", "timeout", "sending"),
        this.sentWait + megabytes * WAIT_PER_MB,
      ),
    );
    return true;
  };

  settle(clientId: string, status: Pending["status"], reason?: string, only?: Pending["status"]) {
    this.stopWaiting(clientId);
    const convo = this.convo();
    if (!convo) {
      return;
    }
    this.change({
      pending: convo.pending.map((pending) =>
        pending.clientId === clientId && (!only || pending.status === only)
          ? { ...pending, status, ...(reason ? { reason } : {}) }
          : pending,
      ),
    });
  }

  private stopWaiting(clientId: string): void {
    const timer = this.timers.get(clientId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(clientId);
    }
  }

  /** The owner's message came back as an item: the one waiting for it goes. */
  took(item: Extract<PhoneItem, { kind: "you" }>, pending: Pending[]): Pending[] {
    // The computer may rename a file it already has, so only the count matters.
    const mine = pending.findIndex(
      (one) =>
        one.status !== "failed" &&
        one.text.trim() === item.text.trim() &&
        (one.files?.length ?? 0) === (item.files?.length ?? 0),
    );
    const gone = pending[mine];
    if (!gone) {
      return pending;
    }
    this.stopWaiting(gone.clientId);
    return pending.filter((_, index) => index !== mine);
  }
}
