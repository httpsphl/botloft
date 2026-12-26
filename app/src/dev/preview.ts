// Dev only: `pnpm dev` opened in a plain browser runs the app against the
// in-memory fake daemon, for UI work without Tauri or botloftd.
// `?empty` starts with no crews, `?stopped` with the daemon stopped.
// `?broken=window|area|screen|panel` makes that part of the app break once,
// to look at its crash screen and send box (DevBreak.tsx); `panel` breaks
// when an agent's panel is opened.
// `?newmodel` has Claude models that just arrived, to answer about (spec 53).
// `?engines` has every engine on, two of them waiting for help (spec 30.6);
// `?engines=ready` has all three working, with their models.
// `?news` opens as after an update, with what came in it (spec 15.8).
// `?live=<port>` talks to a real dev daemon instead; its owner token is read
// from sessionStorage "botloft.devToken", set by hand, never from the URL.

import type { Connect } from "../features/onboarding/link";
import { type Client, connect, rpcUrl } from "../lib/client";
import { FakeBotloft } from "../lib/fake";
import { FakeHost } from "../lib/fakeHost";
import type { Host } from "../lib/host";
import { PROTOCOL_VERSION } from "../lib/protocol.gen";
import { seedBrowser } from "./seedBrowser";
import { seedCalls } from "./seedCalls";
import { seedCards } from "./seedCards";
import { seedChats } from "./seedChats";
import { seedChief } from "./seedChief";
import { seedContext } from "./seedContext";
import { seedCosts } from "./seedCosts";
import { seedDesktop } from "./seedDesktop";
import { seedDocuments } from "./seedDocuments";
import { seedDrive } from "./seedDrive";
import { seedEngines } from "./seedEngines";
import { seedHands } from "./seedHands";
import { seedKeys } from "./seedKeys";
import { seedLinks } from "./seedLinks";
import { seedLongReply } from "./seedLongReply";
import { seedMain } from "./seedMain";
import { seedMaker } from "./seedMaker";
import { seedMedia } from "./seedMedia";
import { seedModels } from "./seedModels";
import { activeTab, drawPage } from "./seedPage";
import { seedPictures } from "./seedPictures";
import { seedPlan } from "./seedPlan";
import { seedQuestions } from "./seedQuestions";
import { seedRoutines } from "./seedRoutines";
import { seedScreens } from "./seedScreens";
import { seedStandby } from "./seedStandby";
import { seedStorage } from "./seedStorage";
import { seedTodos } from "./seedTodos";
import { seedVersions } from "./seedVersions";

export function previewProps(search: string): { host: Host; connect: Connect } {
  const params = new URLSearchParams(search);
  const live = Number(params.get("live"));
  if (live > 0) {
    return liveProps(live);
  }
  const fake = new FakeBotloft();
  const host = previewHost();
  if (params.has("stopped")) {
    host.status = {
      state: "stopped",
      port: 45710,
      home: "C:\\Users\\owner\\AppData\\Local\\Botloft",
    };
  }
  if (!params.has("empty")) {
    seed(fake, params.has("waiting"));
    seedMaker(fake);
    seedModels(fake, params.has("newmodel"));
  } else {
    // The daemon always keeps the Maker (spec 36.2).
    fake.maker.ensure();
  }
  if (params.has("pictures")) {
    seedPictures(fake, params.get("pictures") ?? "");
  }
  if (params.has("news")) {
    // As the next version opens after an update (spec 15.8).
    localStorage.removeItem("botloft.newsSeen");
    host.appVersion = "0.28.0";
  }
  if (params.has("engines")) {
    seedEngines(fake, params.get("engines") === "ready");
  }
  return { host, connect: () => fake as Client };
}

function liveProps(port: number): { host: Host; connect: Connect } {
  const host = previewHost();
  host.status = {
    state: "running",
    port,
    version: "dev",
    protocol: PROTOCOL_VERSION,
    outdated: false,
  };
  host.token =
    sessionStorage.getItem("botloft.devToken") ??
    new Error('Set sessionStorage "botloft.devToken" to the dev daemon\'s owner token.');
  const client = { name: "botloft-preview", version: "dev" };
  return {
    host,
    connect: (daemonPort, token) => connect({ url: rpcUrl(daemonPort), token, client }),
  };
}

/** A FakeHost whose zoom shows in a plain browser, like the app's does. */
function previewHost(): FakeHost {
  const host = new FakeHost();
  host.setZoom = (factor) => {
    host.zoom = factor;
    document.documentElement.style.zoom = String(factor);
    return Promise.resolve();
  };
  // A plain browser has no folder picker: every pick gives this folder.
  host.nextFolder = "D:\\Projects\\Bakery site";
  return host;
}

/** The sample crews; `waiting` adds two agents that wait (seedStandby.ts). */
function seed(fake: FakeBotloft, waiting: boolean): void {
  const now = Date.now();
  fake.system = {
    ...fake.system,
    usage: {
      status: "allowed",
      resetsAt: now + 2 * 3600_000,
      observedAt: now - 5 * 60_000,
      extraUsage: false,
      fromAccount: true,
      windows: [
        { name: "five_hour", utilization: 0.34, resetsAt: now + 2 * 3600_000 },
        { name: "seven_day", utilization: 0.62, resetsAt: now + 3 * 86_400_000 },
        { name: "seven_day", utilization: 0.3, resetsAt: now + 3 * 86_400_000, model: "Fable" },
      ],
    },
  };
  const research = fake.addCrew("Research");
  const scout = fake.addBot(research.id, "Scout", "Finds sources and summarizes them");
  const writer = fake.addBot(research.id, "Writer", "Turns notes into a weekly report");
  const reviewer = fake.addBot(
    research.id,
    "Revisão",
    "Checks facts and tone before anything ships",
  );
  const analyst = fake.addBot(research.id, "Analyst", "Crunches the numbers behind each claim");
  const planner = fake.addBot(research.id, "Planner", "Plans changes before touching the code");
  void fake.call("bots.setPermissionMode", { botId: planner.id, mode: "plan" });
  void fake.call("bots.setModel", { botId: analyst.id, model: "haiku" });
  // What Claude Code reported: the plan's default, and the chosen Haiku.
  for (const bot of [scout, writer, reviewer, planner]) {
    fake.bot(bot.id).modelInUse = "claude-opus-5-5";
  }
  fake.bot(analyst.id).modelInUse = "claude-haiku-4-5-20251001";
  fake.setBotState(scout.id, "idle", 3);
  fake.setBotState(writer.id, "busy", 2);
  fake.setBotState(reviewer.id, "needs_approval", 5);
  fake.setBotState(analyst.id, "rate_limited", 1);
  fake.setBotState(planner.id, "needs_approval", 2);
  seedChats(fake, {
    scout: scout.id,
    writer: writer.id,
    reviewer: reviewer.id,
    analyst: analyst.id,
    planner: planner.id,
  });
  seedContext(fake, {
    scout: scout.id,
    writer: writer.id,
    reviewer: reviewer.id,
    analyst: analyst.id,
    planner: planner.id,
  });
  seedRoutines(fake, { scout: scout.id, analyst: analyst.id });
  seedCosts(fake, {
    scout: scout.id,
    writer: writer.id,
    reviewer: reviewer.id,
    analyst: analyst.id,
  });
  seedVersions(fake, scout.id);
  seedQuestions(fake, { scout: scout.id, analyst: analyst.id });
  seedCards(fake, analyst.id);
  seedDocuments(fake, analyst.id);
  seedKeys(fake, analyst.id, scout.id);
  seedPlan(fake, writer.id);
  seedTodos(fake, writer.id);
  seedBrowser(fake, scout.id);
  // Analyst hit the limit in the middle of a search: its browser rests.
  fake.browser.open(analyst.id, "https://stats.example/flour-prices", "Flour prices · Stats");
  fake.browser.paint(analyst.id, (size) => drawPage(activeTab(fake, analyst.id), size));
  fake.browser.rest(analyst.id);
  seedScreens(fake, research.id);
  seedDesktop(fake, { scout: scout.id, analyst: analyst.id });
  seedHands(fake, research.id);
  if (waiting) {
    seedStandby(fake, research.id);
  }
  seedCalls(fake, { writer: writer.id, reviewer: reviewer.id });
  seedMedia(fake, scout.id);
  // A second conversation of Scout's, beside its main one (spec 40.7).
  const sources = fake.conversations.add(scout.id, "Sources for the Q4 report");
  fake.chat.reply(
    scout.id,
    "I found four solid sources; the list is in shared/q4-sources.md.\n\n1. **Write the summary** from these four\n2. Look for two more sources first\n\nWhich one do you prefer?",
    sources.id,
  );
  fake.chat.turn(scout.id, null, undefined, null, sources.id);
  const ops = fake.addCrew("Ops");
  const deploy = fake.addBot(ops.id, "Deploy", "Ships the site on Fridays");
  const watcher = fake.addBot(ops.id, "Watcher", "Keeps an eye on the error log");
  seedLongReply(fake, watcher.id);
  void fake.call("crews.setPaused", { crewId: ops.id, paused: true });
  fake.setBotState(deploy.id, "offline");
  fake.setBotState(watcher.id, "offline");
  seedChief(fake);
  seedLinks(fake, { research: research.id, ops: ops.id, scout: scout.id });
  seedMain(fake);
  seedDrive(fake);
  seedStorage(fake);
}
