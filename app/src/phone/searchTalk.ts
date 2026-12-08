// Searching the chats from the phone (spec 28.18): a page of hits for what
// the owner typed, its parts put together. Nothing is kept: the query and
// the hits live in the search screen while it is open.

import type { FromPhone, PhoneHit, ToPhone } from "../lib/protocol.gen";
import { Waiting } from "./turnTalk";

/** A page of hits, newest first; `reason` when the computer did not search. */
export interface Found {
  hits: PhoneHit[];
  /** Older hits are left: `before` the last one brings them. */
  more: boolean;
  reason?: string;
}

export class SearchTalk {
  private counter = 0;
  private readonly parts = new Map<string, PhoneHit[]>();
  private readonly pages = new Waiting<Found>();

  constructor(private readonly send: (message: FromPhone) => Promise<boolean>) {}

  /** A page of hits for `query`, older than `before`; `null` when none came. */
  run(query: string, before?: string): Promise<Found | null> {
    this.counter += 1;
    const req = this.counter;
    const key = String(req);
    this.parts.set(key, []);
    const ask = () => this.send({ t: "search", req, query, ...(before ? { before } : {}) });
    return this.pages.ask(key, ask).finally(() => this.parts.delete(key));
  }

  handle(message: ToPhone): boolean {
    if (message.t !== "found") {
      return false;
    }
    const key = String(message.req);
    const hits = this.parts.get(key);
    if (hits) {
      hits.push(...message.hits);
      if (message.done) {
        const why = message.reason ? { reason: message.reason } : {};
        this.pages.settle(key, { hits, more: message.more, ...why });
      }
    }
    return true;
  }

  dispose(): void {
    this.pages.dispose();
  }
}
