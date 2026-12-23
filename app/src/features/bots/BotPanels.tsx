// The notices over a bot's chat (spec 15.1), about a paused crew, a missing
// program or a bot that needs the owner.

import { useT } from "../../i18n";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Callout } from "../../ui/Callout";
import { AgySignInButton } from "../onboarding/AgySignIn";
import { SignInButton } from "../onboarding/SignIn";
import type { stateView } from "./BotStateBadge";

export function Notices({
  bot,
  crew,
  view,
}: {
  bot: Bot;
  crew: Crew;
  view: ReturnType<typeof stateView>;
}) {
  const t = useT();
  const notices = [];
  const checks = useApp((state) => state.system?.agentChecks);
  const apiKeyInEnv = useApp((state) => state.system?.apiKeyInEnv === true);
  // An agent that is not on the computer is restarted over and over: say why.
  const missing =
    bot.agent !== "claude" &&
    checks?.some((check) => check.agent === bot.agent && check.path === null) === true;
  if (missing) {
    const name = t.bots.dialog.agent.names[bot.agent];
    notices.push(
      <Callout key="program" tone="warn" title={t.bots.notices.programMissing(name)}>
        {t.bots.notices.programMissingBody}
      </Callout>,
    );
  }
  if (crew.paused && !bot.paused) {
    notices.push(
      <Callout key="crew" title={t.bots.notices.crewPaused(crew.name)}>
        {t.bots.notices.crewPausedBody}
      </Callout>,
    );
  }
  // Signing in does not help Claude Code while a key in the environment is used (spec 7.4).
  if (bot.state === "auth_error" && apiKeyInEnv && bot.agent === "claude") {
    notices.push(
      <Callout key="state" tone="danger" title={t.bots.notices.apiKey}>
        {t.bots.notices.apiKeyBody}
      </Callout>,
    );
  } else if (
    // An approval shows in the chat itself; the rest needs a word up here.
    (view.tone === "warn" || view.tone === "danger") &&
    bot.state !== "needs_approval"
  ) {
    notices.push(
      <Callout key="state" tone={view.tone} title={view.label}>
        {bot.state !== "auth_error" || bot.agent === "claude"
          ? view.hint
          : bot.agent === "agy"
            ? t.bots.notices.agySignedOut
            : t.bots.notices.engineSignedOut(t.bots.dialog.agent.engine[bot.agent])}
        {bot.state === "auth_error" && bot.agent === "claude" && <SignInButton />}
        {bot.state === "auth_error" && bot.agent === "agy" && <AgySignInButton />}
      </Callout>,
    );
  }
  if (notices.length === 0) {
    return null;
  }
  return <div className="flex flex-col gap-2 px-5 py-3">{notices}</div>;
}
