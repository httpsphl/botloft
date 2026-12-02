// The agents' colors from their crew's logo (spec 44.5), by the daemon's
// rule (mascot/colors.rs): an agent gets a logo color no agent of its
// shape has, the one the fewest agents of its shape have first, then the
// fewest of all, then the palette's order. The fake daemon gives new
// agents theirs with it, and the crew's dialog shows what painting the
// crew with its logo's colors, or varied ones, will do.

import { shapeOf } from "./mascot";
import { AVATAR_PALETTE, type Bot, type BotShape, type Crew } from "./protocol.gen";

type Placed = { shape: BotShape; color: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The logo color for an agent of `shape` among `others`, and how many of its shape have it. */
function pick(
  palette: readonly string[],
  shape: BotShape,
  others: readonly Placed[],
): { color: string; alike: number } | null {
  let best: { color: string; alike: number; all: number } | null = null;
  for (const color of palette) {
    const alike = others.filter((other) => other.shape === shape && same(other.color, color));
    const all = others.filter((other) => same(other.color, color)).length;
    if (!best || alike.length < best.alike || (alike.length === best.alike && all < best.all)) {
      best = { color, alike: alike.length, all };
    }
  }
  return best && { color: best.color, alike: best.alike };
}

/** A new agent's color from its crew's logo, or `null` for the default palette's next. */
export function logoColorFor(
  crew: Pick<Crew, "logo">,
  shape: BotShape,
  bots: readonly Pick<Bot, "id" | "shape" | "color">[],
  lead: string | null,
): string | null {
  const palette = crew.logo?.palette ?? [];
  const others = bots.map((bot) => ({
    shape: shapeOf(bot, { leadBotId: lead }),
    color: bot.color,
  }));
  const found = pick(palette, shape, others);
  return found && found.alike === 0 ? found.color : null;
}

/**
 * The color each agent gets when the crew is painted with `palette` (the
 * logo's, or the default one for varied colors), oldest first: from the
 * default palette when `palette` has no color its shape lacks, never a twin's.
 */
export function paintedColors(
  crew: Pick<Crew, "leadBotId">,
  palette: readonly string[],
  bots: readonly Pick<Bot, "id" | "shape" | "color" | "createdAt">[],
): Map<string, string> {
  const given: Placed[] = [];
  const colors = new Map<string, string>();
  for (const bot of [...bots].sort((a, b) => a.createdAt - b.createdAt)) {
    const shape = shapeOf(bot, crew);
    const found = pick(palette, shape, given);
    const general = found?.alike ? pick(AVATAR_PALETTE, shape, given) : null;
    const color = (general?.alike === 0 ? general : found)?.color ?? bot.color;
    given.push({ shape, color });
    colors.set(bot.id, color);
  }
  return colors;
}
