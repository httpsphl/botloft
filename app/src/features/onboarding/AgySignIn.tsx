// Signing in to Antigravity from the app (spec 30.3): a window opens with
// `agy login`, the browser does the rest, and the agents that stopped
// without a sign-in start again.

import { useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import { useApi, useApp, useAppStore, useHost } from "../../store/context";
import { SignInAction, type SignInState } from "./SignIn";

/** "Sign in to Antigravity"; nothing while its program is not known. */
export function AgySignInButton() {
  const s = useT().onboarding.signIn;
  const host = useHost();
  const api = useApi();
  const store = useAppStore();
  const path = useApp(
    (state) => state.system?.agentChecks.find((check) => check.agent === "agy")?.path ?? null,
  );
  const [state, setState] = useState<SignInState>({ stage: "idle" });
  if (path === null) {
    return null;
  }

  const signIn = async () => {
    setState({ stage: "waiting" });
    try {
      if (!(await host.signInToAgy(path))) {
        setState({ stage: "failed", error: null });
        return;
      }
      const stopped = Object.values(store.getState().bots).filter(
        (bot) => bot.agent === "agy" && bot.state === "auth_error" && !bot.archivedAt,
      );
      for (const bot of stopped) {
        store.getState().putBot(await api.call("bots.restart", { botId: bot.id, fresh: false }));
      }
      setState({ stage: "idle" });
    } catch (error) {
      setState({ stage: "failed", error: errorText(error) });
    }
  };

  return (
    <SignInAction label={s.agyButton} note={s.agyWaitingNote} state={state} onStart={signIn} />
  );
}
