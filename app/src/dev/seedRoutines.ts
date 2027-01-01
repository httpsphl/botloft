// Dev only: routines for the preview, one of each kind of schedule and
// last run.

import type { FakeBotloft } from "../lib/fake";
import type { BotId, Routine, RoutineRun } from "../lib/protocol.gen";

const HOUR = 60 * 60_000;

export function seedRoutines(fake: FakeBotloft, bots: { scout: BotId; analyst: BotId }): void {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const create = (botId: BotId, fields: Partial<Routine> & Pick<Routine, "name" | "schedule">) =>
    fake.routines.handlers()["routines.create"]({
      botId,
      name: fields.name,
      prompt: fields.prompt ?? "",
      schedule: fields.schedule,
      timezone: zone,
    });
  // The last one of each routine, after any older ones.
  const lastRun = (routine: Routine, run: Partial<RoutineRun>) => {
    const last: RoutineRun = {
      id: fake.id("rrn"),
      routineId: routine.id,
      scheduledFor: fake.now - 2 * HOUR,
      status: "done",
      reason: null,
      skippedCount: 0,
      messageId: null,
      createdAt: fake.now - 2 * HOUR,
      finishedAt: fake.now - HOUR,
      signal: null,
      nothingNew: false,
      waited: null,
      askedBy: "schedule",
      cloud: false,
      ...run,
    };
    fake.routines.runs.push(last);
    routine.lastRun = last;
  };

  const morning = create(bots.scout, {
    name: "Morning summary",
    prompt: "Summarize what arrived in shared/inbox and tell me what needs me.",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
  });
  // Its runs (spec 20.9): every way one ends and everyone who asks.
  const ran = (hoursAgo: number, run: Partial<RoutineRun>) => {
    const at = fake.now - hoursAgo * HOUR;
    lastRun(morning, { scheduledFor: at, createdAt: at, finishedAt: at + 60_000, ...run });
  };
  // From before who asked was kept; its message is gone by now.
  ran(170, { askedBy: null, messageId: "msg_gone" });
  ran(122, { status: "skipped", reason: "missed", skippedCount: 2 });
  ran(98, { createdAt: fake.now - 93 * HOUR, messageId: "msg_gone" });
  ran(74, { status: "failed", messageId: "msg_gone" });
  ran(73, { askedBy: "owner", messageId: "msg_gone" });
  ran(50, { nothingNew: true, messageId: "msg_gone" });
  ran(26, { status: "skipped", reason: "bot_paused" });
  ran(2, { messageId: "msg_gone" });
  // In Claude's own cloud (spec 54): one that waits, and its last result.
  fake.cloudTasks.folders.set(fake.bot(bots.scout).crewId, {
    name: "ana/botloft-cloud",
    url: "https://github.com/ana/botloft-cloud",
  });
  const away = create(bots.scout, {
    name: "News of the field",
    prompt: "Search the web for what changed in our field and send me five lines.",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "07:00" },
  });
  fake.cloudTasks.move(away, "claude_cloud");
  lastRun(away, { cloud: true, status: "queued", finishedAt: null, scheduledFor: fake.now });
  fake.chat.add(bots.scout, {
    kind: "reply",
    text: "**Three things changed since yesterday.** The new rule starts in March, two suppliers raised prices, and the fair opened its sign-up.",
    cloud: {
      routineId: away.id,
      routine: away.name,
      url: away.cloud?.url ?? "",
      ranAt: fake.now - 3 * HOUR,
      cut: true,
    },
  });
  // Shortcuts on the home and by the message field (spec 20.9).
  create(bots.scout, {
    name: "Check the inbox",
    prompt: "Read what arrived in shared/inbox and tell me what needs me.",
    schedule: { kind: "manual" },
  });
  create(bots.analyst, {
    name: "Sales report",
    prompt: "Write this week's sales report in shared/reports.",
    schedule: { kind: "manual" },
  });
  // Scout's own return to its work, over its message field (spec 20.12).
  const back = new Date(fake.now + 2 * HOUR);
  const pad = (n: number) => String(n).padStart(2, "0");
  create(bots.scout, {
    name: "Look at the deploy again",
    prompt: "Check whether the deploy finished and tell me.",
    schedule: {
      kind: "once",
      at: `${back.getUTCFullYear()}-${pad(back.getUTCMonth() + 1)}-${pad(back.getUTCDate())}T${pad(back.getUTCHours())}:${pad(back.getUTCMinutes())}`,
      reminder: true,
    },
  });
  morning.nextRunAt = fake.now + 14 * HOUR;
  // Scout waits for a file without its model (spec 20.14).
  create(bots.scout, {
    name: "Wait for the sales report",
    prompt: "Read the sales report and add its numbers to the summary.",
    schedule: {
      kind: "wait",
      on: { what: "file", path: "C:\\Botloft\\ops\\shared\\sales-report.pdf" },
      until: fake.now + 20 * HOUR,
    },
  });

  const links = create(bots.scout, {
    name: "Check the links",
    prompt: "Run the link checker on the report and fix what moved.",
    schedule: { kind: "interval", minutes: 120 },
  });
  lastRun(links, { status: "skipped", reason: "overlap", finishedAt: fake.now - HOUR });
  links.nextRunAt = fake.now + HOUR;

  const numbers = create(bots.analyst, {
    name: "Weekly numbers",
    prompt: "Recompute the growth numbers for the report.",
    schedule: { kind: "weekly", days: [1, 4], time: "14:30" },
  });
  lastRun(numbers, { status: "failed" });
  // Two failures in a row: the next try waits longer (spec 20.3).
  numbers.failStreak = 2;
  numbers.nextRunAt = fake.now + 3 * 24 * HOUR;

  const backup = create(bots.analyst, {
    name: "Nightly archive",
    prompt: "Zip shared/ into archive/.",
    schedule: { kind: "cron", expr: "0 2 * * *" },
  });
  backup.enabled = false;
  backup.nextRunAt = null;

  // Spec 20.13: runs when Analyst says the numbers are in.
  const recheck = create(bots.scout, {
    name: "Recheck the sources",
    prompt: "The numbers changed: check that every claim in the report still has a source.",
    schedule: { kind: "signal", name: "numbers-updated" },
  });
  // Every claim still had its source: nothing new to report (spec 20.5).
  lastRun(recheck, {
    askedBy: "signal",
    cloud: false,
    signal: {
      name: "numbers-updated",
      fromBotId: bots.analyst,
      note: "September and October changed, in shared/numbers.csv",
    },
    nothingNew: true,
  });
}
