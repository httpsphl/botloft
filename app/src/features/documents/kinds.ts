// What each kind of document looks like (spec 48.2): its icon and the tone
// it is colored in, the same in the chat card and in the reading panel.

import {
  ChartColumn,
  ClipboardList,
  FileText,
  Lightbulb,
  type LucideIcon,
  Microscope,
  Route,
  Scale,
} from "lucide-react";
import { currentLocale } from "../../i18n";
import type { CardBlock, CardItem, DocumentKind } from "../../lib/protocol.gen";
import type { Tone } from "../../ui/tone";

export const KINDS: Record<DocumentKind, { icon: LucideIcon; tone: Tone }> = {
  plan: { icon: Route, tone: "work" },
  decision: { icon: Scale, tone: "accent" },
  report: { icon: ChartColumn, tone: "ok" },
  proposal: { icon: Lightbulb, tone: "warn" },
  research: { icon: Microscope, tone: "work" },
  form: { icon: ClipboardList, tone: "accent" },
  other: { icon: FileText, tone: "quiet" },
};

/** The bot's tool that shows a document, also on its conversation line. */
export const DOCUMENT_TOOL = "show_document";

/** The sections of a document: its headings, in order. */
export function headings(blocks: CardBlock[]): { at: number; text: string }[] {
  return blocks.flatMap((block, at) =>
    block.type === "heading" ? [{ at, text: block.text }] : [],
  );
}

/** Fewest sections that give a document its contents. */
export const CONTENTS_MIN = 3;

/** True when the version on screen has something the owner can answer. */
export function asksForAnswer(card: CardItem): boolean {
  return card.blocks.some(
    (block) =>
      block.type === "buttons" ||
      block.type === "form" ||
      (block.type === "options" && block.items.some((option) => option.id)),
  );
}

/** A whole date and time in the owner's language, for a saved page (spec 48.6). */
export function fullDate(ms: number): string {
  return new Intl.DateTimeFormat(currentLocale(), { dateStyle: "long", timeStyle: "short" }).format(
    new Date(ms),
  );
}
