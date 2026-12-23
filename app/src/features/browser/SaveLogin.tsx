// In the browser panel: signing in to the page's site once, in a window,
// and keeping the login for this agent and any other (spec 35.7), instead
// of signing in here again each time the site forgets the agent.

import { LogIn } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { reworded } from "../logins/reworded";
import { useLogins } from "../logins/useLogins";

export function SaveLoginButton({ bot, url }: { bot: Bot; url: string }) {
  const t = useT();
  const api = useApi();
  const { list } = useLogins();
  const [busy, setBusy] = useState(false);
  const waiting = list?.window != null;
  const open = async () => {
    setBusy(true);
    await attempt(t.logins.openFailed, () =>
      api.call("logins.open", { address: url, botId: bot.id }).catch(reworded(t.logins.reasons)),
    );
    setBusy(false);
  };
  return (
    <Button size="sm" icon={LogIn} disabled={busy || waiting} onClick={() => void open()}>
      {waiting ? t.browser.saveLogin.waiting : t.browser.saveLogin.open}
    </Button>
  );
}

/**
 * `url` when the login to its site can be saved: not a file or a blank page,
 * and with someone at the screen where Botloft runs, for the window.
 */
export function useSaveable(url: string | null): string | null {
  const onServer = useApp((state) => state.system?.server ?? false);
  return !onServer && url !== null && /^https?:/i.test(url) ? url : null;
}
