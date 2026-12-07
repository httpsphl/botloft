// Dev only: the preview's main assistant's news (spec 49.5): its news
// routine turned on, and eight items over the last days, one of each look:
// unread, read, liked, with a button, from something it follows, with a
// document of its own.

import type { FakeBotloft } from "../lib/fake";
import type { BotId, ChatItemId } from "../lib/protocol.gen";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** A document the main assistant showed in its chat at `at`, as `seedDocuments` makes them. */
function seedReport(fake: FakeBotloft, botId: BotId, at: number): ChatItemId {
  const now = fake.now;
  fake.now = at;
  fake.chat.tool(botId, "mcp__botloft__show_document", { status: "done" });
  const card = fake.cards.document(
    botId,
    {
      kind: "research",
      summary:
        "Dois planos de internet custam menos que o seu com a mesma velocidade de 500 Mega. O da operadora do bairro sai R$ 30 mais barato por mês.",
    },
    "Planos de internet para casa",
    [
      {
        type: "stats",
        items: [
          { label: "Seu plano hoje", value: "R$ 119,90" },
          { label: "Mais barato", value: "R$ 89,90", note: "Operadora do bairro" },
          { label: "Economia no ano", value: "R$ 360" },
        ],
      },
      { type: "heading", text: "O que muda" },
      {
        type: "checklist",
        items: [
          { text: "Mesma velocidade de 500 Mega", done: true },
          { text: "Sem multa: o seu contrato já venceu", done: true },
          { text: "Instalação marcada pela operadora", done: false },
        ],
      },
    ],
  );
  fake.now = now;
  return card.id;
}

export async function seedNews(fake: FakeBotloft, botId: BotId): Promise<void> {
  const now = fake.now;
  const feed = await fake.call("posts.startFeed", {
    botId,
    name: "Novidades",
    prompt:
      "Escreva para mim o que vale a minha atenção: novidades sobre os meus assuntos, o que mudou no que você cuida por mim e o que eu não devo esquecer hoje. Deixe só o que importa.",
    schedule: { kind: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "08:00" },
    timezone: "America/Sao_Paulo",
  });
  // Its next time is its own: 08:00 in São Paulo, which is 11:00 UTC.
  const routine = fake.routines.routines.get(feed.routineId as string);
  if (routine) {
    const at = new Date(now);
    at.setUTCHours(11, 0, 0, 0);
    routine.nextRunAt = at.getTime() > now ? at.getTime() : at.getTime() + DAY;
  }

  const add = fake.posts.add.bind(fake.posts);
  const cafeteira = [...fake.trackers.trackers.values()].find(
    (tracker) => tracker.botId === botId && tracker.title.startsWith("Preço da cafeteira"),
  );
  if (!cafeteira) {
    throw new Error("seedNews needs the coffee maker tracker: run seedTrackers first");
  }
  const report = seedReport(fake, botId, now - 3 * HOUR);
  add({
    botId,
    title: "Comparei os planos de internet",
    text: "Achei dois planos mais baratos que o seu, com a mesma velocidade. Deixei a comparação num documento.",
    icon: "file",
    cardId: report,
    at: now - 3 * HOUR + MIN,
  });
  add({
    botId,
    title: "Três contas vencem esta semana",
    text: "Vencem na **quinta** a internet (R$ 119,90) e o cartão (R$ 842,15), e na **sexta** o condomínio (R$ 610,00).\n\nO saldo da conta cobre as três.",
    icon: "money",
    action: {
      label: "Organizar os pagamentos",
      prompt: "Monte uma ordem para pagar as contas da semana.",
    },
    at: now - 2 * HOUR,
  });
  add({
    botId,
    title: "Preço da cafeteira italiana",
    text: "Caiu para R$ 129,90 (era R$ 159,90).\n\nÉ o menor preço das últimas semanas.",
    icon: "eye",
    source: "tracker",
    trackerId: cafeteira.id,
    at: now - 5 * HOUR,
  });
  add({
    botId,
    title: "Chuva forte amanhã de manhã",
    text: "A previsão é de chuva forte entre 6h e 10h. Vale sair mais cedo ou levar o guarda-chuva.",
    icon: "alert",
    read: true,
    at: now - 1 * DAY,
  });
  add({
    botId,
    title: "Dica para o seu relatório de sexta",
    text: "Comece pelo resumo de uma frase e deixe os números para o fim: quem lê com pressa agradece.",
    icon: "book",
    liked: true,
    read: true,
    at: now - 2 * DAY,
  });
  add({
    botId,
    title: "Passagens para julho",
    text: "Há voos para Recife a partir de **R$ 780** nas duas primeiras semanas de julho.",
    icon: "travel",
    read: true,
    at: now - 3 * DAY,
  });
  add({
    botId,
    title: "Consulta de rotina em duas semanas",
    text: "Faz um ano da última consulta. Quer que eu procure horários?",
    icon: "health",
    read: true,
    at: now - 4 * DAY,
  });
  add({
    botId,
    title: "Resumo da semana",
    text: "Foram 4 tarefas concluídas e 2 lembretes novos. Nada ficou atrasado.",
    icon: "check",
    read: true,
    at: now - 6 * DAY,
  });
}
