// A routine's result that came from Claude's cloud, in a chat on the phone
// (spec 54.7): which routine, the result, and the way to it at claude.ai.

import { Cloud } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { when } from "../lib/format";
import type { CloudReply } from "../lib/protocol.gen";

export function CloudReplyBox({ cloud, children }: { cloud: CloudReply; children: ReactNode }) {
  const t = useT();
  const r = t.cloudRoutines.result;
  return (
    <div className="flex flex-col gap-1">
      <p className="flex flex-wrap items-center gap-x-2 px-1 text-muted text-xs">
        <span className="min-w-0 truncate">{t.routines.tag(cloud.routine)}</span>
        <span className="inline-flex items-center gap-1">
          <Cloud aria-hidden size={12} />
          {r.done}
        </span>
        <time dateTime={new Date(cloud.ranAt).toISOString()}>{when(cloud.ranAt)}</time>
      </p>
      {children}
      <p className="flex flex-wrap items-center gap-x-2 px-1 text-muted text-sm">
        <a
          href={cloud.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center underline"
        >
          {r.open}
        </a>
        {cloud.cut && <span>{r.cut}</span>}
      </p>
    </div>
  );
}
