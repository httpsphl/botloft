// Marks the owner's main assistant (spec 49.1): a star, with "Main" in full
// where there is room. The computer and the phone both draw it.

import { Star } from "lucide-react";
import { useT } from "../../i18n";
import { Badge } from "../../ui/Badge";

export function MainBadge({ compact = false }: { compact?: boolean }) {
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
      {words.badge}
    </Badge>
  );
}
