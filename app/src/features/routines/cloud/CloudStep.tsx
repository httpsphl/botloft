// What the owner confirms before a routine runs in Claude's cloud (spec
// 54.5, 54.6): the routine, everything of the agent that leaves the
// computer, each part readable whole, and what there is to use there.

import {
  Brain,
  FileText,
  Globe,
  type LucideIcon,
  MessageSquareText,
  Plug,
  UserRound,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useT } from "../../../i18n";
import type { Bot, TaskFileKind } from "../../../lib/protocol.gen";
import { Button } from "../../../ui/Button";
import { Callout } from "../../../ui/Callout";
import { LoadError } from "../../../ui/LoadError";
import { nextText } from "../describe";
import { FilePicker, MemoryPicker } from "./Pickers";
import type { CopyState } from "./useCloudCopy";

type Part = "prompt" | "instructions" | "memory" | "files";

export function CloudStep({
  bot,
  name,
  prompt,
  schedule,
  timezone,
  firstAt,
  state,
}: {
  bot: Bot;
  name: string;
  prompt: string;
  /** The schedule in words. */
  schedule: string;
  timezone: string;
  /** Its first time there. */
  firstAt: number | null;
  state: CopyState;
}) {
  const t = useT();
  const s = t.cloudRoutines.step;
  const [open, setOpen] = useState<Part | null>(null);
  const toggle = (part: Part) => setOpen((now) => (now === part ? null : part));
  const { copy } = state;
  const textOf = (kind: TaskFileKind) => copy?.files.find((file) => file.kind === kind)?.text ?? "";
  const files = copy?.files.filter((file) => file.kind === "file") ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="font-semibold">{name}</p>
        <p className="text-ink-soft text-sm">
          {schedule}
          {firstAt !== null && (
            <span className="text-muted">
              {" · "}
              {s.first(nextText(firstAt, timezone, t.routines))}
            </span>
          )}
        </p>
      </div>
      <section className="flex flex-col gap-2">
        <h3 className="font-semibold text-sm">{s.goes}</h3>
        {!copy && state.error !== null ? (
          <LoadError title={s.readFailed} error={state.error} onRetry={state.reload} />
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            <Row
              icon={MessageSquareText}
              title={s.prompt}
              detail={s.promptDetail}
              action={s.see}
              open={open === "prompt"}
              onToggle={() => toggle("prompt")}
            >
              <Whole text={prompt} />
            </Row>
            <Row
              icon={UserRound}
              title={s.instructions(bot.name)}
              detail={s.instructionsDetail}
              action={s.see}
              open={open === "instructions"}
              onToggle={() => toggle("instructions")}
            >
              <Whole text={`${textOf("instructions")}\n\n${textOf("rules")}`.trim()} />
            </Row>
            <Row
              icon={Brain}
              title={s.memory}
              detail={copy?.memory.length ? s.memoryCount(copy.memory.length) : s.memoryNone}
              action={s.choose}
              open={open === "memory"}
              onToggle={() => toggle("memory")}
            >
              <MemoryPicker
                bot={bot}
                chosen={copy?.memory ?? []}
                onChange={(memory) => state.choose({ memory })}
              />
            </Row>
            <Row
              icon={FileText}
              title={s.files}
              detail={
                files.length ? files.map((file) => nameOf(file.path)).join(", ") : s.filesNone
              }
              action={s.choose}
              open={open === "files"}
              onToggle={() => toggle("files")}
            >
              <FilePicker
                bot={bot}
                chosen={files.flatMap((file) => file.source ?? [])}
                onChange={(chosen) => state.choose({ files: chosen })}
              />
            </Row>
          </ul>
        )}
        {copy?.problems.map((problem) => (
          <Callout
            key={`${problem.kind}-${problem.part}-${problem.source}`}
            tone="danger"
            title={s.problems[problem.kind](
              problem.source ? nameOf(problem.source) : s.parts[problem.part],
            )}
          />
        ))}
        <p className="text-muted text-xs">{s.folder(copy?.folder?.name ?? null)}</p>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-semibold text-sm">{s.uses}</h3>
        <ul className="divide-y divide-line rounded-xl border border-line">
          <Row icon={Globe} title={s.web} detail={s.webDetail} />
          <Row icon={Plug} title={s.accounts} detail={s.accountsDetail} />
        </ul>
      </section>
      <Callout tone="warn" title={s.careful}>
        {s.carefulBody}
      </Callout>
    </div>
  );
}

const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

function Whole({ text }: { text: string }) {
  return (
    <p
      data-selectable
      className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-ink-soft text-sm"
    >
      {text}
    </p>
  );
}

function Row({
  icon: Icon,
  title,
  detail,
  action,
  open = false,
  onToggle,
  children,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  /** What its button says; without one there is nothing to open. */
  action?: string;
  open?: boolean;
  onToggle?(): void;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <li className="px-3.5 py-2.5">
      <div className="flex items-center gap-3">
        <Icon aria-hidden size={16} className="shrink-0 text-muted" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">{title}</p>
          <p className="truncate text-muted text-xs">{detail}</p>
        </div>
        {action && (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-label={`${open ? t.common.close : action}: ${title}`}
            onClick={onToggle}
          >
            {open ? t.common.close : action}
          </Button>
        )}
      </div>
      {open && <div className="mt-2 pl-7">{children}</div>}
    </li>
  );
}
