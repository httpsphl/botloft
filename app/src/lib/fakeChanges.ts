// The fake daemon's Overview changes (spec 33.5), actions (33.11) and claude.ai connectors
// (spec 34): the real one reads git and asks Claude Code; here a test or
// the preview puts in what each agent's folders hold and what the account has.

import type { Handlers } from "./fake";
import type { BotId, ConnectorList, OutsideAction, OverviewChanges } from "./protocol.gen";

export class FakeChanges {
  /** What `overview.changes` answers for each agent; nothing by default. */
  readonly byBot = new Map<BotId, OverviewChanges>();
  /** How many times each agent's changes were asked for. */
  readonly asked = new Map<BotId, number>();
  /** What `overview.actions` answers for each agent (spec 33.11); none by default. */
  readonly actions = new Map<BotId, OutsideAction[]>();

  /** What `connectors.list` answers: the owner's claude.ai connectors. */
  connectors: ConnectorList = { connectors: [], checkedAt: 0 };
  /** What a new look finds, when it differs from `connectors`. */
  lookedAgain: ConnectorList | null = null;
  /** How many times the connectors were looked for again. */
  looks = 0;

  handlers(): Pick<Handlers, "overview.changes" | "overview.actions" | "connectors.list"> {
    return {
      "connectors.list": ({ refresh }) => {
        if (refresh) {
          this.looks += 1;
          this.connectors = this.lookedAgain ?? this.connectors;
        }
        return this.connectors;
      },
      "overview.changes": ({ botId }) => {
        this.asked.set(botId, (this.asked.get(botId) ?? 0) + 1);
        return this.byBot.get(botId) ?? { repos: [], events: [], prs: [], github: null };
      },
      "overview.actions": ({ botId }) => ({ actions: this.actions.get(botId) ?? [] }),
    };
  }
}
