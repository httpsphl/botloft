// Dev only: what the preview's main assistant follows (spec 49.4), one of
// each look: needs attention, active with a status, never checked, paused
// and a finished goal.

import type { FakeBotloft } from "../lib/fake";
import type { BotId } from "../lib/protocol.gen";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function seedTrackers(fake: FakeBotloft, botId: BotId): void {
  const now = fake.now;
  const add = fake.trackers.add.bind(fake.trackers);
  add({
    botId,
    title: "Preço da cafeteira italiana",
    kind: "watch",
    check:
      "Veja o preço da cafeteira italiana de 6 xícaras na loja que eu indiquei e me avise se cair.",
    schedule: { kind: "interval", minutes: 360 },
    category: "Compras",
    status: "Caiu para R$ 129,90 (era R$ 159,90)",
    attention: true,
    checkedAt: now - 10 * MIN,
    changedAt: now - 2 * HOUR,
    updates: [
      {
        text: "Está em R$ 159,90",
        note: "Mesmo preço de ontem.",
        level: "change",
        at: now - 2 * DAY,
      },
      {
        text: "Subiu para R$ 164,90",
        level: "change",
        at: now - 20 * HOUR,
      },
      {
        text: "Caiu para R$ 129,90 (era R$ 159,90)",
        note: "É o menor preço das últimas semanas. O frete continua grátis.",
        level: "attention",
        at: now - 2 * HOUR,
      },
    ],
  });
  add({
    botId,
    title: "Encomenda do teclado",
    kind: "watch",
    check: "Consulte o código de rastreio do teclado e me diga em que etapa a entrega está.",
    schedule: { kind: "interval", minutes: 180 },
    category: "Entregas",
    status: "Saiu para entrega hoje",
    checkedAt: now - 25 * MIN,
    changedAt: now - 3 * HOUR,
    updates: [
      { text: "Chegou ao centro de distribuição da cidade", level: "change", at: now - 20 * HOUR },
      { text: "Saiu para entrega hoje", level: "change", at: now - 3 * HOUR },
    ],
  });
  add({
    botId,
    title: "Prazo da renovação do passaporte",
    kind: "watch",
    check: "Veja se abriram vagas de atendimento para renovar o passaporte na minha cidade.",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5], time: "08:00" },
  });
  add({
    botId,
    title: "Vaga na turma de natação",
    kind: "watch",
    check: "Veja se abriu vaga na turma de natação de sábado de manhã.",
    schedule: { kind: "interval", minutes: 720 },
    category: "Esportes",
    state: "paused",
    status: "Turma cheia, sem lista de espera",
    checkedAt: now - 3 * DAY,
    changedAt: now - 6 * DAY,
    updates: [{ text: "Turma cheia, sem lista de espera", level: "info", at: now - 6 * DAY }],
  });
  add({
    botId,
    title: "Juntar R$ 3.000 para a viagem",
    kind: "goal",
    check: "Some o que eu separei para a viagem e me diga quanto falta para chegar a R$ 3.000.",
    schedule: { kind: "weekly", days: [0], time: "18:00" },
    category: "Finanças",
    state: "done",
    status: "Meta alcançada",
    checkedAt: now - 9 * DAY,
    changedAt: now - 9 * DAY,
    updates: [
      { text: "Faltam R$ 1.200", level: "change", at: now - 30 * DAY },
      { text: "Faltam R$ 400", level: "change", at: now - 16 * DAY },
      {
        text: "A meta de R$ 3.000 foi alcançada.",
        note: "Passagens e hospedagem já estão pagas.",
        level: "done",
        at: now - 9 * DAY,
      },
    ],
  });
}
