import type { Messages } from "../../../i18n";
import { errorText } from "../../../lib/api";
import { RpcError } from "../../../lib/rpc";

/** A refusal in the owner's words, by the daemon's reason (spec 20.8, 54.10). */
export function cloudError(t: Messages, failure: unknown): string {
  const reason = failure instanceof RpcError ? failure.reason : undefined;
  const worded: Record<string, string> = {
    ...t.routines.dialog.reasons,
    ...t.cloudRoutines.reasons,
  };
  return (reason && worded[reason]) || errorText(failure);
}
