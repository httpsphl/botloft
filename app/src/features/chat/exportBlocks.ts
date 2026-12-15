// A card's blocks as Markdown, for a saved conversation (spec 40.9): text
// stays as the agent wrote it, the rest becomes lists and tables. Charts,
// pictures, buttons and forms keep only their names.

import type { Messages } from "../../i18n";
import type { CardBlock, CardOption } from "../../lib/protocol.gen";
import { baseName } from "../../lib/transfer";

/** A table cell on one line, its `|` kept as text. */
function cell(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|");
}

/** `text` under a list item: each of its lines indented to the item's text. */
function under(text: string | undefined, indent: string): string {
  if (!text) {
    return "";
  }
  return `\n${text
    .split("\n")
    .map((line) => (line ? `${indent}${line}` : line))
    .join("\n")}`;
}

function table(columns: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;
  return [
    line(columns),
    `| ${columns.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => line(columns.map((_, at) => row[at] ?? ""))),
  ].join("\n");
}

/** One block; empty when it has nothing to say. */
export function blockMarkdown(block: CardBlock, words: Messages["conversations"]): string {
  switch (block.type) {
    case "text":
      return block.text;
    case "heading":
      return `#### ${block.text}`;
    case "callout":
      return block.title ? `**${block.title}**\n\n${block.text}` : block.text;
    case "table":
      return block.columns.length === 0 ? "" : table(block.columns, block.rows);
    case "chart":
      return words.exportChart(block.series.map((series) => series.name).join(", "));
    case "image":
      return words.exportImage(block.caption || block.file?.name || baseName(block.path));
    case "buttons":
      return block.buttons.map((button) => `- ${button.label}`).join("\n");
    case "form":
      return block.fields.map((field) => `- ${field.label}`).join("\n");
    case "stats":
      return block.items
        .map((stat) => `- ${stat.label}: ${stat.value}${stat.note ? ` (${stat.note})` : ""}`)
        .join("\n");
    case "steps":
      return block.items
        .map((step, at) => `${at + 1}. ${step.title}${under(step.text, "   ")}`)
        .join("\n");
    case "checklist":
      return block.items.map((check) => `- [${check.done ? "x" : " "}] ${check.text}`).join("\n");
    case "options":
      return block.items.map(optionMarkdown).join("\n");
  }
}

function optionMarkdown(option: CardOption): string {
  const pros = option.pros.map((pro) => `  - + ${pro}`);
  const cons = option.cons.map((con) => `  - − ${con}`);
  return [`- **${option.title}**${under(option.text, "  ")}`, ...pros, ...cons].join("\n");
}

/** Every block of a card, a blank line between each. */
export function blocksMarkdown(blocks: CardBlock[], words: Messages["conversations"]): string[] {
  return blocks.map((block) => blockMarkdown(block, words)).filter((part) => part !== "");
}
