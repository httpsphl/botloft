// Installing an engine, updating it and signing in to it from the app (spec
// 15.2, 30.6): each opens a window with the engine's own command, and the app
// waits until Botloft sees the result.

import { useState } from "react";
import { errorText } from "../../lib/api";
import type { AgentCheck, AgentKind, SystemStatus } from "../../lib/protocol.gen";
import { useApi, useAppStore, useHost } from "../../store/context";
import { checkOf } from "./useEngineCheck";

/** How long to wait for Botloft to find a program just installed. */
const FIND_TRIES = 30;
/** How long to wait for it to see a sign-in that just finished. */
const CONFIRM_TRIES = 20;
const EVERY_MS = 1000;

export type SetupStep = "install" | "update" | "signIn";
export type SetupState =
  | { step: SetupStep; stage: "running" }
  | { step: SetupStep; stage: "failed"; error: string | null };

export function useEngineSetup(engine: AgentKind) {
  const host = useHost();
  const api = useApi();
  const store = useAppStore();
  const [state, setState] = useState<SetupState | null>(null);

  /**
   * Looks at everything again until `done`, or for `tries` seconds. A
   * program is looked for each time; a sign-in is asked for once, and its
   * answer shows in a later status.
   */
  const lookUntil = async (
    again: "system.refresh" | "system.status",
    tries: number,
    done: (check: AgentCheck | undefined) => boolean,
  ) => {
    let system: SystemStatus = await api.call("system.refresh");
    for (let left = tries; !done(checkOf(system, engine)) && left > 0; left -= 1) {
      await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
      system = await api.call(again);
    }
    store.setState({ system });
    return checkOf(system, engine);
  };

  /** The agents that stopped for want of a sign-in go on. */
  const restartStopped = async () => {
    const stopped = Object.values(store.getState().bots).filter(
      (bot) => bot.agent === engine && bot.state === "auth_error" && bot.archivedAt === null,
    );
    for (const bot of stopped) {
      store.getState().putBot(await api.call("bots.restart", { botId: bot.id, fresh: false }));
    }
  };

  /** Shows `step` while `work` runs; `work` answers whether it ended well. */
  const run = async (step: SetupStep, work: () => Promise<boolean>): Promise<boolean> => {
    setState({ step, stage: "running" });
    try {
      const ended = await work();
      setState(ended ? null : { step, stage: "failed", error: null });
      return ended;
    } catch (error) {
      setState({ step, stage: "failed", error: errorText(error) || null });
      return false;
    }
  };

  const signIn = (path: string) =>
    run("signIn", async () => {
      if (!(await host.signInToEngine(engine, path))) {
        return false;
      }
      await lookUntil("system.status", CONFIRM_TRIES, (check) => check?.signedIn === true);
      // Botloft itself starts the ones on Claude Code (spec 7.3).
      if (engine !== "claude") {
        await restartStopped();
      }
      return true;
    });

  /** Installs it and, when nobody is signed in, goes straight to the sign-in. */
  const install = async () => {
    let found: AgentCheck | undefined;
    const installed = await run("install", async () => {
      if (!(await host.installEngine(engine))) {
        return false;
      }
      found = await lookUntil(
        "system.refresh",
        FIND_TRIES,
        (check) => typeof check?.version === "string",
      );
      if (!found?.version) {
        throw new Error(found?.error ?? "");
      }
      if (found.signedIn === null) {
        found = await lookUntil(
          "system.status",
          CONFIRM_TRIES,
          (check) => check?.signedIn !== null,
        );
      }
      return true;
    });
    if (installed && found?.path && found.signedIn === false) {
      await signIn(found.path);
    }
  };

  const update = (path: string) =>
    run("update", async () => {
      if (!(await host.updateEngine(engine, path))) {
        return false;
      }
      const found = await lookUntil("system.refresh", FIND_TRIES, (check) => !check?.needs);
      return !found?.needs;
    });

  return { state, install, signIn, update };
}
