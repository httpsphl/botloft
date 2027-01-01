// The fake daemon's folder for the tasks in Claude's cloud (spec 54.5): one
// per crew, and a copy of an agent that is sent only as it was last shown.

import type { FakeBotloft, Handlers } from "./fake";
import type {
  BotId,
  CloudBlock,
  CloudCheckParams,
  CrewId,
  Routine,
  RoutinePlace,
  TaskCopyParams,
  TaskCopyPreview,
  TaskFile,
  TaskFileKind,
  TaskFolder,
  TaskProblem,
} from "./protocol.gen";
import { RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

type Methods =
  | "cloudTasks.folder"
  | "cloudTasks.setFolder"
  | "cloudTasks.preview"
  | "cloudTasks.send";

interface Sent {
  memory: string[];
  files: string[];
  fingerprint: string;
  sentAt: number;
}

const ruled = (reason: string) => new RpcError(RpcErrorCode.validation, reason, reason);

export class FakeCloudTasks {
  readonly folders = new Map<CrewId, TaskFolder>();
  readonly sent = new Map<BotId, Sent>();
  /** Why the next `setFolder` or `send` is refused, as `data.reason`. */
  refuse: string | null = null;
  /** What the previews say cannot go. */
  problems: TaskProblem[] = [];

  /** Why the next `setPlace` is refused. */
  refusePlace: string | null = null;
  /** What is in the way of every routine. */
  blocks: CloudBlock[] = [];
  private tasks = 0;

  constructor(private readonly fake: FakeBotloft) {}

  /** What keeps a routine here (spec 54.4), the schedule's rules in short. */
  blocksOf({ botId, schedule }: CloudCheckParams): CloudBlock[] {
    const found = [...this.blocks];
    if (schedule.kind === "manual" || schedule.kind === "signal") {
      found.push("schedule_kind");
    }
    if (schedule.kind === "interval" && schedule.minutes < 60) {
      found.push("too_often");
    }
    if (!this.folders.has(this.fake.bot(botId).crewId)) {
      found.push("github");
    }
    return found;
  }

  move(routine: Routine, place: RoutinePlace): void {
    if (this.refusePlace) {
      throw ruled(this.refusePlace);
    }
    if (place === "computer") {
      routine.cloud = null;
      return;
    }
    this.tasks += 1;
    routine.cloud = {
      url: `https://claude.ai/code/routines/trig_${this.tasks}`,
      state: routine.enabled ? "on" : "off",
      problem: null,
      copiedAt: this.sent.get(routine.botId)?.sentAt ?? null,
    };
  }

  private refused(): void {
    if (this.refuse) {
      throw ruled(this.refuse);
    }
  }

  private preview({ botId, memory, files }: TaskCopyParams): TaskCopyPreview {
    const bot = this.fake.bot(botId);
    const last = this.sent.get(botId);
    const notes = memory ?? last?.memory ?? [];
    const chosen = files ?? last?.files ?? [];
    const written = (path: string, kind: TaskFileKind, text: string): TaskFile => ({
      path,
      kind,
      size: text.length,
      text,
      source: null,
    });
    const home = `agents/${bot.handle}`;
    const all = [
      written("CLAUDE.md", "rules", "# A scheduled task for an agent of Botloft\n"),
      written(`${home}/instructions.md`, "instructions", `${bot.role}\n\n${bot.instructions}\n`),
      ...(notes.length > 0 ? [written(`${home}/memory.md`, "memory", notes.join("\n"))] : []),
      ...chosen.map((source): TaskFile => {
        const name = source.split(/[\\/]/).pop();
        return { path: `${home}/files/${name}`, kind: "file", size: 1024, text: null, source };
      }),
    ];
    const folder = this.folders.get(bot.crewId) ?? null;
    const fingerprint = JSON.stringify([folder?.name, all]);
    return {
      folder,
      files: all,
      problems: this.problems,
      memory: notes,
      fingerprint,
      sentAt: last?.sentAt ?? null,
      upToDate: last?.fingerprint === fingerprint,
    };
  }

  handlers(): Pick<Handlers, Methods> {
    return {
      "cloudTasks.folder": ({ botId }) => ({
        folder: this.folders.get(this.fake.bot(botId).crewId) ?? null,
      }),
      "cloudTasks.setFolder": ({ botId, address }) => {
        const { crewId } = this.fake.bot(botId);
        this.refused();
        const name = /([\w-]+\/[\w.-]+?)(\.git)?\/?$/.exec(address.trim())?.[1];
        if (!name) {
          throw ruled("cloud_address");
        }
        const folder = { name, url: `https://github.com/${name}` };
        this.folders.set(crewId, folder);
        return { folder };
      },
      "cloudTasks.preview": (params) => this.preview(params),
      "cloudTasks.send": ({ botId, memory, files, fingerprint }) => {
        const now = this.preview({ botId, memory, files });
        if (!now.folder) {
          throw ruled("cloud_no_folder");
        }
        if (now.problems.length > 0) {
          throw ruled("cloud_blocked");
        }
        if (now.fingerprint !== fingerprint) {
          throw ruled("cloud_changed");
        }
        this.refused();
        const sentAt = Date.now();
        this.sent.set(botId, { memory, files, fingerprint, sentAt });
        return { folder: now.folder, commit: "f".repeat(40), sentAt };
      },
    };
  }
}
