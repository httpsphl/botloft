// Options to decide between, side by side (spec 48.3): each with what it
// is, its pros and cons and, when the agent gave it an id, a button to
// choose it, which answers like a card's button. The agent's pick wears the
// accent and "Recommended"; the owner's choice, once made, a check.

import { Check, Minus, Plus, Star } from "lucide-react";
import { useT } from "../../i18n";
import type { CardOption } from "../../lib/protocol.gen";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { Markdown } from "../chat/Markdown";

export function DocOptions({
  items,
  disabled,
  chosen,
  still = false,
  onChoose,
}: {
  items: CardOption[];
  disabled: boolean;
  /** The id the owner chose on this version, if they did. */
  chosen: string | null;
  /** A saved page: the owner's choice shows, with no button to press. */
  still?: boolean;
  onChoose(id: string): void;
}) {
  const t = useT().documents;
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))]">
      {items.map((option, at) => {
        const picked = option.id !== undefined && option.id === chosen;
        return (
          <section
            key={option.id ?? `option-${at}`}
            aria-label={option.title}
            data-recommended={option.recommended || undefined}
            className={`flex flex-col rounded-xl border bg-canvas p-3.5 ${
              option.recommended || picked
                ? "border-accent/70 ring-1 ring-accent/30"
                : "border-line"
            }`}
          >
            <header className="flex flex-wrap items-start gap-2">
              <h4 className="min-w-0 flex-1 font-semibold text-sm leading-snug">{option.title}</h4>
              {option.recommended && (
                <Badge tone="accent" icon={Star}>
                  {t.recommended}
                </Badge>
              )}
              {still && picked && (
                <Badge tone="ok" icon={Check}>
                  {t.chosen}
                </Badge>
              )}
            </header>
            {option.text && (
              <div className="mt-1.5 text-ink-soft text-sm">
                <Markdown text={option.text} />
              </div>
            )}
            <Points label={t.pros} lines={option.pros} sign="pro" />
            <Points label={t.cons} lines={option.cons} sign="con" />
            {option.id !== undefined && !still && (
              <div className="mt-auto pt-3">
                <Button
                  size="sm"
                  variant={option.recommended ? "primary" : "secondary"}
                  {...(picked ? { icon: Check } : {})}
                  disabled={disabled}
                  aria-pressed={picked}
                  onClick={() => option.id && onChoose(option.id)}
                >
                  {t.choose}
                </Button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Points({ label, lines, sign }: { label: string; lines: string[]; sign: "pro" | "con" }) {
  if (lines.length === 0) {
    return null;
  }
  const Icon = sign === "pro" ? Plus : Minus;
  return (
    <ul aria-label={label} className="mt-2.5 flex flex-col gap-1 text-sm">
      {lines.map((line, at) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: lines have no ids and never move
          key={at}
          className="flex items-start gap-2"
        >
          <Icon
            aria-hidden
            size={14}
            strokeWidth={2.5}
            className={`mt-0.5 shrink-0 ${sign === "pro" ? "text-ok" : "text-danger"}`}
          />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}
