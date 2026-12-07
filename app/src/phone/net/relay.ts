// The phone's line to the relay (spec 28.4): one WebSocket, the hello with
// the token, a pause that doubles up to a limit before it tries again, and
// the sealed messages out one at a time and in order, since the counters
// depend on it. Frames that come in are read one at a time, in order too.

import type { FromPhone } from "../../lib/protocol.gen";
import type { Deps } from "../phoneApi";
import type { Sealed } from "./sealed";

const OPEN = 1;

/** What the client does as the line comes and goes. */
export interface RelayEvents {
  /** A socket is being opened. */
  connecting(): void;
  /** Whether to open another after one closes. */
  keep(): boolean;
  /** It closed, and another opens after a pause. */
  dropped(): void;
  /** Whether a message may go now: the relay said it is ready. */
  ready(): boolean;
  frame(frame: Record<string, unknown>): Promise<void>;
}

export class Relay {
  private socket: WebSocket | null = null;
  private stopped = false;
  private delay: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inbox: Promise<void> = Promise.resolve();
  private outbox: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly deps: Deps,
    private readonly sealed: Sealed,
    private readonly on: RelayEvents,
  ) {
    this.delay = deps.retry?.min ?? 1000;
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.socket?.close();
    this.socket = null;
  }

  /** The relay took the hello: the next pause is the shortest again. */
  reset(): void {
    this.delay = this.deps.retry?.min ?? 1000;
  }

  private connect(): void {
    this.on.connecting();
    const socket = new this.deps.webSocket(`${this.deps.origin.replace(/^http/, "ws")}/v1/relay`);
    this.socket = socket;
    socket.onopen = () =>
      socket.send(JSON.stringify({ t: "hello", token: this.sealed.current.token }));
    socket.onmessage = (event) => {
      const raw = String(event.data);
      this.inbox = this.inbox.then(() => this.read(raw)).catch(() => {});
    };
    socket.onclose = () => {
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      if (this.stopped || !this.on.keep()) {
        return;
      }
      this.on.dropped();
      this.timer = setTimeout(() => this.connect(), this.delay);
      this.delay = Math.min(this.delay * 2, this.deps.retry?.max ?? 30000);
    };
  }

  private async read(raw: string): Promise<void> {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(raw);
    } catch {
      return;
    }
    await this.on.frame(frame);
  }

  /** Seals and sends one message, after the ones before it. False if there is no connection. */
  send(message: FromPhone): Promise<boolean> {
    const run = async (): Promise<boolean> => {
      const socket = this.socket;
      if (!socket || socket.readyState !== OPEN || !this.on.ready()) {
        return false;
      }
      socket.send(await this.sealed.seal(message));
      return true;
    };
    const sent = this.outbox.then(run, run);
    this.outbox = sent.catch(() => false);
    return sent;
  }
}
