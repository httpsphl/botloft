// How a report goes out from inside the app (spec 52.4, 52.5), and how a
// failure becomes the reason the box words.

import { type BotloftApi, ClientErrorCode, RpcError } from "../../lib/api";
import type { SupportKind } from "../../lib/protocol.gen";

/** What the box calls: the owner's note and the technical text that goes (empty when none). */
export type SendReport = (note: string, details: string) => Promise<void>;

/** The most characters of the owner's note, as the service accepts. */
export const NOTE_MAX_CHARS = 4000;

/**
 * The text with any lone half of an emoji replaced: the service refuses JSON
 * that carries one, so the report could never go.
 */
export function wellFormed(text: string): string {
  const native = (text as { toWellFormed?: () => string }).toWellFormed;
  if (typeof native === "function") {
    return native.call(text);
  }
  return text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "\uFFFD",
  );
}

/** Sends one report through `cloud.support`; rejects with the service's `RpcError`. */
export function reportSender(api: BotloftApi, kind: SupportKind): SendReport {
  return async (note, details) => {
    // A request made while the app is reconnecting waits in line with no time
    // limit, and would go out on its own much later: say so now instead.
    if (api.connection().kind !== "open") {
      throw new RpcError(ClientErrorCode.connectionLost, "no connection for the report");
    }
    await api.call("cloud.support", {
      kind,
      text: wellFormed(note.trim()),
      details: wellFormed(details),
    });
  };
}

/**
 * The reason a failed send gives, to pick its sentence: the service's own
 * (`offline`, `rate_limited`...), `unreachable` when this window lost its
 * connection to Botloft, `other` for anything else.
 */
export function failureReason(error: unknown): string {
  if (error instanceof RpcError) {
    if (error.reason) {
      return error.reason;
    }
    const lost: number[] = [
      ClientErrorCode.connectionLost,
      ClientErrorCode.timeout,
      ClientErrorCode.closed,
    ];
    if (lost.includes(error.code)) {
      return "unreachable";
    }
  }
  return "other";
}
