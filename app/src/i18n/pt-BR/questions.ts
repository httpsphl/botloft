// Perguntas dos bots ao dono (spec 23) e recados deles (23.10).

import type { Messages } from "../en";

export const questions: Messages["questions"] = {
  card: {
    asks: (bot: string) => `${bot} pergunta`,
    question: "Pergunta",
    pick: "Escolha uma resposta",
    answerLabel: (bot: string) => `Sua resposta para ${bot}`,
    placeholder: "Escreva sua resposta",
    otherPlaceholder: "Ou escreva outra resposta",
    send: "Responder",
    meanwhile: "Enquanto isso:",
    recommended: "recomendada",
    recommendedBy: (bot: string) => `${bot} escolheria esta`,
    teach: "Não me perguntar isso de novo",
    teachHint: (bot: string) =>
      `Depois é só responder: ${bot} guarda tudo na memória e, da próxima vez, decide sem perguntar.`,
    lessonLabel: (bot: string) => `O que ${bot} precisa saber para decidir sem perguntar`,
    lessonPlaceholder:
      "Algo que precise saber? Por exemplo: informal no Instagram, formal por e-mail",
    sendAndTeach: "Responder e ensinar",
    teachFailed: (bot: string) =>
      `A resposta foi enviada, mas não deu para guardar na memória de ${bot}`,
    answeredAndTaught: "Você respondeu e ensinou",
    taught: "Guardado na memória, para não perguntar isso de novo.",
    dismiss: "Descartar",
    dismissHint: (bot: string) => `Fecha a pergunta sem avisar ${bot}. Para ele saber, responda.`,
    dismissHintWaiting: (bot: string) =>
      `Fecha a pergunta sem avisar ${bot}. O passo da pergunta fica sem fazer; para continuar, responda.`,
    answered: "Você respondeu",
    dismissed: "Descartada sem resposta",
    answerFailed: "Não foi possível enviar a resposta",
    dismissFailed: "Não foi possível descartar a pergunta",
    tells: (bot: string) => `${bot} deixou um recado`,
    note: "Recado",
    replyLabel: (bot: string) => `Sua resposta para ${bot}`,
    replyPlaceholder: "Responda, se quiser",
    reply: "Responder",
    seen: "Visto",
    seenHint: (bot: string) => `Fecha o recado. Escrever para ${bot} na conversa também fecha.`,
    replied: "Você respondeu",
    wasSeen: "Visto",
    seenFailed: "Não foi possível fechar o recado",
  },
  /** Who asked and from which crew, on the home (spec 23.5). */
  entry: {
    openChat: (bot: string) => `Abrir a conversa com ${bot}`,
    inCrew: (crew: string) => `em ${crew}`,
  },
  activity: (text: string) => `Pergunta: ${text}`,
  noteActivity: (text: string) => `Recado: ${text}`,
};
