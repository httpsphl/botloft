// An agent's list of steps (spec 45): the calls that keep it stay out of
// the chat, since the list stands for them, and how far along it is.

import type { ChatItem, TodoItem } from "../../lib/protocol.gen";

/** Claude Code's tools for its list (spec 45.3), as `botloft_core::todos`. */
const TODO_TOOLS = new Set(["TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "TodoWrite"]);

export function isTodoTool(name: string): boolean {
  return TODO_TOOLS.has(name);
}

/** A tool search that loads only the list's tools: `select:TaskCreate,TaskUpdate`. */
function loadsTodoTools(input: string): boolean {
  try {
    const query: unknown = (JSON.parse(input) as { query?: unknown }).query;
    if (typeof query !== "string" || !query.startsWith("select:")) {
      return false;
    }
    const names = query
      .slice("select:".length)
      .split(",")
      .map((name) => name.trim());
    return names.length > 0 && names.every(isTodoTool);
  } catch {
    return false;
  }
}

/** A call the list stands for, in the chat and outside it. */
export function isTodoCall(item: ChatItem): boolean {
  const body = item.body;
  if (body.kind !== "tool") {
    return false;
  }
  return isTodoTool(body.name) || (body.name === "ToolSearch" && loadsTodoTools(body.input));
}

export interface TodoProgress {
  done: number;
  total: number;
  /** The step under way; `null` between steps. */
  current: TodoItem | null;
}

export function progressOf(todos: TodoItem[]): TodoProgress {
  return {
    done: todos.filter((todo) => todo.state === "completed").length,
    total: todos.length,
    current: todos.find((todo) => todo.state === "in_progress") ?? null,
  };
}

/**
 * A step as it reads: under way in the agent's "-ing" words, if it gave
 * them. Once the turn is over (`live` false), as the agent named it.
 */
export function stepText(todo: TodoItem, live = true): string {
  return live && todo.state === "in_progress" ? (todo.activeForm ?? todo.subject) : todo.subject;
}
