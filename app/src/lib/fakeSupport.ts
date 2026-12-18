// The fake daemon's `cloud.support` (spec 52.5): it keeps what was sent, in
// memory, so a test can read it, and can be told to fail with a reason.

import type { FakeBotloft, Handlers } from "./fake";
import { type CloudSupportParams, RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

/** The limits the daemon holds the owner to. */
const TEXT_MAX = 4000;
const DETAILS_MAX = 12000;

interface SupportState {
  sent: CloudSupportParams[];
  failWith: string | null;
}

const states = new WeakMap<FakeBotloft, SupportState>();

function stateOf(fake: FakeBotloft): SupportState {
  let state = states.get(fake);
  if (!state) {
    state = { sent: [], failWith: null };
    states.set(fake, state);
  }
  return state;
}

/** Every report sent so far, in order. */
export function fakeSupportSent(fake: FakeBotloft): readonly CloudSupportParams[] {
  return stateOf(fake).sent;
}

/** The next sends fail with this reason (`rate_limited`, `offline`...); `null` lets them work. */
export function failFakeSupport(fake: FakeBotloft, reason: string | null): void {
  stateOf(fake).failWith = reason;
}

function refused(reason: string, message: string): RpcError {
  return new RpcError(RpcErrorCode.validation, message, reason);
}

/** `signedIn` throws when the fake is not in the account. */
export function supportHandlers(
  fake: FakeBotloft,
  signedIn: () => void,
): Pick<Handlers, "cloud.support"> {
  return {
    "cloud.support": (params) => {
      signedIn();
      const state = stateOf(fake);
      const text = params.text.trim();
      const details = params.details.trim();
      if (text.length > TEXT_MAX || details.length > DETAILS_MAX) {
        throw refused("too_big", "the text is too long");
      }
      if (text === "" && (params.kind === "message" || details === "")) {
        throw refused("bad_report", "there is nothing to send");
      }
      if (state.failWith) {
        throw refused(state.failWith, `the report failed: ${state.failWith}`);
      }
      state.sent.push({ ...params, text, details });
      return null;
    },
  };
}
