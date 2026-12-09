// The Home in the phone's preview (spec 28.15): made-up shortcuts, the day
// so far and how much of the Claude plan is used.

import type { FakePhone } from "./fake";

export function seedHome(phone: FakePhone, now: number): void {
  const hour = 3_600_000;
  phone.receive({
    t: "home",
    shortcuts: [
      { routineId: "rtn_1", name: "Conciliar o mês", botId: "bot_4" },
      { routineId: "rtn_2", name: "Post da semana", botId: "bot_2" },
      { routineId: "rtn_3", name: "Revisar o site", botId: "bot_1" },
    ],
    today: {
      tasksDone: 6,
      tasksFailed: 1,
      botMessages: 14,
      requestsAnswered: 5,
      filesEdited: 9,
      lines: { added: 120, removed: 34 },
      busiest: {
        botId: "bot_1",
        name: "Lead",
        color: "#FF7A59",
        crew: "Agência",
        workMs: 5_400_000,
      },
    },
    usage: [
      {
        agent: "claude",
        plan: null,
        usage: {
          status: "allowed",
          resetsAt: null,
          windows: [
            { name: "five_hour", utilization: 0.34, resetsAt: now + 2 * hour },
            { name: "seven_day", utilization: 0.72, resetsAt: now + 3 * 24 * hour },
          ],
          observedAt: now - 120_000,
          extraUsage: false,
          fromAccount: true,
        },
      },
    ],
  });
}
