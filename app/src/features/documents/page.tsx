// A document as a page of its own, to save (spec 48.6): drawn by the same
// view as the reading panel, without what only works inside the app, on a
// light page with its style and font inside. Its own Content-Security-Policy
// keeps it from running scripts or fetching anything, wherever it opens.

import { currentLocale } from "../../i18n";
import type { CardDocument, CardItem, ChatItem } from "../../lib/protocol.gen";
import { ImageSource } from "../cards/imageSource";
import { DocumentView } from "./DocumentView";
import { embeddedFonts, PAGE_CSS, usedCss } from "./pageCss";

/** Nothing but the style and the pictures inside the page. */
export const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (one) => ESCAPES[one] ?? one);
}

/** The whole page of a document, as HTML. */
export async function documentPage(
  item: ChatItem,
  card: CardItem,
  doc: CardDocument,
  bot: string,
  /** The pictures, as data URLs by path; one missing says so on the page. */
  images: Readonly<Record<string, string>> = {},
): Promise<string> {
  // Only here, so the app loads it when a document is saved.
  const { renderToStaticMarkup } = await import("react-dom/server");
  const markup = renderToStaticMarkup(
    <ImageSource.Provider value={{ images }}>
      <DocumentView item={item} card={card} doc={doc} bot={bot} />
    </ImageSource.Provider>,
  );
  const style = [await embeddedFonts(), usedCss(markup), PAGE_CSS].join("\n");
  return [
    "<!doctype html>",
    `<html lang="${currentLocale()}" data-theme="light">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}">`,
    `<title>${escapeHtml(card.title)}</title>`,
    `<style>\n${style}\n</style>`,
    "</head>",
    `<body><div class="doc-page">${markup}</div></body>`,
    "</html>",
    "",
  ].join("\n");
}

/** A file name from the title, without what Windows refuses; `fallback` if nothing is left. */
export function fileName(title: string, fallback: string, extension: "html" | "pdf"): string {
  const plain = title
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what goes
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, "");
  return `${plain || fallback}.${extension}`;
}
