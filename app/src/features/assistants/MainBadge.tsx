// Marks the owner's main assistant (spec 49.1): a star, with "Main" in full
// where there is room. The computer and the phone both draw it. `fit` keeps
// the word only while the header it is in is wide, as its buttons do.

import { Star } from "lucide-react";
import { useT } from "../../i18n";
import { Badge } from "../../ui/Badge";
import { FitLabel } from "../../ui/Button";

export function MainBadge({ compact = false, fit = false }: { compact?: boolean; fit?: boolean }) {
  const words = useT().assistants.main;
  if (compact) {
    return (
      <span title={words.hint} className="inline-flex shrink-0 text-accent">
        <Star aria-hidden size={13} />
        <span className="sr-only">{words.badge}</span>
      </span>
    );
  }
  return (
    <Badge tone="accent" icon={Star} title={words.hint}>
      {fit ? <FitLabel>{words.badge}</FitLabel> : words.badge}
    </Badge>
  );
}
