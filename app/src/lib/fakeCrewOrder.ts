// The fake daemon's crew order and folded crews (spec 15.1): kept as the
// owner arranged them, without crews that no longer exist or come twice,
// and told to every app.

import type { FakeBotloft, Handlers } from "./fake";
import type { CrewId } from "./protocol.gen";

export type OrderMethods = "crews.order" | "crews.setOrder" | "crews.folds" | "crews.setFolds";

export function crewOrderHandlers(fake: FakeBotloft): Pick<Handlers, OrderMethods> {
  let order: CrewId[] = [];
  let folds: CrewId[] = [];
  return {
    "crews.order": () => ({ crewIds: order.filter((id) => fake.crews.has(id)) }),
    "crews.setOrder": ({ crewIds }) => {
      order = [...new Set(crewIds)].filter((id) => fake.crews.has(id));
      const kept = { crewIds: order };
      fake.emit({ name: "crews.ordered", params: kept });
      return kept;
    },
    "crews.folds": () => ({ crewIds: folds.filter((id) => fake.crews.has(id)) }),
    "crews.setFolds": ({ crewIds }) => {
      folds = [...new Set(crewIds)].filter((id) => fake.crews.has(id));
      const kept = { crewIds: folds };
      fake.emit({ name: "crews.folded", params: kept });
      return kept;
    },
  };
}
