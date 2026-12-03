// The fake daemon's requests for the copy key (spec 47.4), in memory: this
// computer asking the others, and the others asking this one. The helpers
// play the other computer.

import type { FakeBotloft, Handlers } from "./fake";
import { setFakeCloudKey } from "./fakeCloud";
import { type CloudKeyAskState, type CloudKeyRequest, RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

type KeyMethods =
  | "cloud.key_ask"
  | "cloud.key_ask_check"
  | "cloud.key_ask_cancel"
  | "cloud.key_requests"
  | "cloud.key_approve"
  | "cloud.key_refuse";

/** The code this computer's request shows. */
export const FAKE_ASK_CODE = "482913";
const TEN_MINUTES = 10 * 60 * 1000;

interface KeyState {
  /** This computer's request, and how it stands. */
  asking: { id: string; state: CloudKeyAskState } | null;
  /** The other computers' requests. */
  requests: CloudKeyRequest[];
  next: number;
}

const states = new WeakMap<FakeBotloft, KeyState>();

function stateOf(fake: FakeBotloft): KeyState {
  let state = states.get(fake);
  if (!state) {
    state = { asking: null, requests: [], next: 1 };
    states.set(fake, state);
  }
  return state;
}

function told(fake: FakeBotloft): void {
  fake.emit({ name: "cloud.key_requests", params: { requests: [...stateOf(fake).requests] } });
}

/** Another computer of the account asks this one for the key. */
export function fakeKeyRequest(fake: FakeBotloft, device = "PC novo", code = "735 104"): string {
  const state = stateOf(fake);
  const id = `krq_fake${state.next++}`;
  state.requests.push({ id, device, code: code.replace(/\s/g, ""), createdAt: fake.now });
  told(fake);
  return id;
}

/** The other computer answers this one's request: it gives the key, or not. */
export function answerFakeKeyAsk(fake: FakeBotloft, state: "ready" | "refused"): void {
  const asking = stateOf(fake).asking;
  if (asking) asking.state = state;
}

export function keyRequestHandlers(fake: FakeBotloft): Pick<Handlers, KeyMethods> {
  const state = stateOf(fake);
  const gone = () =>
    new RpcError(RpcErrorCode.validation, "this request was answered", "request_expired");
  return {
    "cloud.key_ask": () => {
      state.asking = { id: `krq_mine${state.next++}`, state: "waiting" };
      return { id: state.asking.id, code: FAKE_ASK_CODE, expiresAt: fake.now + TEN_MINUTES };
    },
    "cloud.key_ask_check": () => {
      const now = state.asking?.state ?? "expired";
      if (now !== "waiting") state.asking = null;
      if (now === "ready") setFakeCloudKey(fake, "ready");
      return { state: now };
    },
    "cloud.key_ask_cancel": () => {
      state.asking = null;
      return null;
    },
    "cloud.key_requests": () => ({ requests: [...state.requests] }),
    "cloud.key_approve": ({ id }) => {
      if (!state.requests.some((request) => request.id === id)) throw gone();
      state.requests = state.requests.filter((request) => request.id !== id);
      told(fake);
      return null;
    },
    "cloud.key_refuse": ({ id }) => {
      if (!state.requests.some((request) => request.id === id)) throw gone();
      state.requests = state.requests.filter((request) => request.id !== id);
      told(fake);
      return null;
    },
  };
}
