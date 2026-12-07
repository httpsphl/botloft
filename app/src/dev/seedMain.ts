// Dev only: the preview's main assistant (spec 49.1), so the home, the list
// and its chat show as they do for an owner who chose one.

import type { FakeBotloft } from "../lib/fake";
import { seedNews } from "./seedNews";
import { seedTrackers } from "./seedTrackers";

export function seedMain(fake: FakeBotloft): void {
  void fake
    .call("bots.create", {
      name: "Nina",
      role: "My day, my bills and my reminders",
      instructions: "",
      // Botloft's spark, as the daemon makes it (spec 49.1).
      color: "#FFFFFF",
    })
    .then(async (bot) => {
      await fake.call("assistants.setMain", { botId: bot.id });
      seedTrackers(fake, bot.id);
      await seedNews(fake, bot.id);
    });
}
