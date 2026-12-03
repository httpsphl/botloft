// The site's one page (spec 39), the same in every language: the top, the
// sections and the foot. It is drawn once per language when the site is
// built (render.tsx); the page's script wakes the mascots, plays the demos
// and picks the visitor's download (main.tsx).

import { Code, Download } from "lucide-react";
import { BOTLOFT_COLOR } from "../features/bots/mascotMood";
import type { SiteMessages } from "../i18n/en/site";
import { Also } from "./Also";
import { Cards } from "./Cards";
import { GetButtons, Languages } from "./Controls";
import { HeroDemo } from "./demos/HeroDemo";
import {
  CLAUDE_SETUP_URL,
  messagesOf,
  pathOf,
  REPO_URL,
  type SiteLocale,
  type SitePage,
} from "./locales";
import { CROWNED, Mascot, type MascotProps } from "./Mascot";
import { Closing, Engines, Faq, Footer, Privacy } from "./More";
import { Facts, Steps } from "./Sections";
import { MAIN_DOWNLOAD } from "./systems";

/** The crew on top of the opening window: one at work, the others watching. */
/** The crew over the opening scene: its chief, the crowned star, in the middle. */
const CREW: readonly MascotProps[] = [
  { color: "#5ec8ff", size: 54, mood: "awake", shape: "circle" },
  { color: "#8b6bff", size: 64, mood: "awake", shape: "cloud" },
  { color: BOTLOFT_COLOR, size: 84, mood: "working", shape: "star", wear: CROWNED },
  { color: "#4ade5c", size: 64, mood: "awake", shape: "square" },
  { color: "#ff5fa8", size: 54, mood: "awake", shape: "flower" },
];

export function Page({ locale }: { locale: SiteLocale }) {
  const t = messagesOf(locale);
  return (
    <>
      <a href="#content" className="site-skip">
        {t.skip}
      </a>
      <Header locale={locale} t={t} page="home" />
      <main id="content">
        <Hero t={t} />
        <Cards t={t} />
        <Also t={t} />
        <Steps t={t} />
        <Engines t={t} />
        <Privacy locale={locale} t={t} />
        <Faq t={t} />
        <Closing t={t} />
      </main>
      <Footer locale={locale} t={t} page="home" />
    </>
  );
}

/** The top of every page; away from the home page, its links go back to its sections. */
export function Header({
  locale,
  t,
  page,
}: {
  locale: SiteLocale;
  t: SiteMessages;
  page: SitePage;
}) {
  const home = pathOf(locale);
  const at = page === "home" ? "" : home;
  return (
    <header className="site-header">
      <div className="site-wrap flex h-16 items-center gap-8">
        <a href={home} className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Mascot color={BOTLOFT_COLOR} size={30} mood="awake" brand />
          Botloft
        </a>
        <nav aria-label={t.nav.label} className="site-nav hidden md:flex">
          <a href={`${at}#features`}>{t.nav.features}</a>
          <a href={`${at}#start`}>{t.nav.how}</a>
          <a href={`${at}#privacy`}>{t.nav.privacy}</a>
          <a href={`${at}#faq`}>{t.nav.faq}</a>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <Languages locale={locale} label={t.nav.language} page={page} />
          <a href={REPO_URL} className="site-nav-link hidden sm:inline">
            {t.nav.github}
          </a>
          <a
            href={MAIN_DOWNLOAD.windows}
            data-download
            className="site-button site-button-small hidden sm:inline-flex"
          >
            <Download size={15} aria-hidden />
            {t.download.short}
          </a>
        </div>
      </div>
    </header>
  );
}

function Hero({ t }: { t: SiteMessages }) {
  return (
    <section className="site-hero">
      <div className="site-wrap text-center">
        <p className="site-badge">{t.hero.badge}</p>
        <h1 className="site-title">{t.hero.title}</h1>
        <p className="site-lead mx-auto">{t.hero.lead}</p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <GetButtons t={t} />
          <a href={REPO_URL} className="site-button site-button-big site-button-quiet">
            <Code size={18} aria-hidden />
            {t.hero.github}
          </a>
        </div>
        <p className="mt-5 text-[15px] text-muted">
          {t.hero.needs}{" "}
          <a href={CLAUDE_SETUP_URL} className="site-link">
            {t.hero.needsLink}
          </a>
        </p>
      </div>
      <div className="site-wrap mt-16">
        <div className="site-stage">
          <div className="site-crew">
            {CREW.map((mascot) => (
              <Mascot key={mascot.color} {...mascot} />
            ))}
          </div>
          <HeroDemo t={t} />
        </div>
        <Facts t={t} />
      </div>
    </section>
  );
}
