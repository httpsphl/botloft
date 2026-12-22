import { RpcError } from "../../lib/rpcTypes";

/**
 * For a call's `catch`: a refusal the daemon gave a `reason` for says it in
 * the owner's language, from `reasons`; any other failure goes on as it is.
 */
export function reworded(reasons: Readonly<Record<string, string>>): (error: unknown) => never {
  return (error) => {
    const words = error instanceof RpcError && error.reason && reasons[error.reason];
    throw words ? new Error(words) : error;
  };
}
