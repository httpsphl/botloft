// How a routine in Claude's cloud stands, in its row (spec 54.6, 54.8): the
// line under its name when there is something to say, and the way to it at
// claude.ai.

import { CircleAlert, Cloud, ExternalLink, TriangleAlert } from "lucide-react";
import { useT } from "../../../i18n";
import type { Routine, RoutineCloud } from "../../../lib/protocol.gen";
import { useHost } from "../../../store/context";
import { Badge } from "../../../ui/Badge";
import { Button } from "../../../ui/Button";
import { attempt } from "../../../ui/toast";

export function CloudTag() {
  return (
    <Badge tone="quiet" icon={Cloud}>
      {useT().cloudRoutines.cloud}
    </Badge>
  );
}

/** What is not as the routine asks, or that it has not run there yet. */
export function CloudLine({ routine, bot }: { routine: Routine; bot: string }) {
  const r = useT().cloudRoutines.row;
  const problem = routine.cloud?.problem;
  if (problem) {
    const Icon = problem === "copy" ? TriangleAlert : CircleAlert;
    return (
      <p
        className={`mt-1 flex items-start gap-1.5 text-xs ${problem === "copy" ? "text-warn" : "text-danger"}`}
      >
        <Icon aria-hidden size={12} className="mt-0.5 shrink-0" />
        {r.problems[problem](bot)}
      </p>
    );
  }
  return routine.cloud?.state === "on" && !routine.lastRun?.cloud ? (
    <p className="mt-1 text-muted text-xs">{r.created}</p>
  ) : null;
}

/** "Follow in Claude": the task's page, where its runs are seen live. */
export function FollowButton({
  cloud,
  label,
}: {
  cloud: Pick<RoutineCloud, "url">;
  label?: string;
}) {
  const c = useT().cloudRoutines;
  const host = useHost();
  return (
    <Button
      size="sm"
      icon={ExternalLink}
      onClick={() => attempt(c.openFailed, () => host.openUrl(cloud.url))}
    >
      {label ?? c.follow}
    </Button>
  );
}
