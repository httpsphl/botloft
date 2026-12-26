// A picture an agent makes (spec 8.4). Its engine takes a while, so the call
// is a frame in the chat from the start (PictureFrame.tsx), and the finished
// picture, which the daemon describes like a shared file, goes in it.

import type { BotFile, ChatItem, ToolItem } from "../../lib/protocol.gen";
import { sharedFiles } from "./shared";

export const PICTURE_TOOL = "GenerateImage";

/** Whether the item is a frame. A picture that failed is a line, like any other call. */
export function isPicture(item: ChatItem): boolean {
  if (item.body.kind !== "tool" || item.body.name !== PICTURE_TOOL) {
    return false;
  }
  const { status } = item.body;
  return status === "running" || (status === "done" && sharedFiles(item.body).length > 0);
}

/** Whether it is still to come. */
export function isMaking(item: ChatItem): boolean {
  return isPicture(item) && item.body.kind === "tool" && item.body.status === "running";
}

/** A picture on the computer, as an agent asks for a change to one. */
const PATH = /(?:[a-z]:[\\/]|\/(?=[^\s/]+\/))[^"'`<>|\n]*?([^"'`<>|\n\\/]+\.(?:png|jpe?g|webp))/gi;

/** What was asked for: the words, and the shape as width over height. A
 *  picture to change is told by its name, not by where it is. */
export function pictureAsked(tool: Pick<ToolItem, "input" | "summary">): {
  prompt: string;
  ratio: number;
} {
  let input: { prompt?: unknown; aspect_ratio?: unknown } | null = null;
  try {
    input = JSON.parse(tool.input);
  } catch {
    // Cut short: the summary has the first words.
  }
  const prompt = typeof input?.prompt === "string" ? input.prompt : tool.summary;
  const shape = typeof input?.aspect_ratio === "string" ? input.aspect_ratio.split(":") : [];
  const [width, height] = shape.map(Number);
  return {
    prompt: prompt.replace(PATH, (_, name: string) => pictureTitle(name)),
    ratio: width && height ? width / height : 1,
  };
}

/**
 * "Orange kitten asleep" from `orange_kitten_asleep_1798302460994.jpg`: an
 * engine names the file by what it shows, and when.
 */
export function pictureTitle(name: string): string {
  const words = name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]\d{10,}(-\d+)?$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
  return words === "" ? name : words.charAt(0).toUpperCase() + words.slice(1);
}

/** The pictures made in a run: each has its frame. */
export function picturesIn(items: ChatItem[]): BotFile[] {
  return items.flatMap((item) =>
    item.body.kind === "tool" && isPicture(item) ? sharedFiles(item.body) : [],
  );
}

/**
 * Whether `file` is one of `pictures` again: the same file, or a copy of it
 * the agent put where it is needed.
 */
export function isCopyOf(pictures: BotFile[], file: BotFile): boolean {
  return pictures.some(
    (picture) => picture.size === file.size && picture.mediaType === file.mediaType,
  );
}
