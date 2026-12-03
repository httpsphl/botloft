// The style a saved document carries inside it (spec 48.6): of the app's
// rules, only those that match something on the page, plus the page's own
// (a reading column, white paper, A4 when printed) and the app's font, its
// Latin part, as data so the file needs nothing else.

/** The page's own rules, after the app's. */
export const PAGE_CSS = `
html, body { height: auto; overflow: visible; user-select: text; }
body { margin: 0; background: #fff; }
.doc-page { padding: 40px 32px 48px; }
.doc-page button { display: none; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@page { size: A4; margin: 14mm; }
@media print {
  .doc-page { padding: 0; }
  .doc-page article { padding: 0; max-width: none; }
  [role="note"], dl > div, section, li, tr, svg { break-inside: avoid; }
  h1, h2, h3, h4 { break-after: avoid; }
}
`;

/** Pseudo-elements, which `querySelector` refuses. */
const PSEUDO_ELEMENT = /::?(?:before|after|first-line|first-letter)\b|::[a-z-]+(?:\([^)]*\))?/gi;

/**
 * Whether a rule's selector matches something on the page. A pseudo-element
 * matches nothing in `querySelector`, so it is left out: `.x::before` is used
 * when `.x` is.
 */
function used(selector: string, page: Document): boolean {
  try {
    return page.querySelector(selector.replace(PSEUDO_ELEMENT, "")) !== null;
  } catch {
    // Not a selector this engine reads alone (`*, ::before` without its
    // pseudo-elements): kept, as a rule too many costs a few bytes.
    return true;
  }
}

/** The rules of `rules` that `page` uses, as text, grouping rules kept around theirs. */
function keep(rules: CSSRuleList, page: Document): string[] {
  const kept: string[] = [];
  for (const rule of Array.from(rules)) {
    const text = rule.cssText;
    if ("selectorText" in rule) {
      if (used(String(rule.selectorText), page)) {
        kept.push(text);
      }
    } else if (/^@(font-face|keyframes|import)/.test(text)) {
      // Fonts go in apart; nothing moves on the page.
    } else if ("cssRules" in rule) {
      const inner = keep(rule.cssRules as CSSRuleList, page);
      if (inner.length > 0) {
        kept.push(`${text.slice(0, text.indexOf("{")).trim()} {\n${inner.join("\n")}\n}`);
      }
    } else {
      // `@property` and `@layer` orders.
      kept.push(text);
    }
  }
  return kept;
}

function rulesOf(sheet: CSSStyleSheet): CSSRuleList | null {
  try {
    return sheet.cssRules;
  } catch {
    // A sheet from elsewhere cannot be read; the app has none.
    return null;
  }
}

/** The app's rules that `markup`, on a light page, uses. */
export function usedCss(markup: string, sheets: StyleSheetList = document.styleSheets): string {
  const page = new DOMParser().parseFromString(
    `<!doctype html><html data-theme="light"><body><div class="doc-page">${markup}</div></body></html>`,
    "text/html",
  );
  return Array.from(sheets)
    .flatMap((sheet) => {
      const rules = rulesOf(sheet);
      return rules ? keep(rules, page) : [];
    })
    .join("\n");
}

/** The app's text font, the subsets Portuguese, Spanish and English need. */
const FONT_FAMILY = "IBM Plex Sans";
const FONT_SUBSET = /-latin(-ext)?-\d+-/;

function fontFaces(sheets: StyleSheetList): CSSFontFaceRule[] {
  const faces: CSSFontFaceRule[] = [];
  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule.cssText.startsWith("@font-face")) {
        faces.push(rule as CSSFontFaceRule);
      } else if ("cssRules" in rule && !("selectorText" in rule)) {
        walk(rule.cssRules as CSSRuleList);
      }
    }
  };
  for (const sheet of Array.from(sheets)) {
    const rules = rulesOf(sheet);
    if (rules) {
      walk(rules);
    }
  }
  return faces;
}

async function dataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** The app's font, inside: any face that fails to load is left to the system's. */
export async function embeddedFonts(
  sheets: StyleSheetList = document.styleSheets,
): Promise<string> {
  const faces = fontFaces(sheets).filter((face) =>
    face.style.getPropertyValue("font-family").includes(FONT_FAMILY),
  );
  const embedded = await Promise.all(
    faces.map(async (face) => {
      const url = /url\(["']?([^"')]+\.woff2)["']?\)/.exec(face.style.getPropertyValue("src"))?.[1];
      if (!url || !FONT_SUBSET.test(url)) {
        return null;
      }
      try {
        const data = await dataUrl(url);
        const style = face.style;
        return `@font-face { font-family: "${FONT_FAMILY}"; font-style: ${style.getPropertyValue("font-style") || "normal"}; font-weight: ${style.getPropertyValue("font-weight") || "400"}; font-display: swap; src: url(${data}) format("woff2"); unicode-range: ${style.getPropertyValue("unicode-range") || "U+0-10FFFF"}; }`;
      } catch {
        return null;
      }
    }),
  );
  return embedded.filter((face) => face !== null).join("\n");
}
