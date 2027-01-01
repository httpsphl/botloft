// The sealed messages both ways (spec 28.3): the session's counters, which
// make each message count once, saved before a message goes, and the seal.

import type { FromPhone, ToPhone } from "../../lib/protocol.gen";
import { open, SealError, seal } from "../crypto";
import type { KeptRoutine, Session, SessionStore } from "../store";

const text = new TextEncoder();
const decode = new TextDecoder();

export class Sealed {
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private session: Session,
    private readonly store: SessionStore,
  ) {}

  /** The session as it is now, counters and all. */
  get current(): Session {
    return this.session;
  }

  /** Keeps the routines in Claude's cloud with the session (spec 54.8). */
  keepCloud(cloud: KeptRoutine[]): void {
    this.session = { ...this.session, cloud };
    void this.persist();
  }

  /** Saves the session; one save at a time, in order. */
  persist(): Promise<void> {
    const session = this.session;
    this.saving = this.saving.then(() => this.store.save(session)).catch(() => {});
    return this.saving;
  }

  /**
   * The message of a `msg` frame; `null` for one that does not open, came
   * before (the same again, or an old one sent back) or is not a message.
   */
  async open(frame: Record<string, unknown>): Promise<ToPhone | null> {
    if (typeof frame.body !== "string") {
      return null;
    }
    let opened: { seq: number; plain: Uint8Array };
    try {
      opened = await open(
        this.session.keys.c2p,
        "computerToPhone",
        this.session.device,
        frame.body,
      );
    } catch (failure) {
      if (failure instanceof SealError) {
        return null;
      }
      throw failure;
    }
    if (opened.seq !== frame.seq || opened.seq <= this.session.received) {
      return null;
    }
    this.session = { ...this.session, received: opened.seq };
    await this.persist();
    try {
      return JSON.parse(decode.decode(opened.plain)) as ToPhone;
    } catch {
      return null;
    }
  }

  /** The `msg` frame for `message`, with the next counter, saved before it goes. */
  async seal(message: FromPhone): Promise<string> {
    const seq = this.session.sent + 1;
    this.session = { ...this.session, sent: seq };
    await this.persist();
    const body = await seal(
      this.session.keys.p2c,
      "phoneToComputer",
      this.session.device,
      seq,
      text.encode(JSON.stringify(message)),
    );
    return JSON.stringify({ t: "msg", seq, body });
  }
}
