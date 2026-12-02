// An agent's toy (spec 44): the shapes there are, what a toy wears when
// nobody dressed it, and what an agent wears in the end. The crew's wear
// dresses every agent without its own, and the chief always wears the
// crown, which is kept for it alone.

import type { Bot, BotShape, Crew, Wear } from "./protocol.gen";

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
] as const satisfies readonly BotShape[];

// A shape the daemon adds and the list misses fails here.
const everyShape: Exclude<BotShape, (typeof BOT_SHAPES)[number]> extends never ? true : false =
  true;
void everyShape;

/** A toy with nothing on. */
export const NO_WEAR: Wear = { hat: "none", glasses: "none", headphones: false };

/** What the agent's toy wears: its own, else its crew's, and the crown when it leads. */
export function wearOf(
  bot: Pick<Bot, "id" | "wear">,
  crew: Pick<Crew, "leadBotId" | "wear"> | undefined,
): Wear {
  const worn = bot.wear ?? crew?.wear ?? NO_WEAR;
  return crew?.leadBotId === bot.id ? { ...worn, hat: "crown" } : worn;
}

/**
 * A shape the crew uses least, picked by the bot's id, as the daemon picks
 * one for a new bot (the fake daemon's; the real one has its own hash).
 */
export function leastUsedShape(id: string, taken: readonly BotShape[]): BotShape {
  const uses = (shape: BotShape) => taken.filter((other) => other === shape).length;
  const least = Math.min(...BOT_SHAPES.map(uses));
  const free = BOT_SHAPES.filter((shape) => uses(shape) === least);
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 100003;
  return free[hash % free.length] ?? "flame";
}
