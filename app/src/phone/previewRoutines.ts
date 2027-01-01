// The routines in the phone's preview (spec 28.17): `?scene=routines` opens
// the tab with made-up routines of the sample agents, the Home's shortcuts
// among them, and one with its last runs.

import type { PhoneRoutine, RoutineRun } from "../lib/protocol.gen";
import type { FakePhone } from "./fake";

export function seedRoutines(phone: FakePhone, now: number): void {
  const hour = 3_600_000;
  const run = (id: string, routineId: string, ago: number, change: Partial<RoutineRun>) => ({
    id,
    routineId,
    scheduledFor: now - ago,
    status: "done" as const,
    reason: null,
    skippedCount: 0,
    messageId: null,
    createdAt: now - ago,
    finishedAt: now - ago + 60_000,
    signal: null,
    nothingNew: false,
    waited: null,
    askedBy: null,
    cloud: false,
    ...change,
  });
  const routine = (
    id: string,
    botId: string,
    name: string,
    change: Partial<PhoneRoutine>,
  ): PhoneRoutine => ({
    id,
    botId,
    name,
    schedule: { kind: "manual" },
    timezone: "America/Sao_Paulo",
    enabled: true,
    nextRunAt: null,
    failStreak: 0,
    createdAt: now - 30 * 24 * hour,
    ...change,
  });
  phone.routines.list = [
    routine("rtn_4", "bot_1", "Resumo da manhã", {
      schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00" },
      nextRunAt: now + 14 * hour,
      lastRun: run("run_1", "rtn_4", 10 * hour, { cloud: true }),
      cloudUrl: "https://claude.ai/code/routines/trig_sample",
    }),
    routine("rtn_3", "bot_1", "Revisar o site", {}),
    routine("rtn_2", "bot_2", "Post da semana", {
      lastRun: run("run_2", "rtn_2", 50 * hour, { nothingNew: true }),
    }),
    routine("rtn_5", "bot_4", "Checar o caixa", {
      schedule: { kind: "interval", minutes: 60 },
      nextRunAt: now + hour / 3,
      failStreak: 2,
      lastRun: run("run_3", "rtn_5", hour / 2, { status: "failed" }),
    }),
    routine("rtn_1", "bot_4", "Conciliar o mês", {}),
    routine("rtn_6", "bot_3", "Fotos do mês", {
      schedule: { kind: "weekly", days: [7], time: "18:00" },
      enabled: false,
    }),
  ];
  phone.routines.details.rtn_4 = {
    prompt:
      "Leia os e-mails e as conversas da noite e me mande um resumo curto: o que precisa de mim hoje, o que pode esperar e o que já se resolveu.",
    cut: false,
    runs: [
      run("run_1", "rtn_4", 10 * hour, {}),
      run("run_0", "rtn_4", 34 * hour, { nothingNew: true }),
      run("run_x", "rtn_4", 58 * hour, { status: "skipped", reason: "missed", skippedCount: 1 }),
    ],
  };
}
