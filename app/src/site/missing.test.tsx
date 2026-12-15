// The page an unknown address gets (spec 39.5): a 404.html in each
// language's folder, which the account server sends with status 404.

import { describe, expect, it } from "vitest";
import boot from "../../public-site/boot.js?raw";
import { messagesOf, pageOfView, SITE_LOCALES } from "./locales";
import { renderMissing } from "./render";

function drawn(body: string): HTMLElement {
  const holder = document.createElement("div");
  holder.innerHTML = body;
  return holder;
}

describe("the missing page", () => {
  it.each(SITE_LOCALES)("says the page does not exist in $name", ({ id, path }) => {
    const t = messagesOf(id);
    const page = renderMissing(id);
    expect(page.lang).toBe(id);
    expect(page.file).toBe(`${path.slice(1)}404.html`);
    const doc = drawn(page.body);
    expect(doc.querySelector("h1")?.textContent).toBe(t.missing.title);
    expect(doc.querySelector("main")?.textContent).toContain(t.missing.body);
    // The way back is the start of the site, in the same language.
    const back = [...doc.querySelectorAll<HTMLAnchorElement>("main a")].find(
      (a) => a.textContent === t.missing.back,
    );
    expect(back?.getAttribute("href")).toBe(path);
    // The switch leads to the start in the other languages, and the top's
    // sections are on the site's page.
    const languages = [
      ...doc.querySelectorAll<HTMLAnchorElement>(".site-header [data-locale]"),
    ].map((a) => a.getAttribute("href"));
    expect(languages).toEqual(SITE_LOCALES.map((each) => each.path));
    expect(doc.querySelector(".site-nav a")?.getAttribute("href")).toBe(`${path}#features`);
    expect(page.body).not.toMatch(/style=|<script|\son[a-z]+=/);
    // No address of its own: search engines leave it out.
    expect(page.head).toContain(`<title>${t.missing.meta}</title>`);
    expect(page.head).toContain('<meta name="robots" content="noindex" />');
    expect(page.head).not.toContain("canonical");
  });

  it("sends the language switch to the start", () => {
    expect(pageOfView("missing")).toBe("home");
    expect(pageOfView("privacy")).toBe("privacy");
  });

  it("is never sent elsewhere by the script before the page shows", () => {
    const went: string[] = [];
    const page = {
      location: { pathname: "/nothing", hash: "", replace: (to: string) => went.push(to) },
    };
    new Function("window", "localStorage", "navigator", boot)(
      page,
      { getItem: () => "pt-BR" },
      { languages: ["pt-BR"] },
    );
    expect(went).toEqual([]);
  });
});
