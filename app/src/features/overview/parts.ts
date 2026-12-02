// What fills an agent's conversation (spec 33.3): Claude Code's last split,
// with the conversation made up to the total of now.

import type { ContextPart, ContextPartKind, ContextUsage } from "../../lib/protocol.gen";

/**
 * One color per part, from the mascots' palette (index.css): as they are on
 * the dark theme, deeper on the light one, so each holds 3:1 on the panel.
 */
export const PART_COLORS: Record<ContextPartKind, string> = {
  messages: "var(--work)",
  instructions: "var(--part-instructions)",
  tools: "var(--part-tools)",
  connected_tools: "var(--part-connected)",
  memory: "var(--part-memory)",
  skills: "var(--part-skills)",
  agents: "var(--part-agents)",
  other: "var(--part-other)",
  buffer: "var(--line-strong)",
};

/**
 * The parts as of now. Claude Code splits the conversation when it answers;
 * in between, the total grows with each model request, and what it grew by
 * is the conversation's. The room kept to compact sits outside the total.
 */
export function liveParts(context: ContextUsage): ContextPart[] {
  // An engine that gives only the total has no split to make up.
  if (context.parts.length === 0) {
    return [];
  }
  const fixed = context.parts
    .filter((part) => part.kind !== "messages" && part.kind !== "buffer")
    .reduce((sum, part) => sum + part.tokens, 0);
  const messages = Math.max(0, context.usedTokens - fixed);
  const rest = context.parts.filter((part) => part.kind !== "messages");
  return messages > 0 ? [{ kind: "messages", tokens: messages }, ...rest] : rest;
}

/** What is left of the window once the room kept to compact is set aside. */
export function freeTokens(context: ContextUsage, parts: ContextPart[]): number {
  const buffer = parts.find((part) => part.kind === "buffer")?.tokens ?? 0;
  return Math.max(0, context.windowTokens - context.usedTokens - buffer);
}

/** Past this, the agent's own memory is too long (spec 8.12). */
export const MEMORY_LINES = 200;

/** Whether `path` is the agent's own memory, the CLAUDE.md in its folder. */
export function isOwnMemory(path: string, workspace: string): boolean {
  const plain = (value: string) =>
    value
      .replace(/[\\/]+/g, "/")
      .replace(/\/$/, "")
      .toLowerCase();
  return plain(path) === `${plain(workspace)}/claude.md`;
}

/** "CLAUDE.md" and the folder it is in, from an absolute path. */
export function fileAndFolder(path: string): { name: string; folder: string } {
  const pieces = path.split(/[\\/]+/).filter(Boolean);
  return { name: pieces.at(-1) ?? path, folder: pieces.at(-2) ?? "" };
}
