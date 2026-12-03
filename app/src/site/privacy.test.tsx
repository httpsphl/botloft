// The privacy policy (spec 39.7): a page in each language, linked from the
// site's foot and its privacy section, and the page Google's sign-in links to.

import { describe, expect, it } from "vitest";
import boot from "../../public-site/boot.js?raw";
import { localeOfPath, messagesOf, pageOfPath, pathOf, SITE_LOCALES } from "./locales";
import { headOf, render } from "./render";

function drawn(body: string): HTMLElement {
  const holder = document.createElement("div");
  holder.innerHTML = body;
  return holder;
}

describe("the privacy policy", () => {
  it.each(SITE_LOCALES)("is a page of its own in $name", ({ id, path }) => {
    const t = messagesOf(id);
    const page = render(id, "privacy");
    expect(page.lang).toBe(id);
    expect(page.file).toBe(`${path.slice(1)}privacy/index.html`);
    const doc = drawn(page.body);
    expect(doc.querySelector("h1")?.textContent).toBe(t.policy.title);
    expect(doc.querySelectorAll("article section h2")).toHaveLength(
      Object.keys(t.policy.sections).length,
    );
    // Google's Limited Use words, with the policy they name as a link.
    const google = doc.querySelector("#policy-google")?.parentElement;
    const policy = google?.querySelector<HTMLAnchorElement>(
      'a[href="https://developers.google.com/terms/api-services-user-data-policy"]',
    );
    expect(policy?.textContent?.length).toBeGreaterThan(10);
    expect(google?.textContent).not.toContain("](");
    // The switch goes to the policy in the other languages.
    const languages = [
      ...doc.querySelectorAll<HTMLAnchorElement>(".site-header [data-locale]"),
    ].map((a) => a.getAttribute("href"));
    expect(languages).toEqual(SITE_LOCALES.map((each) => `${each.path}privacy/`));
    // The top's sections are on the site's page.
    expect(doc.querySelector(".site-nav a")?.getAttribute("href")).toBe(`${path}#features`);
    expect(page.body).not.toMatch(/style=|<script|\son[a-z]+=/);
  });

  it("has its own address, title and other languages for search engines", () => {
    const head = headOf("es", "privacy");
    expect(head).toContain(`<title>${messagesOf("es").policy.meta.title}</title>`);
    expect(head).toContain(
      '<link rel="canonical" href="https://botloft.comitium.com.br/es/privacy/" />',
    );
    expect(head).toContain(
      '<link rel="alternate" hreflang="pt-BR" href="https://botloft.comitium.com.br/pt-BR/privacy/" />',
    );
    expect(head).toContain(
      '<link rel="alternate" hreflang="x-default" href="https://botloft.comitium.com.br/privacy/" />',
    );
  });

  it("is linked from the site's page, in the same language", () => {
    const doc = drawn(render("pt-BR").body);
    const links = [...doc.querySelectorAll<HTMLAnchorElement>('a[href="/pt-BR/privacy/"]')];
    expect(links.map((a) => a.textContent)).toEqual([
      messagesOf("pt-BR").privacy.policy,
      messagesOf("pt-BR").footer.privacy,
    ]);
    // The site's own page keeps its section links on the page.
    expect(doc.querySelector(".site-nav a")?.getAttribute("href")).toBe("#features");
  });

  it("is known by its address", () => {
    expect(pathOf("en", "privacy")).toBe("/privacy/");
    expect(pathOf("pt-BR", "privacy")).toBe("/pt-BR/privacy/");
    expect(localeOfPath("/pt-BR/privacy/")).toBe("pt-BR");
    expect(localeOfPath("/es/privacy")).toBe("es");
    expect(localeOfPath("/privacy/")).toBe("en");
    expect(pageOfPath("/es/privacy/")).toBe("privacy");
    expect(pageOfPath("/es/")).toBe("home");
  });
});

describe("the script before the policy shows", () => {
  function run(path: string, saved: string | null, languages: string[]) {
    const went: string[] = [];
    const page = { location: { pathname: path, hash: "", replace: (to: string) => went.push(to) } };
    new Function("window", "localStorage", "navigator", boot)(
      page,
      { getItem: () => saved },
      { languages },
    );
    return went;
  }

  it("sends the English policy to the visitor's language", () => {
    expect(run("/privacy/", null, ["pt-BR"])).toEqual(["/pt-BR/privacy/"]);
    expect(run("/privacy/", "es", ["pt-BR"])).toEqual(["/es/privacy/"]);
    expect(run("/privacy/", "en", ["pt-BR"])).toEqual([]);
    expect(run("/pt-BR/privacy/", null, ["es"])).toEqual([]);
  });
});
