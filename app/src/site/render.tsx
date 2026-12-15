// The site's pages, drawn when it is built (spec 39.2): `scripts/site.mjs`
// builds this file for Node, calls `render` for each page in each language
// and writes what it returns into the built `index.html`. Nothing here runs
// in a visitor's browser.

import { renderToStaticMarkup } from "react-dom/server";
import {
  messagesOf,
  pathOf,
  SITE_LOCALES,
  SITE_PAGES,
  SITE_URL,
  type SiteLocale,
  type SitePage,
} from "./locales";
import { MissingPage } from "./MissingPage";
import { Page } from "./Page";
import { PrivacyPage } from "./PrivacyPage";

export { pathOf, SITE_LOCALES, SITE_PAGES, SITE_URL };

export interface Rendered {
  /** The `lang` of the page. */
  lang: SiteLocale;
  /** Where its file goes, inside the built site. */
  file: string;
  /** What goes in `<head>`: the title, the description, the other languages and the link previews. */
  head: string;
  /** The page itself. */
  body: string;
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

function tag(name: string, attributes: Record<string, string>): string {
  const pairs = Object.entries(attributes).map(([key, value]) => `${key}="${escapeHtml(value)}"`);
  return `<${name} ${pairs.join(" ")} />`;
}

/** The link preview's picture, in the page's language (made from the page, public-site). */
function pictureOf(locale: SiteLocale): string {
  return locale === "en" ? "og.png" : `og-${locale}.png`;
}

export function headOf(locale: SiteLocale, page: SitePage = "home"): string {
  const t = messagesOf(locale);
  const meta = page === "privacy" ? t.policy.meta : t.meta;
  const own = SITE_LOCALES.find((each) => each.id === locale);
  const url = `${SITE_URL}${pathOf(locale, page)}`;
  const lines = [
    `<title>${escapeHtml(meta.title)}</title>`,
    tag("meta", { name: "description", content: meta.description }),
    tag("link", { rel: "canonical", href: url }),
    ...SITE_LOCALES.map((each) =>
      tag("link", {
        rel: "alternate",
        hreflang: each.id,
        href: `${SITE_URL}${pathOf(each.id, page)}`,
      }),
    ),
    tag("link", {
      rel: "alternate",
      hreflang: "x-default",
      href: `${SITE_URL}${pathOf("en", page)}`,
    }),
    tag("meta", { property: "og:type", content: "website" }),
    tag("meta", { property: "og:site_name", content: "Botloft" }),
    tag("meta", { property: "og:title", content: meta.title }),
    tag("meta", { property: "og:description", content: meta.description }),
    tag("meta", { property: "og:url", content: url }),
    tag("meta", { property: "og:image", content: `${SITE_URL}/${pictureOf(locale)}` }),
    tag("meta", { property: "og:image:width", content: "1200" }),
    tag("meta", { property: "og:image:height", content: "630" }),
    tag("meta", { property: "og:locale", content: own?.og ?? "en_US" }),
    tag("meta", { name: "twitter:card", content: "summary_large_image" }),
  ];
  return lines.join("\n    ");
}

/**
 * The page an unknown address gets (spec 39.5): `404.html` in the folder of
 * its language, which the account server sends with status 404. It has no
 * address of its own, so search engines are told to leave it out.
 */
export function renderMissing(locale: SiteLocale): Rendered {
  const folder = pathOf(locale).replace(/^\//, "");
  const head = [
    `<title>${escapeHtml(messagesOf(locale).missing.meta)}</title>`,
    tag("meta", { name: "robots", content: "noindex" }),
  ].join("\n    ");
  return {
    lang: locale,
    file: `${folder}404.html`,
    head,
    body: renderToStaticMarkup(<MissingPage locale={locale} />),
  };
}

export function render(locale: SiteLocale, page: SitePage = "home"): Rendered {
  const folder = pathOf(locale, page).replace(/^\//, "");
  return {
    lang: locale,
    file: `${folder}index.html`,
    head: headOf(locale, page),
    body: renderToStaticMarkup(
      page === "privacy" ? <PrivacyPage locale={locale} /> : <Page locale={locale} />,
    ),
  };
}
