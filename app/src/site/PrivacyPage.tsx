// The privacy policy (spec 39.7), a page of its own in each language, with
// the site's top and foot. Google's sign-in screen links to it.

import type { ReactNode } from "react";
import type { PolicyKey } from "../i18n/en/sitePolicy";
import { messagesOf, pathOf, type SiteLocale } from "./locales";
import { Footer } from "./More";
import { Header } from "./Page";

/** The sections, in the order they are read. */
const ORDER: readonly PolicyKey[] = [
  "who",
  "computer",
  "account",
  "sealed",
  "google",
  "phone",
  "others",
  "keep",
  "site",
  "choices",
  "changes",
  "contact",
];

const LINK = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;

/** A paragraph's text, with its `[words](https://...)` as links. */
export function withLinks(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, label, href] = match;
    parts.push(text.slice(last, match.index));
    parts.push(
      <a key={match.index} href={href} className="site-link">
        {label}
      </a>,
    );
    last = match.index + whole.length;
  }
  parts.push(text.slice(last));
  return parts;
}

export function PrivacyPage({ locale }: { locale: SiteLocale }) {
  const t = messagesOf(locale);
  const p = t.policy;
  return (
    <>
      <a href="#content" className="site-skip">
        {t.skip}
      </a>
      <Header locale={locale} t={t} page="privacy" />
      <main id="content" className="site-section">
        <article className="site-wrap site-policy">
          <h1 className="site-h2">{p.title}</h1>
          <p className="site-policy-date">{p.updated}</p>
          <p className="site-policy-lead">{p.lead}</p>
          {ORDER.map((key) => {
            const section = p.sections[key];
            const [first, ...rest] = section.body;
            return (
              <section key={key} aria-labelledby={`policy-${key}`}>
                <h2 id={`policy-${key}`}>{section.title}</h2>
                {first !== undefined && <p>{withLinks(first)}</p>}
                {section.list && (
                  <ul>
                    {section.list.map((item) => (
                      <li key={item}>{withLinks(item)}</li>
                    ))}
                  </ul>
                )}
                {rest.map((paragraph) => (
                  <p key={paragraph}>{withLinks(paragraph)}</p>
                ))}
              </section>
            );
          })}
          <p className="site-policy-back">
            <a href={pathOf(locale)} className="site-link">
              {p.back}
            </a>
          </p>
        </article>
      </main>
      <Footer locale={locale} t={t} page="privacy" />
    </>
  );
}
