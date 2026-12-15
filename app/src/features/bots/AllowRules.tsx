// What the bot may do without asking (spec 10.1), in its details: each
// "Allow always" the owner gave, with a button that makes the bot ask again.

import { useEffect } from "react";
import { useT } from "../../i18n";
import type { AllowRule, Bot } from "../../lib/protocol.gen";
import { isGone, noneOn } from "../../lib/rpcErrors";
import { type Read, useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { LoadError } from "../../ui/LoadError";
import { RuleRow } from "../permissions/rows";

/** The bot's rules, read when shown and kept current by `bot.rules`. */
function useAllowRules(botId: Bot["id"]): Read<AllowRule[]> {
  const api = useApi();
  // A Botloft from before the rules, or an agent just removed, has none.
  const read = useRead(() => api.call("rules.list", { botId }), [api, botId], {
    none: noneOn<AllowRule[]>([], isGone),
  });
  const { set } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "bot.rules" && event.params.botId === botId) {
          set(event.params.rules);
        }
      }),
    [api, botId, set],
  );
  return read;
}

export function AllowRules({ bot }: { bot: Bot }) {
  const words = useT().bots.details;
  const { value: rules, error, retry } = useAllowRules(bot.id);
  return (
    <div>
      <dt className="text-muted text-xs">{words.always}</dt>
      <dd className="mt-1">
        {rules === null && error !== null && (
          <LoadError title={words.alwaysFailed} error={error} onRetry={retry} />
        )}
        {rules !== null && rules.length === 0 && (
          <p className="text-ink-soft text-xs leading-relaxed">{words.alwaysNone(bot.name)}</p>
        )}
        {rules !== null && rules.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {rules.map((rule) => (
              <RuleRow key={rule.id} rule={rule} />
            ))}
          </ul>
        )}
      </dd>
    </div>
  );
}
