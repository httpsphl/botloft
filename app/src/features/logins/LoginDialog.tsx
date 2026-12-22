// One site login, opened from Settings > Logins (spec 35.4): who may use
// it, an agent per switch crew by crew, signing in again, and removing it.

import { LoaderCircle, LogIn, Trash2 } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { fromNow } from "../../lib/format";
import type { Bot, SiteLogin } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Dialog } from "../../ui/Dialog";
import { attempt } from "../../ui/toast";
import { AgentSwitches } from "../connections/AgentSwitches";
import { reworded } from "./reworded";
import { SiteTile } from "./SiteTile";
import { useLoginShare } from "./useLoginShare";

export function LoginDialog({
  login,
  onShared,
  onClose,
}: {
  login: SiteLogin;
  /** The login after a change of who has it. */
  onShared(login: SiteLogin): void;
  onClose(): void;
}) {
  const t = useT().logins;
  const api = useApi();
  const bots = useApp(
    useShallow((state) => Object.values(state.bots).filter((bot) => bot.archivedAt === null)),
  );
  const [removing, setRemoving] = useState(false);
  const site = login.site;
  const share = useLoginShare(login, onShared);
  const note = (bot: Bot) => {
    const refused = share.refused(bot.id);
    if (share.changing(bot.id)) {
      return (
        <span role="status" className="flex items-center gap-1.5 text-muted text-xs">
          <LoaderCircle aria-hidden size={12} className="shrink-0 animate-spin" />
          {share.uses(bot.id) ? t.giving : t.taking}
        </span>
      );
    }
    return (
      refused && (
        <span role="alert" className="text-warn text-xs leading-relaxed">
          {t.refusals[refused]}
        </span>
      )
    );
  };

  return (
    <Dialog
      title={site}
      onClose={onClose}
      footer={
        <>
          <Button
            icon={LogIn}
            onClick={() =>
              attempt(t.openFailed, async () => {
                await api.call("logins.open", { address: site }).catch(reworded(t.reasons));
                onClose();
              })
            }
          >
            {t.again}
          </Button>
          <Button variant="danger" icon={Trash2} onClick={() => setRemoving(true)}>
            {t.remove}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <SiteTile site={site} size={48} />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-muted text-xs">{t.signedAt(fromNow(login.signedAt))}</p>
            <p className="text-ink-soft text-sm leading-relaxed">{t.warning}</p>
          </div>
        </div>
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold text-sm">{t.who}</h3>
          <AgentSwitches
            bots={bots}
            uses={(bot) => share.uses(bot.id)}
            onChange={(bot, on) => share.set(bot.id, on)}
            label={(bot) => t.canUse(bot.name)}
            note={note}
            empty={t.noAgents}
          />
        </section>
      </div>
      {removing && (
        <Confirm
          title={t.removing.title(site)}
          confirmLabel={t.removing.confirm}
          onClose={() => setRemoving(false)}
          onConfirm={() =>
            attempt(t.removeFailed, async () => {
              await api.call("logins.remove", { site }).catch(reworded(t.reasons));
              onClose();
            })
          }
        >
          {t.removing.text}
        </Confirm>
      )}
    </Dialog>
  );
}
