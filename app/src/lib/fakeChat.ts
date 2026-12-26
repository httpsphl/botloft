// The fake daemon's chats and approvals, with helpers for tests to play
// the bot: live text, replies, tool calls and permission requests.

import { mainConversationOf } from "./conversations";
import type { FakeBotloft, Handlers } from "./fake";
import { scopeOf } from "./fakeAllow";
import { conflict, invalid, notFound } from "./fakeRules";
import { TRACK_TOOL } from "./fakeTrackers";
import type {
  Activity,
  ActivityKind,
  AgentKind,
  Approval,
  ApprovalItem,
  BotId,
  BotModel,
  ChatBody,
  ChatItem,
  RoutinesCreateParams,
  TokenUsage,
  ToolItem,
} from "./protocol.gen";

/** A turn's tokens unless a test says otherwise: a warm cache. */
const TURN_TOKENS: TokenUsage = {
  input: 12,
  cacheWrite: 1800,
  reloaded: 0,
  cacheRead: 24_000,
  output: 640,
};

/** The chief's tool to suggest a bot (spec 10.2). */
export const SUGGEST_TOOL = "mcp__botloft__suggest_bot";
/** Any bot's tool to ask for a routine (spec 20.12). */
export const ROUTINE_TOOL = "mcp__botloft__schedule_routine";
/** A bot asking the owner for a hand in its browser (spec 21.10). */
const HELP_TOOL = "mcp__botloft__browser_help";
/** The requests that may hold only for the bot's turn (spec 24.2, 21.5). */
const DESKTOP_TOOL = "mcp__botloft__desktop";
const SITE_TOOL = "mcp__botloft__browser";

/** The conversation-list line for an item, like the daemon's (spec 8.3). */
export function activityLine(body: ChatBody): Omit<Activity, "at"> | null {
  let tool: string | null = null;
  /** How a request stands, or what a notice is about. */
  let more: Pick<Activity, "status" | "code"> = {};
  let kind: ActivityKind;
  let text: string;
  switch (body.kind) {
    case "inbound":
      kind = body.message.fromKind === "owner" ? "owner" : "message";
      text = body.message.body;
      break;
    case "reply":
      kind = "reply";
      text = body.text;
      break;
    case "tool":
      kind = "tool";
      text = body.explanation ?? body.summary;
      tool = body.name;
      break;
    case "approval":
      kind = "approval";
      text = body.explanation ?? body.summary;
      tool = body.toolName;
      more = { status: body.status };
      break;
    case "question":
      kind = body.question.kind === "note" ? "note" : "question";
      text = body.question.text;
      break;
    case "card":
      kind = "card";
      text = body.title;
      // A document says so on its line (spec 48.4).
      tool = body.document ? "show_document" : null;
      break;
    case "notice":
      // A compaction is housekeeping, not news about the conversation; a
      // welcome is the app's own words (spec 49.2).
      if (
        body.code === "compacted" ||
        body.code === "auto_compacted" ||
        body.code === "compact_failed" ||
        body.code === "welcome"
      ) {
        return null;
      }
      kind = "notice";
      text = body.text;
      more = body.code ? { code: body.code } : {};
      break;
    case "key_request":
      kind = "question";
      text = body.why;
      break;
    case "turn":
      return null;
  }
  const flat = text.split(/\s+/).filter(Boolean).join(" ");
  const line = flat.length <= 120 ? flat : `${flat.slice(0, 119).trimEnd()}…`;
  return { kind, text: line, tool, ...more };
}

export class FakeChat {
  readonly items: ChatItem[] = [];
  readonly approvals = new Map<string, Approval>();

  constructor(private readonly fake: FakeBotloft) {}

  /** Adds an item to one conversation of the bot, its main one by default, and tells the app. */
  add(botId: BotId, body: ChatBody, conversationId = mainConversationOf(botId)): ChatItem {
    const item: ChatItem = {
      id: this.fake.id("cht"),
      botId,
      conversationId,
      body,
      createdAt: this.fake.now,
      updatedAt: this.fake.now,
    };
    this.items.push(item);
    this.fake.conversations.touched(conversationId, item.updatedAt, body.kind === "reply");
    this.announce(item, true);
    return item;
  }

  /** Text the bot is writing right now, in one of its conversations. */
  delta(botId: BotId, text: string, conversationId = mainConversationOf(botId)): void {
    this.fake.emit({ name: "chat.delta", params: { botId, conversationId, text } });
  }

  reply(botId: BotId, text: string, conversationId = mainConversationOf(botId)): ChatItem {
    return this.add(botId, { kind: "reply", text }, conversationId);
  }

  /** A tool call in `running`, or with `changes` applied. */
  tool(botId: BotId, name: string, changes: Partial<ToolItem> = {}): ChatItem {
    return this.add(botId, {
      kind: "tool",
      toolUseId: this.fake.id("toolu"),
      name,
      summary: "",
      explanation: null,
      input: "{}",
      status: "running",
      output: null,
      file: null,
      lines: null,
      waitMs: null,
      ...changes,
    });
  }

  /** The tool call of `item` ends. */
  finish(item: ChatItem, output: string, failed = false): ChatItem {
    if (item.body.kind !== "tool") {
      throw new Error("not a tool call");
    }
    return this.update(item.id, { ...item.body, status: failed ? "failed" : "done", output });
  }

  /** A turn's end; `costMicros` is its API price in millionths of a dollar (spec 8.7). */
  turn(
    botId: BotId,
    error: string | null = null,
    tokens: TokenUsage = TURN_TOKENS,
    costMicros: number | null = null,
    conversationId = mainConversationOf(botId),
  ): ChatItem {
    return this.add(
      botId,
      {
        kind: "turn",
        durationMs: 4200,
        tokens,
        costMicros,
        error,
        stopped: false,
        quiet: false,
      },
      conversationId,
    );
  }

  /**
   * A turn the owner stopped (`bots.interrupt`), or Botloft when it went quiet
   * (spec 7.9): no error, and what it spent until then.
   */
  stopped(botId: BotId, quiet = false): ChatItem {
    return this.add(botId, {
      kind: "turn",
      durationMs: 3100,
      tokens: { ...TURN_TOKENS, output: 90 },
      costMicros: null,
      error: null,
      stopped: true,
      quiet,
    });
  }

  /** A permission request waiting for the owner; `explanation` is what the bot says a command is for. */
  ask(
    botId: BotId,
    toolName: string,
    summary: string,
    input = "{}",
    explanation: string | null = null,
  ): ChatItem {
    const approval: Approval = {
      id: this.fake.id("apr"),
      botId,
      toolName,
      summary,
      input,
      status: "pending",
      note: null,
      createdAt: this.fake.now,
      answeredAt: null,
    };
    this.approvals.set(approval.id, approval);
    return this.add(botId, {
      kind: "approval",
      approvalId: approval.id,
      toolName,
      summary,
      explanation,
      input,
      status: "pending",
      note: null,
      always: scopeOf(toolName, input),
    });
  }

  handlers(): Pick<Handlers, "chat.history" | "chat.read" | "approvals.answer"> {
    return {
      "chat.read": ({ botId, conversationId }) => {
        if (conversationId && conversationId !== mainConversationOf(botId)) {
          this.fake.conversations.read(conversationId);
        }
        return null;
      },
      "chat.history": ({ botId, before, limit, until, conversationId }) => {
        this.fake.bot(botId, false);
        const of = conversationId ?? mainConversationOf(botId);
        const mine = this.items.filter(
          (item) => item.botId === botId && item.conversationId === of,
        );
        if (until) {
          const at = mine.findIndex((item) => item.id === until);
          if (at < 0) {
            throw notFound(`chat item ${until}`);
          }
          return mine.slice(at).reverse().slice(0, 1000);
        }
        // As the daemon: 1 to 200, and an unknown `before` has nothing older.
        if (limit !== undefined && (limit < 1 || limit > 200)) {
          throw invalid("limit must be 1 to 200");
        }
        const end = before ? this.items.findIndex((item) => item.id === before) : this.items.length;
        if (end < 0) {
          return [];
        }
        const older = this.items.slice(0, end);
        return older
          .filter((item) => item.botId === botId && item.conversationId === of)
          .reverse()
          .slice(0, limit ?? 50);
      },
      "approvals.answer": ({ approvalId, allow, note, input, always, once: onlyNow }) => {
        const approval = this.approvals.get(approvalId);
        if (!approval) {
          throw notFound(`approval ${approvalId}`);
        }
        if (approval.status !== "pending") {
          throw conflict("this request was already answered");
        }
        approval.status = allow ? "allowed" : "denied";
        approval.note = allow ? null : (note ?? null);
        approval.answeredAt = this.fake.now;
        // The smaller way is kept with the plan, as the daemon does (spec 10.5).
        if (allow && approval.toolName === "mcp__botloft__show_plan" && input !== undefined) {
          approval.input = JSON.stringify({ ...JSON.parse(approval.input), ...JSON.parse(input) });
        }
        // Claude Code leaves plan mode once the plan is approved.
        const bot = this.fake.bots.get(approval.botId);
        if (allow && approval.toolName === "ExitPlanMode" && bot?.permissionMode === "plan") {
          void this.fake.call("bots.setPermissionMode", { botId: bot.id, mode: "default" });
        }
        // An allowed suggestion becomes a bot, as the owner left it.
        if (allow && approval.toolName === SUGGEST_TOOL && bot) {
          if (input !== undefined) {
            approval.input = input;
          }
          const { name, role, instructions, model, runs_on } = JSON.parse(approval.input) as {
            name: string;
            role: string;
            instructions: string;
            model?: BotModel;
            runs_on?: AgentKind;
          };
          void this.fake.call("bots.create", {
            crewId: bot.crewId,
            name,
            role,
            instructions,
            ...(model && { model }),
            ...(runs_on && { agent: runs_on }),
          });
        }
        // An allowed plan of the Maker is built, as the owner left it (spec 36.4).
        if (allow && approval.toolName === "mcp__botloft__build") {
          approval.input = input ?? approval.input;
          this.fake.maker.build(approval.input, approval.id);
        }
        // An allowed routine request becomes a routine, as the owner left it,
        // for the bot it names or the one that asked.
        if (allow && approval.toolName === ROUTINE_TOOL && bot) {
          if (input !== undefined) {
            approval.input = JSON.stringify({
              ...JSON.parse(approval.input),
              ...JSON.parse(input),
            });
          }
          const { bot: handle, ...routine } = JSON.parse(approval.input) as Omit<
            RoutinesCreateParams,
            "botId"
          > & { bot?: string };
          const runner = handle
            ? [...this.fake.bots.values()].find(
                (other) => other.crewId === bot.crewId && other.handle === handle,
              )
            : bot;
          if (runner) {
            this.fake.routines.handlers()["routines.create"]({ botId: runner.id, ...routine });
          }
        }
        if (allow && approval.toolName === TRACK_TOOL && bot) {
          approval.input = this.fake.trackers.approved(bot.id, approval.input, input);
        }
        const once =
          allow &&
          onlyNow === true &&
          (approval.toolName === DESKTOP_TOOL || approval.toolName === SITE_TOOL);
        // A site allowed for good is kept, as the daemon keeps it (spec 21.5).
        if (allow && !once && approval.toolName === SITE_TOOL) {
          this.fake.sites.allow(approval.botId, approval.summary);
        }
        // Any answer to a request for help gives the browser back (spec 21.10).
        if (approval.toolName === HELP_TOOL) {
          this.fake.browser.helped(approval.botId);
        }
        const item = this.items.find(
          (entry) => entry.body.kind === "approval" && entry.body.approvalId === approvalId,
        );
        if (item) {
          const body = item.body as { kind: "approval" } & ApprovalItem;
          if (allow && always && body.always) {
            this.fake.allow.remember(approval.botId, body.always);
          }
          this.update(item.id, {
            ...body,
            input: approval.input,
            status: approval.status,
            note: approval.note,
            ...(once && { once: true }),
          });
        }
        return approval;
      },
    };
  }

  /**
   * Saves a new body for an item. The conversation line stays, but for a
   * request that is still the last thing in the chat, as in the daemon.
   */
  update(id: string, body: ChatBody): ChatItem {
    const item = this.items.find((entry) => entry.id === id);
    if (!item) {
      throw notFound(`chat item ${id}`);
    }
    item.body = body;
    item.updatedAt = this.fake.now;
    const last = this.items
      .filter((entry) => entry.botId === item.botId && entry.body.kind !== "turn")
      .at(-1);
    this.announce(item, body.kind === "approval" && last === item);
    return item;
  }

  private announce(item: ChatItem, moves: boolean): void {
    const line = moves ? activityLine(item.body) : null;
    const activity: Activity | null = line === null ? null : { ...line, at: item.updatedAt };
    if (activity) {
      const bot = this.fake.bots.get(item.botId);
      if (bot) {
        bot.lastActivity = activity;
        if (item.body.kind === "reply") {
          bot.lastReplyAt = item.updatedAt;
        }
      }
    }
    this.fake.emit({ name: "chat.item", params: { item, activity } });
  }
}
