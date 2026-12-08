// The search in the phone's preview (spec 28.18): made-up hits for
// "relatório", "post" and "site", from the owner, the agents and Botloft.

import { type PhoneItem, SNIPPET_MARKS } from "../lib/protocol.gen";
import { snippetParts } from "../lib/snippet";
import type { FakePhone } from "./fake";

const mark = (word: string) => `${SNIPPET_MARKS.open}${word}${SNIPPET_MARKS.close}`;

export function seedSearch(phone: FakePhone, now: number): void {
  const hour = 3_600_000;
  phone.searches.hits = [
    {
      itemId: "itm_s1",
      botId: "bot_5",
      at: now - 2 * hour,
      from: "owner",
      snippet: `Gere o ${mark("relatório")} de despesas de novembro e me mande o resumo`,
    },
    {
      itemId: "itm_s2",
      botId: "bot_5",
      at: now - 26 * hour,
      snippet: `Pronto: o ${mark("relatório")} mostra gastos 12% menores que outubro, puxados por fornecedores`,
    },
    {
      itemId: "itm_s3",
      botId: "bot_4",
      at: now - 50 * hour,
      conversationId: "cnv_fechamento",
      conversationTitle: "Fechamento do mês",
      from: "bot",
      fromName: "Analista",
      snippet: `Pode usar o ${mark("relatório")} de ontem para conciliar as contas`,
    },
    {
      itemId: "itm_s4",
      botId: "bot_2",
      at: now - 3 * hour,
      snippet: `O ${mark("post")} da semana está pronto para revisão, com três opções de título`,
    },
    {
      itemId: "itm_s5",
      botId: "bot_1",
      at: now - 5 * hour,
      from: "system",
      snippet: `A rotina "Revisar o ${mark("site")}" terminou sem achar problemas`,
    },
  ];
}

/** The item a made-up hit stands for, first in the chat opened at it. */
export function hitAt(phone: FakePhone, until?: string): PhoneItem[] {
  const hit = phone.searches.hits.find((one) => one.itemId === until);
  if (!hit) {
    return [];
  }
  const text = snippetParts(hit.snippet)
    .map((part) => part.text)
    .join("");
  const kind = hit.from === "owner" ? "you" : "reply";
  return [{ kind, id: hit.itemId, at: hit.at, text, cut: false }];
}
