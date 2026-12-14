// The folded lists on Settings > Disk space: what each agent takes (its
// folder plus its browser, a block of its own after the rows), and, under the
// agents' folders, the folders left by agents that no longer exist. Those are
// only shown, never deleted here; on this computer each one opens in the
// file manager, so the owner can look inside.

import { FolderOpen } from "lucide-react";
import { useT } from "../../i18n";
import { fileSize } from "../../lib/format";
import type { AgentStorage, LeftoverFolder } from "../../lib/protocol.gen";
import { useHost } from "../../store/context";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { useFoldersHere } from "../files/fileActions";

/** Agents listed before "and N more". */
const AGENTS_SHOWN = 12;

const FOLD = "flex flex-col gap-2 text-sm";
const SUMMARY = "cursor-pointer text-muted text-xs hover:text-ink-soft";

export function AgentSizes({ agents }: { agents: AgentStorage[] }) {
  const x = useT().storage;
  if (agents.length === 0) {
    return null;
  }
  const sorted = [...agents].sort((a, b) => b.folder + b.browser - (a.folder + a.browser));
  const shown = sorted.slice(0, AGENTS_SHOWN);
  const rest = sorted.length - shown.length;
  return (
    <details className={`${FOLD} px-1`}>
      <summary className={SUMMARY}>{x.byAgent}</summary>
      <p className="mt-2 text-muted text-xs leading-relaxed">{x.byAgentHint}</p>
      <ul aria-label={x.byAgent} className="flex flex-col gap-2">
        {shown.map((agent) => (
          <li key={agent.botId} className="flex flex-col gap-0.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">
                {agent.name}
                {agent.archived && <span className="ml-1.5 text-muted text-xs">{x.archived}</span>}
              </span>
              <span className="shrink-0 text-ink-soft tabular-nums">
                {fileSize(agent.folder + agent.browser)}
              </span>
            </div>
            <span className="text-muted text-xs tabular-nums">
              {x.agentSplit(fileSize(agent.folder), fileSize(agent.browser))}
            </span>
          </li>
        ))}
      </ul>
      {rest > 0 && <p className="text-muted text-xs">{x.more(rest)}</p>}
    </details>
  );
}

export function LeftoverFolders({ leftovers }: { leftovers: LeftoverFolder[] }) {
  const x = useT().storage.leftovers;
  const host = useHost();
  // From another computer, the folders are not in this one's file manager.
  const here = useFoldersHere();
  if (leftovers.length === 0) {
    return null;
  }
  return (
    <details className={FOLD}>
      <summary className={SUMMARY}>{x.title}</summary>
      <p className="mt-2 text-muted text-xs leading-relaxed">{x.hint}</p>
      <ul aria-label={x.title} className="flex flex-col gap-1.5">
        {leftovers.map((folder) => (
          <li key={folder.path} className="flex items-center gap-3">
            <span
              className="min-w-0 flex-1 truncate font-mono text-ink-soft text-xs"
              title={folder.path}
              data-selectable
            >
              {folder.path}
            </span>
            <span className="shrink-0 text-ink-soft tabular-nums">{fileSize(folder.bytes)}</span>
            {here && (
              <Button
                size="sm"
                variant="ghost"
                icon={FolderOpen}
                aria-label={x.openOne(folder.path)}
                onClick={() => attempt(x.openFailed, () => host.openPath(folder.path))}
              >
                {x.open}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
