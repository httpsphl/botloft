// The preview's links between crews (spec 10.4): two more crews, a crew
// that talks to another, two that talk both ways with files one way, and
// one agent linked on its own, so the Connections page shows every kind of
// line.

import type { FakeBotloft } from "../lib/fake";
import type { BotId, CrewId } from "../lib/protocol.gen";

const DAY = 86_400_000;

export function seedLinks(
  fake: FakeBotloft,
  ids: { research: CrewId; ops: CrewId; scout: BotId },
): void {
  const blog = fake.addCrew("Blog");
  fake.addBot(blog.id, "Editor", "Edits the posts and plans the week");
  fake.addBot(blog.id, "Illustrator", "Draws the cover of each post");
  const finance = fake.addCrew("Finance");
  fake.addBot(finance.id, "Bookkeeper", "Keeps the receipts in order");
  const crew = (crewId: CrewId) => ({ kind: "crew" as const, crewId });
  fake.links.add(crew(ids.research), crew(blog.id), { talk: true }, 20 * DAY);
  fake.links.add(crew(ids.ops), crew(ids.research), { talk: true, read: true }, 40 * DAY);
  fake.links.add(crew(ids.research), crew(ids.ops), { talk: true }, 10 * DAY);
  fake.links.add({ kind: "bot", botId: ids.scout }, crew(finance.id), { talk: true }, 2 * DAY);
}
