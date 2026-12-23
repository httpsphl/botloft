// An agent signed out of a site asks for the owner (spec 35.7). The first
// answer signs in once in a window and saves the login, so the agent goes on
// by itself now and does not ask again; a login already saved is one click.
// Signing in only in the agent's own browser stays as the other way.

import { AppWindow, Check, CircleAlert, Hand, KeyRound, LogIn } from "lucide-react";
import { useContext, useState } from "react";
import { useT } from "../../i18n";
import type { ApprovalItem, Bot, LoginRefusal, SiteLogin } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { RequestCard } from "../../ui/ChatCard";
import { attempt } from "../../ui/toast";
import { ShowBrowser } from "../browser/showBrowser";
import { RequestAnswers } from "../chat/RequestAnswers";
import { useAnswer } from "../chat/useAnswer";
import { reworded } from "./reworded";
import { covers, loginFor } from "./siteLogin";
import { useLogins } from "./useLogins";

type Way = "new" | "saved" | "expired" | "keptOut";

function wayIn(login: SiteLogin | undefined, bot: Bot, keptOut: boolean): Way {
  if (!login) {
    return "new";
  }
  if (!login.botIds.includes(bot.id)) {
    return "saved";
  }
  return keptOut ? "keptOut" : "expired";
}

export interface SignIn {
  /** The site the agent is signed out of. */
  site: string;
  /** The page to sign in on. */
  address: string;
  /** It asked again right after a login was saved: it takes no copy. */
  keptOut: boolean;
}

export function SignInRequest({
  approval,
  bot,
  task,
  signIn,
}: {
  approval: ApprovalItem;
  bot: Bot;
  task: string;
  signIn: SignIn;
}) {
  const t = useT();
  const words = t.logins.request;
  const api = useApi();
  const showBrowser = useContext(ShowBrowser);
  const { list, closed } = useLogins();
  const [working, setWorking] = useState(false);
  const [refused, setRefused] = useState<LoginRefusal | null>(null);
  const { note, setNote, busy, answer } = useAnswer(approval, {
    allow: t.chat.approval.allowFailed,
    deny: t.chat.approval.denyFailed,
  });
  const { site, address } = signIn;
  const login = loginFor(list, site);
  const way = wayIn(login, bot, signIn.keptOut);
  const inWindow = list?.window != null && covers(list.window, site);
  const missed = !inWindow && closed !== null && !closed.found && covers(closed.site, site);

  const run = async (failed: string, work: () => Promise<void>) => {
    setWorking(true);
    setRefused(null);
    await attempt(failed, work);
    setWorking(false);
  };
  // Botloft answers the request once the agent has the login.
  const open = () =>
    run(t.logins.openFailed, async () => {
      await api.call("logins.open", { address, botId: bot.id }).catch(reworded(t.logins.reasons));
    });
  const giveSaved = (saved: SiteLogin) =>
    run(t.logins.failed, async () => {
      const given = await api
        .call("logins.share", { site: saved.site, give: [bot.id], take: [] })
        .catch(reworded(t.logins.reasons));
      setRefused(given.refused[0]?.why ?? null);
    });

  const why = {
    new: words.why(bot.name),
    saved: words.saved(bot.name, site),
    expired: words.expired(bot.name, site),
    keptOut: words.keptOut(bot.name, site),
  }[way];
  const inBrowser = showBrowser && (
    <Button
      variant={way === "keptOut" ? "primary" : "secondary"}
      icon={Hand}
      onClick={() => showBrowser({ take: true })}
    >
      {way === "keptOut" ? words.inBrowser(bot.name) : words.justOnce}
    </Button>
  );

  return (
    <RequestCard
      label={t.browser.help.asks(bot.name, task)}
      icon={KeyRound}
      tone="accent"
      title={words.title(bot.name, site)}
    >
      <p className="mt-2 break-words text-sm" data-selectable>
        {task}
      </p>
      {inWindow ? (
        <p role="status" className="mt-2 flex items-start gap-2 text-sm">
          <AppWindow aria-hidden size={16} className="mt-0.5 shrink-0 text-work" />
          {words.inWindow(bot.name, site)}
        </p>
      ) : (
        <p className="mt-1.5 max-w-[65ch] text-ink-soft text-sm leading-relaxed">{why}</p>
      )}
      {(missed || refused) && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-sm text-warn">
          <CircleAlert aria-hidden size={16} className="mt-0.5 shrink-0" />
          {refused ? t.logins.refusals[refused] : words.nothing(site)}
        </p>
      )}
      <RequestAnswers
        bot={bot.name}
        deny={t.browser.help.wontDo}
        busy={busy}
        note={note}
        onNote={setNote}
        onDeny={() => answer(false)}
      >
        {way === "saved" && login ? (
          <Button
            variant="primary"
            icon={KeyRound}
            disabled={working || inWindow}
            onClick={() => void giveSaved(login)}
          >
            {working ? t.logins.giving : words.useSaved}
          </Button>
        ) : (
          way !== "keptOut" && (
            <Button
              variant="primary"
              icon={LogIn}
              disabled={working || inWindow}
              onClick={() => void open()}
            >
              {way === "expired" ? t.logins.again : words.signIn}
            </Button>
          )
        )}
        {inBrowser || (
          <Button
            variant={way === "keptOut" ? "primary" : "secondary"}
            icon={Check}
            disabled={busy}
            onClick={() => answer(true)}
          >
            {t.browser.help.done}
          </Button>
        )}
      </RequestAnswers>
    </RequestCard>
  );
}
