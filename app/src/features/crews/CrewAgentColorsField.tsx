// The colors of a crew's agents (spec 44.5), in the crew's dialog: the
// colors the daemon read in the logo, and a choice to paint every agent on
// save with them or with varied ones from the default palette, the way
// back after a paint the owner did not like. Either shows the agents as
// they will look. A new logo's colors are only known once it is saved, so
// then the choice says what will happen instead.

import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { paintedColors } from "../../lib/logoColors";
import { shapeOf, wearOf } from "../../lib/mascot";
import { type AgentColors, AVATAR_PALETTE, type Crew } from "../../lib/protocol.gen";
import { botsOf } from "../../store/app";
import { useApp } from "../../store/context";
import { BotAvatar } from "../bots/BotAvatar";
import type { LogoDraft } from "./CrewLogoField";

/** At most this many agents in the preview. */
const SHOWN = 7;

export function CrewAgentColorsField({
  crew,
  draft,
  paint,
  onPaint,
}: {
  crew: Crew;
  draft: LogoDraft;
  paint: AgentColors | null;
  onPaint(paint: AgentColors | null): void;
}) {
  const t = useT();
  const words = t.crews.agentColors;
  const bots = useApp(useShallow((state) => botsOf(state, crew.id)));
  if (bots.length === 0) {
    return null;
  }
  // The logo's colors: known for the saved logo, not yet for a new one.
  const saved = draft.kind === "kept" ? crew.logo : null;
  const fromLogo = saved?.palette ?? [];
  const logo = draft.kind === "new" || fromLogo.length > 0;
  const chosen = paint === "logo" && !logo ? null : paint;
  const palette = chosen === "varied" ? AVATAR_PALETTE : chosen === "logo" ? fromLogo : [];
  const painted = palette.length > 0 ? paintedColors(crew, palette, bots) : null;
  const options: { value: AgentColors | null; label: string }[] = [
    { value: null, label: words.keep },
    ...(logo ? [{ value: "logo" as const, label: words.logo }] : []),
    { value: "varied", label: words.varied },
  ];
  const hint = painted
    ? words.willPaint
    : chosen === "logo"
      ? words.willPaintNew
      : logo
        ? words.hint
        : words.hintPlain;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium text-sm">{words.title}</legend>
      {fromLogo.length > 0 && (
        <ul aria-label={words.colors} className="flex items-center gap-1.5">
          {fromLogo.map((color) => (
            <li
              key={color}
              title={color}
              className="size-5 rounded-full ring-1 ring-line-strong"
              style={{ background: color }}
            />
          ))}
        </ul>
      )}
      {saved && fromLogo.length === 0 && <p className="text-muted text-xs">{words.none}</p>}
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={chosen === option.value}
            onClick={() => onPaint(option.value)}
            className={`rounded-lg border px-2.5 py-1 text-xs ${
              chosen === option.value
                ? "border-accent bg-accent text-white"
                : "border-line-strong text-ink-soft hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        ))}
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
      <p className="text-muted text-xs">{hint}</p>
    </fieldset>
  );
}
