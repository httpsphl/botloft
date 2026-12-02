// The fake daemon's crew logos (spec 43): the picture is kept as sent, and
// its tone and colors are a guess, since there is no decoder here. A logo
// and an icon (43.8) take each other's place, as in the daemon.

import type { FakeBotloft, Handlers } from "./fake";
import { invalid } from "./fakeRules";
import { type LogoImage, RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

export type LogoMethods =
  | "crews.setLogo"
  | "crews.setIcon"
  | "crews.logo"
  | "crews.setLogoBackground"
  | "crews.findLogo";

const TAKEN = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/x-icon"];
/** Five MiB of bytes, as base64. */
const MAX_BASE64 = Math.ceil((5 * 1024 * 1024) / 3) * 4;

/** What any website shows as its icon here: a mark in two sizes. */
const SITE_SVG = btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#1d2b53"/></svg>',
);
const SITE_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** Brand-like colors the fake reads in a logo (spec 44.5), one set per picture. */
const PALETTES = [
  ["#3B78E7", "#F28C38", "#36B37E"],
  ["#E5484D", "#F5B83D"],
  ["#8E5CE6", "#2FB4C8", "#F06BA8", "#7BC950"],
];

function paletteOf(data: string): string[] {
  let hash = 0;
  for (let at = 0; at < data.length; at += 97) hash = (hash * 31 + data.charCodeAt(at)) % 100003;
  return [...(PALETTES[hash % PALETTES.length] ?? [])];
}

const refused = (reason: string, message: string) =>
  new RpcError(RpcErrorCode.validation, message, reason);

export function crewLogoHandlers(fake: FakeBotloft): Pick<Handlers, LogoMethods> {
  const pictures = new Map<string, LogoImage>();
  return {
    "crews.setLogo": ({ crewId, image }) => {
      const crew = fake.crew(crewId);
      if (crew.archivedAt !== null) {
        throw invalid(`crew ${crewId} is archived`);
      }
      if (image === null) {
        pictures.delete(crewId);
        crew.logo = null;
        return fake.changedCrew(crew);
      }
      if (image.mediaType === "image/svg+xml") {
        throw refused("logo_svg", "SVG pictures are not taken here: save the logo as a PNG");
      }
      if (!TAKEN.includes(image.mediaType)) {
        throw refused("logo_not_a_picture", "not a picture Botloft reads");
      }
      if (image.data.length > MAX_BASE64) {
        throw refused("logo_too_big", "the picture is larger than 5 MiB");
      }
      pictures.set(crewId, image);
      crew.icon = null;
      crew.logo = {
        tone: image.mediaType === "image/jpeg" ? "opaque" : "dark",
        updatedAt: fake.now,
        palette: paletteOf(image.data),
      };
      return fake.changedCrew(crew);
    },
    "crews.setIcon": ({ crewId, icon }) => {
      const crew = fake.crew(crewId);
      if (crew.archivedAt !== null) {
        throw invalid(`crew ${crewId} is archived`);
      }
      if (icon !== null) {
        pictures.delete(crewId);
        crew.logo = null;
      }
      crew.icon = icon;
      return fake.changedCrew(crew);
    },
    "crews.logo": ({ crewId }) => {
      fake.crew(crewId);
      return pictures.get(crewId) ?? null;
    },
    "crews.findLogo": ({ url }) => {
      if (!/^[\w.-]+\.[a-z]{2,}/i.test(url.replace(/^https?:\/\//, ""))) {
        throw refused("logo_site_address", "not a website address");
      }
      if (url.includes("nothing")) {
        throw refused("logo_site_nothing", "no logo was found on the website");
      }
      return {
        candidates: [
          { mediaType: "image/svg+xml", data: SITE_SVG, width: 0, height: 0 },
          { mediaType: "image/png", data: SITE_PNG, width: 180, height: 180 },
        ],
      };
    },
    "crews.setLogoBackground": ({ crewId, background }) => {
      const crew = fake.crew(crewId);
      crew.logoBackground = background;
      return fake.changedCrew(crew);
    },
  };
}
