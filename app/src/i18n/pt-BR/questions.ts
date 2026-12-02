// Perguntas dos bots ao dono (spec 23) e recados deles (23.10).

import type { Messages } from "../en";

export const questions: Messages["questions"] = {
  card: {
    asks: (bot: string) => `${bot} pergunta`,
    question: "Pergunta",
    pick: "Escolha uma resposta",
    answerLabel: (bot: string) => `Sua resposta para ${bot}`,
    placeholder: "Escreva sua resposta",
    send: "Responder",
    dismiss: "Descartar",
    dismissHint: (bot: string) => `Fecha a pergunta sem avisar ${bot}. Para ele saber, responda.`,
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
