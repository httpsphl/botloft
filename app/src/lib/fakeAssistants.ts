// The fake daemon's assistants (spec 46): an agent with no crew lives alone
// in a hidden crew of its own, named after it, whose folder is its own.

import type { FakeBotloft } from "./fake";
import { invalid, slugify } from "./fakeRules";
import { NO_WEAR } from "./mascot";
import { AVATAR_PALETTE, type Crew } from "./protocol.gen";

/** `Crew.system` of an assistant's hidden crew. */
export const SOLO = "solo";

/** An assistant's folder: its hidden crew's, beside the crews' folders. */
export const assistantFolder = (slug: string) => `C:\\Users\\owner\\Botloft\\${slug}`;

/** A new hidden crew for an assistant called `name`, announced. */
export function soloCrew(fake: FakeBotloft, name: string): Crew {
  const base = slugify(name, "bot");
  const taken = new Set([...fake.crews.values()].map((crew) => crew.slug));
  let slug = base;
  for (let number = 2; taken.has(slug); number += 1) {
    slug = `${base}-${number}`;
  }
  const crew: Crew = {
    id: fake.id("crw"),
    name,
    slug,
    workFolder: assistantFolder(slug),
    workFolderChosen: false,
    leadBotId: null,
    color: null,
    logo: null,
    logoBackground: null,
    icon: null,
    wear: NO_WEAR,
    paused: false,
    autoMode: false,
    system: SOLO,
    createdAt: fake.now,
    archivedAt: null,
  };
  fake.crews.set(crew.id, crew);
  fake.changedCrew(crew);
  return crew;
}

/** The next color for an assistant: each is alone in its crew. */
export function assistantColor(fake: FakeBotloft): string {
  const count = [...fake.crews.values()].filter((crew) => crew.system === SOLO).length;
  return AVATAR_PALETTE[count % AVATAR_PALETTE.length] ?? "#FF7A59";
}

/** An assistant's crew holds one agent and no chief (spec 46.2). */
export function refuseSolo(crew: Crew, why: string): void {
  if (crew.system === SOLO) {
    throw invalid(`${crew.name} is an assistant, alone in its crew: ${why}`);
  }
}
