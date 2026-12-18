// What an agent is doing as it works (spec 15.3), from the tool it runs:
// the mascot's body shows it (toy/toyMoves.ts) and the badge by its head
// names it (MascotBadge.tsx).

import type { Activity } from "../../lib/protocol.gen";
import { toolKey } from "../chat/toolNames";
import type { Mood } from "./mascotMood";

export type Doing = "search" | "browse" | "write" | "run" | "read" | "control" | "think" | "ask";

const BY_KEY: Record<string, Doing> = {
  WebSearch: "search",
  WebFetch: "browse",
  Write: "write",
  Edit: "write",
  MultiEdit: "write",
  NotebookEdit: "write",
  Bash: "run",
  BashOutput: "run",
  KillShell: "run",
  PowerShell: "run",
  Read: "read",
  Grep: "read",
  Glob: "read",
  LS: "read",
};

/** What a tool shows the bot doing; any other tool, thinking. */
export function doingOf(tool: string): Doing {
  const key = toolKey(tool);
  const known = BY_KEY[key];
  if (known) return known;
  if (key.startsWith("browser_")) return "browse";
  if (key.startsWith("desktop_")) return "control";
  if (key.toLowerCase().includes("search")) return "search";
  return "think";
}

/** What the bot is doing, from its mood and its last chat item. */
export function doingNow(mood: Mood | undefined, activity: Activity | null): Doing | null {
  if (mood === "waiting") return "ask";
  if (mood !== "working") return null;
  return activity?.kind === "tool" && activity.tool ? doingOf(activity.tool) : "think";
}
