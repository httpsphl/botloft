// The fake daemon's crew logos (spec 43): the picture is kept as sent, and
// its tone is a guess, since there is no decoder here.

import type { FakeBotloft, Handlers } from "./fake";
import { invalid } from "./fakeRules";
import { type LogoImage, RpcErrorCode } from "./protocol.gen";
import { RpcError } from "./rpc";

export type LogoMethods = "crews.setLogo" | "crews.logo" | "crews.setLogoBackground";

const TAKEN = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/x-icon"];
/** Five MiB of bytes, as base64. */
const MAX_BASE64 = Math.ceil((5 * 1024 * 1024) / 3) * 4;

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
      crew.logo = {
        tone: image.mediaType === "image/jpeg" ? "opaque" : "dark",
        updatedAt: fake.now,
      };
      return fake.changedCrew(crew);
    },
    "crews.logo": ({ crewId }) => {
      fake.crew(crewId);
      return pictures.get(crewId) ?? null;
    },
    "crews.setLogoBackground": ({ crewId, background }) => {
      const crew = fake.crew(crewId);
      crew.logoBackground = background;
      return fake.changedCrew(crew);
    },
  };
}
