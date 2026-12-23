// Who has a site login, as the owner's clicks have it (spec 35.4). A copy
// opens an agent's browser and takes seconds, so the switch turns at the
// click; the changes go out one at a time, and what was clicked meanwhile
// goes together in the next one.

import { useRef, useState } from "react";
import { useT } from "../../i18n";
import type { LoginRefusal, SiteLogin } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { attempt } from "../../ui/toast";
import { reworded } from "./reworded";

export interface LoginShare {
  /** What the switch shows: the last click, or who has it. */
  uses(botId: string): boolean;
  /** The click is still on its way to the agent's browser. */
  changing(botId: string): boolean;
  /** Why the last click on this agent did not work. */
  refused(botId: string): LoginRefusal | undefined;
  set(botId: string, on: boolean): void;
}

/** `onShared` gets the login as each answer has it. */
export function useLoginShare(login: SiteLogin, onShared: (login: SiteLogin) => void): LoginShare {
  const api = useApi();
  const t = useT().logins;
  const [clicks, setClicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [refusals, setRefusals] = useState<ReadonlyMap<string, LoginRefusal>>(new Map());
  // The clicks not answered yet, read by the loop below between two calls.
  const asked = useRef(new Map<string, boolean>());
  const sending = useRef(false);
  const site = login.site;

  const send = async () => {
    sending.current = true;
    while (asked.current.size > 0) {
      const sent = [...asked.current];
      const agents = (on: boolean) => sent.filter(([, to]) => to === on).map(([id]) => id);
      await attempt(t.failed, async () => {
        const answer = await api
          .call("logins.share", { site, give: agents(true), take: agents(false) })
          .catch(reworded(t.reasons));
        onShared(answer.login);
        setRefusals((before) => {
          const after = new Map(before);
          for (const { botId, why } of answer.refused) {
            after.set(botId, why);
          }
          return after;
        });
      });
      for (const [id, to] of sent) {
        // Clicked again meanwhile: that click goes in the next round.
        if (asked.current.get(id) === to) {
          asked.current.delete(id);
        }
      }
      setClicks(new Map(asked.current));
    }
    sending.current = false;
  };

  return {
    uses: (botId) => clicks.get(botId) ?? login.botIds.includes(botId),
    changing: (botId) => {
      const to = clicks.get(botId);
      return to !== undefined && to !== login.botIds.includes(botId);
    },
    refused: (botId) => refusals.get(botId),
    set: (botId, on) => {
      asked.current.set(botId, on);
      setClicks(new Map(asked.current));
      setRefusals((before) => {
        const after = new Map(before);
        after.delete(botId);
        return after;
      });
      if (!sending.current) {
        void send();
      }
    },
  };
}
