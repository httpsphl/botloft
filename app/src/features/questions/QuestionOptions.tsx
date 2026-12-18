// The ready answers of a question, one under the other, each a click (spec
// 23.6): what it is, and under it what happens if picked. The one the agent
// would pick comes first, with a star.

import { Star } from "lucide-react";
import { useT } from "../../i18n";
import { Badge } from "../../ui/Badge";

/** Longest part before the colon read as the option's name. */
const NAME_MAX = 60;

/** "Send it: she gets it today" as its name and what it means. */
function parts(option: string): [string, string] {
  const at = option.indexOf(": ");
  return at > 0 && at <= NAME_MAX ? [option.slice(0, at), option.slice(at + 2)] : [option, ""];
}

export function QuestionOptions({
  label,
  options,
  recommended,
  by,
  disabled,
  onPick,
}: {
  /** What a screen reader calls the group. */
  label: string;
  options: string[];
  /** One of `options`: what the agent would pick. */
  recommended?: string | undefined;
  /** The agent's name. */
  by: string;
  disabled: boolean;
  onPick(option: string): void;
}) {
  const q = useT().questions.card;
  const first = options.filter((option) => option === recommended);
  const rest = options.filter((option) => option !== recommended);
  return (
    <fieldset aria-label={label} className="flex max-w-xl flex-col gap-1.5">
      {[...first, ...rest].map((option) => {
        const [name, meaning] = parts(option);
        const pick = option === recommended;
        return (
          <button
            key={option}
            type="button"
            disabled={disabled}
            aria-label={pick ? `${option} (${q.recommended})` : option}
            title={pick ? q.recommendedBy(by) : undefined}
            onClick={() => onPick(option)}
            className="flex w-full items-center gap-3 rounded-xl border border-line-strong bg-panel px-3.5 py-2 text-left text-sm transition-[background-color,border-color,transform] duration-150 hover:border-muted hover:bg-sunken active:scale-[0.99] disabled:pointer-events-none disabled:opacity-45"
          >
            <span className="min-w-0 flex-1">
              <span className="font-medium">{name}</span>
              {meaning && <span className="block text-muted text-xs leading-snug">{meaning}</span>}
            </span>
            {pick && (
              <Badge tone="accent" icon={Star}>
                {q.recommended}
              </Badge>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}
