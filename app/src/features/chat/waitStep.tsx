// A step of a turn that only waits (spec 7.11): a command that sleeps a few
// seconds, which the daemon marks with how long (`waitMs`). The chat says
// "Waiting 8 s" while it runs and "Waited 10 s" after, in place of "Run a
// command", which could be anything.

import { type Messages, useT } from "../../i18n";
import type { ToolItem } from "../../lib/protocol.gen";
import { countdown } from "../bots/standby";
import { useLeft } from "./useLeft";

/**
 * How long `tool` waits, in ms; `null` for any other call, and for a wait
 * that failed: one the owner stopped or denied did not last its length.
 */
export function waitOf(tool: Pick<ToolItem, "waitMs" | "status">): number | null {
  return tool.status === "failed" ? null : (tool.waitMs ?? null);
}

/** What is left of a wait under way; with nothing left, it still waits. */
export function WaitLeft({ until }: { until: number }) {
  const t = useT().standby;
  const left = useLeft(until);
  return <>{left > 0 ? t.step(countdown(left)) : t.due}</>;
}

/** What a wait is called in the list of steps: its whole length, not what is left. */
export function waitTitle(tool: Pick<ToolItem, "waitMs" | "status">, t: Messages): string {
  const time = countdown(tool.waitMs ?? 0);
  return tool.status === "running" ? t.standby.step(time) : t.standby.stepDone(time);
}
