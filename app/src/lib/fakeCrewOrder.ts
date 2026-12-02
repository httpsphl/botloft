// The fake daemon's crew order (spec 15.1): kept as the owner arranged it,
// without crews that no longer exist or come twice, and told to every app.

import type { FakeBotloft, Handlers } from "./fake";
import type { CrewId } from "./protocol.gen";

export type OrderMethods = "crews.order" | "crews.setOrder";

export function crewOrderHandlers(fake: FakeBotloft): Pick<Handlers, OrderMethods> {
  let order: CrewId[] = [];
  return {
    "crews.order": () => ({ crewIds: order.filter((id) => fake.crews.has(id)) }),
    "crews.setOrder": ({ crewIds }) => {
      order = [...new Set(crewIds)].filter((id) => fake.crews.has(id));
      const kept = { crewIds: order };
      fake.emit({ name: "crews.ordered", params: kept });
      return kept;
    },
  };
}
