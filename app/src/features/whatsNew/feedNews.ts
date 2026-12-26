// The news of a version not installed yet: the release puts them in the feed
// the updater reads (`release.mjs publish`, spec 15.5), in every language.

import type { Locale } from "../../i18n";

export interface FeedLine {
  title: string;
  body: string;
}

const isLine = (value: unknown): value is FeedLine =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as FeedLine).title === "string" &&
  typeof (value as FeedLine).body === "string";

/**
 * The lines of `news` in `locale`, or in English when it is not there; none
 * for a release from before them.
 */
export function feedLines(news: unknown, locale: Locale): FeedLine[] {
  if (typeof news !== "object" || news === null) {
    return [];
  }
  const byLocale = news as Record<string, unknown>;
  const lines = byLocale[locale] ?? byLocale.en;
  return Array.isArray(lines) ? lines.filter(isLine) : [];
}
