// The welcome in the chat of a main assistant that never talked (spec 49.2):
// the daemon's `welcome` notice, drawn here. Choosing a name gives it to the
// assistant and asks it for its first words.

import { currentLocale, useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { useArrival } from "../../ui/motion";
import { attempt } from "../../ui/toast";
import { Starters } from "../ideas/Starters";
import { WelcomeBody } from "./WelcomeBody";

/** The owner's first name from the account's, for the greeting. */
export function firstName(full: string | undefined): string {
  return full?.trim().split(/\s+/)[0] ?? "";
}

export function WelcomeCard({
  bot,
  open,
  at = 0,
}: {
  bot: Bot;
  /** Nothing came after it yet: the owner can still choose the name. */
  open: boolean;
  at?: number;
}) {
  const failed = useT().assistants.welcome.failed;
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const owner = useApp((state) => firstName(state.system?.account?.name));
  const openPage = useApp((state) => state.openPage);
  const openSettingsPart = useApp((state) => state.openSettingsPart);
  const arrival = useArrival(at);
  return (
    <li
      className={`mx-auto w-full max-w-2xl rounded-2xl border border-line bg-panel px-4 py-3.5 ${arrival}`}
    >
      <WelcomeBody
        name={bot.name}
        owner={owner}
        open={open}
        onName={(name) =>
          attempt(failed, async () =>
            putBot(
              await api.call("assistants.meet", {
                botId: bot.id,
                name,
                language: currentLocale(),
              }),
            ),
          )
        }
        onTools={() => {
          openPage("settings");
          openSettingsPart("tools");
        }}
      />
      {/* The welcome keeps this chat from being empty, so the ideas live here (spec 49.3). */}
      {open && <Starters bot={bot} />}
    </li>
  );
}
