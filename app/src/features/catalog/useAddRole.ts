import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot, BotTemplate, Crew } from "../../lib/protocol.gen";
import { botsOf } from "../../store/app";
import { assistantList } from "../../store/assistants";
import { useApi, useApp } from "../../store/context";
import { attempt } from "../../ui/toast";
import { roleText } from "./roleText";

/** `name`, or `name 2`, `name 3`... when the crew already has a bot called so. */
export function freeName(name: string, bots: Bot[]): string {
  const taken = new Set(bots.map((bot) => bot.name.trim().toLowerCase()));
  let candidate = name;
  for (let number = 2; taken.has(candidate.toLowerCase()); number += 1) {
    candidate = `${name} ${number}`;
  }
  return candidate;
}

/**
 * Adds a role to `crew` as a bot (`catalog.add`), or as an assistant with
 * no crew when it is `null` (spec 46.3), with the name and role in the
 * owner's language. `added` is the last bot each role made there while the
 * screen was open, so its card can say so.
 */
export function useAddRole(crew: Crew | null) {
  const t = useT();
  const api = useApi();
  const putBot = useApp((state) => state.putBot);
  const bots = useApp(
    useShallow((state) => (crew ? botsOf(state, crew.id) : assistantList(state))),
  );
  // By place too: the owner may change where roles go (spec 15.1).
  const [made, setMade] = useState<Record<string, Record<string, Bot>>>({});
  const place = crew?.id ?? "";
  const [busy, setBusy] = useState<string | null>(null);

  const add = async (template: BotTemplate) => {
    const text = roleText(t, template);
    setBusy(template.id);
    await attempt(t.catalog.failed.add, async () => {
      const bot = await api.call("catalog.add", {
        ...(crew && { crewId: crew.id }),
        templateId: template.id,
        name: freeName(text.name, bots),
        role: text.role,
      });
      putBot(bot);
      setMade((prev) => ({ ...prev, [place]: { ...prev[place], [template.id]: bot } }));
    });
    setBusy(null);
  };

  return { add, added: made[place] ?? {}, busy };
}
