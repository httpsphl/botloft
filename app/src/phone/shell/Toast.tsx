// A word at the top when a request or a question arrives while the owner is
// somewhere other than the Home (spec 28.7); a tap takes them to it.

import { Hand } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { PhoneState } from "../phoneApi";

/** How long the word stays. */
const SHOW_MS = 5000;

export function RequestToast({
  state,
  away,
  go,
}: {
  state: Pick<PhoneState, "approvals" | "questions">;
  /** The Home is not in front, so the request would go unseen. */
  away: boolean;
  /** Takes the owner to the Home. */
  go(): void;
}) {
  const t = useT().phone.shell;
  const ids = [
    ...state.approvals.map((card) => [card.approvalId, card.bot.name] as const),
    ...state.questions.map((card) => [card.questionId, card.bot.name] as const),
  ];
  const known = useRef<Set<string> | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const key = ids.map(([id]) => id).join(" ");

  // biome-ignore lint/correctness/useExhaustiveDependencies: the ids are the key
  useEffect(() => {
    const before = known.current;
    known.current = new Set(ids.map(([id]) => id));
    // What was there when the page opened is not news.
    if (!before) {
      return;
    }
    const fresh = ids.find(([id]) => !before.has(id));
    if (fresh && away) {
      setWho(fresh[1]);
    }
  }, [key]);

  useEffect(() => {
    if (!away) {
      setWho(null);
    }
  }, [away]);

  useEffect(() => {
    if (who === null) {
      return;
    }
    const timer = setTimeout(() => setWho(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [who]);

  if (who === null) {
    return null;
  }
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-50 flex justify-center px-4"
    >
      <button
        type="button"
        onClick={() => {
          setWho(null);
          go();
        }}
        className="phone-toast pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-2 text-left text-canvas shadow-lift"
      >
        <Hand aria-hidden size={18} className="flex-none" />
        <span className="min-w-0 flex-1 truncate font-medium">{t.needsYou(who)}</span>
        <span className="flex-none text-sm underline underline-offset-2">{t.see}</span>
      </button>
    </div>
  );
}
