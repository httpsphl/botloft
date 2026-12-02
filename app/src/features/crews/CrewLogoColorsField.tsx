// The crew's logo colors for its agents (spec 44.5), in the crew's dialog:
// the colors the daemon read in the logo and, switched on, the crew's
// agents as they will look painted with them once the dialog is saved. A
// new logo's colors are only known once it is saved, so then the switch
// says what will happen instead.

import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { paintedColors } from "../../lib/logoColors";
import { shapeOf, wearOf } from "../../lib/mascot";
import type { Crew } from "../../lib/protocol.gen";
import { botsOf } from "../../store/app";
import { useApp } from "../../store/context";
import { BotAvatar } from "../bots/BotAvatar";
import type { LogoDraft } from "./CrewLogoField";

/** At most this many agents in the preview. */
const SHOWN = 7;

export function CrewLogoColorsField({
  crew,
  draft,
  paint,
  onPaint,
}: {
  crew: Crew;
  draft: LogoDraft;
  paint: boolean;
  onPaint(paint: boolean): void;
}) {
  const t = useT();
  const words = t.crews.logoColors;
  const bots = useApp(useShallow((state) => botsOf(state, crew.id)));
  const known = draft.kind === "kept";
  if (bots.length === 0 || draft.kind === "removed" || (known && !crew.logo)) {
    return null;
  }
  const palette = known ? (crew.logo?.palette ?? []) : null;
  if (palette?.length === 0) {
    return <p className="text-muted text-xs">{words.none}</p>;
  }
  const painted = palette && paint ? paintedColors(crew, palette, bots) : null;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium text-sm">{words.title}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {palette && (
          <ul aria-label={words.colors} className="flex items-center gap-1.5">
            {palette.map((color) => (
              <li
                key={color}
                title={color}
                className="size-5 rounded-full ring-1 ring-line-strong"
                style={{ background: color }}
              />
            ))}
          </ul>
        )}
        <button
          type="button"
          aria-pressed={paint}
          onClick={() => onPaint(!paint)}
          className={`rounded-lg border px-2.5 py-1 text-xs ${
            paint
              ? "border-accent bg-accent text-white"
              : "border-line-strong text-ink-soft hover:text-ink"
          }`}
        >
          {words.paint}
        </button>
      </div>
      {painted && (
        <div className="flex flex-wrap items-end gap-2" aria-hidden>
          {bots.slice(0, SHOWN).map((bot) => (
            <BotAvatar
              key={bot.id}
              color={painted.get(bot.id) ?? bot.color}
              size={32}
              shape={shapeOf(bot, crew)}
              wear={wearOf(bot, crew)}
            />
          ))}
        </div>
      )}
      <p className="text-muted text-xs">
        {paint ? (palette ? words.willPaint : words.willPaintNew) : words.hint}
      </p>
    </fieldset>
  );
}
