// The last problems this window ran into (spec 52.2), kept so a report can
// carry them if the owner asks for one. Nothing here leaves the computer on
// its own. They live in memory and in this window's sessionStorage (so a
// Reload keeps them), which the browser engine may keep on disk until the
// session ends. Only the error's name, message and the first lines of its
// stacks are kept, with folder paths taken out: no props, no chat content.

import { scrubPaths } from "./scrubPaths";

/** Where a problem was caught, from the whole window to something nobody saw. */
export type ProblemLayer = "window" | "area" | "screen" | "panel" | "piece" | "row" | "background";

export interface Problem {
  /** Unix time in milliseconds. */
  at: number;
  layer: ProblemLayer;
  name: string;
  message: string;
  /** The first lines of the error's stack, without the line that repeats the message. */
  stack: string[];
  /** The first lines of React's component stack. */
  componentStack: string[];
}

/** How many problems are kept. */
export const PROBLEMS_KEPT = 5;
/** Lines kept of an error's stack and of the component stack. */
export const STACK_LINES = 10;
export const COMPONENT_LINES = 15;
/** Each line, the name and the message are cut at this many characters. */
export const LINE_MAX = 300;

const KEY = "botloft.problems";
const LAYERS: readonly string[] = [
  "window",
  "area",
  "screen",
  "panel",
  "piece",
  "row",
  "background",
];

/** Newest first. `null` until the first read. */
let kept: Problem[] | null = null;
/** The error objects already recorded, so the window's listeners skip them. */
const seen = new WeakSet<object>();

/**
 * The text cut at LINE_MAX, never ending on half of an emoji: a lone
 * surrogate would make the report's JSON one the service refuses.
 */
const cut = (text: string): string =>
  text.length > LINE_MAX ? text.slice(0, LINE_MAX).replace(/[\uD800-\uDBFF]$/, "") : text;

function lines(text: string, count: number): string[] {
  return text
    .split("\n")
    .map((line) => cut(line.trim()))
    .filter((line) => line !== "")
    .slice(0, count);
}

function isLines(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((line) => typeof line === "string");
}

/** A stored problem, or null when it does not look like one. */
function parse(value: unknown): Problem | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { at, layer, name, message, stack, componentStack } = value as Record<string, unknown>;
  if (
    typeof at !== "number" ||
    !Number.isFinite(at) ||
    typeof layer !== "string" ||
    !LAYERS.includes(layer) ||
    typeof name !== "string" ||
    typeof message !== "string" ||
    !isLines(stack) ||
    !isLines(componentStack)
  ) {
    return null;
  }
  return {
    at,
    layer: layer as ProblemLayer,
    name: cut(name),
    message: cut(message),
    stack: stack.slice(0, STACK_LINES).map(cut),
    componentStack: componentStack.slice(0, COMPONENT_LINES).map(cut),
  };
}

function load(): Problem[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list)) {
      return list
        .map(parse)
        .filter((problem): problem is Problem => problem !== null)
        .slice(0, PROBLEMS_KEPT);
    }
  } catch {
    // Storage off or bad data: start with none.
  }
  return [];
}

function save(list: Problem[]): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Full or off: they stay in memory for this page.
  }
}

/** The problem an error and a layer make: cut, and with no repeated header in the stack. */
export function problemOf(
  error: unknown,
  componentStack: string,
  layer: ProblemLayer,
  at: number,
): Problem {
  const real = error instanceof Error;
  const name = real ? error.name : "NonError";
  const message = real ? error.message : String(error);
  let stack = real ? (error.stack ?? "") : "";
  const header = `${name}: ${message}`;
  if (stack.startsWith(header)) {
    stack = stack.slice(header.length);
  }
  return {
    at,
    layer,
    name: cut(scrubPaths(name)),
    message: cut(scrubPaths(message)),
    stack: lines(scrubPaths(stack), STACK_LINES),
    componentStack: lines(scrubPaths(componentStack), COMPONENT_LINES),
  };
}

/** Keeps a problem; the oldest beyond five go. */
export function recordProblem(error: unknown, componentStack: string, layer: ProblemLayer): void {
  if (typeof error === "object" && error !== null) {
    seen.add(error);
  }
  kept = [problemOf(error, componentStack, layer, Date.now()), ...problems()].slice(
    0,
    PROBLEMS_KEPT,
  );
  save(kept);
}

/** The problems kept, newest first. */
export function problems(): readonly Problem[] {
  kept ??= load();
  return kept;
}

/** Forgets them all, here and in the storage. */
export function clearProblems(): void {
  kept = [];
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to remove from.
  }
}

/** Whether an error object was already recorded (by a boundary, say). */
export function wasRecorded(error: unknown): boolean {
  return typeof error === "object" && error !== null && seen.has(error);
}
