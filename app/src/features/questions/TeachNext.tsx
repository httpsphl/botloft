// Teaching an agent with the answer (spec 23.11): a tick says it should not
// ask this again, and a line, if the owner wants, what it needs to know. The
// agent keeps both in its memory and settles the same thing by itself.

import { useId } from "react";
import { useT } from "../../i18n";
import { NoteInput } from "../../ui/ChatCard";

/** As long as the daemon takes (`QUESTION_LESSON_MAX_CHARS`). */
const LESSON_MAX = 500;

export function TeachNext({
  bot,
  lesson,
  disabled,
  onChange,
  onEnter,
}: {
  bot: string;
  /** What to teach; `null` while the owner teaches nothing. */
  lesson: string | null;
  disabled: boolean;
  onChange(lesson: string | null): void;
  onEnter(): void;
}) {
  const q = useT().questions.card;
  const id = useId();
  const hint = useId();
  return (
    <div className="mt-2.5">
      <label htmlFor={id} className="flex w-fit items-center gap-2 text-ink-soft text-sm">
        <input
          id={id}
          type="checkbox"
          checked={lesson !== null}
          disabled={disabled}
          aria-describedby={lesson === null ? undefined : hint}
          onChange={(event) => onChange(event.target.checked ? "" : null)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        {q.teach}
      </label>
      {lesson !== null && (
        <div className="animate-rise">
          <NoteInput
            label={q.lessonLabel(bot)}
            value={lesson}
            placeholder={q.lessonPlaceholder}
            onChange={(value) => onChange(value.slice(0, LESSON_MAX))}
            onEnter={onEnter}
            onEscape={() => onChange(null)}
          />
          <p id={hint} className="mt-1.5 text-muted text-xs">
            {q.teachHint(bot)}
          </p>
        </div>
      )}
    </div>
  );
}
