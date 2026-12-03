// The shape of an agent the owner creates or edits (spec 44.2): every shape
// but the star, which is the chief's while it leads. An agent a chief or the
// Maker creates gets the shape of its work instead, from the daemon.

import { useT } from "../../i18n";
import { BOT_SHAPES, NO_WEAR } from "../../lib/mascot";
import type { BotShape } from "../../lib/protocol.gen";
import { BotAvatar } from "./BotAvatar";

/** The shapes the owner picks from. */
export const PICKED_SHAPES: BotShape[] = BOT_SHAPES.filter((shape) => shape !== "star");

export function ShapePicker({
  value,
  color,
  onChange,
}: {
  value: BotShape;
  /** The color the agent will have, so each shape shows in it. */
  color: string;
  onChange(shape: BotShape): void;
}) {
  const t = useT();
  const words = t.bots.wear;
  return (
    <fieldset className="flex flex-col items-center gap-1.5">
      <legend className="mb-1.5 w-full text-center text-muted text-xs">{words.shape}</legend>
      <div className="flex flex-wrap justify-center gap-1.5">
        {PICKED_SHAPES.map((shape) => (
          <button
            key={shape}
            type="button"
            aria-label={words.shapes[shape]}
            title={words.shapes[shape]}
            aria-pressed={value === shape}
            onClick={() => onChange(shape)}
            className={`rounded-lg p-0.5 ${value === shape ? "ring-2 ring-accent" : ""}`}
          >
            {/* Made again for each color, as the preview is: a toy given a new
                color in place takes it on only as it moves. */}
            <BotAvatar key={color} color={color} size={26} shape={shape} wear={NO_WEAR} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
