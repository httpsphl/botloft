// A routine's result that came back from Claude's cloud (spec 54.7), around
// its balloon: which routine, when it ran there and the way to the rest.

import { Cloud } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { clock, when } from "../../lib/format";
import type { CloudReply } from "../../lib/protocol.gen";
import { Badge } from "../../ui/Badge";
import { FollowButton } from "../routines/cloud/CloudLine";

/** Later than this, the computer was not looking for it. */
const LATE_MS = 30 * 60_000;

export function CloudResult({
  cloud,
  at,
  children,
}: {
  cloud: CloudReply;
  /** When it got here. */
  at: number;
  children: ReactNode;
}) {
  const t = useT();
  const r = t.cloudRoutines.result;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-2 px-1 text-muted text-xs">
        <span className="min-w-0 truncate">{t.routines.tag(cloud.routine)}</span>
        <Badge tone="quiet" icon={Cloud}>
          {r.done}
        </Badge>
        <time dateTime={new Date(cloud.ranAt).toISOString()}>{when(cloud.ranAt)}</time>
      </p>
      {children}
      <div className="flex flex-wrap items-center gap-2 px-1 text-muted text-xs">
        <FollowButton cloud={cloud} label={r.open} />
        {cloud.cut && <span>{r.cut}</span>}
        {at - cloud.ranAt > LATE_MS && <span>{r.late(clock(at))}</span>}
      </div>
    </div>
  );
}
