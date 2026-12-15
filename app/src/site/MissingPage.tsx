// The page an unknown address gets (spec 39.5), in each language, with the
// site's top and foot. The account server answers it with status 404 for any
// page the site does not have; it never shows the address that was asked for.

import { ArrowLeft } from "lucide-react";
import { BOTLOFT_COLOR } from "../features/bots/mascotMood";
import { messagesOf, pathOf, type SiteLocale } from "./locales";
import { Mascot } from "./Mascot";
import { Footer } from "./More";
import { Header } from "./Page";

export function MissingPage({ locale }: { locale: SiteLocale }) {
  const t = messagesOf(locale);
  return (
    <>
      <a href="#content" className="site-skip">
        {t.skip}
      </a>
      <Header locale={locale} t={t} page="missing" />
      <main id="content" className="site-section">
        <div className="site-wrap text-center">
          <div className="flex justify-center">
            <Mascot color={BOTLOFT_COLOR} size={84} mood="awake" brand />
          </div>
          <h1 className="site-h2 mt-6">{t.missing.title}</h1>
          <p className="site-lead mx-auto mt-3">{t.missing.body}</p>
          <div className="mt-8 flex justify-center">
            <a href={pathOf(locale)} className="site-button site-button-big">
              <ArrowLeft size={18} aria-hidden />
              {t.missing.back}
            </a>
          </div>
        </div>
      </main>
      <Footer locale={locale} t={t} page="missing" />
    </>
  );
}
