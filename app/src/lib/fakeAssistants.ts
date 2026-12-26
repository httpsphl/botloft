// The fake daemon's assistants (spec 46): an agent with no crew lives alone
// in a hidden crew of its own, named after it, whose folder is its own.

import type { FakeBotloft, Handlers } from "./fake";
import { leftMain } from "./fakeMainAssistant";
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

export type MoveMethods = "bots.move" | "bots.setAgent";

/**
 * `bots.move` (spec 46.8): into a crew, or out of it to the assistants; and
 * `bots.setAgent` (30.5): on with another engine.
 */
export function moveHandlers(fake: FakeBotloft): Pick<Handlers, MoveMethods> {
  return {
    "bots.setAgent": ({ botId, agent, model }) => {
      const bot = fake.bot(botId);
      const goOnWith = () => {
        if (model && agent === "claude") {
          fake.models.chosen(bot, model);
        } else if (model) {
          fake.models.engines.chosen(bot, model);
        }
      };
      if (bot.agent === agent) {
        goOnWith();
        return fake.changedBot(bot);
      }
      if (!fake.system.enabledAgents.includes(agent)) {
        throw invalid(`bots that run on ${agent} are not available yet`);
      }
      if (bot.state === "busy" || bot.state === "needs_approval") {
        throw invalid("the agent is working: change its engine when it is done");
      }
      Object.assign(bot, { agent, agentModel: null, modelVersion: null, modelInUse: null });
      bot.allowedCommands = [];
      goOnWith();
      if (fake.chat.items.some((item) => item.botId === botId)) {
        const text = { claude: "Claude Code", agy: "Antigravity", codex: "Codex" }[agent];
        fake.chat.add(botId, { kind: "notice", level: "info", code: "engine_changed", text });
      }
      return fake.changedBot(bot);
    },
    "bots.move": ({ botId, crewId }) => {
      const bot = fake.bot(botId);
      const from = fake.crew(bot.crewId);
      if (from.system === "maker") {
        throw invalid("The Maker stays in its own crew");
      }
      let to: Crew;
      if (crewId === undefined) {
        if (from.system === SOLO) {
          throw invalid(`${bot.name} is an assistant already`);
        }
        to = soloCrew(fake, bot.name);
      } else {
        to = fake.crew(crewId);
        refuseSolo(to, "no other agent joins it");
        if (to.id === from.id) {
          throw invalid(`${bot.name} is in that crew already`);
        }
      }
      if (from.leadBotId === bot.id) {
        from.leadBotId = null;
        fake.changedCrew(from);
      }
      bot.crewId = to.id;
      bot.workspace =
        to.system === SOLO
          ? assistantFolder(to.slug)
          : `C:\\Users\\owner\\Botloft\\${to.slug}\\${bot.handle}`;
      if (to.autoMode) {
        bot.permissionMode = "auto";
      }
      if (to.system !== SOLO) {
        leftMain(fake, botId);
      }
      const moved = fake.changedBot(bot);
      if (from.system === SOLO) {
        fake.crews.delete(from.id);
        fake.emit({ name: "crew.deleted", params: { crewId: from.id } });
      }
      return moved;
    },
  };
}
