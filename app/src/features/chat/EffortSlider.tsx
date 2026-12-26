// The slider of the effort menu: faster on the left, smarter on the right,
// a stop for each level the model takes, its own marked as recommended.

import { useT } from "../../i18n";
import type { Level } from "../../lib/engineModels";
import type { EffortChoice } from "./useEffortChoice";

export function EffortSlider({
  choice,
  shown,
  who,
  onSlide,
}: {
  choice: EffortChoice;
  /** Where the thumb is: what the owner left it on, or the agent's level. */
  shown: Level | null;
  /** The agent's name. */
  who: string;
  onSlide(level: Level): void;
}) {
  const m = useT().chat.effort;
  const { levels, recommended, model } = choice;
  const last = levels.length - 1;
  const at = (level: Level) => levels.indexOf(level);
  /** Where the "Recommended" word sits: under its stop, inside the menu. */
  const shift = (level: Level) => {
    const index = at(level);
    return index === 0 ? "-4px" : index === last ? "calc(-100% + 4px)" : "-50%";
  };
  return (
    <>
      <div className="mt-2.5 flex justify-between text-muted text-xs">
        <span>{m.faster}</span>
        <span>{m.smarter}</span>
      </div>
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={shown ? at(shown) : last / 2}
        data-unset={shown ? undefined : ""}
        aria-label={m.title}
        aria-valuetext={
          shown
            ? `${m.names[shown]}${shown === recommended ? ` (${m.recommended})` : ""}`
            : m.recommended
        }
        onChange={(event) => {
          const level = levels[Number(event.target.value)];
          if (level) {
            onSlide(level);
          }
        }}
        className="effort-slider mt-1"
      />
      {/* The stops sit under where the thumb's center goes. */}
      <div aria-hidden className={`relative mx-2 ${recommended ? "h-7" : "h-4"}`}>
        {levels.map((level, index) => (
          <span
            key={level}
            style={{ left: `${(index / last) * 100}%` }}
            className={`absolute top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${
              level === recommended ? "bg-accent" : "bg-line-strong"
            }`}
          />
        ))}
        {recommended && at(recommended) >= 0 && (
          <span
            style={{
              left: `${(at(recommended) / last) * 100}%`,
              transform: `translateX(${shift(recommended)})`,
            }}
            className="absolute top-2.5 whitespace-nowrap text-accent-text text-xs"
          >
            {m.recommended}
          </span>
        )}
      </div>
      <p className="font-medium text-ink text-sm">
        {shown ? m.names[shown] : m.recommended}
        {shown && shown === recommended && (
          <span className="font-normal text-muted">
            {" · "}
            {model ? m.recommendedFor(model) : m.recommended}
          </span>
        )}
      </p>
      <p className="text-muted text-xs">{shown ? m.hints[shown](who) : m.unknown(who)}</p>
    </>
  );
}
