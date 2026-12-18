// How the screen of a whole window that broke sends a report (spec 52.4):
// that screen has no app around it, so no connection either. This opens one
// only for the report, the app's usual way to its service (the link, also
// when the app is pointed at a server), makes the one `cloud.support` call
// and closes it. It never installs or updates the service for a report.

import { createLink } from "../features/onboarding/link";
import type { Connect, LinkStep } from "../features/onboarding/steps";
import { reportSender, type SendReport } from "../features/support/send";
import type { BotloftApi } from "../lib/api";
import { ClientErrorCode, RpcError } from "../lib/api";
import type { Host } from "../lib/host";

/** How long the report waits for the connection before it gives up. */
export const LINK_WAIT_MS = 15_000;

/** Why the connection did not come; the box words it as `unreachable`. */
function unreachable(): RpcError {
  return new RpcError(ClientErrorCode.connectionLost, "no connection for the report");
}

/** The host with the changes to the service refused: a report must not make any. */
function readOnly(host: Host): Host {
  const refuse = () => Promise.reject(unreachable());
  return new Proxy(host, {
    get(target, key) {
      if (key === "installDaemon" || key === "restartDaemon") {
        return refuse;
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/** The step after which the link will not connect by itself. */
function gaveUp(step: LinkStep): boolean {
  return ["stopped", "foreign", "mismatch", "outdated", "error", "refused", "unreachable"].includes(
    step.step,
  );
}

/**
 * The sender of one report over its own connection: opens it, sends, closes
 * it. Rejects with an `RpcError` the box words (the service's own reason, or
 * `unreachable` when the connection did not come in `LINK_WAIT_MS`).
 */
export function reportLink(host: Host, connect: Connect): SendReport {
  return async (note, details) => {
    const link = createLink(readOnly(host), connect);
    let off = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const api = await new Promise<BotloftApi>((resolve, reject) => {
        const look = () => {
          const { current } = link.getState();
          if (current.step === "connected") {
            resolve(current.api);
          } else if (gaveUp(current)) {
            reject(unreachable());
          }
        };
        off = link.subscribe(look);
        timer = setTimeout(() => reject(unreachable()), LINK_WAIT_MS);
        link
          .getState()
          .check()
          .then(look, () => reject(unreachable()));
      });
      await reportSender(api, "problem")(note, details);
    } finally {
      clearTimeout(timer);
      off();
      link.getState().close();
    }
  };
}
