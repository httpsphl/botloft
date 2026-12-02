// An agent's list of steps (spec 45.2), the way Claude Code shows its own:
// over the composer while the agent works, and folded into the line that
// ends a turn that changed it.

import {
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleDot,
  ListChecks,
  LoaderCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, TodoItem, TodoState } from "../../lib/protocol.gen";
import { progressOf, stepText } from "./todos";

/** Conversations whose card the owner folded, until the app closes. */
const folded = new Set<string>();

function StepIcon({ state, live, popped }: { state: TodoState; live: boolean; popped: boolean }) {
  const size = 15;
  switch (state) {
    case "completed":
      return (
        <CircleCheck
          aria-hidden
          size={size}
          className={`shrink-0 text-ok ${popped ? "todo-done" : ""}`}
        />
      );
    case "in_progress":
      // A step under way when the turn ended is where the agent stopped.
      return live ? (
        <LoaderCircle aria-hidden size={size} className="shrink-0 animate-spin text-work" />
      ) : (
        <CircleDot aria-hidden size={size} className="shrink-0 text-work" />
      );
    default:
      return <CircleDashed aria-hidden size={size} className="shrink-0 text-muted" />;
  }
}

/** The steps in the agent's order; `live` while it works on them. */
function Steps({ todos, live }: { todos: TodoItem[]; live: boolean }) {
  const t = useT();
  const list = useRef<HTMLOListElement>(null);
  // Steps done while the owner looks get the pop; the rest stay still.
  const seen = useRef(new Map<string, TodoState>());
  const popped = useRef(new Set<string>());
  for (const todo of todos) {
    const before = seen.current.get(todo.id);
    if (live && before && before !== "completed" && todo.state === "completed") {
      popped.current.add(todo.id);
    }
  }
  useEffect(() => {
    seen.current = new Map(todos.map((todo) => [todo.id, todo.state]));
  }, [todos]);
  const current = todos.find((todo) => todo.state === "in_progress")?.id;
  // A long list scrolls to keep the step under way in view.
  useEffect(() => {
    if (current) {
      list.current
        ?.querySelector(`[data-step="${CSS.escape(current)}"]`)
        ?.scrollIntoView?.({ block: "nearest" });
    }
  }, [current]);
  return (
    <ol ref={list} className="flex max-h-56 flex-col gap-1 overflow-y-auto">
      {todos.map((todo) => (
        <li
          key={todo.id}
          data-step={todo.id}
          aria-current={todo.state === "in_progress" ? "step" : undefined}
          className="flex items-start gap-2 text-sm leading-snug"
        >
          <span className="flex h-[1.375em] items-center">
            <StepIcon state={todo.state} live={live} popped={popped.current.has(todo.id)} />
          </span>
          <span
            className={`min-w-0 flex-1 transition-colors ${
              todo.state === "in_progress" ? "text-ink" : "text-muted"
            }`}
          >
            {stepText(todo, live)}
            <span className="sr-only">
              {" "}
              ({live || todo.state !== "in_progress" ? t.todos.states[todo.state] : t.todos.stopped}
              )
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The list over the composer while the agent (as the open conversation sees
 * it) works (spec 45.2). Its head folds it into one line: the step under
 * way and how many are done.
 */
export function TodoCard({ bot, conversationId }: { bot: Bot; conversationId: string }) {
  const t = useT();
  const [open, setOpen] = useState(() => !folded.has(conversationId));
  const todos = bot.todos;
  if (bot.state !== "busy" || todos.length === 0) {
    return null;
  }
  const { done, total, current } = progressOf(todos);
  const toggle = () => {
    if (open) {
      folded.add(conversationId);
    } else {
      folded.delete(conversationId);
    }
    setOpen(!open);
  };
  return (
    <section
      aria-label={t.todos.label(bot.name)}
      className="mx-5 mt-2 animate-rise rounded-bubble border border-line bg-panel shadow-rest"
    >
      <button
        type="button"
        aria-expanded={open}
        title={open ? t.todos.fold : t.todos.unfold}
        onClick={toggle}
        className="flex w-full items-center gap-2 rounded-bubble px-3.5 py-2 text-left text-sm"
      >
        {open || !current ? (
          <ListChecks aria-hidden size={15} className="shrink-0 text-muted" />
        ) : (
          <LoaderCircle aria-hidden size={15} className="shrink-0 animate-spin text-work" />
        )}
        <span className="min-w-0 flex-1 truncate font-medium">
          {open || !current ? t.todos.title : stepText(current)}
        </span>
        <span className="shrink-0 text-muted text-xs tabular-nums">
          {t.todos.count(done, total)}
        </span>
        <ChevronDown
          aria-hidden
          size={14}
          className={`shrink-0 text-muted transition-transform ${open ? "" : "-rotate-90"}`}
        />
      </button>
      {open && (
        <div className="px-3.5 pb-3">
          <Steps todos={todos} live />
        </div>
      )}
    </section>
  );
}

/** At the end of a turn that changed the list: how far it got, unfolding to the list. */
export function TurnTodos({ todos }: { todos: TodoItem[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { done, total } = progressOf(todos);
  return (
    <div className="px-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 text-muted text-xs transition-colors hover:text-ink"
      >
        <ListChecks aria-hidden size={12} />
        {t.todos.summary(done, total)}
        <ChevronDown
          aria-hidden
          size={12}
          className={`transition-transform ${open ? "" : "-rotate-90"}`}
        />
      </button>
      {open && (
        <div className="mt-1.5 rounded-bubble bg-bubble px-3.5 py-2.5">
          <Steps todos={todos} live={false} />
        </div>
      )}
    </div>
  );
}
