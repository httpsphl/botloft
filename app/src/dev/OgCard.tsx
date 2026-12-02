// The site's link preview (spec 39), dev only (`?lab&og=en`, `pt-BR` or
// `es`): a 1200 by 630 card with Botloft's mark, a crew of toys led by its
// crowned chief, the site's title and what Botloft is, in the page's
// language. scripts/brand-icons.mjs takes a picture of it for each
// language (public-site/og*.png). Nothing here reaches the owner.

import { BotAvatar } from "../features/bots/BotAvatar";
import { BrandMark } from "../features/bots/BrandMark";
import { BOTLOFT_COLOR } from "../features/bots/mascotMood";
import { NO_WEAR } from "../lib/mascot";
import type { BotShape, Wear } from "../lib/protocol.gen";
import { messagesOf, type SiteLocale } from "../site/locales";

const CROWN: Wear = { hat: "crown", glasses: "none", headphones: false };

/** The crew over the site's opening scene (site/Page.tsx), larger. */
const CREW: { color: string; size: number; shape: BotShape; wear?: Wear }[] = [
  { color: "#5ec8ff", size: 78, shape: "circle" },
  { color: "#8b6bff", size: 92, shape: "cloud" },
  { color: BOTLOFT_COLOR, size: 120, shape: "star", wear: CROWN },
  { color: "#4ade5c", size: 92, shape: "square" },
  { color: "#ff5fa8", size: 78, shape: "flower" },
];

/** What Botloft is, in a line. */
const LINE: Record<SiteLocale, string> = {
  en: "Free desktop app · Windows, Linux and macOS · on Claude Code",
  "pt-BR": "App gratuito para o computador · Windows, Linux e macOS · sobre o Claude Code",
  es: "App gratis para la computadora · Windows, Linux y macOS · sobre Claude Code",
};

export function OgCard({ locale }: { locale: SiteLocale }) {
  const t = messagesOf(locale);
  return (
    <div
      data-og
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 1200,
        height: 630,
        overflow: "hidden",
        background:
          "radial-gradient(ellipse 70% 55% at 50% 0%, rgb(255 122 89 / 0.16), transparent 70%), #0b0b0c",
        color: "#ffffff",
        fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 48,
          top: 34,
          display: "flex",
          alignItems: "center",
          gap: 12,
          fontSize: 30,
          fontWeight: 600,
        }}
      >
        <BrandMark size={40} theme="dark" />
        Botloft
      </div>
      <div style={{ position: "absolute", right: 48, top: 42, fontSize: 22, color: "#a1a19a" }}>
        botloft.comitium.com.br
      </div>
      <div
        style={{
          position: "absolute",
          top: 140,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
          gap: 30,
        }}
      >
        {CREW.map((agent) => (
          <BotAvatar
            key={agent.shape}
            color={agent.color}
            size={agent.size}
            shape={agent.shape}
            wear={agent.wear ?? NO_WEAR}
            mood="awake"
            still
          />
        ))}
      </div>
      <h1
        style={{
          position: "absolute",
          top: 292,
          left: 140,
          right: 140,
          margin: 0,
          textAlign: "center",
          fontSize: 64,
          fontWeight: 600,
          lineHeight: 1.08,
          letterSpacing: "-0.03em",
          textWrap: "balance",
        }}
      >
        {t.hero.title}
      </h1>
      <p
        style={{
          position: "absolute",
          bottom: 70,
          left: 0,
          right: 0,
          margin: 0,
          textAlign: "center",
          fontSize: 25,
          color: "#a1a19a",
        }}
      >
        {LINE[locale]}
      </p>
    </div>
  );
}
