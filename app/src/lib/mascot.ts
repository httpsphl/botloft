// An agent's toy (spec 44): the shapes there are, what a toy wears when
// nobody dressed it, and what an agent looks like in the end. Its shape says
// what it does, given by the daemon; the chief of a crew is the star while
// it leads. The crew's wear dresses every agent without its own, and the
// chief always wears the crown, which is kept for it alone.

import type { Bot, BotShape, BotTemplateCategory, Crew, Wear } from "./protocol.gen";

/** Every shape, in the order the app offers them, as the daemon has them. */
export const BOT_SHAPES = [
  "flame",
  "circle",
  "clover",
  "flower",
  "star",
  "ghost",
  "square",
  "drop",
  "cloud",
  "pill",
  "hexagon",
  "triangle",
  "blob",
  "cat",
  "pebble",
  "puddle",
] as const satisfies readonly BotShape[];

// A shape the daemon adds and the list misses fails here.
const everyShape: Exclude<BotShape, (typeof BOT_SHAPES)[number]> extends never ? true : false =
  true;
void everyShape;

/** A toy with nothing on. */
export const NO_WEAR: Wear = { hat: "none", glasses: "none", headphones: false };

/** The agent's shape: the star while it leads its crew, else the one its role gave it. */
export function shapeOf(
  bot: Pick<Bot, "id" | "shape">,
  crew: Pick<Crew, "leadBotId"> | undefined,
): BotShape {
  return crew?.leadBotId === bot.id ? "star" : bot.shape;
}

/** The shape each kind of work gives an agent, as the daemon gives it (`mascot/role.rs`). */
export const SHAPE_OF_CATEGORY: Record<BotTemplateCategory, BotShape> = {
  code: "square",
  design: "flower",
  content: "drop",
  research: "circle",
  product: "pill",
  marketing: "cloud",
  business: "triangle",
  finance: "hexagon",
  people: "blob",
  learning: "clover",
  security: "ghost",
  health: "puddle",
  games: "cat",
  legal: "pebble",
};

/** What the agent's toy wears: its own, else its crew's, and the crown when it leads. */
export function wearOf(
  bot: Pick<Bot, "id" | "wear">,
  crew: Pick<Crew, "leadBotId" | "wear"> | undefined,
): Wear {
  const worn = bot.wear ?? crew?.wear ?? NO_WEAR;
  return crew?.leadBotId === bot.id ? { ...worn, hat: "crown" } : worn;
}

/**
 * A shape the crew uses least, picked by the bot's id: what the fake daemon
 * gives a new bot, so its crews look varied (the daemon gives the shape of
 * the bot's work, spec 44.2), and the shape of a bot the store has not got.
 */
export function leastUsedShape(id: string, taken: readonly BotShape[]): BotShape {
  // The star is the chief's: no bot gets it for what it does.
  const shapes = BOT_SHAPES.filter((shape) => shape !== "star");
  const uses = (shape: BotShape) => taken.filter((other) => other === shape).length;
  const least = Math.min(...shapes.map(uses));
  const free = shapes.filter((shape) => uses(shape) === least);
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 100003;
  return free[hash % free.length] ?? "flame";
}
