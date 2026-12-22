// A new model (spec 53.5), of Claude, Codex or Antigravity (spec 53.8), above
// the content: the agents stay on the version they are on until the owner
// moves them all, picks who moves or leaves them. One model at a time.

import { useState } from "react";
import { useT } from "../../i18n";
import { modelName } from "../../lib/models";
import type { Bot, BotId, ModelNews as News } from "../../lib/protocol.gen";
import { makerBot } from "../../store/app";
import { useApi, useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { attempt } from "../../ui/toast";
import { useShownMaker } from "../maker/useShownMaker";
import { ModelNewsDialog } from "./ModelNewsDialog";

const NO_NEWS: News[] = [];

export function ModelNews() {
  const all = useApp((state) => state.models?.news ?? NO_NEWS);
  const bots = useApp((state) => state.bots);
  const maker = useApp(makerBot);
  const makerShown = useShownMaker() !== null;
  // An agent that is gone, or a Maker the owner does not see, is not named.
  const seen = (botId: BotId) => bots[botId] !== undefined && (makerShown || botId !== maker?.id);
  const news = all.find((each) => each.bots.some(({ botId }) => seen(botId)));
  if (!news) {
    return null;
  }
  const here = news.bots.flatMap(({ botId, from, fromName }) => {
    const bot = seen(botId) ? bots[botId] : undefined;
    return bot ? [{ bot, from: fromName ?? modelName(from) }] : [];
  });
  // A new one starts afresh, without the dialog of the one before.
  return <Notice key={`${news.agent}:${news.id}`} news={news} here={here} />;
}

/** `from` is the name of the version each agent is on. */
function Notice({ news, here }: { news: News; here: { bot: Bot; from: string }[] }) {
  const n = useT().models.news;
  const api = useApi();
  const putModels = useApp((state) => state.putModels);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [first] = here;
  if (!first) {
    return null;
  }
  const answer = async (botIds: BotId[]) => {
    setBusy(true);
    const done = await attempt(n.failed, async () => {
      putModels(await api.call("models.answer", { agent: news.agent, id: news.id, botIds }));
    });
    setBusy(false);
    return done;
  };
  const model = news.name ?? modelName(news.id);
  const alone = here.length === 1;
  const { from } = first;
  // The Maker too, when it is out of sight.
  const everyone = news.bots.map(({ botId }) => botId);
  return (
    <div className="border-line border-b p-3">
      <Callout title={news.newer ? n.arrived(model) : n.newDefault(model)}>
        {alone
          ? n.one(first.bot.name, from)
          : here.every((each) => each.from === from)
            ? n.same(here.length, from)
            : n.mixed(here.length)}
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void answer(everyone)}>
            {alone ? n.moveOne(first.bot.name) : n.moveAll}
          </Button>
          {!alone && (
            <Button size="sm" disabled={busy} onClick={() => setChoosing(true)}>
              {n.choose}
            </Button>
          )}
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void answer([])}>
            {n.stay}
          </Button>
        </div>
      </Callout>
      {choosing && (
        <ModelNewsDialog
          model={model}
          agents={here}
          busy={busy}
          onAnswer={async (botIds) => {
            if (await answer(botIds)) {
              setChoosing(false);
            }
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </div>
  );
}
