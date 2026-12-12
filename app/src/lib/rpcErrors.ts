// Which failed answers mean "there is none" rather than "it failed" (spec
// 11.4): a Botloft without the feature yet, and the few refusals that say
// the list cannot have anything in it. Everything else, a timeout included,
// is a failure the owner sees. A read cut by a lost connection is neither: it
// is read again when the connection reopens (`isConnectionLost`).

import { RpcErrorCode } from "./protocol.gen";
import { ClientErrorCode, RpcError } from "./rpcTypes";

/** Whether `error` came back with one of `codes`. */
export function hasCode(error: unknown, ...codes: number[]): boolean {
  return error instanceof RpcError && codes.includes(error.code);
}

/** The other end does not know the method: a Botloft without the feature yet. */
export function isUnknownMethod(error: unknown): boolean {
  return hasCode(error, RpcErrorCode.methodNotFound);
}

/**
 * The connection dropped while the call was out. It either opens again, and
 * whoever read reads again, or the workspace gives way to the connection
 * screen: the read is not over, and no failure to show.
 */
export function isConnectionLost(error: unknown): boolean {
  return hasCode(error, ClientErrorCode.connectionLost);
}

/** The other end is a server, where nobody sits at the screen (spec 42.2). */
export function isOnAServer(error: unknown): boolean {
  return hasCode(error, RpcErrorCode.onAServer);
}

/** The agent (or what was asked about) is gone, as after it was removed. */
export function isGone(error: unknown): boolean {
  return hasCode(error, RpcErrorCode.notFound);
}

const SIGNED_OUT = new Set(["not_signed_in", "signed_out", "no_server"]);

/** A call to the account that needs the owner signed in, or a server, to answer (spec 27). */
export function isSignedOut(error: unknown): boolean {
  return (
    error instanceof RpcError &&
    error.code === RpcErrorCode.validation &&
    error.reason !== undefined &&
    SIGNED_OUT.has(error.reason)
  );
}

/**
 * For a call to the account, any refusal from its side (spec 27): signed
 * out, no server, no internet or trouble on the server. For reads that only
 * add to a page, where being offline must not look like a failure.
 */
export function isFromTheAccount(error: unknown): boolean {
  return hasCode(error, RpcErrorCode.validation);
}

/**
 * For `useRead`'s `none`: `value` when the other end does not know the
 * method, or when `also` says this refusal means there is none.
 */
export function noneOn<T>(
  value: T,
  also: (error: unknown) => boolean = () => false,
): (error: unknown) => T | undefined {
  return (error) => (isUnknownMethod(error) || also(error) ? value : undefined);
}
